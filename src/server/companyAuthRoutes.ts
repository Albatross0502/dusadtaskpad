/**
 * DUSAD TASKPAD — Server-Side Company Unique ID Auth & Admin Account Routes
 *
 * Security architecture:
 *  - Resolves Company Login ID -> internal Supabase Auth email EXCLUSIVELY on
 *    the server via `private.company_auth_identities` (`service_role` only).
 *  - Verifies passwords strictly through Supabase Auth (never manually, never
 *    storing plaintext passwords in any table or log).
 *  - Never returns `internal_auth_email`, `auth_user_id`, or secrets to clients.
 *  - Protects sign-in and password-reset request routes with rate limiting and
 *    DB-backed failed-attempt lockout.
 *  - Verifies caller Bearer JWT, active/unlocked status, role, and permission
 *    matrix on every `/api/admin/accounts/*` route.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import {
  DEFAULT_COMPANY_AUTH_POLICY,
  buildInternalAuthEmail,
  isAccountBlockedFromLogin,
  sanitizeCompanyAuthPolicy,
  validateCompanyLoginId,
  validateCompanyLoginInputs,
  validatePasswordPolicy,
  type CompanyAuthPolicyConfig,
} from '../utils/companyAuth.ts';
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
} from './companyAuthHelpers.ts';
import type { AuthLoginAuditEventType, UserRole } from '../types/domain.ts';

const EMPLOYEE_AUTH_COLUMNS =
  'id, employee_code, login_id, name, email, phone, department_id, sub_department, designation, role, manager_id, team_leader_id, active, archived, is_locked, locked_at, locked_reason, locked_until, failed_login_count, must_change_password, last_login_at, password_changed_at';

interface ServerSupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  allowedOrigin: string;
}

function readServerEnv(): ServerSupabaseEnv {
  return {
    url: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    anonKey: (process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    allowedOrigin: (process.env.ALLOWED_ORIGIN || '').trim(),
  };
}

function isServerConfigured(env: ServerSupabaseEnv): boolean {
  return Boolean(env.url && env.serviceRoleKey);
}

function createAdminClient(env: ServerSupabaseEnv): SupabaseClient {
  return createClient(env.url, env.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

interface SupabaseTokenResult {
  ok: boolean;
  session?: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number;
    token_type: string;
  };
  userId?: string;
  error?: string;
}

async function verifyPasswordWithSupabaseAuth(
  env: ServerSupabaseEnv,
  authEmail: string,
  password: string
): Promise<SupabaseTokenResult> {
  const apiKey = env.anonKey || env.serviceRoleKey;
  try {
    const response = await fetch(`${env.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: apiKey,
      },
      body: JSON.stringify({
        email: authEmail,
        password,
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: 'Invalid Company Login ID or password.',
      };
    }

    const payload = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      expires_at?: number;
      token_type?: string;
      user?: { id?: string };
    };

    if (!payload.access_token || !payload.refresh_token) {
      return {
        ok: false,
        error: 'Authentication provider did not return a valid session.',
      };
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
      userId: payload.user?.id,
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach the authentication service. Please try again.',
    };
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

    if (error || !data) {
      return DEFAULT_COMPANY_AUTH_POLICY;
    }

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
    // Non-blocking audit write failure must not expose database internals.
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

    if (deptOverride && typeof deptOverride.allowed === 'boolean') {
      return deptOverride.allowed;
    }

    const { data: matrixRow } = await admin
      .from('permission_matrix')
      .select('allowed')
      .eq('role', role)
      .eq('permission_key', permissionKey)
      .maybeSingle();

    if (matrixRow && typeof matrixRow.allowed === 'boolean') {
      return matrixRow.allowed;
    }

    // Fail-closed for unknown permissions; keep Director/Super Admin locked-on only if seeded.
    return false;
  } catch {
    return false;
  }
}

async function resolveAuthenticatedEmployee(
  req: Request,
  admin: SupabaseClient
): Promise<
  | { ok: true; authUserId: string; authUserEmail: string | null; employee: RawEmployeeAuthRow }
  | { ok: false; status: number; message: string }
> {
  const token = parseBearerToken(req.headers.authorization);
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

interface CompanyAuthIdentityRow {
  login_id_normalized: string;
  employee_id: string;
  auth_user_id: string;
  internal_auth_email: string;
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

async function lookupIdentityByLoginId(
  admin: SupabaseClient,
  normalizedLoginId: string
): Promise<{ identity: CompanyAuthIdentityRow | null; error: { code?: string; message?: string } | null }> {
  const rpcRes = await admin.rpc('company_auth_lookup_identity', {
    p_login_id: normalizedLoginId,
  });
  if (!rpcRes.error) {
    const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    return {
      identity: row ? (row as CompanyAuthIdentityRow) : null,
      error: null,
    };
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

  if (!row || !row.auth_user_id || !row.internal_auth_email) {
    return null;
  }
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

interface SessionRevocationResult {
  revoked: boolean;
  count: number;
  note?: string;
}

/**
 * Revokes an employee's active Supabase Auth sessions and refresh tokens via
 * the `service_role`-only RPC installed by migration 0006. Reports honestly
 * when the RPC has not yet been applied in the database.
 */
async function revokeEmployeeSessionsServer(
  admin: SupabaseClient,
  authUserId: string
): Promise<SessionRevocationResult> {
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
    const count = typeof data === 'number' && Number.isFinite(data) ? data : 0;
    return { revoked: true, count };
  } catch {
    return {
      revoked: false,
      count: 0,
      note: 'Unable to revoke active sessions at this time.',
    };
  }
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createCompanyAuthRouter(): Router {
  const router = express.Router();

  const loginIpLimiter = createSlidingWindowLimiter({ maxRequests: 25, windowMs: 15 * 60 * 1000 });
  const loginIdLimiter = createSlidingWindowLimiter({ maxRequests: 12, windowMs: 15 * 60 * 1000 });
  const forgotIpLimiter = createSlidingWindowLimiter({ maxRequests: 10, windowMs: 15 * 60 * 1000 });

  // Strict CORS (never wildcard '*') and no-store cache headers on auth/admin APIs
  router.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const env = readServerEnv();
    const matchedOrigin = isAllowedCorsOrigin(req.headers.origin, env.allowedOrigin);
    if (matchedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', matchedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. Public Auth Policy Status (no secrets, safe for Login Screen)
  // ---------------------------------------------------------------------------
  router.get('/auth/policy', async (_req: Request, res: Response) => {
    const env = readServerEnv();
    if (!isServerConfigured(env)) {
      res.status(200).json({
        ok: true,
        serverAuthConfigured: false,
        ...DEFAULT_COMPANY_AUTH_POLICY,
      });
      return;
    }
    const admin = createAdminClient(env);
    const policy = await loadAuthPolicy(admin);
    res.status(200).json({
      ok: true,
      serverAuthConfigured: true,
      ...policy,
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Company Unique ID + Password Login
  // ---------------------------------------------------------------------------
  router.post('/auth/company-login', async (req: Request, res: Response) => {
    const env = readServerEnv();
    if (!isServerConfigured(env)) {
      res.status(503).json({
        ok: false,
        code: 'server_not_configured',
        message:
          'Company Login ID service is awaiting server configuration (SUPABASE_SERVICE_ROLE_KEY). Ask your administrator to complete server setup.',
      });
      return;
    }

    const body = (req.body ?? {}) as { loginId?: unknown; password?: unknown };
    const rawLoginId = typeof body.loginId === 'string' ? body.loginId : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const ipCheck = loginIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        message: `Too many login attempts from this network. Please wait ${Math.ceil(
          ipCheck.retryAfterSeconds / 60
        )} minute(s) and try again.`,
      });
      return;
    }

    const validation = validateCompanyLoginInputs(rawLoginId, rawPassword);
    if (!validation.valid) {
      res.status(400).json({
        ok: false,
        code: 'invalid_input',
        message: validation.errors.loginId || validation.errors.password || 'Invalid login details.',
      });
      return;
    }

    const normalizedLoginId = validation.normalizedLoginId;
    const idRateCheck = loginIdLimiter.check(normalizedLoginId);
    if (!idRateCheck.allowed) {
      res.setHeader('Retry-After', String(idRateCheck.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        message: `Too many attempts for this Company Login ID. Please wait ${Math.ceil(
          idRateCheck.retryAfterSeconds / 60
        )} minute(s) and try again.`,
      });
      return;
    }

    const admin = createAdminClient(env);
    const policy = await loadAuthPolicy(admin);

    const { identity, error: identityErr } = await lookupIdentityByLoginId(
      admin,
      normalizedLoginId
    );

    if (identityErr) {
      res.status(503).json({
        ok: false,
        code: 'migration_pending',
        message:
          'Company Login ID database setup is not ready yet. Ensure migration 0005_company_id_auth.sql has been applied.',
      });
      return;
    }

    if (!identity || !identity.employee_id || !identity.internal_auth_email) {
      await writeAuditLog(admin, {
        loginId: normalizedLoginId,
        employeeId: null,
        eventType: 'login_failed',
        success: false,
        reason: 'Unknown Company Login ID',
      });
      res.status(401).json({
        ok: false,
        code: 'invalid_credentials',
        message: 'Invalid Company Login ID or password.',
      });
      return;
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
      res.status(401).json({
        ok: false,
        code: 'invalid_credentials',
        message: 'Invalid Company Login ID or password.',
      });
      return;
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
      res.status(blockCheck.reason === 'temporarily_locked' ? 423 : 403).json({
        ok: false,
        code: blockCheck.reason ?? 'account_blocked',
        message: blockCheck.message ?? 'This account is currently blocked from signing in.',
      });
      return;
    }

    const tokenResult = await verifyPasswordWithSupabaseAuth(
      env,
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
        reason: attempt.shouldLock ? 'Invalid password — temporary lockout triggered' : 'Invalid password',
      });

      if (attempt.shouldLock) {
        await writeAuditLog(admin, {
          loginId: normalizedLoginId,
          employeeId: employee.id,
          eventType: 'account_locked',
          success: true,
          reason: `Auto-locked for ${policy.lockoutMinutes} min after ${attempt.failedLoginCount} failed attempts`,
        });
        res.status(423).json({
          ok: false,
          code: 'temporarily_locked',
          message: `Too many failed attempts. Your account is temporarily locked for ${policy.lockoutMinutes} minute(s).`,
        });
        return;
      }

      res.status(401).json({
        ok: false,
        code: 'invalid_credentials',
        message: 'Invalid Company Login ID or password.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('employees')
      .update({
        failed_login_count: 0,
        locked_until: null,
        last_login_at: nowIso,
      })
      .eq('id', employee.id);

    await writeAuditLog(admin, {
      loginId: normalizedLoginId,
      employeeId: employee.id,
      eventType: 'login_success',
      success: true,
      reason: 'Authenticated via Company Login ID',
    });

    const departmentName = await loadDepartmentName(admin, employee.department_id);
    res.status(200).json({
      ok: true,
      session: tokenResult.session,
      employee: sanitizeEmployeeForAuthResponse(
        {
          ...employee,
          failed_login_count: 0,
          locked_until: null,
          last_login_at: nowIso,
        },
        departmentName
      ),
      departmentName,
      mustChangePassword: Boolean(employee.must_change_password),
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Forgot Password Request (Admin-Assisted, Non-Enumerating)
  // ---------------------------------------------------------------------------
  router.post('/auth/forgot-password-request', async (req: Request, res: Response) => {
    const env = readServerEnv();
    if (!isServerConfigured(env)) {
      res.status(503).json({
        ok: false,
        code: 'server_not_configured',
        message: 'Password reset requests are unavailable until server configuration is complete.',
      });
      return;
    }

    const ipCheck = forgotIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        message: 'Too many requests. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as { loginId?: unknown; note?: unknown };
    const idCheck = validateCompanyLoginId(typeof body.loginId === 'string' ? body.loginId : '');
    if (!idCheck.valid) {
      res.status(400).json({
        ok: false,
        code: 'invalid_input',
        message: idCheck.error ?? 'Enter a valid Company Login ID.',
      });
      return;
    }

    const admin = createAdminClient(env);
    const policy = await loadAuthPolicy(admin);
    if (!policy.forgotPasswordEnabled) {
      res.status(403).json({
        ok: false,
        code: 'disabled_by_admin',
        message: 'Self-service forgot password requests are disabled by your administrator.',
      });
      return;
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

    res.status(200).json({
      ok: true,
      message:
        'If that Company Login ID exists, a password reset request has been logged for your administrator.',
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Authenticated Employee Password Change (Forced or Policy-Permitted)
  // ---------------------------------------------------------------------------
  router.post('/auth/change-password', async (req: Request, res: Response) => {
    const env = readServerEnv();
    if (!isServerConfigured(env)) {
      res.status(503).json({
        ok: false,
        code: 'server_not_configured',
        message: 'Password change service is unavailable until server configuration is complete.',
      });
      return;
    }

    const admin = createAdminClient(env);
    const authCtx = await resolveAuthenticatedEmployee(req, admin);
    if (!authCtx.ok) {
      res.status(authCtx.status).json({ ok: false, message: authCtx.message });
      return;
    }

    const { employee, authUserId, authUserEmail } = authCtx;
    const blockCheck = isAccountBlockedFromLogin({
      active: Boolean(employee.active),
      archived: Boolean(employee.archived),
      isLocked: Boolean(employee.is_locked),
      lockedUntil: employee.locked_until ?? null,
    });
    if (blockCheck.blocked) {
      res.status(403).json({ ok: false, message: blockCheck.message ?? 'Account is blocked.' });
      return;
    }

    const policy = await loadAuthPolicy(admin);
    const forcedChange = Boolean(employee.must_change_password);
    if (!forcedChange && !policy.employeePasswordChangeEnabled) {
      res.status(403).json({
        ok: false,
        code: 'disabled_by_policy',
        message: 'Password changes are managed by your administrator under current company policy.',
      });
      return;
    }

    const body = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    const pwdCheck = validatePasswordPolicy(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ ok: false, message: pwdCheck.error });
      return;
    }

    if (!forcedChange) {
      if (!currentPassword) {
        res.status(400).json({ ok: false, message: 'Current password is required.' });
        return;
      }
      if (currentPassword === newPassword) {
        res.status(400).json({
          ok: false,
          message: 'New password must be different from your current password.',
        });
        return;
      }
      const identity = await resolveIdentityByEmployeeId(admin, employee.id);
      const emailToVerify = identity?.internalAuthEmail || authUserEmail;
      if (!emailToVerify) {
        res.status(400).json({ ok: false, message: 'Unable to verify current credentials.' });
        return;
      }
      const verified = await verifyPasswordWithSupabaseAuth(env, emailToVerify, currentPassword);
      if (!verified.ok) {
        await writeAuditLog(admin, {
          loginId: employee.login_id ?? employee.employee_code,
          employeeId: employee.id,
          eventType: 'login_failed',
          success: false,
          reason: 'Incorrect current password during password change',
          actorEmployeeId: employee.id,
        });
        res.status(401).json({ ok: false, message: 'Current password is incorrect.' });
        return;
      }
    }

    const { error: updateAuthErr } = await admin.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    if (updateAuthErr) {
      res.status(500).json({
        ok: false,
        message: 'Could not update password with the authentication provider.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('employees')
      .update({
        must_change_password: false,
        password_changed_at: nowIso,
      })
      .eq('id', employee.id);

    await writeAuditLog(admin, {
      loginId: employee.login_id ?? employee.employee_code,
      employeeId: employee.id,
      eventType: 'password_changed',
      success: true,
      reason: forcedChange ? 'Completed mandatory first-login password change' : 'Changed by employee',
      actorEmployeeId: employee.id,
    });

    res.status(200).json({
      ok: true,
      mustChangePassword: false,
      passwordChangedAt: nowIso,
    });
  });

  // ---------------------------------------------------------------------------
  // Admin Guard Helper
  // ---------------------------------------------------------------------------
  async function requireAdmin(
    req: Request,
    res: Response,
    permissionKey: 'manage_organisation' | 'view_audit_history'
  ): Promise<{ admin: SupabaseClient; actor: RawEmployeeAuthRow } | null> {
    const env = readServerEnv();
    if (!isServerConfigured(env)) {
      res.status(503).json({
        ok: false,
        code: 'server_not_configured',
        message:
          'Admin account service is awaiting server configuration (SUPABASE_SERVICE_ROLE_KEY).',
      });
      return null;
    }

    const admin = createAdminClient(env);
    const authCtx = await resolveAuthenticatedEmployee(req, admin);
    if (!authCtx.ok) {
      res.status(authCtx.status).json({ ok: false, message: authCtx.message });
      return null;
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
      res.status(check.status).json({ ok: false, message: check.message });
      return null;
    }

    return { admin, actor: authCtx.employee };
  }

  // ---------------------------------------------------------------------------
  // 5. Admin: Create Employee Account with Unique Company Login ID
  // ---------------------------------------------------------------------------
  router.post('/admin/accounts/create', async (req: Request, res: Response) => {
    const ctx = await requireAdmin(req, res, 'manage_organisation');
    if (!ctx) return;
    const { admin, actor } = ctx;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const idCheck = validateCompanyLoginId(typeof body.loginId === 'string' ? body.loginId : '');
    if (!idCheck.valid) {
      res.status(400).json({ ok: false, message: idCheck.error });
      return;
    }

    const initialPassword = typeof body.initialPassword === 'string' ? body.initialPassword : '';
    const pwdCheck = validatePasswordPolicy(initialPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ ok: false, message: pwdCheck.error });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      res.status(400).json({ ok: false, message: 'Employee full name is required.' });
      return;
    }

    const departmentId = typeof body.departmentId === 'string' ? body.departmentId.trim() : '';
    if (!departmentId) {
      res.status(400).json({ ok: false, message: 'Department is required.' });
      return;
    }

    const role = isValidRole(body.role) ? body.role : null;
    if (!role) {
      res.status(400).json({ ok: false, message: 'Select a valid employee role.' });
      return;
    }

    const employeeCode =
      typeof body.employeeCode === 'string' && body.employeeCode.trim()
        ? body.employeeCode.trim()
        : idCheck.normalized;

    const optionalContactEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const designation = typeof body.designation === 'string' ? body.designation.trim() : '';
    const subDepartment =
      typeof body.subDepartment === 'string' && body.subDepartment.trim()
        ? body.subDepartment.trim()
        : null;
    const managerId =
      typeof body.managerId === 'string' && body.managerId.trim() ? body.managerId.trim() : null;
    const teamLeaderId =
      typeof body.teamLeaderId === 'string' && body.teamLeaderId.trim()
        ? body.teamLeaderId.trim()
        : null;
    const mustChangePassword =
      typeof body.mustChangePassword === 'boolean' ? body.mustChangePassword : true;

    const { data: deptRow } = await admin
      .from('departments')
      .select('id, name')
      .eq('id', departmentId)
      .maybeSingle();
    if (!deptRow) {
      res.status(400).json({ ok: false, message: 'Selected department does not exist.' });
      return;
    }

    const { identity: existingLogin } = await lookupIdentityByLoginId(admin, idCheck.normalized);
    if (existingLogin) {
      res.status(409).json({
        ok: false,
        message: `Company Login ID "${idCheck.normalized}" is already assigned to another employee.`,
      });
      return;
    }

    const { data: existingEmpCode } = await admin
      .from('employees')
      .select('id')
      .eq('employee_code', employeeCode)
      .maybeSingle();
    if (existingEmpCode) {
      res.status(409).json({
        ok: false,
        message: `Employee code "${employeeCode}" already exists.`,
      });
      return;
    }

    const internalAuthEmail = buildInternalAuthEmail(idCheck.normalized);
    const { data: createdAuth, error: authCreateErr } = await admin.auth.admin.createUser({
      email: internalAuthEmail,
      password: initialPassword,
      email_confirm: true,
      user_metadata: {
        login_id: idCheck.normalized,
        full_name: name,
      },
    });

    if (authCreateErr || !createdAuth?.user) {
      res.status(409).json({
        ok: false,
        message: authCreateErr?.message || 'Unable to create authentication identity.',
      });
      return;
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
        email: optionalContactEmail,
        phone,
        department_id: departmentId,
        sub_department: subDepartment,
        designation,
        role,
        manager_id: managerId,
        team_leader_id: teamLeaderId,
        active: true,
        archived: false,
        is_locked: false,
        failed_login_count: 0,
        must_change_password: mustChangePassword,
      })
      .select(EMPLOYEE_AUTH_COLUMNS)
      .single();

    if (empInsertErr || !insertedEmp) {
      await admin.auth.admin.deleteUser(authUserId);
      res.status(400).json({
        ok: false,
        message: empInsertErr?.message || 'Unable to create employee profile.',
      });
      return;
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
      res.status(500).json({
        ok: false,
        message: 'Unable to link Company Login ID mapping. Please retry.',
      });
      return;
    }

    await writeAuditLog(admin, {
      loginId: idCheck.normalized,
      employeeId,
      eventType: 'account_created',
      success: true,
      reason: `Account created with role ${role}`,
      actorEmployeeId: actor.id,
    });

    res.status(201).json({
      ok: true,
      employee: sanitizeEmployeeForAuthResponse(
        insertedEmp as RawEmployeeAuthRow,
        typeof deptRow.name === 'string' ? deptRow.name : undefined
      ),
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Admin: Reset Employee Password
  // ---------------------------------------------------------------------------
  router.post('/admin/accounts/reset-password', async (req: Request, res: Response) => {
    const ctx = await requireAdmin(req, res, 'manage_organisation');
    if (!ctx) return;
    const { admin, actor } = ctx;

    const validated = validateServerResetPasswordPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ ok: false, message: validated.error });
      return;
    }
    const { employeeId, newPassword, mustChangePassword, revokeSessions } = validated;

    const { data: targetRow } = await admin
      .from('employees')
      .select('id, login_id, employee_code, auth_user_id')
      .eq('id', employeeId)
      .maybeSingle();

    if (!targetRow) {
      res.status(404).json({ ok: false, message: 'Employee account not found.' });
      return;
    }

    const identity = await resolveIdentityByEmployeeId(admin, employeeId);
    const authUserId = identity?.authUserId || (targetRow.auth_user_id as string | null);
    if (!authUserId) {
      res.status(400).json({
        ok: false,
        message: 'This employee does not have a linked login account yet.',
      });
      return;
    }

    const { error: resetErr } = await admin.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    if (resetErr) {
      res.status(500).json({
        ok: false,
        message: 'Failed to reset password in the authentication provider.',
      });
      return;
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

    res.status(200).json({
      ok: true,
      employeeId,
      mustChangePassword,
      passwordChangedAt: nowIso,
      sessionsRevoked,
      ...(sessionRevocationNote ? { sessionRevocationNote } : {}),
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Admin: Activate / Deactivate / Lock / Unlock Employee Account
  // ---------------------------------------------------------------------------
  router.post('/admin/accounts/status', async (req: Request, res: Response) => {
    const ctx = await requireAdmin(req, res, 'manage_organisation');
    if (!ctx) return;
    const { admin, actor } = ctx;

    const body = (req.body ?? {}) as {
      employeeId?: unknown;
      action?: unknown;
      reason?: unknown;
    };
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = sanitizeReasonText(body.reason, 200);

    if (!employeeId) {
      res.status(400).json({ ok: false, message: 'Employee ID is required.' });
      return;
    }
    if (!['activate', 'deactivate', 'lock', 'unlock'].includes(action)) {
      res.status(400).json({ ok: false, message: 'Invalid account status action.' });
      return;
    }
    if ((action === 'deactivate' || action === 'lock') && employeeId === actor.id) {
      res.status(400).json({
        ok: false,
        message: 'You cannot deactivate or lock your own active administrator account.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    let patch: Record<string, unknown> = {};
    let eventType: AuthLoginAuditEventType = 'account_activated';

    if (action === 'activate') {
      patch = { active: true };
      eventType = 'account_activated';
    } else if (action === 'deactivate') {
      patch = { active: false };
      eventType = 'account_deactivated';
    } else if (action === 'lock') {
      patch = {
        is_locked: true,
        locked_at: nowIso,
        locked_reason: reason ?? 'Locked by administrator',
      };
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
      res.status(404).json({ ok: false, message: 'Employee account not found or could not be updated.' });
      return;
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
    const auditReason =
      action === 'lock' || action === 'deactivate'
        ? `${baseReason} · ${sessionsRevoked ? 'sessions revoked' : 'session revocation unavailable'}`
        : baseReason;

    await writeAuditLog(admin, {
      loginId: employee.login_id ?? employee.employee_code,
      employeeId: employee.id,
      eventType,
      success: true,
      reason: auditReason,
      actorEmployeeId: actor.id,
    });

    const deptName = await loadDepartmentName(admin, employee.department_id);
    res.status(200).json({
      ok: true,
      employee: sanitizeEmployeeForAuthResponse(employee, deptName),
      ...(action === 'lock' || action === 'deactivate'
        ? {
            sessionsRevoked,
            ...(sessionRevocationNote ? { sessionRevocationNote } : {}),
          }
        : {}),
    });
  });

  // ---------------------------------------------------------------------------
  // 8. Admin: Update Role / Department / Contact Info (Server-Enforced)
  // ---------------------------------------------------------------------------
  router.post('/admin/accounts/update-access', async (req: Request, res: Response) => {
    const ctx = await requireAdmin(req, res, 'manage_organisation');
    if (!ctx) return;
    const { admin, actor } = ctx;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    if (!employeeId) {
      res.status(400).json({ ok: false, message: 'Employee ID is required.' });
      return;
    }

    const patch: Record<string, unknown> = {};
    if (body.role !== undefined) {
      if (!isValidRole(body.role)) {
        res.status(400).json({ ok: false, message: 'Invalid role selected.' });
        return;
      }
      if (employeeId === actor.id && body.role !== 'director' && body.role !== 'super_admin') {
        res.status(400).json({
          ok: false,
          message: 'You cannot remove your own administrator role.',
        });
        return;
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
        res.status(400).json({ ok: false, message: 'Selected department does not exist.' });
        return;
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
      res.status(400).json({ ok: false, message: 'No access changes were provided.' });
      return;
    }

    const { data: updatedRow, error: updateErr } = await admin
      .from('employees')
      .update(patch)
      .eq('id', employeeId)
      .select(EMPLOYEE_AUTH_COLUMNS)
      .maybeSingle();

    if (updateErr || !updatedRow) {
      res.status(404).json({ ok: false, message: 'Employee account not found.' });
      return;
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
    res.status(200).json({
      ok: true,
      employee: sanitizeEmployeeForAuthResponse(employee, deptName),
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Admin: View Login & Account-Management Audit Logs
  // ---------------------------------------------------------------------------
  router.get('/admin/accounts/audit-logs', async (req: Request, res: Response) => {
    const ctx = await requireAdmin(req, res, 'view_audit_history');
    if (!ctx) return;
    const { admin } = ctx;

    const limit = sanitizeAuditLimit(req.query.limit);
    const employeeIdFilter =
      typeof req.query.employeeId === 'string' && req.query.employeeId.trim()
        ? req.query.employeeId.trim()
        : null;

    let query = admin
      .from('auth_login_audit_logs')
      .select('id, login_id, employee_id, event_type, success, reason, actor_employee_id, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (employeeIdFilter) {
      query = query.eq('employee_id', employeeIdFilter);
    }

    const { data: logs, error } = await query;
    if (error) {
      res.status(500).json({ ok: false, message: 'Unable to load authentication audit logs.' });
      return;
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

    res.status(200).json({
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
    });
  });

  return router;
}
