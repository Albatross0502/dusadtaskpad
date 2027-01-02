/**
 * Phase 22 — Employee Login History pure helpers.
 *
 * Security & privacy rules:
 *  - Restricted strictly to Director and Super Administrator roles.
 *  - Never stores, accepts, or exports employee passwords or hashes.
 *  - Honest session reporting: shows current browser session where available,
 *    never fabricates remote multi-device sessions.
 */

import type { EmployeeRecord, UserRole } from '../types/domain';
import type { AuthAuditLogItem } from '../lib/auth/companyAuthClient';
import { buildPerformanceCsv } from './performance';
import type { FailedLoginRecord } from './reliability';

export const LOGIN_HISTORY_RETENTION_DAYS = 90;

export type LoginAccountStatus =
  | 'Active'
  | 'Reset Required'
  | 'Temp Locked'
  | 'Locked'
  | 'Deactivated'
  | 'Archived';

export interface EmployeeLoginSummaryRow {
  employeeId: string;
  employeeCode: string;
  loginId: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId: string;
  accountStatus: LoginAccountStatus;
  active: boolean;
  lastLoginAt: string | null;
  failedLoginCount: number;
  passwordChangedAt: string | null;
  activeSessionInfo: string;
  suspicious: boolean;
  suspiciousReasons: string[];
  latestFailedAt: string | null;
}

export interface LoginHistoryFilters {
  query: string;
  employeeId: string;
  status: 'All' | LoginAccountStatus;
  dateFrom: string;
  dateTo: string;
  suspiciousOnly: boolean;
}

export interface LoginHistoryKpis {
  totalAccounts: number;
  signedInCount: number;
  totalFailedAttempts: number;
  suspiciousAccounts: number;
}

export interface LoginAuditEventRow {
  id: string;
  timestamp: string;
  eventType: string;
  loginId: string;
  employeeName: string;
  success: boolean;
  suspicious: boolean;
  reason: string;
  source: 'Live Backend' | 'Local Browser Preview';
}

export function canViewLoginHistory(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function getDefaultLoginHistoryFilters(): LoginHistoryFilters {
  return {
    query: '',
    employeeId: 'All',
    status: 'All',
    dateFrom: '',
    dateTo: '',
    suspiciousOnly: false,
  };
}

function toDateOnly(iso: string | null | undefined): string {
  if (!iso) return '';
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function resolveAccountStatus(emp: EmployeeRecord, nowMs: number): LoginAccountStatus {
  if (emp.archived) return 'Archived';
  if (emp.isLocked) return 'Locked';
  if (emp.lockedUntil && Date.parse(emp.lockedUntil) > nowMs) return 'Temp Locked';
  if (!emp.active) return 'Deactivated';
  if (emp.mustChangePassword) return 'Reset Required';
  return 'Active';
}

export function filterByRetentionWindow<T extends { timestamp: string }>(
  items: T[],
  retentionDays: number = LOGIN_HISTORY_RETENTION_DAYS,
  nowMs: number = Date.now()
): T[] {
  const cutoffMs = nowMs - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  return items.filter((item) => {
    const parsed = Date.parse(item.timestamp.replace(' ', 'T'));
    if (!Number.isFinite(parsed)) return true;
    return parsed >= cutoffMs;
  });
}

export function buildEmployeeLoginSummaries(
  employees: EmployeeRecord[],
  failedAttempts: FailedLoginRecord[],
  auditLogs: AuthAuditLogItem[] = [],
  options?: { nowMs?: number; currentUserId?: string; currentDeviceLabel?: string }
): EmployeeLoginSummaryRow[] {
  const nowMs = options?.nowMs ?? Date.now();
  const deviceLabel = options?.currentDeviceLabel || 'Current browser session';

  return employees
    .map((emp) => {
      const idKey = (emp.loginId || '').toLowerCase();
      const emailKey = (emp.email || '').toLowerCase();
      const codeKey = (emp.employeeCode || '').toLowerCase();

      const matchingLocalFails = failedAttempts.filter((f) => {
        const key = f.email.trim().toLowerCase();
        return key === emailKey || (idKey && key === idKey) || (codeKey && key === codeKey);
      });

      const matchingAuditFails = auditLogs.filter(
        (log) =>
          !log.success &&
          (log.employeeId === emp.id ||
            (idKey && (log.loginId ?? '').toLowerCase() === idKey))
      );

      const latestAuditSuccess = auditLogs
        .filter(
          (log) =>
            log.eventType === 'login_success' &&
            (log.employeeId === emp.id ||
              (idKey && (log.loginId ?? '').toLowerCase() === idKey))
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

      const latestFailedAt =
        [...matchingLocalFails.map((f) => f.timestamp), ...matchingAuditFails.map((a) => a.createdAt)]
          .sort((a, b) => b.localeCompare(a))[0] ?? null;

      const failedLoginCount = Math.max(
        emp.failedLoginCount ?? 0,
        matchingLocalFails.length + matchingAuditFails.length
      );

      const accountStatus = resolveAccountStatus(emp, nowMs);
      const suspiciousReasons: string[] = [];
      if (accountStatus === 'Locked' || accountStatus === 'Temp Locked') {
        suspiciousReasons.push('Account locked');
      }
      if (failedLoginCount >= 3) {
        suspiciousReasons.push(`Repeated failed attempts (${failedLoginCount})`);
      } else if (matchingAuditFails.some((l) => l.eventType === 'login_blocked')) {
        suspiciousReasons.push('Blocked login attempt');
      }
      if (emp.mustChangePassword && emp.active) {
        suspiciousReasons.push('Password reset required');
      }

      const lastLoginAt = emp.lastLoginAt ?? latestAuditSuccess?.createdAt ?? null;
      const isCurrentUser = options?.currentUserId && emp.id === options.currentUserId;
      const activeSessionInfo = isCurrentUser
        ? `Active · ${deviceLabel}`
        : 'Tracked on live backend';

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        loginId: emp.loginId || emp.employeeCode,
        name: emp.name,
        email: emp.email,
        role: emp.role,
        departmentId: emp.departmentId,
        accountStatus,
        active: emp.active && !emp.archived,
        lastLoginAt,
        failedLoginCount,
        passwordChangedAt: emp.passwordChangedAt ?? null,
        activeSessionInfo,
        suspicious: suspiciousReasons.length > 0,
        suspiciousReasons,
        latestFailedAt,
      };
    })
    .sort((a, b) => {
      if (a.suspicious !== b.suspicious) return a.suspicious ? -1 : 1;
      if (b.failedLoginCount !== a.failedLoginCount) return b.failedLoginCount - a.failedLoginCount;
      return (b.lastLoginAt ?? '').localeCompare(a.lastLoginAt ?? '') || a.name.localeCompare(b.name);
    });
}

export function mergeLoginAuditEvents(
  auditLogs: AuthAuditLogItem[],
  failedAttempts: FailedLoginRecord[],
  retentionDays: number = LOGIN_HISTORY_RETENTION_DAYS,
  nowMs: number = Date.now()
): LoginAuditEventRow[] {
  const fromBackend: LoginAuditEventRow[] = auditLogs.map((log) => ({
    id: log.id,
    timestamp: log.createdAt,
    eventType: log.eventType,
    loginId: log.loginId ?? '—',
    employeeName: log.employeeName ?? '—',
    success: log.success,
    suspicious:
      !log.success || log.eventType === 'login_blocked' || log.eventType === 'account_locked',
    reason: log.reason ?? '—',
    source: 'Live Backend',
  }));

  const fromLocal: LoginAuditEventRow[] = failedAttempts.map((f) => ({
    id: f.id,
    timestamp: f.timestamp,
    eventType: 'login_failed',
    loginId: f.email,
    employeeName: '—',
    success: false,
    suspicious: true,
    reason: f.reason,
    source: 'Local Browser Preview',
  }));

  const merged = [...fromBackend, ...fromLocal].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  return filterByRetentionWindow(merged, retentionDays, nowMs);
}

export function filterLoginSummaries(
  rows: EmployeeLoginSummaryRow[],
  filters: LoginHistoryFilters
): EmployeeLoginSummaryRow[] {
  const q = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.employeeId !== 'All' && row.employeeId !== filters.employeeId) return false;
    if (filters.status !== 'All' && row.accountStatus !== filters.status) return false;
    if (filters.suspiciousOnly && !row.suspicious) return false;

    if (filters.dateFrom || filters.dateTo) {
      const candidateDates = [
        toDateOnly(row.lastLoginAt),
        toDateOnly(row.passwordChangedAt),
        toDateOnly(row.latestFailedAt),
      ].filter(Boolean);
      if (candidateDates.length === 0) return false;
      const inRange = candidateDates.some((d) => {
        if (filters.dateFrom && d < filters.dateFrom) return false;
        if (filters.dateTo && d > filters.dateTo) return false;
        return true;
      });
      if (!inRange) return false;
    }

    if (q) {
      const hay = `${row.name} ${row.employeeCode} ${row.loginId} ${row.email} ${row.accountStatus} ${row.suspiciousReasons.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterLoginAuditEvents(
  events: LoginAuditEventRow[],
  filters: LoginHistoryFilters
): LoginAuditEventRow[] {
  const q = filters.query.trim().toLowerCase();
  return events.filter((ev) => {
    if (filters.suspiciousOnly && !ev.suspicious) return false;
    const evDate = toDateOnly(ev.timestamp);
    if (filters.dateFrom && (!evDate || evDate < filters.dateFrom)) return false;
    if (filters.dateTo && (!evDate || evDate > filters.dateTo)) return false;
    if (q) {
      const hay = `${ev.loginId} ${ev.employeeName} ${ev.eventType} ${ev.reason} ${ev.source}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function summarizeLoginHistoryKpis(
  rows: EmployeeLoginSummaryRow[],
  events: LoginAuditEventRow[]
): LoginHistoryKpis {
  return {
    totalAccounts: rows.length,
    signedInCount: rows.filter((r) => Boolean(r.lastLoginAt)).length,
    totalFailedAttempts: Math.max(
      rows.reduce((sum, r) => sum + r.failedLoginCount, 0),
      events.filter((e) => !e.success).length
    ),
    suspiciousAccounts: rows.filter((r) => r.suspicious).length,
  };
}

/**
 * Generates an RFC-4180 formula-safe CSV export containing zero password values.
 */
export function buildLoginHistoryCsv(rows: EmployeeLoginSummaryRow[]): string {
  const headers = [
    'Employee ID',
    'Login ID',
    'Name',
    'Account Status',
    'Last Successful Login',
    'Failed Attempts',
    'Password Changed Date',
    'Active Session / Device',
    'Suspicious Flags',
  ];
  const dataRows = rows.map((r) => [
    r.employeeCode,
    r.loginId,
    r.name,
    r.accountStatus,
    r.lastLoginAt ?? 'Not Recorded',
    r.failedLoginCount,
    r.passwordChangedAt ?? 'Not Recorded',
    r.activeSessionInfo,
    r.suspiciousReasons.length > 0 ? r.suspiciousReasons.join('; ') : 'None',
  ]);
  return buildPerformanceCsv(headers, dataRows);
}
