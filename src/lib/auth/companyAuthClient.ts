/**
 * DUSAD TASKPAD — Client Wrapper for Server-Side Company Login ID Auth APIs
 *
 * Security rules:
 *  - Never verifies passwords in the browser.
 *  - Never exposes or stores internal auth emails.
 *  - Attaches a bearer access token when a server auth session is active.
 */

import type {
  AuthLoginAuditEventType,
  DemoUser,
  EmployeeRecord,
  UserRole,
} from '../../types/domain';
import { DEFAULT_COMPANY_AUTH_POLICY, type CompanyAuthPolicyConfig } from '../../utils/companyAuth';
import { auth } from '../firebase/config';

/** In-memory only: never persisted to localStorage or sessionStorage. */
let inMemoryCompanyToken: string | null = null;

export function getInMemoryCompanyToken(): string | null {
  return inMemoryCompanyToken;
}

export function clearInMemoryCompanyToken(): void {
  inMemoryCompanyToken = null;
}

export function hasLiveAdminAuth(): boolean {
  return Boolean(inMemoryCompanyToken || auth.currentUser);
}

export interface PublicAuthPolicyResponse extends CompanyAuthPolicyConfig {
  ok: boolean;
  serverAuthConfigured: boolean;
}

export interface SanitizedServerEmployee {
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
  createdAt?: string;
  authRef?: string;
}

export interface CompanyLoginApiResult {
  ok: boolean;
  user?: DemoUser;
  employee?: EmployeeRecord;
  mustChangePassword?: boolean;
  code?: string;
  message?: string;
}

export interface AuthAuditLogItem {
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

const ROLE_LABELS: Record<UserRole, string> = {
  director: 'Director',
  super_admin: 'Super Administrator',
  department_manager: 'Department Manager',
  team_leader: 'Team Leader',
  employee: 'Employee',
  reviewer: 'Authorised Reviewer',
};

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function mapServerEmployeeToDomain(emp: SanitizedServerEmployee): EmployeeRecord {
  return {
    id: emp.id,
    employeeCode: emp.employeeCode,
    loginId: emp.loginId ?? undefined,
    name: emp.name,
    email: emp.email ?? '',
    phone: emp.phone ?? '',
    departmentId: emp.departmentId,
    subDepartment: emp.subDepartment ?? undefined,
    designation: emp.designation ?? '',
    role: emp.role,
    managerId: emp.managerId,
    teamLeaderId: emp.teamLeaderId,
    active: emp.active,
    archived: emp.archived || undefined,
    isLocked: emp.isLocked || undefined,
    lockedAt: emp.lockedAt ?? undefined,
    lockedReason: emp.lockedReason ?? undefined,
    lockedUntil: emp.lockedUntil ?? undefined,
    failedLoginCount: emp.failedLoginCount,
    mustChangePassword: emp.mustChangePassword || undefined,
    lastLoginAt: emp.lastLoginAt ?? undefined,
    passwordChangedAt: emp.passwordChangedAt ?? undefined,
    createdAt: emp.createdAt ?? undefined,
    authRef: emp.authRef ?? undefined,
  };
}

function mapServerEmployeeToDemoUser(emp: SanitizedServerEmployee, departmentName: string): DemoUser {
  return {
    id: emp.id,
    name: emp.name,
    email: emp.email ?? '',
    password: '',
    role: emp.role,
    roleLabel: ROLE_LABELS[emp.role] ?? emp.role,
    department: departmentName || emp.departmentId,
    designation: emp.designation ?? '',
    initials: computeInitials(emp.name),
  };
}

async function getBearerAuthHeaders(): Promise<Record<string, string> | null> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        return {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        };
      }
    } catch {
      // Fall through to in-memory company session token
    }
  }
  if (inMemoryCompanyToken) {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryCompanyToken}`,
    };
  }
  return null;
}

export async function fetchPublicAuthPolicy(): Promise<PublicAuthPolicyResponse> {
  try {
    const res = await fetch('/api/auth/policy', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        ok: false,
        serverAuthConfigured: false,
        ...DEFAULT_COMPANY_AUTH_POLICY,
      };
    }
    const data = (await res.json()) as Partial<PublicAuthPolicyResponse>;
    return {
      ok: Boolean(data.ok),
      serverAuthConfigured: Boolean(data.serverAuthConfigured),
      forgotPasswordEnabled:
        typeof data.forgotPasswordEnabled === 'boolean'
          ? data.forgotPasswordEnabled
          : DEFAULT_COMPANY_AUTH_POLICY.forgotPasswordEnabled,
      employeePasswordChangeEnabled:
        typeof data.employeePasswordChangeEnabled === 'boolean'
          ? data.employeePasswordChangeEnabled
          : DEFAULT_COMPANY_AUTH_POLICY.employeePasswordChangeEnabled,
      maxFailedLoginAttempts:
        typeof data.maxFailedLoginAttempts === 'number'
          ? data.maxFailedLoginAttempts
          : DEFAULT_COMPANY_AUTH_POLICY.maxFailedLoginAttempts,
      lockoutMinutes:
        typeof data.lockoutMinutes === 'number'
          ? data.lockoutMinutes
          : DEFAULT_COMPANY_AUTH_POLICY.lockoutMinutes,
    };
  } catch {
    return {
      ok: false,
      serverAuthConfigured: false,
      ...DEFAULT_COMPANY_AUTH_POLICY,
    };
  }
}

export async function signInWithCompanyId(
  loginId: string,
  password: string
): Promise<CompanyLoginApiResult> {
  try {
    const res = await fetch('/api/auth/company-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ loginId, password }),
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isJson = contentType.includes('application/json');
    const data = isJson
      ? ((await res.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          message?: string;
          session?: { access_token?: string; refresh_token?: string };
          employee?: SanitizedServerEmployee;
          departmentName?: string;
          mustChangePassword?: boolean;
        })
      : {};

    if (!isJson) {
      return {
        ok: false,
        code: 'server_unreachable',
        message:
          'Company Login ID sign-in is not active in browser preview mode. Use Super Admin Gmail Sign-In or Instant Preview Access below.',
      };
    }

    if (!res.ok || !data.ok || !data.employee) {
      return {
        ok: false,
        code: data.code ?? 'invalid_credentials',
        message: data.message ?? 'Invalid Company Login ID or password.',
      };
    }

    if (data.session?.access_token) {
      inMemoryCompanyToken = data.session.access_token;
    }
    const employee = mapServerEmployeeToDomain(data.employee);
    const departmentName = data.departmentName ?? data.employee.departmentName ?? employee.departmentId;
    return {
      ok: true,
      user: mapServerEmployeeToDemoUser(data.employee, departmentName),
      employee,
      mustChangePassword: Boolean(data.mustChangePassword ?? data.employee.mustChangePassword),
    };
  } catch {
    return {
      ok: false,
      code: 'network_error',
      message: 'Unable to reach the authentication server. Check your connection and try again.',
    };
  }
}

export async function submitForgotPasswordRequest(
  loginId: string,
  note?: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch('/api/auth/forgot-password-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ loginId, note }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return {
      ok: Boolean(res.ok && data.ok),
      message:
        data.message ??
        (res.ok
          ? 'If that Company Login ID exists, a password reset request has been logged for your administrator.'
          : 'Unable to submit reset request right now.'),
    };
  } catch {
    return {
      ok: false,
      message: 'Unable to reach the server. Please try again.',
    };
  }
}

export async function changeOwnPassword(params: {
  currentPassword?: string;
  newPassword: string;
}): Promise<{ ok: boolean; message?: string; mustChangePassword?: boolean }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) {
    return { ok: false, message: 'No active signed-in session found.' };
  }
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      mustChangePassword?: boolean;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message ?? 'Could not update password.' };
    }
    return {
      ok: true,
      mustChangePassword: Boolean(data.mustChangePassword),
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server. Please try again.' };
  }
}

export async function adminCreateEmployeeAccount(payload: {
  loginId: string;
  initialPassword: string;
  name: string;
  departmentId: string;
  subDepartment?: string;
  designation?: string;
  role: UserRole;
  email?: string;
  phone?: string;
  employeeCode?: string;
  managerId?: string | null;
  teamLeaderId?: string | null;
  mustChangePassword?: boolean;
}): Promise<{ ok: boolean; employee?: EmployeeRecord; message?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator session required.' };
  try {
    const res = await fetch('/api/admin/accounts/create', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      employee?: SanitizedServerEmployee;
      message?: string;
    };
    if (!res.ok || !data.ok || !data.employee) {
      return { ok: false, message: data.message ?? 'Could not create employee account.' };
    }
    return { ok: true, employee: mapServerEmployeeToDomain(data.employee) };
  } catch {
    return { ok: false, message: 'Unable to reach the server. Please try again.' };
  }
}

export async function adminResetEmployeePassword(payload: {
  employeeId: string;
  newPassword: string;
  confirmPassword: string;
  mustChangePassword: boolean;
  revokeSessions: boolean;
}): Promise<{
  ok: boolean;
  message?: string;
  sessionsRevoked?: boolean;
  sessionRevocationNote?: string;
}> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator session required.' };
  try {
    const res = await fetch('/api/admin/accounts/reset-password', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      sessionsRevoked?: boolean;
      sessionRevocationNote?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message ?? 'Could not reset password.' };
    }
    return {
      ok: true,
      sessionsRevoked: Boolean(data.sessionsRevoked),
      sessionRevocationNote: data.sessionRevocationNote,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server. Please try again.' };
  }
}

export async function adminUpdateAccountStatus(payload: {
  employeeId: string;
  action: 'activate' | 'deactivate' | 'lock' | 'unlock';
  reason?: string;
}): Promise<{
  ok: boolean;
  employee?: EmployeeRecord;
  message?: string;
  sessionsRevoked?: boolean;
  sessionRevocationNote?: string;
}> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator session required.' };
  try {
    const res = await fetch('/api/admin/accounts/status', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      employee?: SanitizedServerEmployee;
      message?: string;
      sessionsRevoked?: boolean;
      sessionRevocationNote?: string;
    };
    if (!res.ok || !data.ok || !data.employee) {
      return { ok: false, message: data.message ?? 'Could not update account status.' };
    }
    return {
      ok: true,
      employee: mapServerEmployeeToDomain(data.employee),
      sessionsRevoked: data.sessionsRevoked,
      sessionRevocationNote: data.sessionRevocationNote,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server. Please try again.' };
  }
}

export async function adminUpdateAccountAccess(payload: {
  employeeId: string;
  name?: string;
  phone?: string;
  role?: UserRole;
  departmentId?: string;
  subDepartment?: string | null;
  designation?: string;
  email?: string;
}): Promise<{ ok: boolean; employee?: EmployeeRecord; message?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator session required.' };
  try {
    const res = await fetch('/api/admin/accounts/update-access', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      employee?: SanitizedServerEmployee;
      message?: string;
    };
    if (!res.ok || !data.ok || !data.employee) {
      return { ok: false, message: data.message ?? 'Could not update role or department.' };
    }
    return { ok: true, employee: mapServerEmployeeToDomain(data.employee) };
  } catch {
    return { ok: false, message: 'Unable to reach the server. Please try again.' };
  }
}

export async function fetchAdminAuthAuditLogs(
  limit = 60,
  employeeId?: string
): Promise<{ ok: boolean; logs: AuthAuditLogItem[]; message?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, logs: [], message: 'Administrator session required.' };
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (employeeId) params.set('employeeId', employeeId);
    const res = await fetch(`/api/admin/accounts/audit-logs?${params.toString()}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      logs?: AuthAuditLogItem[];
      message?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, logs: [], message: data.message ?? 'Unable to load login audit logs.' };
    }
    return { ok: true, logs: Array.isArray(data.logs) ? data.logs : [] };
  } catch {
    return { ok: false, logs: [], message: 'Unable to reach the server. Please try again.' };
  }
}

export async function signOutCompanySession(): Promise<void> {
  const token = inMemoryCompanyToken;
  inMemoryCompanyToken = null;
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch {
    // Token already cleared from memory
  }
}

export async function fetchNextCompanyLoginId(): Promise<{ ok: boolean; nextLoginId?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false };
  try {
    const res = await fetch('/api/admin/accounts/next-id', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; nextLoginId?: string };
    return { ok: Boolean(data.ok), nextLoginId: data.nextLoginId };
  } catch {
    return { ok: false };
  }
}

export async function fetchServerCompanyAccounts(): Promise<{
  ok: boolean;
  accounts: EmployeeRecord[];
  message?: string;
}> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, accounts: [], message: 'Administrator sign-in required.' };
  try {
    const res = await fetch('/api/admin/accounts/list', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      accounts?: SanitizedServerEmployee[];
      message?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, accounts: [], message: data.message ?? 'Unable to load server accounts.' };
    }
    return {
      ok: true,
      accounts: Array.isArray(data.accounts) ? data.accounts.map(mapServerEmployeeToDomain) : [],
    };
  } catch {
    return { ok: false, accounts: [], message: 'Unable to reach the server.' };
  }
}

export async function adminRevokeEmployeeSessions(
  employeeId: string
): Promise<{ ok: boolean; revokedCount?: number; message?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator sign-in required.' };
  try {
    const res = await fetch('/api/admin/accounts/revoke-sessions', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ employeeId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      revokedCount?: number;
      message?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message ?? 'Unable to terminate sessions.' };
    }
    return { ok: true, revokedCount: data.revokedCount ?? 0 };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function adminUpdateAuthPolicy(
  patch: Partial<CompanyAuthPolicyConfig>
): Promise<{ ok: boolean; policy?: CompanyAuthPolicyConfig; message?: string }> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator sign-in required.' };
  try {
    const res = await fetch('/api/admin/auth/policy', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      policy?: CompanyAuthPolicyConfig;
      message?: string;
    };
    if (!res.ok || !data.ok || !data.policy) {
      return { ok: false, message: data.message ?? 'Unable to update authentication policy.' };
    }
    return { ok: true, policy: data.policy };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function fetchOwnCompanyProfile(): Promise<{
  ok: boolean;
  employee?: EmployeeRecord | null;
  message?: string;
}> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      employee?: SanitizedServerEmployee | null;
      message?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message ?? 'Unable to load your profile.' };
    }
    return {
      ok: true,
      employee: data.employee ? mapServerEmployeeToDomain(data.employee) : null,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}
