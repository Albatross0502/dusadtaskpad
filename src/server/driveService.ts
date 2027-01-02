/**
 * DUSAD TASKPAD — Phase 39 Server-Side Google Drive API v3 Service
 *
 * Security invariants:
 *  - Uses the single central company Google account (hardikgautam.2002@gmail.com).
 *  - OAuth tokens read strictly from server env vars; short-lived access tokens
 *    cached strictly in RAM (never written to disk, logs, or API responses).
 *  - Never fakes live Google Drive files when backend credentials are absent.
 *  - Strict server-side RBAC, department restrictions, and sensitive folder rules
 *    on EVERY file/folder operation (list, upload, download, rename, move, share, trash, restore).
 *  - Soft-delete ONLY (sets trashed: true; never permanently deletes company files).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../types/domain';
import {
  DRIVE_FOLDER_MIME,
  MAX_DRIVE_UPLOAD_BYTES,
  canAccessDriveFolder,
  canUseDriveFunction,
  classifyDriveApiError,
  classifyDriveFileCategory,
  createDefaultDrivePolicy,
  getEffectiveDrivePermissions,
  isDriveItemVisibleToCaller,
  isValidDriveId,
  isValidShareEmail,
  sanitizeDriveFilename,
  sanitizeDriveSegment,
  sanitizeDriveWebUrl,
  validateDriveUploadFile,
  type DriveFolderRule,
  type DriveFunctionKey,
  type DriveItemRecord,
  type DrivePolicyConfig,
  type DriveShareRole,
} from '../utils/driveIntegration';
import { escapeDriveQueryLiteral } from '../lib/google/driveHelpers';
import { CENTRAL_COMPANY_GOOGLE_EMAIL, redactSensitiveFields } from '../utils/googleArchitecture';
import type { VerifiedCaller } from './accountStore';
import { getBackendGoogleEnvStatus } from './googleIntegrationStore';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_DRIVE_AUDIT_LOGS = 500;

export interface DriveAuditLogEntry {
  id: string;
  eventType:
    | 'files_listed'
    | 'folder_created'
    | 'file_uploaded'
    | 'file_downloaded'
    | 'file_renamed'
    | 'file_moved'
    | 'file_shared'
    | 'file_trashed'
    | 'file_restored'
    | 'policy_updated'
    | 'access_denied'
    | 'api_error';
  fileId?: string;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  departmentId?: string;
  createdAt: string;
}

interface DriveStoreData {
  version: number;
  policy: DrivePolicyConfig;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  auditLogs: DriveAuditLogEntry[];
}

// In-memory short-lived access token cache (never persisted or exposed).
let cachedDriveToken: { token: string; expiresAtMs: number } | null = null;

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'drive-policy.json');
}

function createDefaultStore(): DriveStoreData {
  return {
    version: 1,
    policy: createDefaultDrivePolicy(),
    syncStatus: { lastSyncAt: null, lastFailureAt: null, lastError: null },
    auditLogs: [],
  };
}

function ensureStoreLoaded(): DriveStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return createDefaultStore();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DriveStoreData>;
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
          ? parsed.policy.allowedDepartmentIds.filter((d): d is string => typeof d === 'string')
          : [],
        folderRules: Array.isArray(parsed.policy?.folderRules)
          ? parsed.policy.folderRules
          : [],
      },
      syncStatus: { ...defaults.syncStatus, ...(parsed.syncStatus ?? {}) },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(store: DriveStoreData): void {
  const filePath = getStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function appendAudit(
  store: DriveStoreData,
  entry: Omit<DriveAuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GDAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_DRIVE_AUDIT_LOGS) {
    store.auditLogs.length = MAX_DRIVE_AUDIT_LOGS;
  }
}

function authorizeDriveCall(
  caller: VerifiedCaller,
  fn: DriveFunctionKey,
  attemptedAction: string
): { ok: true; store: DriveStoreData } | { ok: false; status: number; message: string } {
  const store = ensureStoreLoaded();
  const allowed = canUseDriveFunction(store.policy, fn, {
    role: caller.role,
    departmentId: caller.departmentId,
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
      message: 'Your role or department does not have permission for this Google Drive action.',
    };
  }
  return { ok: true, store };
}

async function getDriveAccessToken(): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Google Drive OAuth credentials are not configured on the server yet (${env.missingEnvKeys.join(', ')}).`,
    };
  }
  if (cachedDriveToken && Date.now() < cachedDriveToken.expiresAtMs) {
    return { ok: true, accessToken: cachedDriveToken.token };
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
      cachedDriveToken = null;
      return {
        ok: false,
        status: 401,
        code: 'auth_expired',
        message: 'Google Drive authorization expired. Super Admin must reconnect the central company account.',
      };
    }
    const ttlMs = Math.max(60, (data.expires_in ?? 3000) - 120) * 1000;
    cachedDriveToken = { token: data.access_token, expiresAtMs: Date.now() + ttlMs };
    return { ok: true, accessToken: data.access_token };
  } catch {
    cachedDriveToken = null;
    return {
      ok: false,
      status: 502,
      code: 'token_exchange_failed',
      message: 'Unable to reach Google OAuth servers right now. Existing TASKPAD attachments remain safe.',
    };
  }
}

interface RawDriveFile {
  id: string;
  name?: string;
  mimeType?: string;
  size?: string;
  parents?: string[];
  modifiedTime?: string;
  webViewLink?: string;
  trashed?: boolean;
}

function mapRawDriveFile(raw: RawDriveFile, policy: DrivePolicyConfig): DriveItemRecord {
  const mimeType = raw.mimeType || 'application/octet-stream';
  const name = sanitizeDriveFilename(raw.name || 'Untitled');
  const parentId = raw.parents?.[0] ?? null;
  const folderRule = policy.folderRules.find((r) => r.folderId === raw.id || r.folderId === parentId);
  return {
    id: raw.id,
    name,
    mimeType,
    category: classifyDriveFileCategory(mimeType, name),
    sizeBytes: Number(raw.size ?? 0) || 0,
    parentId,
    folderLabel: folderRule?.folderName || 'Company Drive',
    departmentId: folderRule?.departmentId,
    modifiedTime: raw.modifiedTime || '',
    webViewLink: sanitizeDriveWebUrl(raw.webViewLink),
    trashed: Boolean(raw.trashed),
    source: 'google_drive',
    sensitive: Boolean(folderRule?.sensitive),
  };
}

async function fetchDriveFileMetadata(
  accessToken: string,
  fileId: string
): Promise<{ ok: true; file: RawDriveFile } | { ok: false; status: number; message: string }> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,parents,modifiedTime,webViewLink,trashed`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    const err = classifyDriveApiError(res.status);
    return { ok: false, status: res.status, message: err.message };
  }
  const file = (await res.json()) as RawDriveFile;
  return { ok: true, file };
}

export function getDriveStatusSnapshot(caller: VerifiedCaller) {
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const configured = env.oauthClientConfigured && env.refreshTokenConfigured;
  const isAdmin = caller.role === 'super_admin' || caller.role === 'director';
  const effectivePermissions = getEffectiveDrivePermissions(store.policy, {
    role: caller.role,
    departmentId: caller.departmentId,
  });

  return {
    ok: true,
    configured,
    accountEmail: isAdmin ? CENTRAL_COMPANY_GOOGLE_EMAIL : undefined,
    missingEnvKeys: isAdmin ? env.missingEnvKeys : [],
    maxUploadBytes: MAX_DRIVE_UPLOAD_BYTES,
    syncStatus: store.syncStatus,
    effectivePermissions,
    policy: isAdmin ? store.policy : undefined,
  };
}

export function updateDrivePolicy(
  input: Partial<DrivePolicyConfig>,
  caller: VerifiedCaller
) {
  if (caller.role !== 'super_admin') {
    return { ok: false as const, status: 403, message: 'Only Super Admin can update Drive access policies.' };
  }
  const store = ensureStoreLoaded();
  const allowedRoles = Array.isArray(input.allowedRoles)
    ? Array.from(new Set<UserRole>(['super_admin', ...input.allowedRoles]))
    : store.policy.allowedRoles;
  const allowedDepartmentIds = Array.isArray(input.allowedDepartmentIds)
    ? input.allowedDepartmentIds.map((d) => String(d).trim()).filter(Boolean)
    : store.policy.allowedDepartmentIds;
  const folderRules: DriveFolderRule[] = Array.isArray(input.folderRules)
    ? input.folderRules
        .filter((r) => r && typeof r.folderId === 'string' && isValidDriveId(r.folderId))
        .map((r) => ({
          folderId: r.folderId.trim(),
          folderName: sanitizeDriveSegment(r.folderName || 'Restricted Folder', 'Restricted Folder'),
          departmentId: r.departmentId ? String(r.departmentId).trim() : undefined,
          allowedRoles: Array.isArray(r.allowedRoles)
            ? Array.from(new Set<UserRole>(['super_admin', ...r.allowedRoles]))
            : ['super_admin', 'director'],
          sensitive: Boolean(r.sensitive),
        }))
    : store.policy.folderRules;

  store.policy = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : store.policy.enabled,
    allowedRoles,
    allowedDepartmentIds,
    managerCanManage:
      typeof input.managerCanManage === 'boolean'
        ? input.managerCanManage
        : store.policy.managerCanManage,
    employeeCanUpload:
      typeof input.employeeCanUpload === 'boolean'
        ? input.employeeCanUpload
        : store.policy.employeeCanUpload,
    folderRules,
  };

  appendAudit(store, {
    eventType: 'policy_updated',
    success: true,
    summary: `Updated Drive policy (enabled=${store.policy.enabled}, roles=${allowedRoles.length}, folderRules=${folderRules.length}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(store);
  return { ok: true as const, policy: store.policy };
}

export function listDriveAuditLogs(caller: VerifiedCaller) {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false as const, status: 403, message: 'Restricted to Super Admin / Director.' };
  }
  const store = ensureStoreLoaded();
  return { ok: true as const, logs: store.auditLogs.slice(0, 150) };
}

export async function listGoogleDriveFiles(
  params: { folderId?: string; query?: string; trashed?: boolean; pageSize?: number },
  caller: VerifiedCaller
) {
  const auth = authorizeDriveCall(caller, 'view', 'list Drive files');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (params.folderId && !isValidDriveId(params.folderId)) {
    return { ok: false as const, status: 400, message: 'Invalid folder ID.' };
  }
  if (
    params.folderId &&
    !canAccessDriveFolder(store.policy, params.folderId, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    appendAudit(store, {
      eventType: 'access_denied',
      fileId: params.folderId,
      success: false,
      summary: `Blocked access to restricted folder ${params.folderId}.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: false as const, status: 403, message: 'This folder is restricted for your role or department.' };
  }

  const showTrashed = Boolean(params.trashed);
  if (showTrashed && caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false as const, status: 403, message: 'Only authorized administrators can view Trash.' };
  }

  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  const qParts = [`trashed = ${showTrashed ? 'true' : 'false'}`];
  if (params.folderId && !showTrashed) {
    qParts.push(`'${escapeDriveQueryLiteral(params.folderId)}' in parents`);
  }
  if (params.query?.trim()) {
    qParts.push(`name contains '${escapeDriveQueryLiteral(params.query.trim().slice(0, 80))}'`);
  }

  const pageSize = Math.max(1, Math.min(100, Math.floor(params.pageSize ?? 50)));
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(qParts.join(' and '))}&orderBy=folder,modifiedTime%20desc&pageSize=${pageSize}&fields=files(id,name,mimeType,size,parents,modifiedTime,webViewLink,trashed)`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
    });
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      store.syncStatus.lastFailureAt = new Date().toISOString();
      store.syncStatus.lastError = classified.message;
      appendAudit(store, {
        eventType: 'api_error',
        success: false,
        summary: `Drive list failed (HTTP ${res.status}): ${classified.message}`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(store);
      return { ok: false as const, status: res.status, code: classified.code, message: classified.message };
    }

    const data = (await res.json()) as { files?: RawDriveFile[] };
    const visible = (data.files ?? [])
      .map((f) => mapRawDriveFile(f, store.policy))
      .filter((item) =>
        isDriveItemVisibleToCaller(store.policy, item, {
          role: caller.role,
          departmentId: caller.departmentId,
        })
      );

    store.syncStatus.lastSyncAt = new Date().toISOString();
    store.syncStatus.lastError = null;
    saveStore(store);
    return { ok: true as const, items: visible, syncedAt: store.syncStatus.lastSyncAt };
  } catch {
    const msg = 'Unable to reach Google Drive right now. Existing TASKPAD attachments remain safe.';
    store.syncStatus.lastFailureAt = new Date().toISOString();
    store.syncStatus.lastError = msg;
    saveStore(store);
    return { ok: false as const, status: 502, code: 'network_error', message: msg };
  }
}

export async function createGoogleDriveFolder(
  input: { name?: string; parentId?: string | null },
  caller: VerifiedCaller
) {
  const auth = authorizeDriveCall(caller, 'createFolder', 'create folder');
  if (!auth.ok) return auth;
  const { store } = auth;

  const folderName = sanitizeDriveSegment(input.name ?? '', '');
  if (!folderName) {
    return { ok: false as const, status: 400, message: 'Folder name is required.' };
  }
  const parentId = input.parentId ? String(input.parentId).trim() : null;
  if (parentId && !isValidDriveId(parentId)) {
    return { ok: false as const, status: 400, message: 'Invalid parent folder ID.' };
  }
  if (
    parentId &&
    !canAccessDriveFolder(store.policy, parentId, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    return { ok: false as const, status: 403, message: 'You cannot create folders inside a restricted folder.' };
  }

  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  try {
    const res = await fetch(`${DRIVE_API_BASE}/files?fields=id,name,mimeType,parents,modifiedTime,webViewLink,trashed`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: DRIVE_FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const created = (await res.json()) as RawDriveFile;
    appendAudit(store, {
      eventType: 'folder_created',
      fileId: created.id,
      success: true,
      summary: `Created Drive folder "${folderName}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, item: mapRawDriveFile(created, store.policy) };
  } catch {
    return { ok: false as const, status: 502, message: 'Folder creation failed due to a network error.' };
  }
}

export async function uploadFileToGoogleDrive(
  input: {
    fileName?: string;
    mimeType?: string;
    base64Content?: string;
    parentId?: string | null;
  },
  caller: VerifiedCaller
) {
  const auth = authorizeDriveCall(caller, 'upload', 'upload file');
  if (!auth.ok) return auth;
  const { store } = auth;

  const rawBase64 = String(input.base64Content ?? '');
  if (!rawBase64) {
    return { ok: false as const, status: 400, message: 'File content is missing.' };
  }
  const buffer = Buffer.from(rawBase64, 'base64');
  const validation = validateDriveUploadFile({
    name: String(input.fileName ?? ''),
    size: buffer.length,
    type: String(input.mimeType ?? ''),
  });
  if (!validation.valid) {
    return { ok: false as const, status: 400, message: validation.error ?? 'File failed validation.' };
  }

  const parentId = input.parentId ? String(input.parentId).trim() : null;
  if (parentId && !isValidDriveId(parentId)) {
    return { ok: false as const, status: 400, message: 'Invalid target folder ID.' };
  }
  if (
    parentId &&
    !canAccessDriveFolder(store.policy, parentId, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    return { ok: false as const, status: 403, message: 'You cannot upload into a restricted folder.' };
  }

  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  const boundary = `dusad_drive_${Date.now().toString(36)}`;
  const metadata = {
    name: validation.sanitizedFileName,
    mimeType: validation.resolvedMimeType,
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${validation.resolvedMimeType}\r\n\r\n`,
    'utf8'
  );
  const closing = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const payload = Buffer.concat([preamble, buffer, closing]);

  try {
    const res = await fetch(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,parents,modifiedTime,webViewLink,trashed`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenResult.accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: payload,
      }
    );
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      appendAudit(store, {
        eventType: 'api_error',
        success: false,
        summary: `Upload failed for "${validation.sanitizedFileName}" (HTTP ${res.status}).`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(store);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const uploaded = (await res.json()) as RawDriveFile;
    appendAudit(store, {
      eventType: 'file_uploaded',
      fileId: uploaded.id,
      success: true,
      summary: `Uploaded "${validation.sanitizedFileName}" (${buffer.length} bytes).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, item: mapRawDriveFile(uploaded, store.policy) };
  } catch {
    return { ok: false as const, status: 502, message: 'Upload failed due to a network error. Please retry.' };
  }
}

export async function downloadGoogleDriveFile(fileId: string, caller: VerifiedCaller) {
  const auth = authorizeDriveCall(caller, 'download', 'download file');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidDriveId(fileId)) {
    return { ok: false as const, status: 400, message: 'Invalid file ID.' };
  }
  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  const meta = await fetchDriveFileMetadata(tokenResult.accessToken, fileId);
  if (!meta.ok) return meta;
  const mapped = mapRawDriveFile(meta.file, store.policy);
  if (
    !isDriveItemVisibleToCaller(store.policy, mapped, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    return { ok: false as const, status: 403, message: 'You do not have permission to download this file.' };
  }

  try {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
    });
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const arrayBuf = await res.arrayBuffer();
    appendAudit(store, {
      eventType: 'file_downloaded',
      fileId,
      success: true,
      summary: `Downloaded "${mapped.name}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: true as const,
      fileName: mapped.name,
      mimeType: mapped.mimeType || 'application/octet-stream',
      buffer: Buffer.from(arrayBuf),
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Download failed due to a network error.' };
  }
}

export async function updateGoogleDriveFile(
  fileId: string,
  input: { name?: string; targetParentId?: string | null },
  caller: VerifiedCaller
) {
  if (!isValidDriveId(fileId)) {
    return { ok: false as const, status: 400, message: 'Invalid file ID.' };
  }
  const wantsRename = typeof input.name === 'string' && input.name.trim().length > 0;
  const wantsMove = typeof input.targetParentId === 'string' && input.targetParentId.trim().length > 0;
  if (!wantsRename && !wantsMove) {
    return { ok: false as const, status: 400, message: 'Provide a new name or destination folder.' };
  }

  const requiredFn: DriveFunctionKey = wantsMove ? 'move' : 'rename';
  const auth = authorizeDriveCall(caller, requiredFn, wantsMove ? 'move file' : 'rename file');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (wantsMove) {
    const destId = String(input.targetParentId).trim();
    if (!isValidDriveId(destId)) {
      return { ok: false as const, status: 400, message: 'Invalid destination folder ID.' };
    }
    if (
      !canAccessDriveFolder(store.policy, destId, {
        role: caller.role,
        departmentId: caller.departmentId,
      })
    ) {
      return { ok: false as const, status: 403, message: 'You cannot move files into a restricted folder.' };
    }
  }

  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  const meta = await fetchDriveFileMetadata(tokenResult.accessToken, fileId);
  if (!meta.ok) return meta;
  const mapped = mapRawDriveFile(meta.file, store.policy);
  if (
    !isDriveItemVisibleToCaller(store.policy, mapped, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    return { ok: false as const, status: 403, message: 'You do not have permission to modify this file.' };
  }

  const qs = new URLSearchParams({ fields: 'id,name,mimeType,size,parents,modifiedTime,webViewLink,trashed' });
  const patchBody: Record<string, string> = {};
  if (wantsRename) {
    patchBody.name = sanitizeDriveFilename(String(input.name));
  }
  if (wantsMove) {
    qs.set('addParents', String(input.targetParentId).trim());
    if (mapped.parentId) {
      qs.set('removeParents', mapped.parentId);
    }
  }

  try {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${qs.toString()}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patchBody),
    });
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const updated = (await res.json()) as RawDriveFile;
    appendAudit(store, {
      eventType: wantsMove ? 'file_moved' : 'file_renamed',
      fileId,
      success: true,
      summary: wantsMove
        ? `Moved "${mapped.name}" to folder ${String(input.targetParentId).trim()}.`
        : `Renamed "${mapped.name}" to "${patchBody.name}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, item: mapRawDriveFile(updated, store.policy) };
  } catch {
    return { ok: false as const, status: 502, message: 'Failed to update file due to a network error.' };
  }
}

export async function shareGoogleDriveFile(
  fileId: string,
  input: { email?: string; role?: DriveShareRole },
  caller: VerifiedCaller
) {
  const auth = authorizeDriveCall(caller, 'share', 'share file');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidDriveId(fileId)) {
    return { ok: false as const, status: 400, message: 'Invalid file ID.' };
  }
  const email = String(input.email ?? '').trim().toLowerCase();
  if (!isValidShareEmail(email)) {
    return { ok: false as const, status: 400, message: 'Enter a valid recipient email address.' };
  }
  const role: DriveShareRole = input.role === 'commenter' ? 'commenter' : 'reader';

  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  try {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenResult.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'user',
          role,
          emailAddress: email,
        }),
      }
    );
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    appendAudit(store, {
      eventType: 'file_shared',
      fileId,
      success: true,
      summary: `Shared file ${fileId} with ${email} as ${role}.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, sharedWith: email, role };
  } catch {
    return { ok: false as const, status: 502, message: 'Sharing failed due to a network error.' };
  }
}

export async function setGoogleDriveTrashState(
  fileId: string,
  trashed: boolean,
  caller: VerifiedCaller
) {
  const fn: DriveFunctionKey = trashed ? 'trash' : 'restore';
  const auth = authorizeDriveCall(caller, fn, trashed ? 'trash file' : 'restore file');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidDriveId(fileId)) {
    return { ok: false as const, status: 400, message: 'Invalid file ID.' };
  }
  const tokenResult = await getDriveAccessToken();
  if (!tokenResult.ok) return tokenResult;

  try {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed }),
    });
    if (!res.ok) {
      const classified = classifyDriveApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const updated = (await res.json()) as RawDriveFile;
    appendAudit(store, {
      eventType: trashed ? 'file_trashed' : 'file_restored',
      fileId,
      success: true,
      summary: `${trashed ? 'Moved to Trash' : 'Restored from Trash'}: "${sanitizeDriveFilename(updated.name || fileId)}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, fileId, trashed: Boolean(updated.trashed) };
  } catch {
    return { ok: false as const, status: 502, message: 'Unable to update trash state right now.' };
  }
}
