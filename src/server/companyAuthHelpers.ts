/**
 * DUSAD TASKPAD — Pure Server-Side Company Auth Helpers
 *
 * Zero network or Express dependencies so every security rule is strictly
 * unit-testable via `node:test`.
 */

import type { UserRole } from '../types/domain.ts';

export const ALLOWED_ROLES: ReadonlySet<UserRole> = new Set<UserRole>([
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
]);

export interface SlidingWindowLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxKeys?: number;
}

export interface SlidingWindowCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function createSlidingWindowLimiter(options: SlidingWindowLimiterOptions) {
  const maxRequests = Math.max(1, Math.trunc(options.maxRequests));
  const windowMs = Math.max(1000, Math.trunc(options.windowMs));
  const maxKeys = Math.max(50, Math.trunc(options.maxKeys ?? 5000));
  const buckets = new Map<string, number[]>();

  function prune(nowMs: number) {
    const cutoff = nowMs - windowMs;
    for (const [key, stamps] of buckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
    while (buckets.size > maxKeys) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  return {
    check(rawKey: string, nowMs: number = Date.now()): SlidingWindowCheckResult {
      const key = String(rawKey || 'unknown').slice(0, 128);
      if (buckets.size > maxKeys * 0.9) {
        prune(nowMs);
      }
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? nowMs;
        const retryMs = Math.max(1000, oldest + windowMs - nowMs);
        buckets.set(key, existing);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryMs / 1000),
        };
      }
      existing.push(nowMs);
      buckets.set(key, existing);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

/** Extracts a Bearer token from an Authorization header without accepting malformed values. */
export function parseBearerToken(authHeader?: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match || !match[1]) return null;
  return match[1];
}

/**
 * Exact-match CORS origin validator (never returns wildcard '*').
 * Supports comma-separated allowlist in `ALLOWED_ORIGIN`.
 */
export function isAllowedCorsOrigin(
  requestOrigin?: string | null,
  configuredAllowedOrigin?: string | null
): string | null {
  if (!requestOrigin || !configuredAllowedOrigin) return null;
  const trimmedOrigin = requestOrigin.trim();
  if (!trimmedOrigin) return null;
  const allowlist = configuredAllowedOrigin
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry !== '*');
  return allowlist.includes(trimmedOrigin) ? trimmedOrigin : null;
}

export interface FailedAttemptUpdate {
  failedLoginCount: number;
  shouldLock: boolean;
  lockedUntil: string | null;
}

export function computeFailedAttemptUpdate(
  currentCount: number,
  maxAttempts: number,
  lockoutMinutes: number,
  nowMs: number = Date.now()
): FailedAttemptUpdate {
  const safeCurrent = Number.isFinite(currentCount) && currentCount > 0 ? Math.trunc(currentCount) : 0;
  const safeMax = Math.min(20, Math.max(3, Math.trunc(maxAttempts)));
  const safeMinutes = Math.min(1440, Math.max(1, Math.trunc(lockoutMinutes)));
  const nextCount = safeCurrent + 1;
  if (nextCount >= safeMax) {
    return {
      failedLoginCount: nextCount,
      shouldLock: true,
      lockedUntil: new Date(nowMs + safeMinutes * 60 * 1000).toISOString(),
    };
  }
  return {
    failedLoginCount: nextCount,
    shouldLock: false,
    lockedUntil: null,
  };
}

export interface RawEmployeeAuthRow {
  id: string;
  employee_code: string;
  login_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  department_id: string;
  sub_department?: string | null;
  designation?: string | null;
  role: UserRole;
  manager_id?: string | null;
  team_leader_id?: string | null;
  active: boolean;
  archived?: boolean | null;
  is_locked?: boolean | null;
  locked_at?: string | null;
  locked_reason?: string | null;
  locked_until?: string | null;
  failed_login_count?: number | null;
  must_change_password?: boolean | null;
  last_login_at?: string | null;
  password_changed_at?: string | null;
}

export interface SanitizedEmployeeAuthProfile {
  id: string;
  employeeCode: string;
  loginId: string | null;
  name: string;
  email: string;
  phone: string;
  departmentId: string;
  departmentName?: string;
  subDepartment: string | null;
  designation: string;
  role: UserRole;
  managerId: string | null;
  teamLeaderId: string | null;
  active: boolean;
  archived: boolean;
  isLocked: boolean;
  lockedAt: string | null;
  lockedReason: string | null;
  lockedUntil: string | null;
  failedLoginCount: number;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}

/** Strips internal auth fields (`auth_user_id`, `internal_auth_email`) from API responses. */
export function sanitizeEmployeeForAuthResponse(
  row: RawEmployeeAuthRow,
  departmentName?: string
): SanitizedEmployeeAuthProfile {
  return {
    id: row.id,
    employeeCode: row.employee_code,
    loginId: row.login_id ?? null,
    name: row.name,
    email: row.email ?? '',
    phone: row.phone ?? '',
    departmentId: row.department_id,
    ...(departmentName ? { departmentName } : {}),
    subDepartment: row.sub_department ?? null,
    designation: row.designation ?? '',
    role: row.role,
    managerId: row.manager_id ?? null,
    teamLeaderId: row.team_leader_id ?? null,
    active: Boolean(row.active),
    archived: Boolean(row.archived),
    isLocked: Boolean(row.is_locked),
    lockedAt: row.locked_at ?? null,
    lockedReason: row.locked_reason ?? null,
    lockedUntil: row.locked_until ?? null,
    failedLoginCount: typeof row.failed_login_count === 'number' ? row.failed_login_count : 0,
    mustChangePassword: Boolean(row.must_change_password),
    lastLoginAt: row.last_login_at ?? null,
    passwordChangedAt: row.password_changed_at ?? null,
  };
}

export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && ALLOWED_ROLES.has(value as UserRole);
}

export function sanitizeAuditLimit(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 50;
  return Math.min(200, Math.max(1, Math.trunc(num)));
}

export function checkAdminActorAllowed(params: {
  active: boolean;
  archived?: boolean | null;
  isLocked?: boolean | null;
  lockedUntil?: string | null;
  role: UserRole;
  hasRequiredPermission: boolean;
  nowMs?: number;
}): { allowed: boolean; status: number; message?: string } {
  const nowMs = params.nowMs ?? Date.now();
  if (params.archived || !params.active) {
    return {
      allowed: false,
      status: 403,
      message: 'Your administrator account is inactive or archived.',
    };
  }
  if (params.isLocked) {
    return {
      allowed: false,
      status: 403,
      message: 'Your administrator account is locked.',
    };
  }
  if (params.lockedUntil) {
    const untilMs = Date.parse(params.lockedUntil);
    if (!Number.isNaN(untilMs) && untilMs > nowMs) {
      return {
        allowed: false,
        status: 403,
        message: 'Your administrator account is temporarily locked.',
      };
    }
  }
  if (params.role !== 'director' && params.role !== 'super_admin') {
    return {
      allowed: false,
      status: 403,
      message: 'Only authorized administrators or directors may manage employee accounts.',
    };
  }
  if (!params.hasRequiredPermission) {
    return {
      allowed: false,
      status: 403,
      message: 'You do not have permission to perform this account management action.',
    };
  }
  return { allowed: true, status: 200 };
}

/**
 * Enforces privilege separation between Super Admin and Director / lower roles.
 * Only a `super_admin` may create, reset passwords for, lock, or deactivate
 * `super_admin` or `director` accounts.
 */
export function canManageTargetRole(
  actorRole: UserRole,
  targetRole: UserRole
): { allowed: boolean; message?: string } {
  if (actorRole === 'super_admin') {
    return { allowed: true };
  }
  if (targetRole === 'super_admin' || targetRole === 'director') {
    return {
      allowed: false,
      message: 'Only a Super Admin can create or modify Super Admin or Director accounts.',
    };
  }
  if (actorRole !== 'director') {
    return {
      allowed: false,
      message: 'Only authorised administrators may manage employee accounts.',
    };
  }
  return { allowed: true };
}

export function sanitizeReasonText(raw: unknown, maxLength = 240): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

export interface ServerResetPasswordPayloadResult {
  ok: boolean;
  employeeId: string;
  newPassword: string;
  mustChangePassword: boolean;
  revokeSessions: boolean;
  error?: string;
}

/**
 * Validates the request body for `POST /api/admin/accounts/reset-password`.
 * Enforces confirmPassword match whenever provided and defaults both
 * `mustChangePassword` and `revokeSessions` to `true` for safety.
 */
export function validateServerResetPasswordPayload(
  rawBody: unknown
): ServerResetPasswordPayloadResult {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    employeeId?: unknown;
    newPassword?: unknown;
    confirmPassword?: unknown;
    mustChangePassword?: unknown;
    revokeSessions?: unknown;
  };
  const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const confirmPassword =
    typeof body.confirmPassword === 'string' ? body.confirmPassword : undefined;
  const mustChangePassword =
    typeof body.mustChangePassword === 'boolean' ? body.mustChangePassword : true;
  const revokeSessions =
    typeof body.revokeSessions === 'boolean' ? body.revokeSessions : true;

  if (!employeeId) {
    return {
      ok: false,
      employeeId: '',
      newPassword: '',
      mustChangePassword,
      revokeSessions,
      error: 'Employee ID is required.',
    };
  }
  if (newPassword.length === 0 || newPassword.trim().length === 0) {
    return {
      ok: false,
      employeeId,
      newPassword: '',
      mustChangePassword,
      revokeSessions,
      error: 'Password is required.',
    };
  }
  if (newPassword.length < 8) {
    return {
      ok: false,
      employeeId,
      newPassword: '',
      mustChangePassword,
      revokeSessions,
      error: 'Password must be at least 8 characters long.',
    };
  }
  if (newPassword.length > 128) {
    return {
      ok: false,
      employeeId,
      newPassword: '',
      mustChangePassword,
      revokeSessions,
      error: 'Password must be 128 characters or fewer.',
    };
  }
  if (body.confirmPassword !== undefined && confirmPassword !== newPassword) {
    return {
      ok: false,
      employeeId,
      newPassword: '',
      mustChangePassword,
      revokeSessions,
      error: 'New password and confirm password do not match.',
    };
  }

  return {
    ok: true,
    employeeId,
    newPassword,
    mustChangePassword,
    revokeSessions,
  };
}
