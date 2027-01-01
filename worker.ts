/**
 * DUSAD TASKPAD — Cloudflare Workers Full-Stack Entry Point
 *
 * Serves all protected `/api/*` endpoints directly inside Cloudflare Workers
 * using pure Web-Standard APIs (`fetch`, `crypto.subtle`, `Uint8Array`) while
 * delegating static SPA requests to the Cloudflare Assets binding (`env.ASSETS`).
 *
 * Required secrets in Cloudflare Workers Settings -> Variables and Secrets:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_ROLE_KEY (server-only secret)
 * Optional secrets for Google Drive file storage:
 *   - GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL
 *   - GOOGLE_DRIVE_PRIVATE_KEY
 *   - GOOGLE_DRIVE_ROOT_FOLDER_ID
 * Optional origin restriction:
 *   - ALLOWED_ORIGIN (defaults to https://dusadtaskopad.hardikgautam-2002.workers.dev)
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_COMPANY_AUTH_POLICY,
  buildInternalAuthEmail,
  isAccountBlockedFromLogin,
  sanitizeCompanyAuthPolicy,
  validateCompanyLoginId,
  validateCompanyLoginInputs,
  validatePasswordPolicy,
  type CompanyAuthPolicyConfig,
} from './src/utils/companyAuth.ts';
import {
  checkAdminActorAllowed,
  computeFailedAttemptUpdate,
  createSlidingWindowLimiter,
  isAllowedCorsOrigin,
  isValidRole,
  parseBearerToken,
  sanitizeAuditLimit,
  sanitizeEmployeeForAuthResponse,
  sanitizeReasonText,
  validateServerResetPasswordPayload,
  type RawEmployeeAuthRow,
} from './src/server/companyAuthHelpers.ts';
import {
  DRIVE_FILE_SCOPE,
  DRIVE_ROOT_FOLDER_NAME,
  MAX_DRIVE_UPLOAD_BYTES,
  buildDriveFolderPathLabel,
  buildDriveFolderSegments,
  buildDriveObjectName,
  canActorAccessTaskRecord,
  computeActiveStorageProvider,
  escapeDriveQueryLiteral,
  getDriveContentDisposition,
  readDriveEnvConfig,
  validateDriveUploadMetadata,
  type DriveEnvConfig,
} from './src/server/driveStorageHelpers.ts';
import type { AuthLoginAuditEventType, UserRole } from './src/types/domain.ts';

export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ALLOWED_ORIGIN?: string;
  GOOGLE_DRIVE_ROOT_FOLDER_ID?: string;
  GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_DRIVE_PRIVATE_KEY?: string;
}

const DEFAULT_ALLOWED_ORIGIN = 'https://dusadtaskopad.hardikgautam-2002.workers.dev';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const EMPLOYEE_AUTH_COLUMNS =
  'id, employee_code, login_id, name, email, phone, department_id, sub_department, designation, role, manager_id, team_leader_id, active, archived, is_locked, locked_at, locked_reason, locked_until, failed_login_count, must_change_password, last_login_at, password_changed_at';

const loginIpLimiter = createSlidingWindowLimiter({ maxRequests: 25, windowMs: 15 * 60 * 1000 });
const loginIdLimiter = createSlidingWindowLimiter({ maxRequests: 12, windowMs: 15 * 60 * 1000 });
const forgotIpLimiter = createSlidingWindowLimiter({ maxRequests: 10, windowMs: 15 * 60 * 1000 });

let cachedDriveToken: { accessToken: string; expiresAtMs: number } | null = null;

interface ServerSupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  allowedOrigin: string;
}

function readSupabaseEnv(env: WorkerEnv): ServerSupabaseEnv {
  return {
    url: (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    anonKey: (env.VITE_SUPABASE_ANON_KEY || '').trim(),
    serviceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    allowedOrigin: (env.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGIN).trim(),
  };
}

function isSupabaseConfigured(sbEnv: ServerSupabaseEnv): boolean {
  return Boolean(sbEnv.url && sbEnv.serviceRoleKey);
}

function createAdminClient(sbEnv: ServerSupabaseEnv): SupabaseClient {
  return createClient(sbEnv.url, sbEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function buildCorsHeaders(request: Request, allowedOrigin: string): Headers {
  const headers = new Headers();
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  const origin = request.headers.get('Origin') ?? undefined;
  const matched = isAllowedCorsOrigin(origin, allowedOrigin);
  if (matched) {
    headers.set('Access-Control-Allow-Origin', matched);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Task-Id, X-File-Name, X-File-Mime'
    );
  }
  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Headers,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function isMissingRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

interface CompanyAuthIdentityRow {
  login_id_normalized: string;
  employee_id: string;
  auth_user_id: string;
  internal_auth_email: string;
}

async function lookupIdentityByLoginId(
  admin: SupabaseClient,
  normalizedLoginId: string
): Promise<{ identity: CompanyAuthIdentityRow | null; error: { code?: string; message?: string } | null }> {
  const rpcRes = await admin.rpc('company_auth_lookup_identity', {
    p_login_id: normalizedLoginId,
  });
  if (!rpcRes.error) {
    const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    return { identity: row ? (row as CompanyAuthIdentityRow) : null, error: null };
  }
  if (!isMissingRpcError(rpcRes.error)) {
    return { identity: null, error: rpcRes.error };
  }
  const fallback = await admin
    .schema('private')
    .from('company_auth_identities')
    .select('login_id_normalized, employee_id, auth_user_id, internal_auth_email')
    .eq('login_id_normalized', normalizedLoginId)
    .maybeSingle();
  return {
    identity: (fallback.data as CompanyAuthIdentityRow | null) ?? null,
    error: fallback.error ?? null,
  };
}

async function resolveIdentityByEmployeeId(
  admin: SupabaseClient,
  employeeId: string
): Promise<{ authUserId: string; internalAuthEmail: string; loginIdNormalized: string } | null> {
  const rpcRes = await admin.rpc('company_auth_lookup_identity_by_employee', {
    p_employee_id: employeeId,
  });
  let row: CompanyAuthIdentityRow | null = null;
  if (!rpcRes.error) {
    const candidate = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    row = candidate ? (candidate as CompanyAuthIdentityRow) : null;
  } else if (isMissingRpcError(rpcRes.error)) {
    const fallback = await admin
      .schema('private')
      .from('company_auth_identities')
      .select('auth_user_id, internal_auth_email, login_id_normalized, employee_id')
      .eq('employee_id', employeeId)
      .maybeSingle();
    row = (fallback.data as CompanyAuthIdentityRow | null) ?? null;
  }
  if (!row?.auth_user_id || !row?.internal_auth_email) return null;
  return {
    authUserId: String(row.auth_user_id),
    internalAuthEmail: String(row.internal_auth_email),
    loginIdNormalized: String(row.login_id_normalized),
  };
}

async function insertIdentityMapping(
  admin: SupabaseClient,
  entry: {
    loginIdNormalized: string;
    employeeId: string;
    authUserId: string;
    internalAuthEmail: string;
  }
): Promise<{ code?: string; message?: string } | null> {
  const rpcRes = await admin.rpc('company_auth_insert_identity', {
    p_login_id: entry.loginIdNormalized,
    p_employee_id: entry.employeeId,
    p_auth_user_id: entry.authUserId,
    p_internal_auth_email: entry.internalAuthEmail,
  });
  if (!rpcRes.error) return null;
  if (!isMissingRpcError(rpcRes.error)) return rpcRes.error;
  const fallback = await admin
    .schema('private')
    .from('company_auth_identities')
    .insert({
      login_id_normalized: entry.loginIdNormalized,
      employee_id: entry.employeeId,
      auth_user_id: entry.authUserId,
      internal_auth_email: entry.internalAuthEmail,
    });
  return fallback.error ?? null;
}

async function revokeEmployeeSessionsServer(
  admin: SupabaseClient,
  authUserId: string
): Promise<{ revoked: boolean; count: number; note?: string }> {
  try {
    const { data, error } = await admin.rpc('company_auth_revoke_user_sessions', {
      p_auth_user_id: authUserId,
    });
    if (error) {
      if (isMissingRpcError(error)) {
        return {
          revoked: false,
          count: 0,
          note: 'Session revocation RPC not installed (apply migration 0006_admin_session_revocation.sql).',
        };
      }
      return {
        revoked: false,
        count: 0,
        note: 'Active sessions could not be revoked automatically.',
      };
    }
    return {
      revoked: true,
      count: typeof data === 'number' && Number.isFinite(data) ? data : 0,
    };
  } catch {
    return {
      revoked: false,
      count: 0,
      note: 'Unable to revoke active sessions at this time.',
    };
  }
}

async function verifyPasswordWithSupabaseAuth(
  sbEnv: ServerSupabaseEnv,
  authEmail: string,
  password: string
): Promise<{
  ok: boolean;
  session?: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number;
    token_type: string;
  };
  error?: string;
}> {
  const apiKey = sbEnv.anonKey || sbEnv.serviceRoleKey;
  try {
    const response = await fetch(`${sbEnv.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: apiKey,
      },
      body: JSON.stringify({ email: authEmail, password }),
    });
    if (!response.ok) {
      return { ok: false, error: 'Invalid Company Login ID or password.' };
    }
    const payload = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      expires_at?: number;
      token_type?: string;
    };
    if (!payload.access_token || !payload.refresh_token) {
      return { ok: false, error: 'Authentication provider did not return a valid session.' };
    }
    return {
      ok: true,
      session: {
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
        expires_in: typeof payload.expires_in === 'number' ? payload.expires_in : 3600,
        ...(typeof payload.expires_at === 'number' ? { expires_at: payload.expires_at } : {}),
        token_type: payload.token_type || 'bearer',
      },
    };
  } catch {
    return { ok: false, error: 'Unable to reach the authentication service. Please try again.' };
  }
}

async function loadAuthPolicy(admin: SupabaseClient): Promise<CompanyAuthPolicyConfig> {
  try {
    const { data, error } = await admin
      .from('system_settings')
      .select(
        'forgot_password_enabled, employee_password_change_enabled, max_failed_login_attempts, lockout_minutes'
      )
      .eq('id', 'global')
      .maybeSingle();
    if (error || !data) return DEFAULT_COMPANY_AUTH_POLICY;
    return sanitizeCompanyAuthPolicy({
      forgotPasswordEnabled:
        typeof data.forgot_password_enabled === 'boolean'
          ? data.forgot_password_enabled
          : undefined,
      employeePasswordChangeEnabled:
        typeof data.employee_password_change_enabled === 'boolean'
          ? data.employee_password_change_enabled
          : undefined,
      maxFailedLoginAttempts:
        typeof data.max_failed_login_attempts === 'number'
          ? data.max_failed_login_attempts
          : undefined,
      lockoutMinutes:
        typeof data.lockout_minutes === 'number' ? data.lockout_minutes : undefined,
    });
  } catch {
    return DEFAULT_COMPANY_AUTH_POLICY;
  }
}

async function writeAuditLog(
  admin: SupabaseClient,
  entry: {
    loginId?: string | null;
    employeeId?: string | null;
    eventType: AuthLoginAuditEventType;
    success: boolean;
    reason?: string | null;
    actorEmployeeId?: string | null;
  }
): Promise<void> {
  try {
    await admin.from('auth_login_audit_logs').insert({
      login_id: entry.loginId ?? null,
      employee_id: entry.employeeId ?? null,
      event_type: entry.eventType,
      success: Boolean(entry.success),
      reason: entry.reason ? entry.reason.slice(0, 240) : null,
      actor_employee_id: entry.actorEmployeeId ?? null,
    });
  } catch {
    // Non-blocking audit log write
  }
}

async function loadDepartmentName(admin: SupabaseClient, departmentId: string): Promise<string> {
  try {
    const { data } = await admin
      .from('departments')
      .select('name')
      .eq('id', departmentId)
      .maybeSingle();
    return data && typeof data.name === 'string' ? data.name : departmentId;
  } catch {
    return departmentId;
  }
}

async function hasRolePermissionServer(
  admin: SupabaseClient,
  departmentId: string,
  role: UserRole,
  permissionKey: string
): Promise<boolean> {
  try {
    const { data: deptOverride } = await admin
      .from('department_permissions')
      .select('allowed')
      .eq('department_id', departmentId)
      .eq('role', role)
      .eq('permission_key', permissionKey)
      .maybeSingle();
    if (deptOverride && typeof deptOverride.allowed === 'boolean') return deptOverride.allowed;

    const { data: matrixRow } = await admin
      .from('permission_matrix')
      .select('allowed')
      .eq('role', role)
      .eq('permission_key', permissionKey)
      .maybeSingle();
    if (matrixRow && typeof matrixRow.allowed === 'boolean') return matrixRow.allowed;
    return false;
  } catch {
    return false;
  }
}

async function resolveAuthenticatedEmployee(
  request: Request,
  admin: SupabaseClient
): Promise<
  | { ok: true; authUserId: string; authUserEmail: string | null; employee: RawEmployeeAuthRow }
  | { ok: false; status: number; message: string }
> {
  const token = parseBearerToken(request.headers.get('Authorization') ?? undefined);
  if (!token) {
    return { ok: false, status: 401, message: 'Authentication required.' };
  }
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false, status: 401, message: 'Your session has expired. Please sign in again.' };
  }
  const { data: empRow, error: empErr } = await admin
    .from('employees')
    .select(EMPLOYEE_AUTH_COLUMNS)
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();
  if (empErr || !empRow) {
    return {
      ok: false,
      status: 403,
      message: 'No active employee profile is linked to this session.',
    };
  }
  return {
    ok: true,
    authUserId: userData.user.id,
    authUserEmail: userData.user.email ?? null,
    employee: empRow as RawEmployeeAuthRow,
  };
}

async function requireAdmin(
  request: Request,
  sbEnv: ServerSupabaseEnv,
  corsHeaders: Headers,
  permissionKey: 'manage_organisation' | 'view_audit_history'
): Promise<{ admin: SupabaseClient; actor: RawEmployeeAuthRow } | { response: Response }> {
  if (!isSupabaseConfigured(sbEnv)) {
    return {
      response: jsonResponse(
        {
          ok: false,
          code: 'server_not_configured',
          message:
            'Admin account service is awaiting server configuration (SUPABASE_SERVICE_ROLE_KEY).',
        },
        503,
        corsHeaders
      ),
    };
  }
  const admin = createAdminClient(sbEnv);
  const authCtx = await resolveAuthenticatedEmployee(request, admin);
  if (!authCtx.ok) {
    return {
      response: jsonResponse({ ok: false, message: authCtx.message }, authCtx.status, corsHeaders),
    };
  }
  const hasPerm = await hasRolePermissionServer(
    admin,
    authCtx.employee.department_id,
    authCtx.employee.role,
    permissionKey
  );
  const check = checkAdminActorAllowed({
    active: Boolean(authCtx.employee.active),
    archived: Boolean(authCtx.employee.archived),
    isLocked: Boolean(authCtx.employee.is_locked),
    lockedUntil: authCtx.employee.locked_until ?? null,
    role: authCtx.employee.role,
    hasRequiredPermission: hasPerm,
  });
  if (!check.allowed) {
    return {
      response: jsonResponse({ ok: false, message: check.message }, check.status, corsHeaders),
    };
  }
  return { admin, actor: authCtx.employee };
}

// -----------------------------------------------------------------------------
// Web-Crypto RS256 Helpers for Google Drive Service Account JWT (Zero Node deps)
// -----------------------------------------------------------------------------
function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeString(input: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(input));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getDriveAccessToken(config: DriveEnvConfig): Promise<string> {
  const nowMs = Date.now();
  if (cachedDriveToken && cachedDriveToken.expiresAtMs - 60_000 > nowMs) {
    return cachedDriveToken.accessToken;
  }
  const nowSec = Math.floor(nowMs / 1000);
  const header = base64UrlEncodeString(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncodeString(
    JSON.stringify({
      iss: config.clientEmail,
      scope: DRIVE_FILE_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(config.privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(sigBuf))}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenResp.ok) {
    throw new Error('Could not authenticate with Google Drive service account.');
  }
  const data = (await tokenResp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google Drive token response missing access token.');
  }
  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  cachedDriveToken = {
    accessToken: data.access_token,
    expiresAtMs: nowMs + expiresInSec * 1000,
  };
  return data.access_token;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

async function ensureDriveSubfolder(
  accessToken: string,
  parentId: string,
  folderName: string
): Promise<string> {
  const escapedName = escapeDriveQueryLiteral(folderName);
  const escapedParent = escapeDriveQueryLiteral(parentId);
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and '${escapedParent}' in parents and trashed=false`;
  const searchParams = new URLSearchParams({
    q,
    fields: 'files(id,name)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const searchRes = await fetch(`${DRIVE_API_BASE}/files?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchRes.ok) throw new Error('Failed to check Google Drive folder structure.');
  const found = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  if (found.files?.[0]?.id) return found.files[0].id;

  const createRes = await fetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true&fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  if (!createRes.ok) throw new Error('Failed to create Google Drive folder.');
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) throw new Error('Google Drive did not return a folder ID.');
  return created.id;
}

async function uploadMultipartToDrive(params: {
  accessToken: string;
  folderId: string;
  objectName: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<{ id: string; webViewLink?: string }> {
  const randomBytes = new Uint8Array(12);
  crypto.getRandomValues(randomBytes);
  const boundary = `dusad_${Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const metadataJson = JSON.stringify({
    name: params.objectName,
    parents: [params.folderId],
  });
  const enc = new TextEncoder();
  const bodyBytes = concatBytes([
    enc.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`
    ),
    params.bytes,
    enc.encode(`\r\n--${boundary}--`),
  ]);

  const bodyBuffer = bodyBytes.buffer.slice(
    bodyBytes.byteOffset,
    bodyBytes.byteOffset + bodyBytes.byteLength
  ) as ArrayBuffer;

  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(bodyBytes.byteLength),
      },
      body: bodyBuffer,
    }
  );
  if (!uploadRes.ok) throw new Error('Google Drive rejected the file upload.');
  const uploaded = (await uploadRes.json()) as { id?: string; webViewLink?: string };
  if (!uploaded.id) throw new Error('Google Drive did not return a file ID.');
  return {
    id: uploaded.id,
    webViewLink:
      typeof uploaded.webViewLink === 'string' && uploaded.webViewLink.startsWith('https://')
        ? uploaded.webViewLink
        : undefined,
  };
}

async function trashDriveFileBestEffort(accessToken: string, fileId: string): Promise<void> {
  try {
    await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    });
  } catch {
    // Best-effort cleanup only
  }
}

async function loadTaskAccessContext(admin: SupabaseClient, taskId: string) {
  const { data: taskRow } = await admin
    .from('tasks')
    .select('id, creator_id, assignee_id, reviewer_id, department_id')
    .eq('id', taskId)
    .maybeSingle();
  if (!taskRow) return null;

  const { data: extraAssignees } = await admin
    .from('task_additional_assignees')
    .select('employee_id')
    .eq('task_id', taskId);

  const { data: deptRow } = await admin
    .from('departments')
    .select('name')
    .eq('id', String(taskRow.department_id))
    .maybeSingle();

  return {
    id: String(taskRow.id),
    creatorId: String(taskRow.creator_id),
    assigneeId: String(taskRow.assignee_id),
    reviewerId: (taskRow.reviewer_id as string | null) ?? null,
    departmentId: String(taskRow.department_id),
    departmentName:
      deptRow && typeof deptRow.name === 'string' && deptRow.name.trim()
        ? deptRow.name.trim()
        : String(taskRow.department_id),
    additionalAssigneeIds: Array.isArray(extraAssignees)
      ? extraAssignees.map((r) => String((r as { employee_id: string }).employee_id))
      : [],
  };
}

function decodeHeaderValue(raw: string | null): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

function readWorkerDriveConfig(env: WorkerEnv): DriveEnvConfig {
  return readDriveEnvConfig({
    GOOGLE_DRIVE_ROOT_FOLDER_ID: env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
    GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_DRIVE_PRIVATE_KEY: env.GOOGLE_DRIVE_PRIVATE_KEY,
  });
}

async function handleApiRequest(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  const sbEnv = readSupabaseEnv(env);
  const corsHeaders = buildCorsHeaders(request, sbEnv.allowedOrigin);
  const method = request.method.toUpperCase();
  const pathname = url.pathname;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // 1. GET /api/auth/policy
  if (method === 'GET' && pathname === '/api/auth/policy') {
    if (!isSupabaseConfigured(sbEnv)) {
      return jsonResponse(
        { ok: true, serverAuthConfigured: false, ...DEFAULT_COMPANY_AUTH_POLICY },
        200,
        corsHeaders
      );
    }
    const admin = createAdminClient(sbEnv);
    const policy = await loadAuthPolicy(admin);
    return jsonResponse({ ok: true, serverAuthConfigured: true, ...policy }, 200, corsHeaders);
  }

  // 2. POST /api/auth/company-login
  if (method === 'POST' && pathname === '/api/auth/company-login') {
    if (!isSupabaseConfigured(sbEnv)) {
      return jsonResponse(
        {
          ok: false,
          code: 'server_not_configured',
          message:
            'Company Login ID service is awaiting server configuration (SUPABASE_SERVICE_ROLE_KEY). Ask your administrator to complete server setup.',
        },
        503,
        corsHeaders
      );
    }

    const ipCheck = loginIpLimiter.check(getClientIp(request));
    if (!ipCheck.allowed) {
      return jsonResponse(
        {
          ok: false,
          code: 'rate_limited',
          message: `Too many login attempts from this network. Please wait ${Math.ceil(
            ipCheck.retryAfterSeconds / 60
          )} minute(s) and try again.`,
        },
        429,
        corsHeaders,
        { 'Retry-After': String(ipCheck.retryAfterSeconds) }
      );
    }

    const body = await readJsonBody(request);
    const rawLoginId = typeof body.loginId === 'string' ? body.loginId : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const validation = validateCompanyLoginInputs(rawLoginId, rawPassword);
    if (!validation.valid) {
      return jsonResponse(
        {
          ok: false,
          code: 'invalid_input',
          message: validation.errors.loginId || validation.errors.password || 'Invalid login details.',
        },
        400,
        corsHeaders
      );
    }

    const normalizedLoginId = validation.normalizedLoginId;
    const idRateCheck = loginIdLimiter.check(normalizedLoginId);
    if (!idRateCheck.allowed) {
      return jsonResponse(
        {
          ok: false,
          code: 'rate_limited',
          message: `Too many attempts for this Company Login ID. Please wait ${Math.ceil(
            idRateCheck.retryAfterSeconds / 60
          )} minute(s) and try again.`,
        },
        429,
        corsHeaders,
        { 'Retry-After': String(idRateCheck.retryAfterSeconds) }
      );
    }

    const admin = createAdminClient(sbEnv);
    const policy = await loadAuthPolicy(admin);
    const { identity, error: identityErr } = await lookupIdentityByLoginId(admin, normalizedLoginId);

    if (identityErr) {
      return jsonResponse(
        {
          ok: false,
          code: 'migration_pending',
          message:
            'Company Login ID database setup is not ready yet. Ensure migration 0005_company_id_auth.sql has been applied.',
        },
        503,
        corsHeaders
      );
    }

    if (!identity?.employee_id || !identity?.internal_auth_email) {
      await writeAuditLog(admin, {
        loginId: normalizedLoginId,
        employeeId: null,
        eventType: 'login_failed',
        success: false,
        reason: 'Unknown Company Login ID',
      });
      return jsonResponse(
        { ok: false, code: 'invalid_credentials', message: 'Invalid Company Login ID or password.' },
        401,
        corsHeaders
      );
    }

    const { data: empRow, error: empErr } = await admin
      .from('employees')
      .select(EMPLOYEE_AUTH_COLUMNS)
      .eq('id', identity.employee_id)
      .maybeSingle();

    if (empErr || !empRow) {
      await writeAuditLog(admin, {
        loginId: normalizedLoginId,
        employeeId: null,
        eventType: 'login_failed',
        success: false,
        reason: 'Employee record missing for auth identity',
      });
      return jsonResponse(
        { ok: false, code: 'invalid_credentials', message: 'Invalid Company Login ID or password.' },
        401,
        corsHeaders
      );
    }

    const employee = empRow as RawEmployeeAuthRow;
    const blockCheck = isAccountBlockedFromLogin({
      active: Boolean(employee.active),
      archived: Boolean(employee.archived),
      isLocked: Boolean(employee.is_locked),
      lockedUntil: employee.locked_until ?? null,
    });
    if (blockCheck.blocked) {
      await writeAuditLog(admin, {
        loginId: normalizedLoginId,
        employeeId: employee.id,
        eventType: 'login_blocked',
        success: false,
        reason: blockCheck.reason ?? 'account_blocked',
      });
      return jsonResponse(
        {
          ok: false,
          code: blockCheck.reason ?? 'account_blocked',
          message: blockCheck.message ?? 'This account is currently blocked from signing in.',
        },
        blockCheck.reason === 'temporarily_locked' ? 423 : 403,
        corsHeaders
      );
    }

    const tokenResult = await verifyPasswordWithSupabaseAuth(
      sbEnv,
      String(identity.internal_auth_email),
      rawPassword
    );
    if (!tokenResult.ok || !tokenResult.session) {
      const attempt = computeFailedAttemptUpdate(
        typeof employee.failed_login_count === 'number' ? employee.failed_login_count : 0,
        policy.maxFailedLoginAttempts,
        policy.lockoutMinutes
      );
      await admin
        .from('employees')
        .update({
          failed_login_count: attempt.failedLoginCount,
          ...(attempt.shouldLock ? { locked_until: attempt.lockedUntil } : {}),
        })
        .eq('id', employee.id);

      await writeAuditLog(admin, {
        loginId: normalizedLoginId,
        employeeId: employee.id,
        eventType: 'login_failed',
        success: false,
        reason: attempt.shouldLock
          ? 'Invalid password — temporary lockout triggered'
          : 'Invalid password',
      });
      if (attempt.shouldLock) {
        await writeAuditLog(admin, {
          loginId: normalizedLoginId,
          employeeId: employee.id,
          eventType: 'account_locked',
          success: true,
          reason: `Auto-locked for ${policy.lockoutMinutes} min after ${attempt.failedLoginCount} failed attempts`,
        });
        return jsonResponse(
          {
            ok: false,
            code: 'temporarily_locked',
            message: `Too many failed attempts. Your account is temporarily locked for ${policy.lockoutMinutes} minute(s).`,
          },
          423,
          corsHeaders
        );
      }
      return jsonResponse(
        { ok: false, code: 'invalid_credentials', message: 'Invalid Company Login ID or password.' },
        401,
        corsHeaders
      );
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('employees')
      .update({ failed_login_count: 0, locked_until: null, last_login_at: nowIso })
      .eq('id', employee.id);

    await writeAuditLog(admin, {
      loginId: normalizedLoginId,
      employeeId: employee.id,
      eventType: 'login_success',
      success: true,
      reason: 'Authenticated via Company Login ID',
    });

    const departmentName = await loadDepartmentName(admin, employee.department_id);
    return jsonResponse(
      {
        ok: true,
        session: tokenResult.session,
        employee: sanitizeEmployeeForAuthResponse(
          { ...employee, failed_login_count: 0, locked_until: null, last_login_at: nowIso },
          departmentName
        ),
        departmentName,
        mustChangePassword: Boolean(employee.must_change_password),
      },
      200,
      corsHeaders
    );
  }

  // 3. POST /api/auth/forgot-password-request
  if (method === 'POST' && pathname === '/api/auth/forgot-password-request') {
    if (!isSupabaseConfigured(sbEnv)) {
      return jsonResponse(
        {
          ok: false,
          code: 'server_not_configured',
          message: 'Password reset requests are unavailable until server configuration is complete.',
        },
        503,
        corsHeaders
      );
    }
    const ipCheck = forgotIpLimiter.check(getClientIp(request));
    if (!ipCheck.allowed) {
      return jsonResponse(
        {
          ok: false,
          code: 'rate_limited',
          message: 'Too many requests. Please wait a few minutes and try again.',
        },
        429,
        corsHeaders,
        { 'Retry-After': String(ipCheck.retryAfterSeconds) }
      );
    }
    const body = await readJsonBody(request);
    const idCheck = validateCompanyLoginId(typeof body.loginId === 'string' ? body.loginId : '');
    if (!idCheck.valid) {
      return jsonResponse(
        { ok: false, code: 'invalid_input', message: idCheck.error ?? 'Enter a valid Company Login ID.' },
        400,
        corsHeaders
      );
    }
    const admin = createAdminClient(sbEnv);
    const policy = await loadAuthPolicy(admin);
    if (!policy.forgotPasswordEnabled) {
      return jsonResponse(
        {
          ok: false,
          code: 'disabled_by_admin',
          message: 'Self-service forgot password requests are disabled by your administrator.',
        },
        403,
        corsHeaders
      );
    }
    const { identity } = await lookupIdentityByLoginId(admin, idCheck.normalized);
    const note = sanitizeReasonText(body.note, 180);
    await writeAuditLog(admin, {
      loginId: idCheck.normalized,
      employeeId: identity?.employee_id ? String(identity.employee_id) : null,
      eventType: 'forgot_password_requested',
      success: Boolean(identity?.employee_id),
      reason: note ? `Reset requested: ${note}` : 'Password reset requested via login screen',
    });
    return jsonResponse(
      {
        ok: true,
        message:
          'If that Company Login ID exists, a password reset request has been logged for your administrator.',
      },
      200,
      corsHeaders
    );
  }

  // 4. POST /api/auth/change-password
  if (method === 'POST' && pathname === '/api/auth/change-password') {
    if (!isSupabaseConfigured(sbEnv)) {
      return jsonResponse(
        {
          ok: false,
          code: 'server_not_configured',
          message: 'Password change service is unavailable until server configuration is complete.',
        },
        503,
        corsHeaders
      );
    }
    const admin = createAdminClient(sbEnv);
    const authCtx = await resolveAuthenticatedEmployee(request, admin);
    if (!authCtx.ok) {
      return jsonResponse({ ok: false, message: authCtx.message }, authCtx.status, corsHeaders);
    }
    const { employee, authUserId, authUserEmail } = authCtx;
    const blockCheck = isAccountBlockedFromLogin({
      active: Boolean(employee.active),
      archived: Boolean(employee.archived),
      isLocked: Boolean(employee.is_locked),
      lockedUntil: employee.locked_until ?? null,
    });
    if (blockCheck.blocked) {
      return jsonResponse(
        { ok: false, message: blockCheck.message ?? 'Account is blocked.' },
        403,
        corsHeaders
      );
    }
    const policy = await loadAuthPolicy(admin);
    const forcedChange = Boolean(employee.must_change_password);
    if (!forcedChange && !policy.employeePasswordChangeEnabled) {
      return jsonResponse(
        {
          ok: false,
          code: 'disabled_by_policy',
          message: 'Password changes are managed by your administrator under current company policy.',
        },
        403,
        corsHeaders
      );
    }
    const body = await readJsonBody(request);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const pwdCheck = validatePasswordPolicy(newPassword);
    if (!pwdCheck.valid) {
      return jsonResponse({ ok: false, message: pwdCheck.error }, 400, corsHeaders);
    }
    if (!forcedChange) {
      if (!currentPassword) {
        return jsonResponse({ ok: false, message: 'Current password is required.' }, 400, corsHeaders);
      }
      if (currentPassword === newPassword) {
        return jsonResponse(
          { ok: false, message: 'New password must be different from your current password.' },
          400,
          corsHeaders
        );
      }
      const identity = await resolveIdentityByEmployeeId(admin, employee.id);
      const emailToVerify = identity?.internalAuthEmail || authUserEmail;
      if (!emailToVerify) {
        return jsonResponse(
          { ok: false, message: 'Unable to verify current credentials.' },
          400,
          corsHeaders
        );
      }
      const verified = await verifyPasswordWithSupabaseAuth(sbEnv, emailToVerify, currentPassword);
      if (!verified.ok) {
        await writeAuditLog(admin, {
          loginId: employee.login_id ?? employee.employee_code,
          employeeId: employee.id,
          eventType: 'login_failed',
          success: false,
          reason: 'Incorrect current password during password change',
          actorEmployeeId: employee.id,
        });
        return jsonResponse({ ok: false, message: 'Current password is incorrect.' }, 401, corsHeaders);
      }
    }
    const { error: updateAuthErr } = await admin.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    if (updateAuthErr) {
      return jsonResponse(
        { ok: false, message: 'Could not update password with the authentication provider.' },
        500,
        corsHeaders
      );
    }
    const nowIso = new Date().toISOString();
    await admin
      .from('employees')
      .update({ must_change_password: false, password_changed_at: nowIso })
      .eq('id', employee.id);
    await writeAuditLog(admin, {
      loginId: employee.login_id ?? employee.employee_code,
      employeeId: employee.id,
      eventType: 'password_changed',
      success: true,
      reason: forcedChange
        ? 'Completed mandatory first-login password change'
        : 'Changed by employee',
      actorEmployeeId: employee.id,
    });
    return jsonResponse(
      { ok: true, mustChangePassword: false, passwordChangedAt: nowIso },
      200,
      corsHeaders
    );
  }

  // 5. POST /api/admin/accounts/create
  if (method === 'POST' && pathname === '/api/admin/accounts/create') {
    const authRes = await requireAdmin(request, sbEnv, corsHeaders, 'manage_organisation');
    if ('response' in authRes) return authRes.response;
    const { admin, actor } = authRes;

    const body = await readJsonBody(request);
    const idCheck = validateCompanyLoginId(typeof body.loginId === 'string' ? body.loginId : '');
    if (!idCheck.valid) return jsonResponse({ ok: false, message: idCheck.error }, 400, corsHeaders);
    const initialPassword = typeof body.initialPassword === 'string' ? body.initialPassword : '';
    const pwdCheck = validatePasswordPolicy(initialPassword);
    if (!pwdCheck.valid) return jsonResponse({ ok: false, message: pwdCheck.error }, 400, corsHeaders);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return jsonResponse({ ok: false, message: 'Employee full name is required.' }, 400, corsHeaders);
    const departmentId = typeof body.departmentId === 'string' ? body.departmentId.trim() : '';
    if (!departmentId) return jsonResponse({ ok: false, message: 'Department is required.' }, 400, corsHeaders);
    const role = isValidRole(body.role) ? body.role : null;
    if (!role) return jsonResponse({ ok: false, message: 'Select a valid employee role.' }, 400, corsHeaders);

    const employeeCode =
      typeof body.employeeCode === 'string' && body.employeeCode.trim()
        ? body.employeeCode.trim()
        : idCheck.normalized;

    const { data: deptRow } = await admin
      .from('departments')
      .select('id, name')
      .eq('id', departmentId)
      .maybeSingle();
    if (!deptRow) return jsonResponse({ ok: false, message: 'Selected department does not exist.' }, 400, corsHeaders);

    const { identity: existingLogin } = await lookupIdentityByLoginId(admin, idCheck.normalized);
    if (existingLogin) {
      return jsonResponse(
        {
          ok: false,
          message: `Company Login ID "${idCheck.normalized}" is already assigned to another employee.`,
        },
        409,
        corsHeaders
      );
    }

    const { data: existingEmpCode } = await admin
      .from('employees')
      .select('id')
      .eq('employee_code', employeeCode)
      .maybeSingle();
    if (existingEmpCode) {
      return jsonResponse(
        { ok: false, message: `Employee code "${employeeCode}" already exists.` },
        409,
        corsHeaders
      );
    }

    const internalAuthEmail = buildInternalAuthEmail(idCheck.normalized);
    const { data: createdAuth, error: authCreateErr } = await admin.auth.admin.createUser({
      email: internalAuthEmail,
      password: initialPassword,
      email_confirm: true,
      user_metadata: { login_id: idCheck.normalized, full_name: name },
    });
    if (authCreateErr || !createdAuth?.user) {
      return jsonResponse(
        { ok: false, message: authCreateErr?.message || 'Unable to create authentication identity.' },
        409,
        corsHeaders
      );
    }

    const authUserId = createdAuth.user.id;
    const employeeId =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim()
        : `EMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const { data: insertedEmp, error: empInsertErr } = await admin
      .from('employees')
      .insert({
        id: employeeId,
        auth_user_id: authUserId,
        employee_code: employeeCode,
        login_id: idCheck.normalized,
        name,
        email: typeof body.email === 'string' ? body.email.trim() : '',
        phone: typeof body.phone === 'string' ? body.phone.trim() : '',
        department_id: departmentId,
        sub_department:
          typeof body.subDepartment === 'string' && body.subDepartment.trim()
            ? body.subDepartment.trim()
            : null,
        designation: typeof body.designation === 'string' ? body.designation.trim() : '',
        role,
        manager_id:
          typeof body.managerId === 'string' && body.managerId.trim() ? body.managerId.trim() : null,
        team_leader_id:
          typeof body.teamLeaderId === 'string' && body.teamLeaderId.trim()
            ? body.teamLeaderId.trim()
            : null,
        active: true,
        archived: false,
        is_locked: false,
        failed_login_count: 0,
        must_change_password:
          typeof body.mustChangePassword === 'boolean' ? body.mustChangePassword : true,
      })
      .select(EMPLOYEE_AUTH_COLUMNS)
      .single();

    if (empInsertErr || !insertedEmp) {
      await admin.auth.admin.deleteUser(authUserId);
      return jsonResponse(
        { ok: false, message: empInsertErr?.message || 'Unable to create employee profile.' },
        400,
        corsHeaders
      );
    }

    const mapInsertErr = await insertIdentityMapping(admin, {
      loginIdNormalized: idCheck.normalized,
      employeeId,
      authUserId,
      internalAuthEmail,
    });
    if (mapInsertErr) {
      await admin.from('employees').update({ active: false, archived: true }).eq('id', employeeId);
      await admin.auth.admin.deleteUser(authUserId);
      return jsonResponse(
        { ok: false, message: 'Unable to link Company Login ID mapping. Please retry.' },
        500,
        corsHeaders
      );
    }

    await writeAuditLog(admin, {
      loginId: idCheck.normalized,
      employeeId,
      eventType: 'account_created',
      success: true,
      reason: `Account created with role ${role}`,
      actorEmployeeId: actor.id,
    });

    return jsonResponse(
      {
        ok: true,
        employee: sanitizeEmployeeForAuthResponse(
          insertedEmp as RawEmployeeAuthRow,
          typeof deptRow.name === 'string' ? deptRow.name : undefined
        ),
      },
      201,
      corsHeaders
    );
  }

  // 6. POST /api/admin/accounts/reset-password
  if (method === 'POST' && pathname === '/api/admin/accounts/reset-password') {
    const authRes = await requireAdmin(request, sbEnv, corsHeaders, 'manage_organisation');
    if ('response' in authRes) return authRes.response;
    const { admin, actor } = authRes;

    const validated = validateServerResetPasswordPayload(await readJsonBody(request));
    if (!validated.ok) return jsonResponse({ ok: false, message: validated.error }, 400, corsHeaders);
    const { employeeId, newPassword, mustChangePassword, revokeSessions } = validated;

    const { data: targetRow } = await admin
      .from('employees')
      .select('id, login_id, employee_code, auth_user_id')
      .eq('id', employeeId)
      .maybeSingle();
    if (!targetRow) return jsonResponse({ ok: false, message: 'Employee account not found.' }, 404, corsHeaders);

    const identity = await resolveIdentityByEmployeeId(admin, employeeId);
    const authUserId = identity?.authUserId || (targetRow.auth_user_id as string | null);
    if (!authUserId) {
      return jsonResponse(
        { ok: false, message: 'This employee does not have a linked login account yet.' },
        400,
        corsHeaders
      );
    }
    const { error: resetErr } = await admin.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    if (resetErr) {
      return jsonResponse(
        { ok: false, message: 'Failed to reset password in the authentication provider.' },
        500,
        corsHeaders
      );
    }

    let sessionsRevoked = false;
    let sessionRevocationNote: string | undefined;
    if (revokeSessions) {
      const revokeRes = await revokeEmployeeSessionsServer(admin, authUserId);
      sessionsRevoked = revokeRes.revoked;
      sessionRevocationNote = revokeRes.note;
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('employees')
      .update({
        failed_login_count: 0,
        locked_until: null,
        must_change_password: mustChangePassword,
        password_changed_at: nowIso,
      })
      .eq('id', employeeId);

    const reasonParts = ['Admin reset password'];
    if (mustChangePassword) reasonParts.push('change required on next login');
    if (revokeSessions) {
      reasonParts.push(sessionsRevoked ? 'existing sessions revoked' : 'session revocation unavailable');
    }
    await writeAuditLog(admin, {
      loginId: (targetRow.login_id as string | null) ?? (targetRow.employee_code as string),
      employeeId,
      eventType: 'password_reset_by_admin',
      success: true,
      reason: reasonParts.join(' · '),
      actorEmployeeId: actor.id,
    });

    return jsonResponse(
      {
        ok: true,
        employeeId,
        mustChangePassword,
        passwordChangedAt: nowIso,
        sessionsRevoked,
        ...(sessionRevocationNote ? { sessionRevocationNote } : {}),
      },
      200,
      corsHeaders
    );
  }

  // 7. POST /api/admin/accounts/status
  if (method === 'POST' && pathname === '/api/admin/accounts/status') {
    const authRes = await requireAdmin(request, sbEnv, corsHeaders, 'manage_organisation');
    if ('response' in authRes) return authRes.response;
    const { admin, actor } = authRes;

    const body = await readJsonBody(request);
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = sanitizeReasonText(body.reason, 200);

    if (!employeeId) return jsonResponse({ ok: false, message: 'Employee ID is required.' }, 400, corsHeaders);
    if (!['activate', 'deactivate', 'lock', 'unlock'].includes(action)) {
      return jsonResponse({ ok: false, message: 'Invalid account status action.' }, 400, corsHeaders);
    }
    if ((action === 'deactivate' || action === 'lock') && employeeId === actor.id) {
      return jsonResponse(
        { ok: false, message: 'You cannot deactivate or lock your own active administrator account.' },
        400,
        corsHeaders
      );
    }

    const nowIso = new Date().toISOString();
    let patch: Record<string, unknown>;
    let eventType: AuthLoginAuditEventType;
    if (action === 'activate') {
      patch = { active: true };
      eventType = 'account_activated';
    } else if (action === 'deactivate') {
      patch = { active: false };
      eventType = 'account_deactivated';
    } else if (action === 'lock') {
      patch = { is_locked: true, locked_at: nowIso, locked_reason: reason ?? 'Locked by administrator' };
      eventType = 'account_locked';
    } else {
      patch = {
        is_locked: false,
        locked_at: null,
        locked_reason: null,
        locked_until: null,
        failed_login_count: 0,
      };
      eventType = 'account_unlocked';
    }

    const { data: updatedRow, error: updateErr } = await admin
      .from('employees')
      .update(patch)
      .eq('id', employeeId)
      .select(EMPLOYEE_AUTH_COLUMNS)
      .maybeSingle();
    if (updateErr || !updatedRow) {
      return jsonResponse(
        { ok: false, message: 'Employee account not found or could not be updated.' },
        404,
        corsHeaders
      );
    }
    const employee = updatedRow as RawEmployeeAuthRow;

    let sessionsRevoked = false;
    let sessionRevocationNote: string | undefined;
    if (action === 'lock' || action === 'deactivate') {
      const identity = await resolveIdentityByEmployeeId(admin, employee.id);
      let authUserId = identity?.authUserId ?? null;
      if (!authUserId) {
        const { data: linkRow } = await admin
          .from('employees')
          .select('auth_user_id')
          .eq('id', employee.id)
          .maybeSingle();
        authUserId = (linkRow?.auth_user_id as string | null) ?? null;
      }
      if (authUserId) {
        const revokeRes = await revokeEmployeeSessionsServer(admin, authUserId);
        sessionsRevoked = revokeRes.revoked;
        sessionRevocationNote = revokeRes.note;
      }
    }

    const baseReason = reason ?? `Action: ${action}`;
    await writeAuditLog(admin, {
      loginId: employee.login_id ?? employee.employee_code,
      employeeId: employee.id,
      eventType,
      success: true,
      reason:
        action === 'lock' || action === 'deactivate'
          ? `${baseReason} · ${sessionsRevoked ? 'sessions revoked' : 'session revocation unavailable'}`
          : baseReason,
      actorEmployeeId: actor.id,
    });
    const deptName = await loadDepartmentName(admin, employee.department_id);
    return jsonResponse(
      {
        ok: true,
        employee: sanitizeEmployeeForAuthResponse(employee, deptName),
        ...(action === 'lock' || action === 'deactivate'
          ? { sessionsRevoked, ...(sessionRevocationNote ? { sessionRevocationNote } : {}) }
          : {}),
      },
      200,
      corsHeaders
    );
  }

  // 8. POST /api/admin/accounts/update-access
  if (method === 'POST' && pathname === '/api/admin/accounts/update-access') {
    const authRes = await requireAdmin(request, sbEnv, corsHeaders, 'manage_organisation');
    if ('response' in authRes) return authRes.response;
    const { admin, actor } = authRes;

    const body = await readJsonBody(request);
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    if (!employeeId) return jsonResponse({ ok: false, message: 'Employee ID is required.' }, 400, corsHeaders);

    const patch: Record<string, unknown> = {};
    if (body.role !== undefined) {
      if (!isValidRole(body.role)) return jsonResponse({ ok: false, message: 'Invalid role selected.' }, 400, corsHeaders);
      if (employeeId === actor.id && body.role !== 'director' && body.role !== 'super_admin') {
        return jsonResponse(
          { ok: false, message: 'You cannot remove your own administrator role.' },
          400,
          corsHeaders
        );
      }
      patch.role = body.role;
    }
    if (typeof body.departmentId === 'string' && body.departmentId.trim()) {
      const { data: deptRow } = await admin
        .from('departments')
        .select('id')
        .eq('id', body.departmentId.trim())
        .maybeSingle();
      if (!deptRow) {
        return jsonResponse({ ok: false, message: 'Selected department does not exist.' }, 400, corsHeaders);
      }
      patch.department_id = body.departmentId.trim();
    }
    if (body.subDepartment !== undefined) {
      patch.sub_department =
        typeof body.subDepartment === 'string' && body.subDepartment.trim()
          ? body.subDepartment.trim()
          : null;
    }
    if (typeof body.designation === 'string') patch.designation = body.designation.trim();
    if (typeof body.phone === 'string') patch.phone = body.phone.trim();
    if (typeof body.email === 'string') patch.email = body.email.trim();
    if (body.managerId !== undefined) {
      patch.manager_id =
        typeof body.managerId === 'string' && body.managerId.trim() ? body.managerId.trim() : null;
    }
    if (body.teamLeaderId !== undefined) {
      patch.team_leader_id =
        typeof body.teamLeaderId === 'string' && body.teamLeaderId.trim()
          ? body.teamLeaderId.trim()
          : null;
    }
    if (Object.keys(patch).length === 0) {
      return jsonResponse({ ok: false, message: 'No access changes were provided.' }, 400, corsHeaders);
    }

    const { data: updatedRow, error: updateErr } = await admin
      .from('employees')
      .update(patch)
      .eq('id', employeeId)
      .select(EMPLOYEE_AUTH_COLUMNS)
      .maybeSingle();
    if (updateErr || !updatedRow) {
      return jsonResponse({ ok: false, message: 'Employee account not found.' }, 404, corsHeaders);
    }
    const employee = updatedRow as RawEmployeeAuthRow;
    await writeAuditLog(admin, {
      loginId: employee.login_id ?? employee.employee_code,
      employeeId: employee.id,
      eventType: 'role_or_dept_updated',
      success: true,
      reason: `Updated fields: ${Object.keys(patch).join(', ')}`,
      actorEmployeeId: actor.id,
    });
    const deptName = await loadDepartmentName(admin, employee.department_id);
    return jsonResponse(
      { ok: true, employee: sanitizeEmployeeForAuthResponse(employee, deptName) },
      200,
      corsHeaders
    );
  }

  // 9. GET /api/admin/accounts/audit-logs
  if (method === 'GET' && pathname === '/api/admin/accounts/audit-logs') {
    const authRes = await requireAdmin(request, sbEnv, corsHeaders, 'view_audit_history');
    if ('response' in authRes) return authRes.response;
    const { admin } = authRes;

    const limit = sanitizeAuditLimit(url.searchParams.get('limit') ?? undefined);
    const employeeIdFilter = url.searchParams.get('employeeId')?.trim() || null;
    let query = admin
      .from('auth_login_audit_logs')
      .select('id, login_id, employee_id, event_type, success, reason, actor_employee_id, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (employeeIdFilter) query = query.eq('employee_id', employeeIdFilter);

    const { data: logs, error } = await query;
    if (error) {
      return jsonResponse(
        { ok: false, message: 'Unable to load authentication audit logs.' },
        500,
        corsHeaders
      );
    }
    const rows = (logs ?? []) as Array<{
      id: string;
      login_id: string | null;
      employee_id: string | null;
      event_type: AuthLoginAuditEventType;
      success: boolean;
      reason: string | null;
      actor_employee_id: string | null;
      created_at: string;
    }>;
    const ids = new Set<string>();
    for (const r of rows) {
      if (r.employee_id) ids.add(r.employee_id);
      if (r.actor_employee_id) ids.add(r.actor_employee_id);
    }
    const namesById = new Map<string, string>();
    if (ids.size > 0) {
      const { data: empNames } = await admin
        .from('employees')
        .select('id, name')
        .in('id', Array.from(ids));
      for (const e of (empNames ?? []) as Array<{ id: string; name: string }>) {
        namesById.set(e.id, e.name);
      }
    }
    return jsonResponse(
      {
        ok: true,
        logs: rows.map((r) => ({
          id: r.id,
          loginId: r.login_id ?? undefined,
          employeeId: r.employee_id ?? undefined,
          employeeName: r.employee_id ? namesById.get(r.employee_id) : undefined,
          eventType: r.event_type,
          success: Boolean(r.success),
          reason: r.reason ?? undefined,
          actorEmployeeId: r.actor_employee_id ?? undefined,
          actorName: r.actor_employee_id ? namesById.get(r.actor_employee_id) : undefined,
          createdAt: r.created_at,
        })),
      },
      200,
      corsHeaders
    );
  }

  // 10. GET /api/storage/status
  if (method === 'GET' && pathname === '/api/storage/status') {
    const drive = readWorkerDriveConfig(env);
    const supabaseConfigured = isSupabaseConfigured(sbEnv);
    return jsonResponse(
      {
        ok: true,
        supabaseConfigured,
        driveConfigured: drive.configured,
        rootFolderConfigured: Boolean(drive.rootFolderId),
        activeProvider: computeActiveStorageProvider({
          driveConfigured: drive.configured,
          supabaseConfigured,
        }),
        missingDriveConfig: drive.missingKeys,
        maxFileSizeBytes: MAX_DRIVE_UPLOAD_BYTES,
        folderPattern: `${DRIVE_ROOT_FOLDER_NAME}/<Department>/<Task ID>`,
      },
      200,
      corsHeaders
    );
  }

  // 11. Storage Auth Helper Routes (/api/storage/drive/*)
  if (pathname.startsWith('/api/storage/drive/')) {
    if (!isSupabaseConfigured(sbEnv)) {
      return jsonResponse(
        { ok: false, code: 'server_not_configured', message: 'Supabase server authentication is not configured.' },
        503,
        corsHeaders
      );
    }
    const admin = createAdminClient(sbEnv);
    const authCtx = await resolveAuthenticatedEmployee(request, admin);
    if (!authCtx.ok) {
      return jsonResponse({ ok: false, message: authCtx.message }, authCtx.status, corsHeaders);
    }
    const actor = authCtx.employee;
    const blocked = isAccountBlockedFromLogin({
      active: Boolean(actor.active),
      archived: Boolean(actor.archived),
      isLocked: Boolean(actor.is_locked),
      lockedUntil: actor.locked_until ?? null,
    });
    if (blocked.blocked) {
      return jsonResponse(
        { ok: false, message: blocked.message ?? 'Account access is blocked.' },
        403,
        corsHeaders
      );
    }
    const driveConfig = readWorkerDriveConfig(env);

    // GET /api/storage/drive/health
    if (method === 'GET' && pathname === '/api/storage/drive/health') {
      if (actor.role !== 'director' && actor.role !== 'super_admin') {
        return jsonResponse({ ok: false, message: 'Administrator access required.' }, 403, corsHeaders);
      }
      if (!driveConfig.configured) {
        return jsonResponse(
          {
            ok: false,
            code: 'drive_not_configured',
            missingDriveConfig: driveConfig.missingKeys,
            message: 'Google Drive storage is not configured on the server yet.',
          },
          503,
          corsHeaders
        );
      }
      try {
        const accessToken = await getDriveAccessToken(driveConfig);
        const folderResp = await fetch(
          `${DRIVE_API_BASE}/files/${encodeURIComponent(driveConfig.rootFolderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!folderResp.ok) {
          return jsonResponse(
            { ok: false, message: 'Connected to Google, but could not access the configured Drive root folder.' },
            502,
            corsHeaders
          );
        }
        const meta = (await folderResp.json()) as { name?: string; mimeType?: string; trashed?: boolean };
        if (meta.trashed || meta.mimeType !== 'application/vnd.google-apps.folder') {
          return jsonResponse(
            { ok: false, message: 'Configured GOOGLE_DRIVE_ROOT_FOLDER_ID is not an active Google Drive folder.' },
            400,
            corsHeaders
          );
        }
        return jsonResponse(
          { ok: true, reachable: true, rootFolderName: meta.name ?? DRIVE_ROOT_FOLDER_NAME },
          200,
          corsHeaders
        );
      } catch {
        return jsonResponse(
          {
            ok: false,
            reachable: false,
            message: 'Unable to authenticate with Google Drive. Verify service account credentials.',
          },
          502,
          corsHeaders
        );
      }
    }

    // POST /api/storage/drive/upload
    if (method === 'POST' && pathname === '/api/storage/drive/upload') {
      if (!driveConfig.configured) {
        return jsonResponse(
          { ok: false, code: 'drive_not_configured', message: 'Google Drive storage is not configured on the server yet.' },
          503,
          corsHeaders
        );
      }
      const taskId = decodeHeaderValue(request.headers.get('x-task-id'));
      const rawFileName = decodeHeaderValue(request.headers.get('x-file-name'));
      const rawMime =
        decodeHeaderValue(request.headers.get('x-file-mime')) ||
        (request.headers.get('content-type') ?? '');
      const fileBytes = new Uint8Array(await request.arrayBuffer());
      const validation = validateDriveUploadMetadata({
        taskId,
        fileName: rawFileName,
        sizeBytes: fileBytes.byteLength,
        mimeType: rawMime,
      });
      if (!validation.valid) return jsonResponse({ ok: false, message: validation.error }, 400, corsHeaders);

      const taskCtx = await loadTaskAccessContext(admin, taskId);
      if (!taskCtx) return jsonResponse({ ok: false, message: 'Task not found in Supabase.' }, 404, corsHeaders);
      if (
        !canActorAccessTaskRecord({
          role: actor.role,
          employeeId: actor.id,
          departmentId: actor.department_id,
          task: taskCtx,
        })
      ) {
        return jsonResponse(
          { ok: false, message: 'You do not have permission to attach files to this task.' },
          403,
          corsHeaders
        );
      }

      const attId = `ATT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const [deptSegment, taskSegment] = buildDriveFolderSegments(taskCtx.departmentName, taskCtx.id);
      const folderPathLabel = buildDriveFolderPathLabel(taskCtx.departmentName, taskCtx.id);
      const objectName = buildDriveObjectName(attId, validation.sanitizedFileName);
      let accessToken = '';
      let uploadedDriveId = '';
      try {
        accessToken = await getDriveAccessToken(driveConfig);
        const deptFolderId = await ensureDriveSubfolder(accessToken, driveConfig.rootFolderId, deptSegment);
        const taskFolderId = await ensureDriveSubfolder(accessToken, deptFolderId, taskSegment);
        const uploaded = await uploadMultipartToDrive({
          accessToken,
          folderId: taskFolderId,
          objectName,
          mimeType: validation.mimeType,
          bytes: fileBytes,
        });
        uploadedDriveId = uploaded.id;
        const nowIso = new Date().toISOString();
        const { error: metaErr } = await admin.from('task_attachments').insert({
          id: attId,
          task_id: taskCtx.id,
          name: rawFileName || validation.sanitizedFileName,
          size_bytes: fileBytes.byteLength,
          mime_type: validation.mimeType,
          storage_bucket: 'google-drive',
          storage_path: `${folderPathLabel}/${objectName}`,
          storage_provider: 'google_drive',
          drive_file_id: uploaded.id,
          drive_folder_id: taskFolderId,
          drive_folder_path: folderPathLabel,
          drive_web_view_link: uploaded.webViewLink ?? null,
          uploaded_by_id: actor.id,
          uploaded_by_name: actor.name,
          uploaded_at: nowIso,
        });
        if (metaErr) {
          await trashDriveFileBestEffort(accessToken, uploaded.id);
          return jsonResponse(
            {
              ok: false,
              message: 'Uploaded file was rolled back because saving metadata failed. Confirm migration 0007 is applied.',
            },
            500,
            corsHeaders
          );
        }
        return jsonResponse(
          {
            ok: true,
            attachment: {
              id: attId,
              name: rawFileName || validation.sanitizedFileName,
              sizeBytes: fileBytes.byteLength,
              mimeType: validation.mimeType,
              uploadedById: actor.id,
              uploadedByName: actor.name,
              uploadedAt: nowIso.replace('T', ' ').slice(0, 16),
              storageKind: 'google_drive',
              storageBucket: 'google-drive',
              storagePath: `${folderPathLabel}/${objectName}`,
              driveFileId: uploaded.id,
              driveFolderId: taskFolderId,
              driveFolderPath: folderPathLabel,
              driveWebViewLink: uploaded.webViewLink,
              previewNote: `Stored securely in Google Drive (${folderPathLabel}).`,
            },
          },
          201,
          corsHeaders
        );
      } catch {
        if (accessToken && uploadedDriveId) {
          await trashDriveFileBestEffort(accessToken, uploadedDriveId);
        }
        return jsonResponse(
          { ok: false, message: 'Unable to upload file to Google Drive right now. Please try again.' },
          502,
          corsHeaders
        );
      }
    }

    // GET / DELETE /api/storage/drive/files/:fileId
    const fileMatch = /^\/api\/storage\/drive\/files\/([^/]+)$/.exec(pathname);
    if (fileMatch) {
      const fileId = decodeURIComponent(fileMatch[1]).trim();
      if (!fileId || !/^[A-Za-z0-9_-]{5,128}$/.test(fileId)) {
        return jsonResponse({ ok: false, message: 'Invalid file identifier.' }, 400, corsHeaders);
      }

      if (method === 'GET') {
        if (!driveConfig.configured) {
          return jsonResponse(
            { ok: false, code: 'drive_not_configured', message: 'Google Drive storage is not configured on the server yet.' },
            503,
            corsHeaders
          );
        }
        const { data: metaRow } = await admin
          .from('task_attachments')
          .select('id, task_id, name, mime_type, drive_file_id, deleted_at')
          .eq('drive_file_id', fileId)
          .is('deleted_at', null)
          .maybeSingle();
        if (!metaRow) return jsonResponse({ ok: false, message: 'Attachment not found.' }, 404, corsHeaders);

        const taskCtx = await loadTaskAccessContext(admin, String(metaRow.task_id));
        if (
          !taskCtx ||
          !canActorAccessTaskRecord({
            role: actor.role,
            employeeId: actor.id,
            departmentId: actor.department_id,
            task: taskCtx,
          })
        ) {
          return jsonResponse(
            { ok: false, message: 'You do not have permission to view this file.' },
            403,
            corsHeaders
          );
        }
        try {
          const accessToken = await getDriveAccessToken(driveConfig);
          const fileResp = await fetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (!fileResp.ok) {
            return jsonResponse({ ok: false, message: 'Unable to fetch file from Google Drive.' }, 502, corsHeaders);
          }
          const asDownload = url.searchParams.get('download') === '1';
          const outHeaders = new Headers(corsHeaders);
          outHeaders.set('Content-Type', String(metaRow.mime_type || 'application/octet-stream'));
          outHeaders.set('Content-Disposition', getDriveContentDisposition(String(metaRow.name), asDownload));
          outHeaders.set('Cache-Control', 'private, no-store');
          return new Response(fileResp.body, { status: 200, headers: outHeaders });
        } catch {
          return jsonResponse({ ok: false, message: 'Unable to retrieve file from Google Drive.' }, 502, corsHeaders);
        }
      }

      if (method === 'DELETE') {
        const { data: metaRow } = await admin
          .from('task_attachments')
          .select('id, task_id, name, uploaded_by_id, deleted_at')
          .eq('drive_file_id', fileId)
          .maybeSingle();
        if (!metaRow || metaRow.deleted_at) {
          return jsonResponse({ ok: false, message: 'Attachment not found.' }, 404, corsHeaders);
        }
        const isAdminOrDirector = actor.role === 'director' || actor.role === 'super_admin';
        if (!isAdminOrDirector && String(metaRow.uploaded_by_id) !== actor.id) {
          return jsonResponse(
            { ok: false, message: 'Only the uploader or an administrator can remove this attachment.' },
            403,
            corsHeaders
          );
        }
        const { error: updateErr } = await admin
          .from('task_attachments')
          .update({ deleted_at: new Date().toISOString(), deleted_by_id: actor.id })
          .eq('id', String(metaRow.id));
        if (updateErr) {
          return jsonResponse({ ok: false, message: 'Could not archive attachment metadata.' }, 500, corsHeaders);
        }
        return jsonResponse(
          {
            ok: true,
            preservedInDrive: true,
            message: 'Attachment reference removed from the task. Original file is preserved in Google Drive.',
          },
          200,
          corsHeaders
        );
      }
    }
  }

  return jsonResponse({ ok: false, message: 'API route not found.' }, 404, corsHeaders);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env, url);
    }
    return env.ASSETS.fetch(request);
  },
};
