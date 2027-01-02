/**
 * DUSAD TASKPAD — Phase 40 Server-Side Google Sheets v4 & Google Docs v1 Service
 *
 * Security & integrity invariants:
 *  - Single central company Google account (hardikgautam.2002@gmail.com).
 *  - OAuth tokens read strictly from server env vars; short-lived access tokens
 *    cached strictly in RAM (never persisted or exposed).
 *  - Google Sheets is NEVER treated as the primary Firebase database.
 *  - Strict server-side RBAC, department restrictions, and protected-file rules.
 *  - Optimistic concurrency conflict detection (expectedModifiedTime -> HTTP 409)
 *    prevents silently overwriting concurrent remote changes.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../types/domain';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  PDF_MIME,
  XLSX_MIME,
  buildDocReplaceRequests,
  canUseSheetsDocsFunction,
  classifySheetsDocsApiError,
  createDefaultSheetsDocsPolicy,
  escapeSheetTabName,
  extractPlainTextFromGoogleDoc,
  getEffectiveSheetsDocsPermissions,
  hasConcurrentRevisionConflict,
  isValidA1Range,
  isValidGoogleResourceId,
  sanitizeCellWriteValue,
  sanitizeDocsWebUrl,
  sanitizeWorkspaceTitle,
  type DocumentSummary,
  type SheetsDocsFunctionKey,
  type SheetsDocsPolicyConfig,
  type SpreadsheetSummary,
} from '../utils/sheetsDocsIntegration';
import { escapeDriveQueryLiteral } from '../lib/google/driveHelpers';
import { CENTRAL_COMPANY_GOOGLE_EMAIL, redactSensitiveFields } from '../utils/googleArchitecture';
import type { VerifiedCaller } from './accountStore';
import { getBackendGoogleEnvStatus } from './googleIntegrationStore';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const DOCS_API_BASE = 'https://docs.googleapis.com/v1/documents';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_AUDIT_LOGS = 500;

export interface SheetsDocsAuditLogEntry {
  id: string;
  service: 'sheets' | 'docs' | 'policy';
  eventType:
    | 'sheets_listed'
    | 'sheet_viewed'
    | 'sheet_created'
    | 'sheet_updated'
    | 'sheet_exported'
    | 'docs_listed'
    | 'doc_viewed'
    | 'doc_created'
    | 'doc_updated'
    | 'doc_exported'
    | 'sync_conflict'
    | 'policy_updated'
    | 'access_denied'
    | 'api_error';
  resourceId?: string;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  departmentId?: string;
  createdAt: string;
}

interface SheetsDocsStoreData {
  version: number;
  policy: SheetsDocsPolicyConfig;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  auditLogs: SheetsDocsAuditLogEntry[];
}

// RAM-only short-lived access token cache.
let cachedSdToken: { token: string; expiresAtMs: number } | null = null;

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'sheets-docs-policy.json');
}

function createDefaultStore(): SheetsDocsStoreData {
  return {
    version: 1,
    policy: createDefaultSheetsDocsPolicy(),
    syncStatus: { lastSyncAt: null, lastFailureAt: null, lastError: null },
    auditLogs: [],
  };
}

function ensureStoreLoaded(): SheetsDocsStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return createDefaultStore();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SheetsDocsStoreData>;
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
        protectedSpreadsheetIds: Array.isArray(parsed.policy?.protectedSpreadsheetIds)
          ? parsed.policy.protectedSpreadsheetIds.filter((d): d is string => typeof d === 'string')
          : [],
        protectedDocumentIds: Array.isArray(parsed.policy?.protectedDocumentIds)
          ? parsed.policy.protectedDocumentIds.filter((d): d is string => typeof d === 'string')
          : [],
      },
      syncStatus: { ...defaults.syncStatus, ...(parsed.syncStatus ?? {}) },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(store: SheetsDocsStoreData): void {
  const filePath = getStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function appendAudit(
  store: SheetsDocsStoreData,
  entry: Omit<SheetsDocsAuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GSDAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_AUDIT_LOGS) {
    store.auditLogs.length = MAX_AUDIT_LOGS;
  }
}

function authorizeCall(
  caller: VerifiedCaller,
  fn: SheetsDocsFunctionKey,
  service: 'sheets' | 'docs',
  actionLabel: string
): { ok: true; store: SheetsDocsStoreData } | { ok: false; status: number; message: string } {
  const store = ensureStoreLoaded();
  if (
    !canUseSheetsDocsFunction(store.policy, fn, {
      role: caller.role,
      departmentId: caller.departmentId,
    })
  ) {
    appendAudit(store, {
      service,
      eventType: 'access_denied',
      success: false,
      summary: `Blocked unauthorized ${actionLabel} by ${caller.role} (dept=${caller.departmentId ?? 'none'}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      message: 'Your role or department does not have permission for this action.',
    };
  }
  return { ok: true, store };
}

async function getAccessToken(): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Google Sheets & Docs OAuth credentials are not configured on the server yet (${env.missingEnvKeys.join(', ')}).`,
    };
  }
  if (cachedSdToken && Date.now() < cachedSdToken.expiresAtMs) {
    return { ok: true, accessToken: cachedSdToken.token };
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
      cachedSdToken = null;
      return {
        ok: false,
        status: 401,
        code: 'auth_expired',
        message: 'Google authorization expired. Super Admin must reconnect the central company account.',
      };
    }
    const ttlMs = Math.max(60, (data.expires_in ?? 3000) - 120) * 1000;
    cachedSdToken = { token: data.access_token, expiresAtMs: Date.now() + ttlMs };
    return { ok: true, accessToken: data.access_token };
  } catch {
    cachedSdToken = null;
    return {
      ok: false,
      status: 502,
      code: 'token_exchange_failed',
      message: 'Unable to reach Google OAuth servers right now. Firebase records remain intact.',
    };
  }
}

async function fetchDriveModifiedMeta(accessToken: string, fileId: string) {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,modifiedTime,webViewLink`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return null;
  return (await res.json()) as {
    id: string;
    name?: string;
    modifiedTime?: string;
    webViewLink?: string;
  };
}

export function getSheetsDocsStatusSnapshot(caller: VerifiedCaller) {
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const configured = env.oauthClientConfigured && env.refreshTokenConfigured;
  const isAdmin = caller.role === 'super_admin' || caller.role === 'director';

  return {
    ok: true,
    configured,
    accountEmail: isAdmin ? CENTRAL_COMPANY_GOOGLE_EMAIL : undefined,
    missingEnvKeys: isAdmin ? env.missingEnvKeys : [],
    syncStatus: store.syncStatus,
    effectivePermissions: getEffectiveSheetsDocsPermissions(store.policy, {
      role: caller.role,
      departmentId: caller.departmentId,
    }),
    policy: isAdmin ? store.policy : undefined,
  };
}

export function updateSheetsDocsPolicy(
  input: Partial<SheetsDocsPolicyConfig>,
  caller: VerifiedCaller
) {
  if (caller.role !== 'super_admin') {
    return { ok: false as const, status: 403, message: 'Only Super Admin can update Sheets & Docs policies.' };
  }
  const store = ensureStoreLoaded();
  store.policy = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : store.policy.enabled,
    allowedRoles: Array.isArray(input.allowedRoles)
      ? Array.from(new Set<UserRole>(['super_admin', ...input.allowedRoles]))
      : store.policy.allowedRoles,
    allowedDepartmentIds: Array.isArray(input.allowedDepartmentIds)
      ? input.allowedDepartmentIds.map((d) => String(d).trim()).filter(Boolean)
      : store.policy.allowedDepartmentIds,
    managerCanEdit:
      typeof input.managerCanEdit === 'boolean' ? input.managerCanEdit : store.policy.managerCanEdit,
    employeeCanEdit:
      typeof input.employeeCanEdit === 'boolean' ? input.employeeCanEdit : store.policy.employeeCanEdit,
    allowFormulaEdits:
      typeof input.allowFormulaEdits === 'boolean'
        ? input.allowFormulaEdits
        : store.policy.allowFormulaEdits,
    protectedSpreadsheetIds: Array.isArray(input.protectedSpreadsheetIds)
      ? input.protectedSpreadsheetIds.filter((id) => isValidGoogleResourceId(String(id)))
      : store.policy.protectedSpreadsheetIds,
    protectedDocumentIds: Array.isArray(input.protectedDocumentIds)
      ? input.protectedDocumentIds.filter((id) => isValidGoogleResourceId(String(id)))
      : store.policy.protectedDocumentIds,
  };

  appendAudit(store, {
    service: 'policy',
    eventType: 'policy_updated',
    success: true,
    summary: `Updated Sheets & Docs policy (enabled=${store.policy.enabled}, roles=${store.policy.allowedRoles.length}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(store);
  return { ok: true as const, policy: store.policy };
}

export function listSheetsDocsAuditLogs(caller: VerifiedCaller) {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false as const, status: 403, message: 'Restricted to Super Admin / Director.' };
  }
  const store = ensureStoreLoaded();
  return { ok: true as const, logs: store.auditLogs.slice(0, 150) };
}

// ---------------------------------------------------------------------------
// Google Sheets Endpoints
// ---------------------------------------------------------------------------

export async function listGoogleSpreadsheets(query: string | undefined, caller: VerifiedCaller) {
  const auth = authorizeCall(caller, 'viewSheets', 'sheets', 'list spreadsheets');
  if (!auth.ok) return auth;
  const { store } = auth;

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const qParts = [`mimeType = '${GOOGLE_SHEET_MIME}'`, 'trashed = false'];
  if (query?.trim()) {
    qParts.push(`name contains '${escapeDriveQueryLiteral(query.trim().slice(0, 80))}'`);
  }

  try {
    const res = await fetch(
      `${DRIVE_API_BASE}/files?q=${encodeURIComponent(qParts.join(' and '))}&orderBy=modifiedTime%20desc&pageSize=40&fields=files(id,name,modifiedTime,webViewLink)`,
      { headers: { Authorization: `Bearer ${tokenRes.accessToken}` } }
    );
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      store.syncStatus.lastFailureAt = new Date().toISOString();
      store.syncStatus.lastError = classified.message;
      saveStore(store);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const data = (await res.json()) as {
      files?: Array<{ id: string; name?: string; modifiedTime?: string; webViewLink?: string }>;
    };
    const items: SpreadsheetSummary[] = (data.files ?? []).map((f) => ({
      id: f.id,
      name: sanitizeWorkspaceTitle(f.name || 'Untitled Spreadsheet'),
      modifiedTime: f.modifiedTime || '',
      webViewLink: sanitizeDocsWebUrl(f.webViewLink),
      protected: store.policy.protectedSpreadsheetIds.includes(f.id),
    }));
    store.syncStatus.lastSyncAt = new Date().toISOString();
    store.syncStatus.lastError = null;
    saveStore(store);
    return { ok: true as const, items, syncedAt: store.syncStatus.lastSyncAt };
  } catch {
    return { ok: false as const, status: 502, message: 'Unable to list spreadsheets right now.' };
  }
}

export async function getGoogleSpreadsheetDetail(
  spreadsheetId: string,
  params: { sheetName?: string; renderOption?: 'FORMATTED_VALUE' | 'FORMULA' },
  caller: VerifiedCaller
) {
  const auth = authorizeCall(caller, 'viewSheets', 'sheets', 'view spreadsheet');
  if (!auth.ok) return auth;
  const { store } = auth;
  if (!isValidGoogleResourceId(spreadsheetId)) {
    return { ok: false as const, status: 400, message: 'Invalid spreadsheet ID.' };
  }

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  try {
    const metaRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`,
      { headers: { Authorization: `Bearer ${tokenRes.accessToken}` } }
    );
    if (!metaRes.ok) {
      const classified = classifySheetsDocsApiError(metaRes.status);
      return { ok: false as const, status: metaRes.status, message: classified.message };
    }
    const meta = (await metaRes.json()) as {
      properties?: { title?: string };
      sheets?: Array<{
        properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number; columnCount?: number } };
      }>;
    };
    const tabs = (meta.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet1',
      rowCount: s.properties?.gridProperties?.rowCount ?? 100,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    }));
    const activeTab = params.sheetName && tabs.some((t) => t.title === params.sheetName)
      ? params.sheetName
      : tabs[0]?.title ?? 'Sheet1';
    const renderOpt = params.renderOption === 'FORMULA' ? 'FORMULA' : 'FORMATTED_VALUE';
    const range = `${escapeSheetTabName(activeTab)}!A1:Z200`;

    const valuesRes = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=${renderOpt}`,
      { headers: { Authorization: `Bearer ${tokenRes.accessToken}` } }
    );
    const valuesData = valuesRes.ok
      ? ((await valuesRes.json()) as { values?: string[][] })
      : { values: [] };
    const driveMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, spreadsheetId);

    return {
      ok: true as const,
      id: spreadsheetId,
      title: sanitizeWorkspaceTitle(meta.properties?.title || driveMeta?.name || 'Spreadsheet'),
      tabs,
      activeTab,
      values: (valuesData.values ?? []).map((r) => r.map((c) => String(c ?? ''))),
      modifiedTime: driveMeta?.modifiedTime ?? '',
      webViewLink: sanitizeDocsWebUrl(driveMeta?.webViewLink),
      protected: store.policy.protectedSpreadsheetIds.includes(spreadsheetId),
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Unable to open spreadsheet right now.' };
  }
}

export async function createGoogleSpreadsheet(titleInput: string, caller: VerifiedCaller) {
  const auth = authorizeCall(caller, 'createSheets', 'sheets', 'create spreadsheet');
  if (!auth.ok) return auth;
  const { store } = auth;
  const title = sanitizeWorkspaceTitle(titleInput, '');
  if (!title) return { ok: false as const, status: 400, message: 'Spreadsheet title is required.' };

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  try {
    const res = await fetch(SHEETS_API_BASE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ properties: { title } }),
    });
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const created = (await res.json()) as { spreadsheetId: string; spreadsheetUrl?: string };
    appendAudit(store, {
      service: 'sheets',
      eventType: 'sheet_created',
      resourceId: created.spreadsheetId,
      success: true,
      summary: `Created spreadsheet "${title}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: true as const,
      id: created.spreadsheetId,
      title,
      webViewLink: sanitizeDocsWebUrl(created.spreadsheetUrl),
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Spreadsheet creation failed.' };
  }
}

export async function updateGoogleSpreadsheetRange(
  spreadsheetId: string,
  input: {
    range?: string;
    values?: string[][];
    expectedModifiedTime?: string | null;
  },
  caller: VerifiedCaller
) {
  const auth = authorizeCall(caller, 'editSheets', 'sheets', 'edit spreadsheet range');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidGoogleResourceId(spreadsheetId)) {
    return { ok: false as const, status: 400, message: 'Invalid spreadsheet ID.' };
  }
  if (
    store.policy.protectedSpreadsheetIds.includes(spreadsheetId) &&
    caller.role !== 'super_admin'
  ) {
    return {
      ok: false as const,
      status: 403,
      message: 'This spreadsheet is protected and can only be edited by Super Admin.',
    };
  }
  const range = String(input.range ?? '').trim();
  if (!isValidA1Range(range)) {
    return { ok: false as const, status: 400, message: 'Enter a valid A1 range (e.g. Sheet1!A1:D5).' };
  }
  if (!Array.isArray(input.values) || input.values.length === 0) {
    return { ok: false as const, status: 400, message: 'Cell values cannot be empty.' };
  }

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const currentMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, spreadsheetId);
  if (
    hasConcurrentRevisionConflict({
      expectedModifiedTime: input.expectedModifiedTime,
      currentModifiedTime: currentMeta?.modifiedTime,
    })
  ) {
    appendAudit(store, {
      service: 'sheets',
      eventType: 'sync_conflict',
      resourceId: spreadsheetId,
      success: false,
      summary: `Prevented overwrite on spreadsheet ${spreadsheetId} due to concurrent modification.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false as const,
      status: 409,
      code: 'sync_conflict',
      message: 'This spreadsheet was modified elsewhere since you opened it. Reload before saving.',
    };
  }

  const allowFormulas =
    store.policy.allowFormulaEdits && (caller.role === 'super_admin' || caller.role === 'director');
  const sanitizedValues = input.values.map((row) =>
    (Array.isArray(row) ? row : []).map((cell) =>
      sanitizeCellWriteValue(String(cell ?? ''), allowFormulas)
    )
  );
  const valueInputOption = allowFormulas ? 'USER_ENTERED' : 'RAW';

  try {
    const res = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=${valueInputOption}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokenRes.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ range, values: sanitizedValues }),
      }
    );
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const updatedMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, spreadsheetId);
    appendAudit(store, {
      service: 'sheets',
      eventType: 'sheet_updated',
      resourceId: spreadsheetId,
      success: true,
      summary: `Updated range ${range} (${sanitizedValues.length} row(s)).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: true as const,
      modifiedTime: updatedMeta?.modifiedTime ?? '',
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Failed to save spreadsheet changes.' };
  }
}

export async function exportGoogleWorkspaceFile(
  fileId: string,
  service: 'sheets' | 'docs',
  format: 'pdf' | 'xlsx',
  caller: VerifiedCaller
) {
  const fn: SheetsDocsFunctionKey = service === 'sheets' ? 'exportSheets' : 'exportDocs';
  const auth = authorizeCall(caller, fn, service, `export ${service} as ${format}`);
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidGoogleResourceId(fileId)) {
    return { ok: false as const, status: 400, message: 'Invalid file ID.' };
  }
  const mimeType = format === 'xlsx' && service === 'sheets' ? XLSX_MIME : PDF_MIME;
  const ext = mimeType === XLSX_MIME ? 'xlsx' : 'pdf';

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  try {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(mimeType)}`,
      { headers: { Authorization: `Bearer ${tokenRes.accessToken}` } }
    );
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const meta = await fetchDriveModifiedMeta(tokenRes.accessToken, fileId);
    const safeName = sanitizeWorkspaceTitle(meta?.name || fileId, fileId).replace(/["\\\r\n]/g, '_');
    appendAudit(store, {
      service,
      eventType: service === 'sheets' ? 'sheet_exported' : 'doc_exported',
      resourceId: fileId,
      success: true,
      summary: `Exported "${safeName}" as .${ext}.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: true as const,
      fileName: `${safeName}.${ext}`,
      mimeType,
      buffer: Buffer.from(await res.arrayBuffer()),
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Export failed due to a network error.' };
  }
}

// ---------------------------------------------------------------------------
// Google Docs Endpoints
// ---------------------------------------------------------------------------

export async function listGoogleDocuments(query: string | undefined, caller: VerifiedCaller) {
  const auth = authorizeCall(caller, 'viewDocs', 'docs', 'list documents');
  if (!auth.ok) return auth;
  const { store } = auth;

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const qParts = [`mimeType = '${GOOGLE_DOC_MIME}'`, 'trashed = false'];
  if (query?.trim()) {
    qParts.push(`name contains '${escapeDriveQueryLiteral(query.trim().slice(0, 80))}'`);
  }

  try {
    const res = await fetch(
      `${DRIVE_API_BASE}/files?q=${encodeURIComponent(qParts.join(' and '))}&orderBy=modifiedTime%20desc&pageSize=40&fields=files(id,name,modifiedTime,webViewLink)`,
      { headers: { Authorization: `Bearer ${tokenRes.accessToken}` } }
    );
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const data = (await res.json()) as {
      files?: Array<{ id: string; name?: string; modifiedTime?: string; webViewLink?: string }>;
    };
    const items: DocumentSummary[] = (data.files ?? []).map((f) => ({
      id: f.id,
      name: sanitizeWorkspaceTitle(f.name || 'Untitled Document'),
      modifiedTime: f.modifiedTime || '',
      webViewLink: sanitizeDocsWebUrl(f.webViewLink),
      protected: store.policy.protectedDocumentIds.includes(f.id),
    }));
    store.syncStatus.lastSyncAt = new Date().toISOString();
    store.syncStatus.lastError = null;
    saveStore(store);
    return { ok: true as const, items, syncedAt: store.syncStatus.lastSyncAt };
  } catch {
    return { ok: false as const, status: 502, message: 'Unable to list documents right now.' };
  }
}

export async function getGoogleDocumentDetail(documentId: string, caller: VerifiedCaller) {
  const auth = authorizeCall(caller, 'viewDocs', 'docs', 'view document');
  if (!auth.ok) return auth;
  const { store } = auth;
  if (!isValidGoogleResourceId(documentId)) {
    return { ok: false as const, status: 400, message: 'Invalid document ID.' };
  }

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  try {
    const res = await fetch(`${DOCS_API_BASE}/${encodeURIComponent(documentId)}`, {
      headers: { Authorization: `Bearer ${tokenRes.accessToken}` },
    });
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const doc = (await res.json()) as {
      title?: string;
      body?: { content?: Array<{ endIndex?: number; paragraph?: { elements?: Array<{ textRun?: { content?: string } }> } }> };
    };
    const extracted = extractPlainTextFromGoogleDoc(doc);
    const driveMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, documentId);

    return {
      ok: true as const,
      id: documentId,
      title: sanitizeWorkspaceTitle(doc.title || driveMeta?.name || 'Untitled Document'),
      text: extracted.text,
      endIndex: extracted.endIndex,
      modifiedTime: driveMeta?.modifiedTime ?? '',
      webViewLink: sanitizeDocsWebUrl(driveMeta?.webViewLink),
      protected: store.policy.protectedDocumentIds.includes(documentId),
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Unable to open document right now.' };
  }
}

export async function createGoogleDocument(titleInput: string, caller: VerifiedCaller) {
  const auth = authorizeCall(caller, 'createDocs', 'docs', 'create document');
  if (!auth.ok) return auth;
  const { store } = auth;
  const title = sanitizeWorkspaceTitle(titleInput, '');
  if (!title) return { ok: false as const, status: 400, message: 'Document title is required.' };

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  try {
    const res = await fetch(DOCS_API_BASE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const created = (await res.json()) as { documentId: string };
    appendAudit(store, {
      service: 'docs',
      eventType: 'doc_created',
      resourceId: created.documentId,
      success: true,
      summary: `Created document "${title}".`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: true as const,
      id: created.documentId,
      title,
      webViewLink: `https://docs.google.com/document/d/${encodeURIComponent(created.documentId)}/edit`,
    };
  } catch {
    return { ok: false as const, status: 502, message: 'Document creation failed.' };
  }
}

export async function updateGoogleDocumentBody(
  documentId: string,
  input: {
    text?: string;
    currentEndIndex?: number;
    expectedModifiedTime?: string | null;
  },
  caller: VerifiedCaller
) {
  const auth = authorizeCall(caller, 'editDocs', 'docs', 'edit document');
  if (!auth.ok) return auth;
  const { store } = auth;

  if (!isValidGoogleResourceId(documentId)) {
    return { ok: false as const, status: 400, message: 'Invalid document ID.' };
  }
  if (store.policy.protectedDocumentIds.includes(documentId) && caller.role !== 'super_admin') {
    return {
      ok: false as const,
      status: 403,
      message: 'This document is protected and can only be edited by Super Admin.',
    };
  }

  const tokenRes = await getAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const currentMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, documentId);
  if (
    hasConcurrentRevisionConflict({
      expectedModifiedTime: input.expectedModifiedTime,
      currentModifiedTime: currentMeta?.modifiedTime,
    })
  ) {
    appendAudit(store, {
      service: 'docs',
      eventType: 'sync_conflict',
      resourceId: documentId,
      success: false,
      summary: `Prevented overwrite on document ${documentId} due to concurrent modification.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false as const,
      status: 409,
      code: 'sync_conflict',
      message: 'This document was modified elsewhere since you opened it. Reload before saving.',
    };
  }

  const requests = buildDocReplaceRequests({
    newText: String(input.text ?? ''),
    currentEndIndex: Number(input.currentEndIndex ?? 1),
  });
  if (requests.length === 0) {
    return { ok: true as const, modifiedTime: currentMeta?.modifiedTime ?? '' };
  }

  try {
    const res = await fetch(`${DOCS_API_BASE}/${encodeURIComponent(documentId)}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    });
    if (!res.ok) {
      const classified = classifySheetsDocsApiError(res.status);
      return { ok: false as const, status: res.status, message: classified.message };
    }
    const updatedMeta = await fetchDriveModifiedMeta(tokenRes.accessToken, documentId);
    appendAudit(store, {
      service: 'docs',
      eventType: 'doc_updated',
      resourceId: documentId,
      success: true,
      summary: `Updated document ${documentId} content.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return { ok: true as const, modifiedTime: updatedMeta?.modifiedTime ?? '' };
  } catch {
    return { ok: false as const, status: 502, message: 'Failed to save document changes.' };
  }
}
