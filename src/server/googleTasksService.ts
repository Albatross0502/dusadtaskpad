/**
 * DUSAD TASKPAD — Phase 41 Server-Side Google Tasks API v1 Service
 *
 * Security invariants:
 *  - Single central company Google account (hardikgautam.2002@gmail.com).
 *  - OAuth tokens read strictly from server env vars; short-lived access tokens
 *    cached strictly in RAM (never written to disk, logs, or API responses).
 *  - Never fakes live Google Tasks data when backend env vars are missing.
 *  - Strict server-side RBAC + department checks + authorized list allowlist.
 *  - Personal Google Task lists stay private unless explicitly authorized by Super Admin.
 *  - Idempotent publishing prevents duplicate Google Tasks during retries or repeated clicks.
 *  - Remote Google Task deletion marks the link `unlinked_remote_deleted` and NEVER
 *    deletes official TASKPAD task records or approval history.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TaskRecord, UserRole } from '../types/domain';
import { CENTRAL_COMPANY_GOOGLE_EMAIL, redactSensitiveFields } from '../utils/googleArchitecture';
import {
  buildIdempotentPublishPayload,
  canPublishTaskToGoogle,
  canUseGoogleTasksFunction,
  classifyGoogleTasksApiError,
  computeSafeCompletionAction,
  createDefaultGoogleTasksPolicy,
  extractTaskpadIdFromNotes,
  filterGoogleTasks,
  findExistingTaskLink,
  getEffectiveGoogleTasksPermissions,
  isListAuthorizedForCaller,
  isValidGoogleTaskId,
  normalizeDueDateInput,
  sanitizeTaskNotes,
  sanitizeTaskTitle,
  toGoogleTaskDueRfc3339,
  validateGoogleTaskInput,
  type GoogleTaskInput,
  type GoogleTaskItem,
  type GoogleTaskLinkRecord,
  type GoogleTaskListSummary,
  type GoogleTasksFunctionKey,
  type GoogleTasksPolicyConfig,
  type GoogleTasksStatusFilter,
} from '../utils/googleTasksIntegration';
import type { VerifiedCaller } from './accountStore';
import { getBackendGoogleEnvStatus } from './googleIntegrationStore';

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_TASKS_AUDIT_LOGS = 500;
const MAX_TASK_LINKS = 2000;

export interface GoogleTasksAuditLogEntry {
  id: string;
  eventType:
    | 'lists_viewed'
    | 'tasks_listed'
    | 'task_created'
    | 'task_updated'
    | 'task_completed'
    | 'task_published'
    | 'task_duplicate_prevented'
    | 'sync_retry'
    | 'remote_task_deleted'
    | 'policy_updated'
    | 'access_denied'
    | 'api_error';
  googleTaskId?: string;
  taskpadTaskId?: string;
  listId?: string;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  departmentId?: string;
  createdAt: string;
}

interface PendingPublishSnapshot {
  title: string;
  notes: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

interface GoogleTasksStoreData {
  version: number;
  policy: GoogleTasksPolicyConfig;
  links: GoogleTaskLinkRecord[];
  pendingPayloads: Record<string, PendingPublishSnapshot>;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  auditLogs: GoogleTasksAuditLogEntry[];
}

interface GoogleApiTaskList {
  id?: string;
  title?: string;
  updated?: string;
}

interface GoogleApiTask {
  id?: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: string;
  completed?: string;
  updated?: string;
  deleted?: boolean;
}

// RAM-only short-lived access token cache (never written to disk or exposed to clients).
let cachedTasksToken: { token: string; expiresAtMs: number } | null = null;

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'google-tasks-policy.json');
}

function createDefaultStore(): GoogleTasksStoreData {
  return {
    version: 1,
    policy: createDefaultGoogleTasksPolicy(),
    links: [],
    pendingPayloads: {},
    syncStatus: { lastSyncAt: null, lastFailureAt: null, lastError: null },
    auditLogs: [],
  };
}

function ensureStoreLoaded(): GoogleTasksStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return createDefaultStore();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GoogleTasksStoreData>;
    const defaults = createDefaultStore();
    return {
      version: 1,
      policy: {
        ...defaults.policy,
        ...(parsed.policy ?? {}),
        allowedRoles: Array.isArray(parsed.policy?.allowedRoles)
          ? Array.from(new Set<UserRole>(['super_admin', ...parsed.policy.allowedRoles]))
          : defaults.policy.allowedRoles,
        allowedDepartmentIds: Array.isArray(parsed.policy?.allowedDepartmentIds)
          ? parsed.policy.allowedDepartmentIds
          : [],
        authorizedListIds: Array.isArray(parsed.policy?.authorizedListIds)
          ? parsed.policy.authorizedListIds.filter((id) => isValidGoogleTaskId(id))
          : [],
        allowPersonalListAccess: Boolean(parsed.policy?.allowPersonalListAccess === true),
      },
      links: Array.isArray(parsed.links) ? parsed.links : [],
      pendingPayloads:
        parsed.pendingPayloads && typeof parsed.pendingPayloads === 'object'
          ? parsed.pendingPayloads
          : {},
      syncStatus: { ...defaults.syncStatus, ...(parsed.syncStatus ?? {}) },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(data: GoogleTasksStoreData): void {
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
  store: GoogleTasksStoreData,
  entry: Omit<GoogleTasksAuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GTAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_TASKS_AUDIT_LOGS) {
    store.auditLogs.length = MAX_TASKS_AUDIT_LOGS;
  }
}

function upsertLink(store: GoogleTasksStoreData, next: GoogleTaskLinkRecord): void {
  const idx = store.links.findIndex((l) => l.taskpadTaskId === next.taskpadTaskId);
  if (idx >= 0) {
    store.links[idx] = next;
  } else {
    store.links.unshift(next);
  }
  if (store.links.length > MAX_TASK_LINKS) {
    store.links.length = MAX_TASK_LINKS;
  }
}

function authorizeTasksCall(
  caller: VerifiedCaller,
  fn: GoogleTasksFunctionKey,
  attemptedAction: string
): { ok: true; store: GoogleTasksStoreData } | { ok: false; status: number; message: string } {
  const store = ensureStoreLoaded();
  const allowed = canUseGoogleTasksFunction({
    role: caller.role,
    departmentId: caller.departmentId,
    policy: store.policy,
    fn,
  });
  if (!allowed) {
    appendAudit(store, {
      eventType: 'access_denied',
      success: false,
      summary: `Blocked unauthorized ${attemptedAction} by ${caller.role} (dept=${caller.departmentId ?? 'none'}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      message: 'Your role or department does not have permission for this Google Tasks action.',
    };
  }
  return { ok: true, store };
}

async function getTasksAccessToken(): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Google Tasks OAuth credentials are not configured on the server yet (${env.missingEnvKeys.join(', ')}).`,
    };
  }
  if (cachedTasksToken && Date.now() < cachedTasksToken.expiresAtMs) {
    return { ok: true, accessToken: cachedTasksToken.token };
  }
  try {
    const body = new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '',
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? '',
      refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ?? '',
      grant_type: 'refresh_token',
    });
    const res = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!res.ok || !data.access_token) {
      cachedTasksToken = null;
      return {
        ok: false,
        status: 401,
        code: 'auth_failed',
        message: 'Could not refresh central Google Tasks token. Super Admin should reconnect.',
      };
    }
    const expiresInSec = Number(data.expires_in) || 3500;
    cachedTasksToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    };
    return { ok: true, accessToken: data.access_token };
  } catch {
    return { ok: false, status: 502, code: 'service_error', message: 'Unable to reach Google OAuth.' };
  }
}

async function tasksApiFetch<T>(
  endpointPath: string,
  init?: RequestInit
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; retryable: boolean }
> {
  const tokenRes = await getTasksAccessToken();
  if (!tokenRes.ok) return { ...tokenRes, retryable: tokenRes.code === 'service_error' };
  try {
    const res = await fetch(`${TASKS_API_BASE}${endpointPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (res.status === 204) {
      return { ok: true, data: {} as T };
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const classified = classifyGoogleTasksApiError(res.status, errText);
      if (res.status === 401) cachedTasksToken = null;
      const mappedStatus =
        res.status === 404
          ? 404
          : res.status === 409
            ? 409
            : res.status === 401
              ? 401
              : res.status === 429
                ? 429
                : res.status === 403
                  ? 403
                  : res.status === 503
                    ? 503
                    : 502;
      return {
        ok: false,
        status: mappedStatus,
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      };
    }
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'network_error',
      message: 'Network error communicating with Google Tasks API. Safe retry available.',
      retryable: true,
    };
  }
}

function mapApiTask(raw: GoogleApiTask, listId: string): GoogleTaskItem | null {
  if (!raw.id || !isValidGoogleTaskId(raw.id)) return null;
  const notes = typeof raw.notes === 'string' ? raw.notes : '';
  return {
    id: raw.id,
    listId,
    title: raw.title || 'Untitled Google Task',
    notes,
    due: normalizeDueDateInput(raw.due),
    status: raw.status === 'completed' ? 'completed' : 'needsAction',
    completedAt: raw.completed ?? null,
    updated: raw.updated,
    deleted: Boolean(raw.deleted),
    linkedTaskpadId: extractTaskpadIdFromNotes(notes),
  };
}

export function getGoogleTasksStatus(caller: VerifiedCaller) {
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const isAdminViewer = caller.role === 'super_admin' || caller.role === 'director';
  const failedSyncCount = store.links.filter(
    (l) => l.syncStatus === 'failed' || l.syncStatus === 'pending_retry'
  ).length;

  return {
    ok: true as const,
    accountEmail: isAdminViewer ? CENTRAL_COMPANY_GOOGLE_EMAIL : undefined,
    backendReady: env.oauthClientConfigured && env.refreshTokenConfigured,
    missingEnvKeys: isAdminViewer ? env.missingEnvKeys : [],
    enabled: store.policy.enabled,
    permissions: getEffectiveGoogleTasksPermissions({
      role: caller.role,
      departmentId: caller.departmentId,
      policy: store.policy,
    }),
    syncStatus: {
      lastSyncAt: store.syncStatus.lastSyncAt,
      lastFailureAt: isAdminViewer ? store.syncStatus.lastFailureAt : null,
      lastError: isAdminViewer ? store.syncStatus.lastError : null,
      failedSyncCount: isAdminViewer ? failedSyncCount : 0,
    },
    authorizedListIds: store.policy.authorizedListIds,
    defaultPublishListId: store.policy.defaultPublishListId,
    policy: caller.role === 'super_admin' ? store.policy : undefined,
  };
}

export function updateGoogleTasksPolicy(
  caller: VerifiedCaller,
  patch: Partial<GoogleTasksPolicyConfig>
) {
  if (caller.role !== 'super_admin') {
    return { ok: false as const, status: 403, message: 'Only Super Admin can change Google Tasks access policy.' };
  }
  const store = ensureStoreLoaded();
  const nextRoles = Array.isArray(patch.allowedRoles)
    ? Array.from(new Set<UserRole>(['super_admin', ...patch.allowedRoles]))
    : store.policy.allowedRoles;
  const nextDepts = Array.isArray(patch.allowedDepartmentIds)
    ? Array.from(new Set(patch.allowedDepartmentIds.map((d) => String(d).trim()).filter(Boolean)))
    : store.policy.allowedDepartmentIds;
  const nextLists = Array.isArray(patch.authorizedListIds)
    ? Array.from(new Set(patch.authorizedListIds.map((id) => String(id).trim()).filter(isValidGoogleTaskId)))
    : store.policy.authorizedListIds;
  const rawDefaultList =
    typeof patch.defaultPublishListId === 'string' ? patch.defaultPublishListId.trim() : store.policy.defaultPublishListId;
  const nextDefaultList = isValidGoogleTaskId(rawDefaultList) ? rawDefaultList : '';

  store.policy = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : store.policy.enabled,
    allowedRoles: nextRoles,
    allowedDepartmentIds: nextDepts,
    authorizedListIds: nextLists,
    defaultPublishListId: nextDefaultList,
    managerCanPublish:
      typeof patch.managerCanPublish === 'boolean' ? patch.managerCanPublish : store.policy.managerCanPublish,
    employeeCanView:
      typeof patch.employeeCanView === 'boolean' ? patch.employeeCanView : store.policy.employeeCanView,
    employeeCanComplete:
      typeof patch.employeeCanComplete === 'boolean' ? patch.employeeCanComplete : store.policy.employeeCanComplete,
    allowPersonalListAccess:
      typeof patch.allowPersonalListAccess === 'boolean'
        ? patch.allowPersonalListAccess
        : store.policy.allowPersonalListAccess,
  };

  appendAudit(store, {
    eventType: 'policy_updated',
    success: true,
    summary: `Updated Google Tasks policy (enabled=${store.policy.enabled}, authorizedLists=${store.policy.authorizedListIds.length}, personalAccess=${store.policy.allowPersonalListAccess}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(store);
  return { ok: true as const, policy: store.policy };
}

export function getGoogleTasksAuditLogs(caller: VerifiedCaller) {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false as const, status: 403, message: 'Audit logs are restricted to Super Admin and Director.' };
  }
  const store = ensureStoreLoaded();
  return { ok: true as const, logs: store.auditLogs };
}

export function getGoogleTaskLinks(caller: VerifiedCaller) {
  const auth = authorizeTasksCall(caller, 'view', 'view task links');
  if (!auth.ok) return auth;
  const isAdminViewer = caller.role === 'super_admin' || caller.role === 'director';
  const links = auth.store.links.map((link) => ({
    ...link,
    lastError: isAdminViewer ? link.lastError ?? null : null,
  }));
  return { ok: true as const, links };
}

export async function listGoogleTaskLists(caller: VerifiedCaller) {
  const auth = authorizeTasksCall(caller, 'view', 'list Google Task lists');
  if (!auth.ok) return auth;

  const res = await tasksApiFetch<{ items?: GoogleApiTaskList[] }>('/users/@me/lists?maxResults=100');
  if (!res.ok) {
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = res.message;
    appendAudit(auth.store, {
      eventType: 'api_error',
      success: false,
      summary: `Failed to list Google Task lists: ${res.message}`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return res;
  }

  const rawLists = Array.isArray(res.data.items) ? res.data.items : [];
  const lists: GoogleTaskListSummary[] = [];
  rawLists.forEach((raw, idx) => {
    if (!raw.id || !isValidGoogleTaskId(raw.id)) return;
    const isDefaultPersonal = idx === 0 && (raw.title ?? '').toLowerCase() === 'my tasks';
    const allowed = isListAuthorizedForCaller({
      listId: raw.id,
      isDefaultPersonal,
      role: caller.role,
      policy: auth.store.policy,
    });
    if (!allowed) return;
    lists.push({
      id: raw.id,
      title: raw.title || 'Untitled List',
      updated: raw.updated,
      isDefaultPersonal,
      authorized: auth.store.policy.authorizedListIds.includes(raw.id),
    });
  });

  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: 'lists_viewed',
    success: true,
    summary: `Listed ${lists.length} authorized Google Task list(s).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, lists };
}

export async function listGoogleTasks(
  caller: VerifiedCaller,
  options: { listId: string; query?: string; statusFilter?: GoogleTasksStatusFilter }
) {
  const auth = authorizeTasksCall(caller, 'view', 'list Google Tasks');
  if (!auth.ok) return auth;

  const listId = options.listId.trim();
  if (!isListAuthorizedForCaller({ listId, role: caller.role, policy: auth.store.policy })) {
    appendAudit(auth.store, {
      eventType: 'access_denied',
      listId,
      success: false,
      summary: `Blocked access to unauthorized Google Task list (${listId}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return {
      ok: false as const,
      status: 403,
      message: 'This Google Task list is private or not authorized for your role.',
    };
  }

  const showCompleted = options.statusFilter !== 'pending';
  const qs = new URLSearchParams({
    maxResults: '100',
    showCompleted: showCompleted ? 'true' : 'false',
    showHidden: 'true',
    showDeleted: 'true',
  });
  const res = await tasksApiFetch<{ items?: GoogleApiTask[] }>(
    `/lists/${encodeURIComponent(listId)}/tasks?${qs.toString()}`
  );
  if (!res.ok) {
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = res.message;
    appendAudit(auth.store, {
      eventType: 'api_error',
      listId,
      success: false,
      summary: `Failed to fetch tasks for list ${listId}: ${res.message}`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return res;
  }

  const rawItems = Array.isArray(res.data.items) ? res.data.items : [];
  const mapped: GoogleTaskItem[] = [];
  for (const raw of rawItems) {
    const item = mapApiTask(raw, listId);
    if (!item) continue;

    // Safe reconciliation: if a linked Google Task was deleted or completed remotely,
    // update ONLY the link metadata; NEVER delete or mutate official TASKPAD records.
    if (item.linkedTaskpadId) {
      const existing = auth.store.links.find((l) => l.taskpadTaskId === item.linkedTaskpadId);
      if (existing) {
        const action = computeSafeCompletionAction({
          existingLink: existing,
          remoteDeleted: item.deleted,
          remoteStatus: item.status,
        });
        if (
          existing.syncStatus !== action.nextSyncStatus ||
          Boolean(existing.remoteCompleted) !== action.remoteCompleted
        ) {
          upsertLink(auth.store, {
            ...existing,
            syncStatus: action.nextSyncStatus,
            remoteCompleted: action.remoteCompleted,
            lastSyncedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          if (item.deleted) {
            appendAudit(auth.store, {
              eventType: 'remote_task_deleted',
              googleTaskId: item.id,
              taskpadTaskId: existing.taskpadTaskId,
              listId,
              success: true,
              summary: action.note,
              actorId: caller.actorId,
              actorName: caller.actorName,
              actorRole: caller.role,
              departmentId: caller.departmentId,
            });
          }
        }
      }
    }
    mapped.push(item);
  }

  const filtered = filterGoogleTasks(mapped, {
    query: options.query,
    statusFilter: options.statusFilter ?? 'all',
  });

  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: 'tasks_listed',
    listId,
    success: true,
    summary: `Listed ${filtered.length} Google Task(s) from authorized list.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, tasks: filtered };
}

export async function createGoogleTask(
  caller: VerifiedCaller,
  input: Partial<GoogleTaskInput>
) {
  const auth = authorizeTasksCall(caller, 'create', 'create Google Task');
  if (!auth.ok) return auth;

  const validated = validateGoogleTaskInput(input);
  if (!validated.ok) {
    return { ok: false as const, status: 400, message: validated.message };
  }
  const { listId, title, notes, dueDate, status } = validated.value;
  if (!isListAuthorizedForCaller({ listId, role: caller.role, policy: auth.store.policy })) {
    return { ok: false as const, status: 403, message: 'Target Google Task list is not authorized.' };
  }

  const payload: Record<string, unknown> = {
    title,
    notes: notes || '',
    status: status ?? 'needsAction',
  };
  const dueRfc = toGoogleTaskDueRfc3339(dueDate);
  if (dueRfc) payload.due = dueRfc;

  const res = await tasksApiFetch<GoogleApiTask>(`/lists/${encodeURIComponent(listId)}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = res.message;
    appendAudit(auth.store, {
      eventType: 'api_error',
      listId,
      success: false,
      summary: `Failed to create Google Task "${title}": ${res.message}`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return res;
  }

  const created = mapApiTask(res.data, listId);
  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: 'task_created',
    googleTaskId: created?.id,
    listId,
    success: true,
    summary: `Created Google Task "${title}".`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, task: created };
}

export async function updateGoogleTask(
  caller: VerifiedCaller,
  taskId: string,
  patch: {
    listId?: string;
    title?: string;
    notes?: string;
    dueDate?: string | null;
    status?: 'needsAction' | 'completed';
  }
) {
  const cleanTaskId = taskId.trim();
  if (!isValidGoogleTaskId(cleanTaskId)) {
    return { ok: false as const, status: 400, message: 'Invalid Google Task ID.' };
  }
  const hasFieldEdits =
    patch.title !== undefined || patch.notes !== undefined || patch.dueDate !== undefined;
  const requiredFn: GoogleTasksFunctionKey = hasFieldEdits ? 'edit' : 'complete';
  const auth = authorizeTasksCall(caller, requiredFn, 'update Google Task');
  if (!auth.ok) return auth;

  const listId = String(patch.listId ?? '').trim();
  if (!isListAuthorizedForCaller({ listId, role: caller.role, policy: auth.store.policy })) {
    return { ok: false as const, status: 403, message: 'Google Task list is not authorized.' };
  }

  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const cleanTitle = sanitizeTaskTitle(patch.title);
    if (!cleanTitle) return { ok: false as const, status: 400, message: 'Task title cannot be empty.' };
    body.title = cleanTitle;
  }
  if (patch.notes !== undefined) {
    body.notes = sanitizeTaskNotes(patch.notes);
  }
  if (patch.dueDate !== undefined) {
    if (!patch.dueDate) {
      body.due = null;
    } else {
      const rfc = toGoogleTaskDueRfc3339(patch.dueDate);
      if (!rfc) return { ok: false as const, status: 400, message: 'Due date must be YYYY-MM-DD.' };
      body.due = rfc;
    }
  }
  if (patch.status === 'completed' || patch.status === 'needsAction') {
    body.status = patch.status;
    if (patch.status === 'needsAction') body.completed = null;
  }

  const res = await tasksApiFetch<GoogleApiTask>(
    `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(cleanTaskId)}`,
    { method: 'PATCH', body: JSON.stringify(body) }
  );

  if (!res.ok) {
    // Requirement 15: If remote task was deleted (404), unlink safely without deleting TASKPAD record.
    if (res.status === 404) {
      const linked = auth.store.links.find((l) => l.googleTaskId === cleanTaskId);
      if (linked) {
        upsertLink(auth.store, {
          ...linked,
          syncStatus: 'unlinked_remote_deleted',
          lastError: 'Google Task was removed remotely. Official TASKPAD record preserved.',
          updatedAt: new Date().toISOString(),
        });
        appendAudit(auth.store, {
          eventType: 'remote_task_deleted',
          googleTaskId: cleanTaskId,
          taskpadTaskId: linked.taskpadTaskId,
          listId,
          success: true,
          summary: 'Remote Google Task not found; unlinked safely without modifying TASKPAD record.',
          actorId: caller.actorId,
          actorName: caller.actorName,
          actorRole: caller.role,
          departmentId: caller.departmentId,
        });
        saveStore(auth.store);
      }
    } else {
      auth.store.syncStatus.lastFailureAt = new Date().toISOString();
      auth.store.syncStatus.lastError = res.message;
      appendAudit(auth.store, {
        eventType: 'api_error',
        googleTaskId: cleanTaskId,
        listId,
        success: false,
        summary: `Failed to update Google Task: ${res.message}`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(auth.store);
    }
    return res;
  }

  const updated = mapApiTask(res.data, listId);
  if (updated?.linkedTaskpadId) {
    const existing = auth.store.links.find((l) => l.taskpadTaskId === updated.linkedTaskpadId);
    if (existing) {
      upsertLink(auth.store, {
        ...existing,
        syncStatus: 'synced',
        remoteCompleted: updated.status === 'completed',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: hasFieldEdits ? 'task_updated' : 'task_completed',
    googleTaskId: cleanTaskId,
    taskpadTaskId: updated?.linkedTaskpadId ?? undefined,
    listId,
    success: true,
    summary: hasFieldEdits
      ? `Updated Google Task "${updated?.title ?? cleanTaskId}".`
      : `Marked Google Task as ${updated?.status === 'completed' ? 'completed' : 'pending'}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, task: updated };
}

export async function publishApprovedTaskToGoogle(
  caller: VerifiedCaller,
  input: { listId?: string; task: Partial<TaskRecord> }
) {
  const auth = authorizeTasksCall(caller, 'publish', 'publish approved TASKPAD task');
  if (!auth.ok) return auth;

  const taskId = String(input.task?.id ?? '').trim();
  const elig = canPublishTaskToGoogle({
    id: taskId,
    verifiedApproved: Boolean(input.task?.verifiedApproved),
    status: (input.task?.status ?? 'Assigned') as TaskRecord['status'],
    closedIncomplete: Boolean(input.task?.closedIncomplete),
  });
  if (!elig.ok) {
    return { ok: false as const, status: 400, message: elig.reason };
  }

  const listId = String(input.listId ?? auth.store.policy.defaultPublishListId ?? '').trim();
  if (!isListAuthorizedForCaller({ listId, role: caller.role, policy: auth.store.policy })) {
    return { ok: false as const, status: 403, message: 'Target Google Task list is not authorized.' };
  }

  // Requirement 13: Prevent duplicate task creation via link registry.
  const existing = findExistingTaskLink(auth.store.links, taskId);
  if (existing && existing.googleTaskId && existing.syncStatus === 'synced') {
    appendAudit(auth.store, {
      eventType: 'task_duplicate_prevented',
      taskpadTaskId: taskId,
      googleTaskId: existing.googleTaskId,
      listId: existing.googleTaskListId,
      success: true,
      summary: `Prevented duplicate Google Task creation for ${taskId} (already linked to ${existing.googleTaskId}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return { ok: true as const, alreadyLinked: true, link: existing };
  }

  const payload = buildIdempotentPublishPayload({
    id: taskId,
    title: String(input.task?.title ?? 'TASKPAD Task'),
    instructions: String(input.task?.instructions ?? ''),
    departmentId: String(input.task?.departmentId ?? ''),
    subDepartment: input.task?.subDepartment,
    dueDate: String(input.task?.dueDate ?? ''),
    dueTime: String(input.task?.dueTime ?? ''),
    status: (input.task?.status ?? 'Completed') as TaskRecord['status'],
    priority: (input.task?.priority ?? 'Medium') as TaskRecord['priority'],
    creatorId: String(input.task?.creatorId ?? ''),
    assigneeId: String(input.task?.assigneeId ?? ''),
    verifiedApproved: true,
  });

  // Check remote list first for an existing [TASKPAD:<id>] marker to prevent cross-session duplicates.
  const checkRes = await tasksApiFetch<{ items?: GoogleApiTask[] }>(
    `/lists/${encodeURIComponent(listId)}/tasks?maxResults=100&showCompleted=true&showHidden=true`
  );
  if (checkRes.ok && Array.isArray(checkRes.data.items)) {
    const foundRemote = checkRes.data.items.find(
      (item) => !item.deleted && extractTaskpadIdFromNotes(item.notes) === taskId
    );
    if (foundRemote?.id) {
      const reconciled: GoogleTaskLinkRecord = {
        taskpadTaskId: taskId,
        taskpadTitle: sanitizeTaskTitle(input.task?.title ?? taskId),
        googleTaskListId: listId,
        googleTaskId: foundRemote.id,
        syncStatus: 'synced',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
        retryCount: existing?.retryCount ?? 0,
        remoteCompleted: foundRemote.status === 'completed',
        updatedAt: new Date().toISOString(),
      };
      upsertLink(auth.store, reconciled);
      delete auth.store.pendingPayloads[taskId];
      appendAudit(auth.store, {
        eventType: 'task_duplicate_prevented',
        taskpadTaskId: taskId,
        googleTaskId: foundRemote.id,
        listId,
        success: true,
        summary: `Reconciled existing Google Task ${foundRemote.id} for ${taskId} instead of creating a duplicate.`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(auth.store);
      return { ok: true as const, alreadyLinked: true, link: reconciled };
    }
  }

  const createRes = await tasksApiFetch<GoogleApiTask>(`/lists/${encodeURIComponent(listId)}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!createRes.ok) {
    const failedLink: GoogleTaskLinkRecord = {
      taskpadTaskId: taskId,
      taskpadTitle: sanitizeTaskTitle(input.task?.title ?? taskId),
      googleTaskListId: listId,
      googleTaskId: existing?.googleTaskId ?? null,
      syncStatus: createRes.retryable ? 'pending_retry' : 'failed',
      lastSyncedAt: existing?.lastSyncedAt ?? new Date().toISOString(),
      lastError: createRes.message,
      retryCount: (existing?.retryCount ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    upsertLink(auth.store, failedLink);
    auth.store.pendingPayloads[taskId] = payload;
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = createRes.message;
    appendAudit(auth.store, {
      eventType: 'api_error',
      taskpadTaskId: taskId,
      listId,
      success: false,
      summary: `Publish failed for ${taskId} (queued for safe retry): ${createRes.message}`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return { ...createRes, link: failedLink };
  }

  const link: GoogleTaskLinkRecord = {
    taskpadTaskId: taskId,
    taskpadTitle: sanitizeTaskTitle(input.task?.title ?? taskId),
    googleTaskListId: listId,
    googleTaskId: createRes.data.id ?? null,
    syncStatus: 'synced',
    lastSyncedAt: new Date().toISOString(),
    lastError: null,
    retryCount: existing?.retryCount ?? 0,
    remoteCompleted: createRes.data.status === 'completed',
    updatedAt: new Date().toISOString(),
  };
  upsertLink(auth.store, link);
  delete auth.store.pendingPayloads[taskId];
  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: 'task_published',
    taskpadTaskId: taskId,
    googleTaskId: link.googleTaskId ?? undefined,
    listId,
    success: true,
    summary: `Published approved TASKPAD task ${taskId} to Google Tasks.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, alreadyLinked: false, link };
}

export async function retryGoogleTaskLinkSync(
  caller: VerifiedCaller,
  taskpadTaskId: string
) {
  const auth = authorizeTasksCall(caller, 'retry', 'retry Google Tasks sync');
  if (!auth.ok) return auth;

  const cleanId = taskpadTaskId.trim();
  const existing = auth.store.links.find((l) => l.taskpadTaskId === cleanId);
  if (!existing) {
    return { ok: false as const, status: 404, message: 'No Google Tasks sync link found for that TASKPAD task.' };
  }
  if (existing.syncStatus === 'synced' && existing.googleTaskId) {
    return { ok: true as const, alreadyLinked: true, link: existing };
  }
  const snapshot = auth.store.pendingPayloads[cleanId];
  if (!snapshot) {
    return {
      ok: false as const,
      status: 400,
      message: 'Original sync payload is unavailable; re-publish this approved task from the list.',
    };
  }

  const listId = existing.googleTaskListId;
  // Reconcile remotely first so a safe retry can never create a duplicate.
  const checkRes = await tasksApiFetch<{ items?: GoogleApiTask[] }>(
    `/lists/${encodeURIComponent(listId)}/tasks?maxResults=100&showCompleted=true&showHidden=true`
  );
  if (checkRes.ok && Array.isArray(checkRes.data.items)) {
    const found = checkRes.data.items.find(
      (item) => !item.deleted && extractTaskpadIdFromNotes(item.notes) === cleanId
    );
    if (found?.id) {
      const reconciled: GoogleTaskLinkRecord = {
        ...existing,
        googleTaskId: found.id,
        syncStatus: 'synced',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
        remoteCompleted: found.status === 'completed',
        updatedAt: new Date().toISOString(),
      };
      upsertLink(auth.store, reconciled);
      delete auth.store.pendingPayloads[cleanId];
      appendAudit(auth.store, {
        eventType: 'sync_retry',
        taskpadTaskId: cleanId,
        googleTaskId: found.id,
        listId,
        success: true,
        summary: `Safe retry reconciled existing Google Task ${found.id} for ${cleanId}.`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(auth.store);
      return { ok: true as const, alreadyLinked: true, link: reconciled };
    }
  }

  const createRes = await tasksApiFetch<GoogleApiTask>(`/lists/${encodeURIComponent(listId)}/tasks`, {
    method: 'POST',
    body: JSON.stringify(snapshot),
  });
  if (!createRes.ok) {
    const failed: GoogleTaskLinkRecord = {
      ...existing,
      syncStatus: createRes.retryable ? 'pending_retry' : 'failed',
      lastError: createRes.message,
      retryCount: existing.retryCount + 1,
      updatedAt: new Date().toISOString(),
    };
    upsertLink(auth.store, failed);
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = createRes.message;
    appendAudit(auth.store, {
      eventType: 'sync_retry',
      taskpadTaskId: cleanId,
      listId,
      success: false,
      summary: `Retry #${failed.retryCount} failed for ${cleanId}: ${createRes.message}`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return { ...createRes, link: failed };
  }

  const synced: GoogleTaskLinkRecord = {
    ...existing,
    googleTaskId: createRes.data.id ?? null,
    syncStatus: 'synced',
    lastSyncedAt: new Date().toISOString(),
    lastError: null,
    remoteCompleted: createRes.data.status === 'completed',
    updatedAt: new Date().toISOString(),
  };
  upsertLink(auth.store, synced);
  delete auth.store.pendingPayloads[cleanId];
  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  appendAudit(auth.store, {
    eventType: 'sync_retry',
    taskpadTaskId: cleanId,
    googleTaskId: synced.googleTaskId ?? undefined,
    listId,
    success: true,
    summary: `Safe retry succeeded for ${cleanId}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true as const, alreadyLinked: false, link: synced };
}
