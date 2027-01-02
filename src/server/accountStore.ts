/**
 * DUSAD TASKPAD — Server-Side Company Login ID & Password Store
 *
 * Security guarantees:
 *  - Passwords are NEVER stored in plain text. Every password is hashed with
 *    scrypt and a unique random 16-byte salt, compared using timingSafeEqual.
 *  - Session tokens are HMAC-SHA256 signed with process.env.SESSION_SECRET
 *    (or an ephemeral in-memory random key) AND tracked by token version / id
 *    so logout, password reset, lock, and deactivation revoke access immediately.
 *  - No hardcoded passwords exist anywhere in this module.
 *  - Sensitive fields (passwordHash) are stripped from every API response.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthLoginAuditEventType, UserRole } from '../types/domain';
import {
  DEFAULT_COMPANY_AUTH_POLICY,
  normalizeLoginId,
  sanitizeCompanyAuthPolicy,
  validateAdminPasswordResetInputs,
  validateCompanyLoginId,
  validatePasswordPolicy,
  type CompanyAuthPolicyConfig,
} from '../utils/companyAuth';

export const SUPER_ADMIN_GMAIL = 'hardikgautam.2002@gmail.com';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_AUDIT_LOGS = 500;
const ALLOWED_ROLES: readonly UserRole[] = [
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
];

export interface StoredAccountRecord {
  id: string;
  employeeCode: string;
  loginId: string;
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
  createdAt: string;
  updatedAt: string;
  passwordHash: string;
  tokenVersion: number;
}

export type PublicAccountRecord = Omit<StoredAccountRecord, 'passwordHash' | 'tokenVersion'> & {
  authRef: string;
};

export interface StoredAuditLog {
  id: string;
  loginId?: string;
  employeeId?: string;
  employeeName?: string;
  eventType: AuthLoginAuditEventType;
  success: boolean;
  reason?: string;
  actorEmployeeId?: string;
  actorName?: string;
  createdAt: string;
}

interface AuthStoreData {
  version: number;
  policy?: CompanyAuthPolicyConfig;
  accounts: StoredAccountRecord[];
  auditLogs: StoredAuditLog[];
}

export interface VerifiedCaller {
  kind: 'firebase_super_admin' | 'company_session';
  actorId: string;
  actorName: string;
  role: UserRole;
  email?: string;
  employeeId?: string;
  loginId?: string;
  departmentId?: string;
  sessionId?: string;
}

interface ActiveServerSession {
  sessionId: string;
  employeeId: string;
  loginId: string;
  tokenVersion: number;
  expiresAt: number;
}

const EPHEMERAL_SECRET = crypto.randomBytes(32);
const activeSessions = new Map<string, ActiveServerSession>();

function getSigningKey(): Buffer {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return crypto.createHash('sha256').update(fromEnv).digest();
  }
  return EPHEMERAL_SECRET;
}

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'auth-store.json');
}

function ensureStoreLoaded(): AuthStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) {
    return {
      version: 1,
      policy: { ...DEFAULT_COMPANY_AUTH_POLICY },
      accounts: [],
      auditLogs: [],
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStoreData>;
    return {
      version: 1,
      policy: sanitizeCompanyAuthPolicy(parsed.policy),
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return {
      version: 1,
      policy: { ...DEFAULT_COMPANY_AUTH_POLICY },
      accounts: [],
      auditLogs: [],
    };
  }
}

function saveStore(data: AuthStoreData): void {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(plain, salt, 64);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(plain, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sanitizeAccount(record: StoredAccountRecord): PublicAccountRecord {
  const { passwordHash: _hash, tokenVersion: _tv, ...safe } = record;
  void _hash;
  void _tv;
  return {
    ...safe,
    authRef: `dusad_auth:${record.id}`,
  };
}

export function getAuthPolicy(): CompanyAuthPolicyConfig {
  const store = ensureStoreLoaded();
  return sanitizeCompanyAuthPolicy(store.policy);
}

export function updateAuthPolicyByAdmin(
  patch: Partial<CompanyAuthPolicyConfig>,
  caller: VerifiedCaller
): { ok: boolean; policy: CompanyAuthPolicyConfig } {
  const store = ensureStoreLoaded();
  const current = sanitizeCompanyAuthPolicy(store.policy);
  const next = sanitizeCompanyAuthPolicy({
    ...current,
    ...patch,
  });
  store.policy = next;
  appendAudit(store, {
    eventType: 'role_or_dept_updated',
    success: true,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: `Updated auth policy: forgot=${next.forgotPasswordEnabled}, selfChange=${next.employeePasswordChangeEnabled}, maxAttempts=${next.maxFailedLoginAttempts}, lockoutMin=${next.lockoutMinutes}.`,
  });
  saveStore(store);
  return { ok: true, policy: next };
}

export function getOwnAccountProfile(
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; employee?: PublicAccountRecord } {
  if (caller.kind !== 'company_session' || !caller.employeeId) {
    return {
      ok: false,
      status: 404,
      message: 'No company employee profile is attached to this sign-in session.',
    };
  }
  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === caller.employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Account not found.' };
  }
  return { ok: true, employee: sanitizeAccount(account) };
}

function appendAudit(store: AuthStoreData, entry: Omit<StoredAuditLog, 'id' | 'createdAt'>): void {
  const log: StoredAuditLog = {
    id: `AUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(log);
  if (store.auditLogs.length > MAX_AUDIT_LOGS) {
    store.auditLogs.length = MAX_AUDIT_LOGS;
  }
}

function signSessionToken(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(sessionId)
    .digest('base64url');
  return `dts.${sessionId}.${sig}`;
}

function parseAndVerifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'dts') return null;
  const [, sessionId, sig] = parts;
  if (!sessionId || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getSigningKey())
    .update(sessionId)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return sessionId;
}

export function issueSessionForAccount(account: StoredAccountRecord): {
  token: string;
  sessionId: string;
  expiresAt: string;
} {
  const sessionId = crypto.randomBytes(18).toString('base64url');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  activeSessions.set(sessionId, {
    sessionId,
    employeeId: account.id,
    loginId: account.loginId,
    tokenVersion: account.tokenVersion,
    expiresAt,
  });
  return {
    token: signSessionToken(sessionId),
    sessionId,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function revokeSessionToken(token: string): boolean {
  const sessionId = parseAndVerifySessionToken(token);
  if (!sessionId) return false;
  return activeSessions.delete(sessionId);
}

export function revokeAllSessionsForEmployee(employeeId: string): number {
  let removed = 0;
  for (const [sid, sess] of activeSessions.entries()) {
    if (sess.employeeId === employeeId) {
      activeSessions.delete(sid);
      removed += 1;
    }
  }
  return removed;
}

export function verifyCompanyBearerToken(token: string): VerifiedCaller | null {
  const sessionId = parseAndVerifySessionToken(token);
  if (!sessionId) return null;
  const sess = activeSessions.get(sessionId);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    activeSessions.delete(sessionId);
    return null;
  }
  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === sess.employeeId);
  if (!account || !account.active || account.archived || account.isLocked) {
    activeSessions.delete(sessionId);
    return null;
  }
  if (account.lockedUntil && Date.parse(account.lockedUntil) > Date.now()) {
    activeSessions.delete(sessionId);
    return null;
  }
  if (account.tokenVersion !== sess.tokenVersion) {
    activeSessions.delete(sessionId);
    return null;
  }
  return {
    kind: 'company_session',
    actorId: account.id,
    actorName: account.name,
    role: account.role,
    employeeId: account.id,
    loginId: account.loginId,
    departmentId: account.departmentId,
    sessionId,
  };
}

function getFirebaseWebApiKey(): string {
  const envKey = process.env.FIREBASE_API_KEY?.trim();
  if (envKey) return envKey;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    return (cfg.apiKey ?? '').trim();
  } catch {
    return '';
  }
}

export async function verifyFirebaseSuperAdminToken(idToken: string): Promise<VerifiedCaller | null> {
  if (!idToken || idToken.startsWith('dts.')) return null;
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.email || !user.emailVerified) return null;
    const normalizedEmail = user.email.trim().toLowerCase();
    if (!normalizedEmail.endsWith('@gmail.com') || normalizedEmail !== SUPER_ADMIN_GMAIL) {
      return null;
    }
    return {
      kind: 'firebase_super_admin',
      actorId: 'demo-admin',
      actorName: user.displayName?.trim() || 'Hardik Gautam',
      role: 'super_admin',
      email: normalizedEmail,
    };
  } catch {
    return null;
  }
}

export async function authenticateRequest(authHeader: string | undefined): Promise<VerifiedCaller | null> {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match?.[1]) return null;
  const token = match[1].trim();
  if (token.startsWith('dts.')) {
    return verifyCompanyBearerToken(token);
  }
  return verifyFirebaseSuperAdminToken(token);
}

export function isAdminCaller(caller: VerifiedCaller | null): boolean {
  if (!caller) return false;
  return caller.role === 'super_admin' || caller.role === 'director';
}

export function listPublicAccounts(): PublicAccountRecord[] {
  const store = ensureStoreLoaded();
  return store.accounts.map(sanitizeAccount);
}

export function listAuditLogs(limit = 60, employeeId?: string): StoredAuditLog[] {
  const store = ensureStoreLoaded();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 60));
  const filtered = employeeId
    ? store.auditLogs.filter((l) => l.employeeId === employeeId)
    : store.auditLogs;
  return filtered.slice(0, safeLimit);
}

export function generateNextEmployeeLoginId(): string {
  const store = ensureStoreLoaded();
  const existing = new Set(store.accounts.map((a) => normalizeLoginId(a.loginId)));
  for (let i = 101; i < 9999; i += 1) {
    const candidate = `DUSAD${String(i).padStart(3, '0')}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `DUSAD${Date.now().toString().slice(-4)}`;
}

export function createCompanyAccount(
  payload: {
    loginId?: string;
    initialPassword?: string;
    name?: string;
    departmentId?: string;
    departmentName?: string;
    subDepartment?: string;
    designation?: string;
    role?: string;
    email?: string;
    phone?: string;
    employeeCode?: string;
    managerId?: string | null;
    teamLeaderId?: string | null;
    mustChangePassword?: boolean;
  },
  caller: VerifiedCaller
): { ok: boolean; employee?: PublicAccountRecord; message?: string; status?: number } {
  const rawLoginId = payload.loginId?.trim() || generateNextEmployeeLoginId();
  const idCheck = validateCompanyLoginId(rawLoginId);
  if (!idCheck.valid) {
    return { ok: false, status: 400, message: idCheck.error ?? 'Invalid Company Login ID.' };
  }
  const pwdCheck = validatePasswordPolicy(payload.initialPassword ?? '');
  if (!pwdCheck.valid) {
    return { ok: false, status: 400, message: pwdCheck.error ?? 'Invalid initial password.' };
  }
  const name = (payload.name ?? '').trim();
  if (!name || name.length > 120) {
    return { ok: false, status: 400, message: 'Employee full name is required (max 120 characters).' };
  }
  const departmentId = (payload.departmentId ?? '').trim();
  if (!departmentId) {
    return { ok: false, status: 400, message: 'Please select a department.' };
  }
  const role = (payload.role ?? 'employee') as UserRole;
  if (!ALLOWED_ROLES.includes(role)) {
    return { ok: false, status: 400, message: 'Select one of the 6 approved company roles.' };
  }
  if (role === 'super_admin' && caller.role !== 'super_admin') {
    return { ok: false, status: 403, message: 'Only Super Admin can assign the Super Administrator role.' };
  }

  const store = ensureStoreLoaded();
  if (store.accounts.some((a) => normalizeLoginId(a.loginId) === idCheck.normalized)) {
    return { ok: false, status: 409, message: `Login ID "${idCheck.normalized}" is already in use.` };
  }

  const now = new Date().toISOString();
  const empId = `EMP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const employeeCode = (payload.employeeCode?.trim() || idCheck.normalized).slice(0, 40);

  const record: StoredAccountRecord = {
    id: empId,
    employeeCode,
    loginId: idCheck.normalized,
    name,
    email: (payload.email ?? '').trim().slice(0, 180),
    phone: (payload.phone ?? '').trim().slice(0, 30),
    departmentId,
    departmentName: payload.departmentName?.trim() || undefined,
    subDepartment: payload.subDepartment?.trim() || null,
    designation: (payload.designation ?? '').trim().slice(0, 120),
    role,
    managerId: payload.managerId?.trim() || null,
    teamLeaderId: payload.teamLeaderId?.trim() || null,
    active: true,
    archived: false,
    isLocked: false,
    lockedAt: null,
    lockedReason: null,
    lockedUntil: null,
    failedLoginCount: 0,
    mustChangePassword: payload.mustChangePassword !== false,
    lastLoginAt: null,
    passwordChangedAt: now,
    createdAt: now,
    updatedAt: now,
    passwordHash: hashPassword(payload.initialPassword ?? ''),
    tokenVersion: 1,
  };

  store.accounts.unshift(record);
  appendAudit(store, {
    eventType: 'account_created',
    success: true,
    employeeId: record.id,
    employeeName: record.name,
    loginId: record.loginId,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: `Created ${role} account with temporary password required to change=${record.mustChangePassword}.`,
  });
  saveStore(store);

  return { ok: true, employee: sanitizeAccount(record) };
}

export function authenticateCompanyLogin(
  loginIdRaw: string,
  password: string
): {
  ok: boolean;
  code?: string;
  message?: string;
  status?: number;
  sessionToken?: string;
  expiresAt?: string;
  employee?: PublicAccountRecord;
  mustChangePassword?: boolean;
} {
  const loginId = normalizeLoginId(loginIdRaw ?? '');
  if (!loginId || !password) {
    return {
      ok: false,
      status: 400,
      code: 'missing_credentials',
      message: 'Enter both your Company Login ID and password.',
    };
  }

  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => normalizeLoginId(a.loginId) === loginId);
  if (!account) {
    appendAudit(store, {
      eventType: 'login_failed',
      success: false,
      loginId,
      reason: 'Unknown Company Login ID.',
    });
    saveStore(store);
    return {
      ok: false,
      status: 401,
      code: 'invalid_credentials',
      message: 'Invalid Company Login ID or password.',
    };
  }

  if (!account.active || account.archived) {
    appendAudit(store, {
      eventType: 'login_blocked',
      success: false,
      employeeId: account.id,
      employeeName: account.name,
      loginId: account.loginId,
      reason: 'Account is deactivated or archived.',
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      code: 'account_deactivated',
      message: 'This account has been deactivated. Contact your administrator.',
    };
  }

  if (account.isLocked) {
    appendAudit(store, {
      eventType: 'login_blocked',
      success: false,
      employeeId: account.id,
      employeeName: account.name,
      loginId: account.loginId,
      reason: account.lockedReason || 'Account locked by administrator.',
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      code: 'account_locked',
      message: 'This account is locked. Contact your administrator to unlock it.',
    };
  }

  if (account.lockedUntil && Date.parse(account.lockedUntil) > Date.now()) {
    appendAudit(store, {
      eventType: 'login_blocked',
      success: false,
      employeeId: account.id,
      employeeName: account.name,
      loginId: account.loginId,
      reason: 'Temporary failed-attempt lockout active.',
    });
    saveStore(store);
    return {
      ok: false,
      status: 429,
      code: 'account_temp_locked',
      message: 'Too many failed attempts. Please try again later or ask an administrator to unlock your account.',
    };
  }

  if (!verifyPassword(password, account.passwordHash)) {
    const policy = sanitizeCompanyAuthPolicy(store.policy);
    account.failedLoginCount = (account.failedLoginCount || 0) + 1;
    account.updatedAt = new Date().toISOString();
    if (account.failedLoginCount >= policy.maxFailedLoginAttempts) {
      account.lockedUntil = new Date(
        Date.now() + policy.lockoutMinutes * 60 * 1000
      ).toISOString();
    }
    appendAudit(store, {
      eventType: 'login_failed',
      success: false,
      employeeId: account.id,
      employeeName: account.name,
      loginId: account.loginId,
      reason: `Wrong password (attempt ${account.failedLoginCount}).`,
    });
    saveStore(store);
    return {
      ok: false,
      status: 401,
      code: 'invalid_credentials',
      message: 'Invalid Company Login ID or password.',
    };
  }

  const now = new Date().toISOString();
  account.failedLoginCount = 0;
  account.lockedUntil = null;
  account.lastLoginAt = now;
  account.updatedAt = now;
  appendAudit(store, {
    eventType: 'login_success',
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    reason: 'Signed in with Company Login ID.',
  });
  saveStore(store);

  const session = issueSessionForAccount(account);
  return {
    ok: true,
    sessionToken: session.token,
    expiresAt: session.expiresAt,
    employee: sanitizeAccount(account),
    mustChangePassword: account.mustChangePassword,
  };
}

export function resetEmployeePasswordByAdmin(
  payload: {
    employeeId?: string;
    newPassword?: string;
    confirmPassword?: string;
    mustChangePassword?: boolean;
    revokeSessions?: boolean;
  },
  caller: VerifiedCaller
): {
  ok: boolean;
  status?: number;
  message?: string;
  employee?: PublicAccountRecord;
  sessionsRevoked?: boolean;
  sessionRevocationNote?: string;
} {
  const check = validateAdminPasswordResetInputs({
    newPassword: payload.newPassword ?? '',
    confirmPassword: payload.confirmPassword ?? '',
  });
  if (!check.valid) {
    return { ok: false, status: 400, message: check.error ?? 'Invalid password input.' };
  }
  const employeeId = (payload.employeeId ?? '').trim();
  if (!employeeId) {
    return { ok: false, status: 400, message: 'Employee ID is required.' };
  }

  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Employee login account not found on the server.' };
  }

  const now = new Date().toISOString();
  account.passwordHash = hashPassword(payload.newPassword ?? '');
  account.mustChangePassword = payload.mustChangePassword !== false;
  account.passwordChangedAt = now;
  account.failedLoginCount = 0;
  account.lockedUntil = null;
  account.updatedAt = now;

  let revokedCount = 0;
  if (payload.revokeSessions !== false) {
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    revokedCount = revokeAllSessionsForEmployee(account.id);
  }

  appendAudit(store, {
    eventType: 'password_reset_by_admin',
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: `Admin reset password (mustChange=${account.mustChangePassword}, sessionsRevoked=${payload.revokeSessions !== false}).`,
  });
  saveStore(store);

  return {
    ok: true,
    employee: sanitizeAccount(account),
    sessionsRevoked: payload.revokeSessions !== false,
    sessionRevocationNote:
      payload.revokeSessions !== false
        ? `Revoked ${revokedCount} active session(s) immediately.`
        : 'Existing sessions were kept active.',
  };
}

export function changeOwnCompanyPassword(
  payload: { currentPassword?: string; newPassword?: string },
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; mustChangePassword?: boolean } {
  if (caller.kind !== 'company_session' || !caller.employeeId) {
    return {
      ok: false,
      status: 400,
      message: 'Super Admin Gmail accounts manage their password directly inside Google Account settings.',
    };
  }
  const pwdCheck = validatePasswordPolicy(payload.newPassword ?? '');
  if (!pwdCheck.valid) {
    return { ok: false, status: 400, message: pwdCheck.error ?? 'New password does not meet requirements.' };
  }
  if (
    payload.currentPassword !== undefined &&
    payload.currentPassword !== '' &&
    payload.currentPassword === (payload.newPassword ?? '')
  ) {
    return { ok: false, status: 400, message: 'New password must differ from your current password.' };
  }

  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === caller.employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Account not found.' };
  }
  const policy = sanitizeCompanyAuthPolicy(store.policy);
  if (!account.mustChangePassword && !policy.employeePasswordChangeEnabled) {
    return {
      ok: false,
      status: 403,
      message: 'Self-service password change is currently disabled by administrator policy.',
    };
  }
  if (!account.mustChangePassword) {
    if (!payload.currentPassword) {
      return { ok: false, status: 400, message: 'Enter your current password to set a new password.' };
    }
    if (!verifyPassword(payload.currentPassword, account.passwordHash)) {
      return { ok: false, status: 401, message: 'Current password is incorrect.' };
    }
  } else if (verifyPassword(payload.newPassword ?? '', account.passwordHash)) {
    return { ok: false, status: 400, message: 'Choose a new password different from your temporary password.' };
  }

  const now = new Date().toISOString();
  account.passwordHash = hashPassword(payload.newPassword ?? '');
  account.mustChangePassword = false;
  account.passwordChangedAt = now;
  account.updatedAt = now;
  appendAudit(store, {
    eventType: 'password_changed',
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    actorEmployeeId: account.id,
    actorName: account.name,
    reason: 'Employee changed their own password.',
  });
  saveStore(store);

  return { ok: true, mustChangePassword: false };
}

export function updateAccountStatusByAdmin(
  payload: { employeeId?: string; action?: string; reason?: string },
  caller: VerifiedCaller
): {
  ok: boolean;
  status?: number;
  message?: string;
  employee?: PublicAccountRecord;
  sessionsRevoked?: boolean;
  sessionRevocationNote?: string;
} {
  const employeeId = (payload.employeeId ?? '').trim();
  const action = payload.action;
  if (!employeeId || !action || !['activate', 'deactivate', 'lock', 'unlock'].includes(action)) {
    return { ok: false, status: 400, message: 'Valid employeeId and action are required.' };
  }
  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Employee account not found.' };
  }

  const now = new Date().toISOString();
  let sessionsRevoked = false;
  let revokedCount = 0;
  let eventType: AuthLoginAuditEventType = 'account_activated';

  if (action === 'activate') {
    account.active = true;
    account.archived = false;
    eventType = 'account_activated';
  } else if (action === 'deactivate') {
    account.active = false;
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    revokedCount = revokeAllSessionsForEmployee(account.id);
    sessionsRevoked = true;
    eventType = 'account_deactivated';
  } else if (action === 'lock') {
    account.isLocked = true;
    account.lockedAt = now;
    account.lockedReason = (payload.reason ?? '').trim().slice(0, 240) || 'Locked by administrator.';
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    revokedCount = revokeAllSessionsForEmployee(account.id);
    sessionsRevoked = true;
    eventType = 'account_locked';
  } else if (action === 'unlock') {
    account.isLocked = false;
    account.lockedAt = null;
    account.lockedReason = null;
    account.lockedUntil = null;
    account.failedLoginCount = 0;
    eventType = 'account_unlocked';
  }

  account.updatedAt = now;
  appendAudit(store, {
    eventType,
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: (payload.reason ?? '').trim().slice(0, 240) || `Admin performed ${action}.`,
  });
  saveStore(store);

  return {
    ok: true,
    employee: sanitizeAccount(account),
    sessionsRevoked,
    sessionRevocationNote: sessionsRevoked
      ? `Revoked ${revokedCount} active session(s).`
      : undefined,
  };
}

export function updateAccountAccessByAdmin(
  payload: {
    employeeId?: string;
    name?: string;
    phone?: string;
    role?: string;
    departmentId?: string;
    subDepartment?: string | null;
    designation?: string;
    email?: string;
  },
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; employee?: PublicAccountRecord } {
  const employeeId = (payload.employeeId ?? '').trim();
  if (!employeeId) {
    return { ok: false, status: 400, message: 'Employee ID is required.' };
  }
  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Employee account not found.' };
  }
  if (payload.name !== undefined) {
    const trimmedName = payload.name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      return { ok: false, status: 400, message: 'Employee full name is required (max 120 characters).' };
    }
    account.name = trimmedName;
  }
  if (payload.phone !== undefined) {
    account.phone = payload.phone.trim().slice(0, 30);
  }
  if (payload.role) {
    const nextRole = payload.role as UserRole;
    if (!ALLOWED_ROLES.includes(nextRole)) {
      return { ok: false, status: 400, message: 'Invalid role selected.' };
    }
    if (nextRole === 'super_admin' && caller.role !== 'super_admin') {
      return { ok: false, status: 403, message: 'Only Super Admin can assign the Super Administrator role.' };
    }
    account.role = nextRole;
  }
  if (payload.departmentId?.trim()) account.departmentId = payload.departmentId.trim();
  if (payload.subDepartment !== undefined) account.subDepartment = payload.subDepartment?.trim() || null;
  if (payload.designation !== undefined) account.designation = payload.designation.trim().slice(0, 120);
  if (payload.email !== undefined) account.email = payload.email.trim().slice(0, 180);

  account.updatedAt = new Date().toISOString();
  appendAudit(store, {
    eventType: 'role_or_dept_updated',
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: `Updated profile/access: name=${account.name}, role=${account.role}, dept=${account.departmentId}.`,
  });
  saveStore(store);

  return { ok: true, employee: sanitizeAccount(account) };
}

export function recordForgotPasswordRequest(
  loginIdRaw: string,
  note?: string
): { ok: boolean; status?: number; message?: string } {
  const store = ensureStoreLoaded();
  const policy = sanitizeCompanyAuthPolicy(store.policy);
  if (!policy.forgotPasswordEnabled) {
    return {
      ok: false,
      status: 403,
      message: 'Self-service password reset requests are disabled by administrator policy. Contact your administrator directly.',
    };
  }
  const loginId = normalizeLoginId(loginIdRaw ?? '');
  if (!loginId) {
    return {
      ok: true,
      message:
        'If that Company Login ID exists, a password reset request has been logged for your administrator.',
    };
  }
  const account = store.accounts.find((a) => normalizeLoginId(a.loginId) === loginId);
  appendAudit(store, {
    eventType: 'forgot_password_requested',
    success: true,
    employeeId: account?.id,
    employeeName: account?.name,
    loginId,
    reason: (note ?? '').trim().slice(0, 200) || 'Employee requested password reset from Sign In screen.',
  });
  saveStore(store);
  return {
    ok: true,
    message:
      'If that Company Login ID exists, a password reset request has been logged for your administrator.',
  };
}

export function revokeEmployeeSessionsByAdmin(
  employeeId: string,
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; revokedCount?: number } {
  const store = ensureStoreLoaded();
  const account = store.accounts.find((a) => a.id === employeeId);
  if (!account) {
    return { ok: false, status: 404, message: 'Employee account not found.' };
  }
  account.tokenVersion = (account.tokenVersion || 1) + 1;
  account.updatedAt = new Date().toISOString();
  const revokedCount = revokeAllSessionsForEmployee(account.id);
  appendAudit(store, {
    eventType: 'account_locked',
    success: true,
    employeeId: account.id,
    employeeName: account.name,
    loginId: account.loginId,
    actorEmployeeId: caller.actorId,
    actorName: caller.actorName,
    reason: `Admin terminated ${revokedCount} active session(s).`,
  });
  saveStore(store);
  return { ok: true, revokedCount };
}
