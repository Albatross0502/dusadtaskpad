/**
 * DUSAD TASKPAD — Company Unique ID & Password Auth Helpers
 *
 * Pure, framework-agnostic validation and policy helpers shared across
 * the frontend UI, Express server routes, and Node unit tests.
 *
 * Security guarantees:
 *  - Never verifies passwords locally in frontend code.
 *  - Never stores or logs plaintext passwords.
 *  - Synthetic internal auth emails are strictly for server-side Supabase Auth
 *    identity mapping and must never be displayed to other employees.
 */

export const LOGIN_ID_MIN_LENGTH = 3;
export const LOGIN_ID_MAX_LENGTH = 32;
export const LOGIN_ID_PATTERN = /^[A-Z0-9_-]{3,32}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const INTERNAL_AUTH_EMAIL_DOMAIN = 'auth.dusad-taskpad.internal';

/**
 * Primary administrator Company Login ID (identifier only — never store or
 * hardcode any password in source code; configure via Supabase Auth setup).
 */
export const PRIMARY_ADMIN_LOGIN_ID = 'HARDIK05';

export interface LoginIdValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

export interface CompanyLoginInputValidationResult {
  valid: boolean;
  normalizedLoginId: string;
  errors: {
    loginId?: string;
    password?: string;
  };
}

export interface AccountLoginState {
  active: boolean;
  archived?: boolean;
  isLocked?: boolean;
  lockedUntil?: string | null;
}

export interface AccountLoginBlockCheck {
  blocked: boolean;
  reason?: 'archived' | 'inactive' | 'locked' | 'temporarily_locked';
  message?: string;
}

export interface CompanyAuthPolicyConfig {
  forgotPasswordEnabled: boolean;
  employeePasswordChangeEnabled: boolean;
  maxFailedLoginAttempts: number;
  lockoutMinutes: number;
}

export const DEFAULT_COMPANY_AUTH_POLICY: CompanyAuthPolicyConfig = {
  forgotPasswordEnabled: true,
  employeePasswordChangeEnabled: true,
  maxFailedLoginAttempts: 5,
  lockoutMinutes: 15,
};

/** Normalizes a Company Login ID for case-insensitive uniqueness and lookup. */
export function normalizeLoginId(raw: string): string {
  return String(raw ?? '').trim().toUpperCase();
}

/** Validates a Company Login ID format (3–32 chars: A–Z, 0–9, underscore, hyphen). */
export function validateCompanyLoginId(raw: string): LoginIdValidationResult {
  const normalized = normalizeLoginId(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Company Login ID is required.',
    };
  }
  if (normalized.length < LOGIN_ID_MIN_LENGTH || normalized.length > LOGIN_ID_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `Company Login ID must be between ${LOGIN_ID_MIN_LENGTH} and ${LOGIN_ID_MAX_LENGTH} characters.`,
    };
  }
  if (!LOGIN_ID_PATTERN.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Company Login ID may contain only letters, numbers, hyphens (-), and underscores (_).',
    };
  }
  return { valid: true, normalized };
}

/** Validates a new or reset password against company password policy. */
export function validatePasswordPolicy(password: string): PasswordValidationResult {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.trim().length === 0) {
    return { valid: false, error: 'Password cannot be blank spaces.' };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      error: `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true };
}

/** Validates Admin Password Reset inputs (new password policy + confirm match). */
export function validateAdminPasswordResetInputs(params: {
  newPassword: string;
  confirmPassword: string;
}): PasswordValidationResult {
  const pwdCheck = validatePasswordPolicy(params.newPassword);
  if (!pwdCheck.valid) {
    return pwdCheck;
  }
  if (typeof params.confirmPassword !== 'string' || params.confirmPassword.length === 0) {
    return { valid: false, error: 'Please confirm the new password.' };
  }
  if (params.newPassword !== params.confirmPassword) {
    return { valid: false, error: 'New password and confirm password do not match.' };
  }
  return { valid: true };
}

/** Validates login form fields (does NOT enforce creation policy length on sign-in). */
export function validateCompanyLoginInputs(
  loginId: string,
  password: string
): CompanyLoginInputValidationResult {
  const idCheck = validateCompanyLoginId(loginId);
  const errors: CompanyLoginInputValidationResult['errors'] = {};
  if (!idCheck.valid) {
    errors.loginId = idCheck.error;
  }
  if (typeof password !== 'string' || password.length === 0) {
    errors.password = 'Password is required.';
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.password = 'Password is too long.';
  }
  return {
    valid: !errors.loginId && !errors.password,
    normalizedLoginId: idCheck.normalized,
    errors,
  };
}

/**
 * Builds the non-routable internal auth alias used exclusively on the server
 * to map a Company Login ID to a Supabase Auth identity without requiring a
 * personal email or Gmail address. Never display this to employees.
 */
export function buildInternalAuthEmail(loginId: string): string {
  const check = validateCompanyLoginId(loginId);
  if (!check.valid) {
    throw new Error(check.error ?? 'Invalid Company Login ID.');
  }
  return `${check.normalized.toLowerCase()}@${INTERNAL_AUTH_EMAIL_DOMAIN}`;
}

/** Checks whether an employee account is blocked from signing in. */
export function isAccountBlockedFromLogin(
  account: AccountLoginState,
  nowMs: number = Date.now()
): AccountLoginBlockCheck {
  if (account.archived) {
    return {
      blocked: true,
      reason: 'archived',
      message: 'This account has been archived. Contact your administrator.',
    };
  }
  if (!account.active) {
    return {
      blocked: true,
      reason: 'inactive',
      message: 'This account is deactivated. Contact your administrator.',
    };
  }
  if (account.isLocked) {
    return {
      blocked: true,
      reason: 'locked',
      message: 'This account is locked by an administrator. Contact your administrator to unlock it.',
    };
  }
  if (account.lockedUntil) {
    const untilMs = Date.parse(account.lockedUntil);
    if (!Number.isNaN(untilMs) && untilMs > nowMs) {
      const remainingMinutes = Math.max(1, Math.ceil((untilMs - nowMs) / 60000));
      return {
        blocked: true,
        reason: 'temporarily_locked',
        message: `Too many failed attempts. Please try again in ${remainingMinutes} minute(s) or contact your administrator.`,
      };
    }
  }
  return { blocked: false };
}

/** Returns true when an account is permanently locked or currently inside a temporary lockout window. */
export function isAccountCurrentlyLocked(
  account: Pick<AccountLoginState, 'isLocked' | 'lockedUntil'>,
  nowMs: number = Date.now()
): boolean {
  if (account.isLocked) return true;
  if (!account.lockedUntil) return false;
  const untilMs = Date.parse(account.lockedUntil);
  return !Number.isNaN(untilMs) && untilMs > nowMs;
}

/** Validates and clamps admin-configurable authentication policy settings. */
export function sanitizeCompanyAuthPolicy(
  raw?: Partial<CompanyAuthPolicyConfig> | null
): CompanyAuthPolicyConfig {
  const maxFailed =
    typeof raw?.maxFailedLoginAttempts === 'number' &&
    Number.isFinite(raw.maxFailedLoginAttempts)
      ? Math.min(20, Math.max(3, Math.round(raw.maxFailedLoginAttempts)))
      : DEFAULT_COMPANY_AUTH_POLICY.maxFailedLoginAttempts;

  const lockoutMins =
    typeof raw?.lockoutMinutes === 'number' &&
    Number.isFinite(raw.lockoutMinutes)
      ? Math.min(1440, Math.max(1, Math.round(raw.lockoutMinutes)))
      : DEFAULT_COMPANY_AUTH_POLICY.lockoutMinutes;

  return {
    forgotPasswordEnabled:
      typeof raw?.forgotPasswordEnabled === 'boolean'
        ? raw.forgotPasswordEnabled
        : DEFAULT_COMPANY_AUTH_POLICY.forgotPasswordEnabled,
    employeePasswordChangeEnabled:
      typeof raw?.employeePasswordChangeEnabled === 'boolean'
        ? raw.employeePasswordChangeEnabled
        : DEFAULT_COMPANY_AUTH_POLICY.employeePasswordChangeEnabled,
    maxFailedLoginAttempts: maxFailed,
    lockoutMinutes: lockoutMins,
  };
}

/** Masks an optional contact email for display safety when needed. */
export function maskContactEmail(email?: string | null): string {
  const trimmed = String(email ?? '').trim();
  if (!trimmed || !trimmed.includes('@')) return '';
  const [local, domain] = trimmed.split('@');
  if (!local || !domain) return '';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}
