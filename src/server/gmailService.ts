/**
 * DUSAD TASKPAD — Phase 37 Server-Side Gmail Integration Service
 *
 * Security invariants:
 *  - Single central company Gmail account (hardikgautam.2002@gmail.com) only.
 *  - OAuth client credentials & refresh token read strictly from server env vars.
 *  - Access tokens are cached strictly in server memory (never written to disk,
 *    logs, or API responses).
 *  - Never fakes live emails or claims connected status when env credentials
 *    are missing — returns honest 503 backend_credentials_missing instead.
 *  - Every operation verifies server-side role + per-department permissions.
 *  - Full audit log of all Gmail actions and denied attempts (capped at 500).
 *  - Plain-text / stripped HTML only — raw untrusted HTML is never sent to UI.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../types/domain';
import {
  buildGmailSearchQuery,
  buildMimeMessage,
  canUseGmailFunction,
  classifyGmailApiError,
  createDefaultGmailPolicy,
  extractPlainTextAndAttachments,
  getEffectiveGmailPermissions,
  isValidEmailAddressList,
  sanitizeAttachmentFilename,
  sanitizeHeaderValue,
  validateGmailAttachments,
  type DepartmentGmailPermissions,
  type GmailAttachmentUpload,
  type GmailFolderId,
  type GmailFunctionKey,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GmailPolicyConfig,
} from '../utils/gmailIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL, redactSensitiveFields } from '../utils/googleArchitecture';
import type { VerifiedCaller } from './accountStore';
import { getBackendGoogleEnvStatus } from './googleIntegrationStore';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_GMAIL_AUDIT_LOGS = 500;

export interface GmailAuditLogEntry {
  id: string;
  eventType:
    | 'read_list'
    | 'read_message'
    | 'attachment_download'
    | 'compose_sent'
    | 'reply_sent'
    | 'forward_sent'
    | 'mark_read'
    | 'mark_unread'
    | 'archived'
    | 'trashed'
    | 'email_to_task'
    | 'policy_updated'
    | 'access_denied'
    | 'api_error';
  messageId?: string;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  departmentId?: string;
  createdAt: string;
}

interface GmailStoreData {
  version: number;
  policy: GmailPolicyConfig;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  auditLogs: GmailAuditLogEntry[];
}

// In-memory short-lived access token cache (NEVER persisted or returned to clients).
let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'gmail-policy.json');
}

function createDefaultStore(): GmailStoreData {
  return {
    version: 1,
    policy: createDefaultGmailPolicy(),
    syncStatus: {
      lastSyncAt: null,
      lastFailureAt: null,
      lastError: null,
    },
    auditLogs: [],
  };
}

function ensureStoreLoaded(): GmailStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return createDefaultStore();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GmailStoreData>;
    const defaults = createDefaultStore();
    return {
      version: 1,
      policy: {
        enabled: Boolean(parsed.policy?.enabled),
        allowedRoles: Array.isArray(parsed.policy?.allowedRoles)
          ? Array.from(new Set<UserRole>(['super_admin', ...parsed.policy.allowedRoles]))
          : defaults.policy.allowedRoles,
        departmentPermissions:
          parsed.policy?.departmentPermissions && typeof parsed.policy.departmentPermissions === 'object'
            ? parsed.policy.departmentPermissions
            : {},
      },
      syncStatus: {
        ...defaults.syncStatus,
        ...(parsed.syncStatus ?? {}),
      },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(data: GmailStoreData): void {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function appendAudit(
  store: GmailStoreData,
  entry: Omit<GmailAuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GMAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_GMAIL_AUDIT_LOGS) {
    store.auditLogs.length = MAX_GMAIL_AUDIT_LOGS;
  }
}

function authorizeGmailCall(
  caller: VerifiedCaller,
  fn: GmailFunctionKey,
  attemptedAction: string
): { ok: true; store: GmailStoreData } | { ok: false; status: number; message: string } {
  const store = ensureStoreLoaded();
  const allowed = canUseGmailFunction({
    role: caller.role,
    departmentId: caller.departmentId,
    policy: store.policy,
    fn,
  });
  if (!allowed) {
    appendAudit(store, {
      eventType: 'access_denied',
      success: false,
      summary: `Blocked unauthorized ${attemptedAction} request by ${caller.role} (dept=${caller.departmentId ?? 'none'}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      message: 'Your role or department does not have permission for this company email action.',
    };
  }
  return { ok: true, store };
}

async function getLiveAccessToken(): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Central Gmail OAuth credentials are not configured on the server yet (${env.missingEnvKeys.join(', ')}).`,
    };
  }

  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs) {
    return { ok: true, accessToken: cachedAccessToken.token };
  }

  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ?? '';

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    const res = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      cachedAccessToken = null;
      return {
        ok: false,
        status: 401,
        code: 'auth_failed',
        message: 'Could not refresh the central Gmail access token. Super Admin should reconnect in Google Integration Center.',
      };
    }
    const expiresInSec = Number(data.expires_in) || 3500;
    cachedAccessToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    };
    return { ok: true, accessToken: data.access_token };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'service_error',
      message: 'Unable to reach Google OAuth servers right now.',
    };
  }
}

async function gmailApiFetch<T>(
  endpointPath: string,
  init?: RequestInit
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; retryable: boolean }
> {
  const tokenRes = await getLiveAccessToken();
  if (!tokenRes.ok) {
    return { ...tokenRes, retryable: tokenRes.code === 'service_error' };
  }

  try {
    const res = await fetch(`${GMAIL_API_BASE}${endpointPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const classified = classifyGmailApiError(res.status, errText);
      if (res.status === 401) cachedAccessToken = null;
      return {
        ok: false,
        status: res.status === 401 ? 401 : res.status === 404 ? 404 : res.status === 429 ? 429 : res.status === 403 ? 403 : 502,
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'service_error',
      message: 'Gmail API request failed temporarily. TASKPAD tasks and records remain safe.',
      retryable: true,
    };
  }
}

interface RawGmailHeader {
  name?: string;
  value?: string;
}

interface RawGmailMessage {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: {
    mimeType?: string;
    headers?: RawGmailHeader[];
    body?: { data?: string; size?: number; attachmentId?: string };
    parts?: Array<Record<string, unknown>>;
  };
}

function getHeader(headers: RawGmailHeader[] | undefined, name: string): string {
  const target = name.toLowerCase();
  return headers?.find((h) => h.name?.toLowerCase() === target)?.value ?? '';
}

function toSummary(msg: RawGmailMessage): GmailMessageSummary {
  const headers = msg.payload?.headers;
  const labels = Array.isArray(msg.labelIds) ? msg.labelIds : [];
  const extracted = extractPlainTextAndAttachments(msg.payload as never);
  return {
    id: String(msg.id ?? ''),
    threadId: String(msg.threadId ?? ''),
    subject: getHeader(headers, 'Subject') || '(No subject)',
    from: getHeader(headers, 'From') || 'Unknown sender',
    to: getHeader(headers, 'To'),
    date: getHeader(headers, 'Date'),
    snippet: String(msg.snippet ?? '').slice(0, 220),
    unread: labels.includes('UNREAD'),
    starred: labels.includes('STARRED'),
    hasAttachments: extracted.attachments.length > 0,
    labels,
  };
}

function toDetail(msg: RawGmailMessage): GmailMessageDetail {
  const summary = toSummary(msg);
  const headers = msg.payload?.headers;
  const extracted = extractPlainTextAndAttachments(msg.payload as never);
  return {
    ...summary,
    cc: getHeader(headers, 'Cc'),
    bodyText: extracted.bodyText,
    messageIdHeader: getHeader(headers, 'Message-ID'),
    referencesHeader: getHeader(headers, 'References'),
    attachments: extracted.attachments,
  };
}

function recordSyncFailure(store: GmailStoreData, caller: VerifiedCaller, msg: string): void {
  const now = new Date().toISOString();
  store.syncStatus.lastFailureAt = now;
  store.syncStatus.lastError = redactSensitiveFields(msg).slice(0, 260);
  appendAudit(store, {
    eventType: 'api_error',
    success: false,
    summary: msg,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(store);
}

export function getGmailStatusSnapshot(caller: VerifiedCaller) {
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const permissions = getEffectiveGmailPermissions({
    role: caller.role,
    departmentId: caller.departmentId,
    policy: store.policy,
  });
  const isAdmin = caller.role === 'super_admin' || caller.role === 'director';
  return {
    ok: true,
    accountEmail: CENTRAL_COMPANY_GOOGLE_EMAIL,
    backendReady: env.oauthClientConfigured && env.refreshTokenConfigured,
    missingEnvKeys: isAdmin ? env.missingEnvKeys : [],
    enabled: store.policy.enabled,
    permissions,
    syncStatus: store.syncStatus,
    ...(isAdmin ? { policy: store.policy } : {}),
  };
}

export function updateGmailPolicy(
  patch: {
    enabled?: boolean;
    allowedRoles?: string[];
    departmentPermissions?: Record<string, Partial<DepartmentGmailPermissions>>;
  },
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; policy?: GmailPolicyConfig } {
  if (caller.role !== 'super_admin') {
    return {
      ok: false,
      status: 403,
      message: 'Only Super Admin can change company Gmail access policies.',
    };
  }
  const store = ensureStoreLoaded();
  const validRoles: readonly UserRole[] = [
    'super_admin',
    'director',
    'department_manager',
    'team_leader',
    'employee',
    'reviewer',
  ];

  if (typeof patch.enabled === 'boolean') {
    store.policy.enabled = patch.enabled;
  }
  if (Array.isArray(patch.allowedRoles)) {
    const filtered = patch.allowedRoles.filter((r): r is UserRole =>
      validRoles.includes(r as UserRole)
    );
    store.policy.allowedRoles = Array.from(new Set<UserRole>(['super_admin', ...filtered]));
  }
  if (patch.departmentPermissions && typeof patch.departmentPermissions === 'object') {
    const nextDepts: Record<string, DepartmentGmailPermissions> = {
      ...store.policy.departmentPermissions,
    };
    for (const [deptId, perm] of Object.entries(patch.departmentPermissions)) {
      const safeId = String(deptId ?? '').trim();
      if (!safeId || !perm || typeof perm !== 'object') continue;
      const existing = nextDepts[safeId] ?? {
        read: false,
        compose: false,
        reply: false,
        archiveTrash: false,
        emailToTask: false,
      };
      nextDepts[safeId] = {
        read: typeof perm.read === 'boolean' ? perm.read : existing.read,
        compose: typeof perm.compose === 'boolean' ? perm.compose : existing.compose,
        reply: typeof perm.reply === 'boolean' ? perm.reply : existing.reply,
        archiveTrash:
          typeof perm.archiveTrash === 'boolean' ? perm.archiveTrash : existing.archiveTrash,
        emailToTask:
          typeof perm.emailToTask === 'boolean' ? perm.emailToTask : existing.emailToTask,
      };
    }
    store.policy.departmentPermissions = nextDepts;
  }

  appendAudit(store, {
    eventType: 'policy_updated',
    success: true,
    summary: `Updated Gmail policy: enabled=${store.policy.enabled}, roles=[${store.policy.allowedRoles.join(', ')}], depts=${Object.keys(store.policy.departmentPermissions).length}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, policy: store.policy };
}

export function listGmailAuditLogs(caller: VerifiedCaller, limit = 100) {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false, status: 403, message: 'Restricted to Super Admin and Director.' };
  }
  const store = ensureStoreLoaded();
  const safeLimit = Math.max(1, Math.min(250, Math.floor(limit) || 100));
  return { ok: true, logs: store.auditLogs.slice(0, safeLimit) };
}

export async function listGmailMessages(
  params: {
    folder: GmailFolderId;
    query?: string;
    from?: string;
    subject?: string;
    dateAfter?: string;
    dateBefore?: string;
    pageToken?: string;
    maxResults?: number;
  },
  caller: VerifiedCaller
) {
  const auth = authorizeGmailCall(caller, 'read', `list ${params.folder}`);
  if (!auth.ok) return auth;

  const q = buildGmailSearchQuery(params);
  const maxResults = Math.max(1, Math.min(30, Number(params.maxResults) || 20));
  const qs = new URLSearchParams({ q, maxResults: String(maxResults) });
  if (params.pageToken) qs.set('pageToken', params.pageToken.slice(0, 200));

  const listRes = await gmailApiFetch<{
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(`/messages?${qs.toString()}`);

  if (!listRes.ok) {
    recordSyncFailure(auth.store, caller, listRes.message);
    return { ok: false, status: listRes.status, code: listRes.code, message: listRes.message };
  }

  const ids = listRes.data.messages ?? [];
  const details = await Promise.all(
    ids.map(async (item) => {
      const mRes = await gmailApiFetch<RawGmailMessage>(
        `/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`
      );
      return mRes.ok ? toSummary(mRes.data) : null;
    })
  );

  const messages = details.filter((m): m is GmailMessageSummary => Boolean(m));
  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  auth.store.syncStatus.lastError = null;
  appendAudit(auth.store, {
    eventType: 'read_list',
    success: true,
    summary: `Listed ${messages.length} email(s) in ${params.folder}${params.query ? ` matching query` : ''}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);

  return {
    ok: true,
    messages,
    nextPageToken: listRes.data.nextPageToken ?? null,
    resultSizeEstimate: Number(listRes.data.resultSizeEstimate) || messages.length,
  };
}

export async function getGmailThreadDetail(messageId: string, caller: VerifiedCaller) {
  const safeId = sanitizeHeaderValue(messageId);
  if (!safeId || !/^[A-Za-z0-9_-]{3,128}$/.test(safeId)) {
    return { ok: false, status: 400, message: 'Invalid email message identifier.' };
  }
  const auth = authorizeGmailCall(caller, 'read', `read message ${safeId}`);
  if (!auth.ok) return auth;

  const msgRes = await gmailApiFetch<RawGmailMessage>(`/messages/${encodeURIComponent(safeId)}?format=full`);
  if (!msgRes.ok) {
    recordSyncFailure(auth.store, caller, msgRes.message);
    return { ok: false, status: msgRes.status, code: msgRes.code, message: msgRes.message };
  }

  const threadId = msgRes.data.threadId;
  let threadMessages: GmailMessageDetail[] = [toDetail(msgRes.data)];

  // Super Admin and authorized readers receive the full sanitized conversation thread.
  if (threadId && (caller.role === 'super_admin' || caller.role === 'director' || auth.store.policy.enabled)) {
    const thRes = await gmailApiFetch<{ messages?: RawGmailMessage[] }>(
      `/threads/${encodeURIComponent(threadId)}?format=full`
    );
    if (thRes.ok && Array.isArray(thRes.data.messages) && thRes.data.messages.length > 0) {
      threadMessages = thRes.data.messages.map(toDetail);
    }
  }

  appendAudit(auth.store, {
    eventType: 'read_message',
    messageId: safeId,
    success: true,
    summary: `Opened email conversation (${threadMessages.length} message(s)).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);

  return {
    ok: true,
    message: threadMessages[threadMessages.length - 1],
    thread: threadMessages,
  };
}

export async function downloadGmailAttachment(
  messageId: string,
  attachmentId: string,
  filenameHint: string,
  caller: VerifiedCaller
) {
  const safeMsgId = sanitizeHeaderValue(messageId);
  const safeAttId = sanitizeHeaderValue(attachmentId);
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(safeMsgId) || !/^[A-Za-z0-9_-]{3,512}$/.test(safeAttId)) {
    return { ok: false, status: 400, message: 'Invalid attachment identifier.' };
  }
  const auth = authorizeGmailCall(caller, 'read', `download attachment ${safeMsgId}`);
  if (!auth.ok) return auth;

  const attRes = await gmailApiFetch<{ data?: string; size?: number }>(
    `/messages/${encodeURIComponent(safeMsgId)}/attachments/${encodeURIComponent(safeAttId)}`
  );
  if (!attRes.ok || !attRes.data.data) {
    return {
      ok: false,
      status: attRes.ok ? 404 : attRes.status,
      message: attRes.ok ? 'Attachment data not found.' : attRes.message,
    };
  }

  const padded = attRes.data.data.replace(/-/g, '+').replace(/_/g, '/');
  const buffer = Buffer.from(padded, 'base64');
  const filename = sanitizeAttachmentFilename(filenameHint || 'attachment');

  appendAudit(auth.store, {
    eventType: 'attachment_download',
    messageId: safeMsgId,
    success: true,
    summary: `Downloaded attachment "${filename}" (${buffer.byteLength} bytes).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);

  return { ok: true, buffer, filename };
}

export async function sendGmailMessage(
  payload: {
    mode?: 'compose' | 'reply' | 'forward';
    to?: string;
    cc?: string;
    subject?: string;
    bodyText?: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
    attachments?: GmailAttachmentUpload[];
  },
  caller: VerifiedCaller
) {
  const mode = payload.mode === 'reply' || payload.mode === 'forward' ? payload.mode : 'compose';
  const requiredFn: GmailFunctionKey = mode === 'compose' ? 'compose' : 'reply';
  const auth = authorizeGmailCall(caller, requiredFn, `${mode} email`);
  if (!auth.ok) return auth;

  const to = String(payload.to ?? '').trim();
  const cc = String(payload.cc ?? '').trim();
  const subject = sanitizeHeaderValue(payload.subject);
  const bodyText = String(payload.bodyText ?? '').trim();

  if (!isValidEmailAddressList(to)) {
    return { ok: false, status: 400, message: 'Enter at least one valid recipient email address.' };
  }
  if (cc && !isValidEmailAddressList(cc)) {
    return { ok: false, status: 400, message: 'One or more CC email addresses are invalid.' };
  }
  if (!subject) {
    return { ok: false, status: 400, message: 'Email subject is required.' };
  }
  if (!bodyText) {
    return { ok: false, status: 400, message: 'Email message body cannot be empty.' };
  }

  const attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const attCheck = validateGmailAttachments(attachments);
  if (!attCheck.ok) {
    return { ok: false, status: 400, message: attCheck.error };
  }

  const raw = buildMimeMessage({
    from: CENTRAL_COMPANY_GOOGLE_EMAIL,
    to,
    cc: cc || undefined,
    subject,
    bodyText: `${bodyText}\n\n— Sent via DUSAD TASKPAD by ${caller.actorName}`,
    inReplyTo: payload.inReplyTo,
    references: payload.references,
    attachments,
  });

  const sendRes = await gmailApiFetch<{ id?: string; threadId?: string }>('/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(mode === 'reply' && payload.threadId ? { threadId: sanitizeHeaderValue(payload.threadId) } : {}),
    }),
  });

  if (!sendRes.ok) {
    recordSyncFailure(auth.store, caller, sendRes.message);
    return { ok: false, status: sendRes.status, code: sendRes.code, message: sendRes.message };
  }

  const eventType =
    mode === 'reply' ? 'reply_sent' : mode === 'forward' ? 'forward_sent' : 'compose_sent';
  appendAudit(auth.store, {
    eventType,
    messageId: sendRes.data.id,
    success: true,
    summary: `${mode.toUpperCase()} email sent to ${sanitizeHeaderValue(to)} (${attachments.length} attachment(s)).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);

  return { ok: true, id: sendRes.data.id, threadId: sendRes.data.threadId };
}

export async function modifyGmailMessage(
  messageId: string,
  action: 'mark_read' | 'mark_unread' | 'archive' | 'trash',
  caller: VerifiedCaller
) {
  const safeId = sanitizeHeaderValue(messageId);
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(safeId)) {
    return { ok: false, status: 400, message: 'Invalid message identifier.' };
  }
  const requiredFn: GmailFunctionKey =
    action === 'archive' || action === 'trash' ? 'archiveTrash' : 'read';
  const auth = authorizeGmailCall(caller, requiredFn, `${action} on ${safeId}`);
  if (!auth.ok) return auth;

  let res;
  if (action === 'trash') {
    res = await gmailApiFetch<RawGmailMessage>(`/messages/${encodeURIComponent(safeId)}/trash`, {
      method: 'POST',
    });
  } else {
    const body =
      action === 'mark_read'
        ? { removeLabelIds: ['UNREAD'] }
        : action === 'mark_unread'
          ? { addLabelIds: ['UNREAD'] }
          : { removeLabelIds: ['INBOX'] };
    res = await gmailApiFetch<RawGmailMessage>(`/messages/${encodeURIComponent(safeId)}/modify`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  if (!res.ok) {
    recordSyncFailure(auth.store, caller, res.message);
    return { ok: false, status: res.status, code: res.code, message: res.message };
  }

  const eventMap = {
    mark_read: 'mark_read',
    mark_unread: 'mark_unread',
    archive: 'archived',
    trash: 'trashed',
  } as const;
  appendAudit(auth.store, {
    eventType: eventMap[action],
    messageId: safeId,
    success: true,
    summary: `Applied "${action}" on company email ${safeId}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true };
}

export function recordEmailToTaskAudit(
  messageId: string,
  subject: string,
  caller: VerifiedCaller
) {
  const auth = authorizeGmailCall(caller, 'emailToTask', `email-to-task ${messageId}`);
  if (!auth.ok) return auth;
  appendAudit(auth.store, {
    eventType: 'email_to_task',
    messageId: sanitizeHeaderValue(messageId),
    success: true,
    summary: `Converted company email into task draft: "${sanitizeHeaderValue(subject).slice(0, 120)}".`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true };
}

export async function getGmailNotificationDigest(caller: VerifiedCaller) {
  const auth = authorizeGmailCall(caller, 'read', 'check notifications');
  if (!auth.ok) {
    return { ok: true, authorized: false, unreadCount: 0, recent: [] };
  }
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: true,
      authorized: true,
      backendReady: false,
      unreadCount: 0,
      recent: [],
    };
  }
  const res = await listGmailMessages({ folder: 'unread', maxResults: 5 }, caller);
  if (!res.ok || !('messages' in res)) {
    return {
      ok: true,
      authorized: true,
      backendReady: true,
      unreadCount: 0,
      recent: [],
      error: 'message' in res ? res.message : undefined,
    };
  }
  return {
    ok: true,
    authorized: true,
    backendReady: true,
    unreadCount: res.resultSizeEstimate,
    recent: (res.messages ?? []).map((m) => ({
      id: m.id,
      subject: m.subject,
      from: m.from,
      date: m.date,
    })),
  };
}
