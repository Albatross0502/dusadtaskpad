import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Unlock,
  UserPlus,
} from 'lucide-react';
import {
  adminUpdateAccountStatus,
  fetchAdminAuthAuditLogs,
  type AuthAuditLogItem,
} from '../../lib/auth/companyAuthClient';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type { DemoDataset, DemoUser, EmployeeRecord, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS, type ActivityRouteId } from '../../utils/activity';
import type { AdminRouteId } from '../../utils/admin';
import { isAccountCurrentlyLocked } from '../../utils/companyAuth';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import {
  AdminEditAccessModal,
  AdminLockAccountModal,
  AdminResetPasswordModal,
  CreateCompanyAccountModal,
} from './AdminAccountModals';
import { AdminSubNav } from './AdminSubNav';
import { GoogleSheetsRegisterCard } from './GoogleSheetsRegisterCard';
import { EmployeeLoginHistoryCard } from './EmployeeLoginHistoryCard';
import { EmployeeExitManagementCard } from './EmployeeExitManagementCard';
import { SessionManagementCard } from './SessionManagementCard';
import type { SessionRegistryState } from '../../utils/sessionManagement';
import { SyncControlPanel } from './SyncControlPanel';
import { SuperAdminControlHub } from './SuperAdminControlHub';
import {
  enqueueSyncEvent,
  loadSyncQueue,
  saveSyncQueue,
  summarizeSyncQueue,
  type SyncEventType,
  type SyncQueueItem,
} from '../../lib/google/syncEngine';
import type { PasswordStatus } from '../../lib/firebase/authAccountsHelpers';
import type { SuperAdminTargetRouteId } from '../../utils/superAdminHub';

interface AdminUsersViewProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
  onNavigate: (
    routeId: AdminRouteId | ActivityRouteId | SuperAdminTargetRouteId
  ) => void;
  onToggleEmployeeActive: (employeeId: string) => void;
  onEmployeeAccountCreated?: (employee: EmployeeRecord) => void;
  onEmployeeAccountUpdated?: (employee: EmployeeRecord, notice: string) => void;
  todayIso?: string;
  onProcessEmployeeExit?: (input: {
    employeeId: string;
    exitDate: string;
    reason: string;
    reassignToEmployeeId?: string | null;
  }) => { ok: boolean; error?: string };
  onReactivateEmployee?: (employeeId: string) => { ok: boolean; error?: string };
  sessionRegistry?: SessionRegistryState;
  currentSessionId?: string;
  onTerminateEmployeeSessions?: (employeeId: string, employeeName: string) => void;
  onLogoutAllDevices?: () => void;
}

const AUDIT_EVENT_LABELS: Record<string, string> = {
  login_success: 'Login success',
  login_failed: 'Failed login',
  login_blocked: 'Login blocked',
  account_created: 'Account created',
  account_activated: 'Account activated',
  account_deactivated: 'Account deactivated',
  account_locked: 'Account locked',
  account_unlocked: 'Account unlocked',
  password_changed: 'Password changed',
  password_reset_by_admin: 'Password reset by admin',
  forgot_password_requested: 'Reset requested',
  role_or_dept_updated: 'Role/dept updated',
};

function getAccountStatusLabel(emp: EmployeeRecord): { label: string; className: string } {
  if (emp.archived) return { label: 'Archived', className: 'text-sage-700' };
  if (emp.isLocked) return { label: 'Locked', className: 'text-status-danger' };
  if (emp.lockedUntil && Date.parse(emp.lockedUntil) > Date.now()) {
    return { label: 'Temp locked', className: 'text-status-danger' };
  }
  if (!emp.active) return { label: 'Deactivated', className: 'text-status-danger' };
  if (emp.mustChangePassword) return { label: 'Active · Reset req.', className: 'text-dusad-warm-700' };
  return { label: 'Active', className: 'text-dusad-green-700' };
}

export function AdminUsersView({
  dataset,
  currentUser,
  onNavigate,
  onToggleEmployeeActive,
  onEmployeeAccountCreated,
  onEmployeeAccountUpdated,
  todayIso,
  onProcessEmployeeExit,
  onReactivateEmployee,
  sessionRegistry,
  currentSessionId,
  onTerminateEmployeeSessions,
  onLogoutAllDevices,
}: AdminUsersViewProps) {
  const supabaseEnabled = isSupabaseClientEnabled();
  const canManageAccounts =
    currentUser.role === 'director' || currentUser.role === 'super_admin';

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive' | 'Locked'>('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<EmployeeRecord | null>(null);
  const [lockTarget, setLockTarget] = useState<EmployeeRecord | null>(null);
  const [accessTarget, setAccessTarget] = useState<EmployeeRecord | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuthAuditLogItem[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>(() => loadSyncQueue());

  function recordSyncEvent(
    eventType: SyncEventType,
    emp: EmployeeRecord,
    passwordStatus?: PasswordStatus
  ) {
    setSyncQueue((prev) => {
      const { queue } = enqueueSyncEvent(prev, {
        eventType,
        entityId: emp.employeeCode || emp.id,
        entityLabel: `${emp.name} (${emp.employeeCode || emp.id})`,
        passwordStatus,
      });
      saveSyncQueue(queue);
      return queue;
    });
  }

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const filteredEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.employees.filter((emp) => {
      const lockedNow = isAccountCurrentlyLocked(emp);
      if (roleFilter !== 'All' && emp.role !== roleFilter) return false;
      if (statusFilter === 'Active' && (!emp.active || lockedNow || emp.archived)) return false;
      if (statusFilter === 'Inactive' && emp.active) return false;
      if (statusFilter === 'Locked' && !lockedNow) return false;
      if (q) {
        const deptName = deptById.get(emp.departmentId) ?? '';
        const hay = `${emp.name} ${emp.loginId ?? ''} ${emp.employeeCode} ${emp.email} ${emp.designation} ${deptName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.employees, deptById, query, roleFilter, statusFilter]);

  const activeCount = dataset.employees.filter(
    (e) => e.active && !e.archived && !isAccountCurrentlyLocked(e)
  ).length;
  const lockedCount = dataset.employees.filter((e) => isAccountCurrentlyLocked(e)).length;

  async function loadAuditLogs() {
    if (!supabaseEnabled || !canManageAccounts) return;
    setAuditLoading(true);
    setAuditError(null);
    const res = await fetchAdminAuthAuditLogs(60);
    setAuditLoading(false);
    if (!res.ok) {
      setAuditError(res.message ?? 'Unable to load login audit logs.');
      return;
    }
    setAuditLogs(res.logs);
  }

  useEffect(() => {
    if (auditOpen) {
      void loadAuditLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auditOpen]);

  async function handleStatusToggle(emp: EmployeeRecord) {
    setActionNotice(null);
    if (!supabaseEnabled) {
      recordSyncEvent(emp.active ? 'employee_archived' : 'employee_restored', emp);
      onToggleEmployeeActive(emp.id);
      return;
    }
    const action = emp.active ? 'deactivate' : 'activate';
    const res = await adminUpdateAccountStatus({
      employeeId: emp.id,
      action,
    });
    if (!res.ok || !res.employee) {
      setActionNotice({ type: 'error', message: res.message ?? 'Could not update account status.' });
      return;
    }
    recordSyncEvent(action === 'activate' ? 'employee_restored' : 'employee_archived', res.employee);
    const msg = `${emp.name} ${action === 'activate' ? 'activated' : 'deactivated'}.`;
    setActionNotice({ type: 'success', message: msg });
    onEmployeeAccountUpdated?.(res.employee, msg);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Administration
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Company Accounts & Access
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Manage unique Company Login IDs, initial passwords, resets, locks, and account status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {supabaseEnabled && canManageAccounts && (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<History className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setAuditOpen((v) => !v)}
              >
                {auditOpen ? 'Hide Login Audit' : 'Login Audit'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setCreateOpen(true)}
              >
                Create Account
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('org-employees')}
          >
            Directory
          </Button>
        </div>
      </div>

      {actionNotice && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            actionNotice.type === 'error'
              ? 'border-status-danger/30 bg-status-danger/8 text-status-danger'
              : 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
          }`}
        >
          {actionNotice.message}
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">Company-controlled accounts:</span> Super Admin signs in
          directly with verified Gmail (<span className="font-mono font-semibold">hardikgautam.2002@gmail.com</span>).
          Employees use their assigned Company Login ID inside the workspace. Contact email is
          optional and used only for notifications.
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-users" onNavigate={onNavigate} />

      {canManageAccounts && (
        <SuperAdminControlHub
          dataset={dataset}
          syncCounts={(() => {
            const s = summarizeSyncQueue(syncQueue);
            return { pending: s.pending, failed: s.failed };
          })()}
          onNavigate={onNavigate}
        />
      )}

      {/* KPI Strip */}
      <div id="accounts-table" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">Total Accounts</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {dataset.employees.length}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Unique Login IDs</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">Active</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {activeCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Can sign in</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
          <p className="text-[11px] font-medium text-sage-700">Locked</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {lockedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Access blocked</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-[11px] font-medium text-sage-700">Your Session Role</p>
          <p className="mt-1 truncate text-base font-semibold text-sage-900">
            {currentUser.roleLabel}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-sage-700">{currentUser.name}</p>
        </Surface>
      </div>

      {/* Collapsible Login & Account-Management Audit Log */}
      {auditOpen && supabaseEnabled && canManageAccounts && (
        <Surface className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-sage-400/70 px-4 py-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-sage-900">
                Login & Account-Management Audit Log
              </h3>
              <p className="text-[11px] text-sage-700">
                Recent sign-ins, failed attempts, lockouts, resets, and account updates.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={auditLoading}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void loadAuditLogs()}
            >
              Refresh
            </Button>
          </div>
          {auditError ? (
            <p className="px-4 py-4 text-xs text-status-danger">{auditError}</p>
          ) : auditLogs.length === 0 ? (
            <p className="px-4 py-4 text-xs text-sage-700">
              {auditLoading ? 'Loading audit logs...' : 'No authentication events recorded yet.'}
            </p>
          ) : (
            <div className="max-h-72 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-400/60 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-2">Time</th>
                    <th className="px-3 py-2">Event</th>
                    <th className="px-3 py-2">Login ID / Staff</th>
                    <th className="px-3 py-2">By</th>
                    <th className="px-4 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-400/40">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-sage-100/60">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-sage-700">
                        {log.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-sage-900">
                        {AUDIT_EVENT_LABELS[log.eventType] ?? log.eventType}
                      </td>
                      <td className="px-3 py-2 text-sage-800">
                        <span className="font-mono">{log.loginId ?? '—'}</span>
                        {log.employeeName ? ` · ${log.employeeName}` : ''}
                      </td>
                      <td className="px-3 py-2 text-sage-700">{log.actorName ?? 'System'}</td>
                      <td className="px-4 py-2 text-sage-700">{log.reason ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* Filter Toolbar */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="admin-users-search" className="sr-only">
              Search employee accounts
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="admin-users-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, Login ID, code, or department..."
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <select
            aria-label="Filter users by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Roles</option>
            {(Object.keys(ROLE_DISPLAY_LABELS) as UserRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_DISPLAY_LABELS[role]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter users by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive' | 'Locked')
            }
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Deactivated Only</option>
            <option value="Locked">Locked Only</option>
          </select>
        </div>
      </Surface>

      {/* Accounts Table */}
      <Surface className="overflow-hidden">
        {filteredEmployees.length === 0 ? (
          <EmptyState
            title="No employee accounts match"
            description="Adjust your search, role, or status filter."
            actionLabel="Clear filters"
            onAction={() => {
              setQuery('');
              setRoleFilter('All');
              setStatusFilter('All');
            }}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-3 py-3">Login ID</th>
                    <th className="px-3 py-3">Role · Department</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredEmployees.map((emp) => {
                    const status = getAccountStatusLabel(emp);
                    const lockedNow = isAccountCurrentlyLocked(emp);
                    const isSelf = emp.id === currentUser.id;
                    return (
                      <tr key={emp.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-sage-900">{emp.name}</p>
                          <p className="text-[11px] text-sage-700">
                            {emp.designation || 'Staff'}
                            {emp.email ? ` · ${emp.email}` : ''}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-xs font-medium text-sage-900">
                          {emp.loginId || emp.employeeCode}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          <span>{ROLE_DISPLAY_LABELS[emp.role]}</span>
                          <span className="text-sage-500"> · </span>
                          <span>{deptById.get(emp.departmentId) ?? emp.departmentId}</span>
                        </td>
                        <td className={`whitespace-nowrap px-3 py-3 text-xs font-medium ${status.className}`}>
                          {status.label}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3 text-xs font-semibold">
                            {canManageAccounts && (
                              <>
                                {supabaseEnabled && (
                                  <button
                                    type="button"
                                    onClick={() => setAccessTarget(emp)}
                                    className="inline-flex items-center gap-1 text-sage-800 hover:text-dusad-green-700 hover:underline"
                                  >
                                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Access</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setResetTarget(emp)}
                                  className="inline-flex items-center gap-1 text-dusad-green-700 hover:underline"
                                >
                                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Reset</span>
                                </button>
                                {supabaseEnabled && !isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => setLockTarget(emp)}
                                    className={`inline-flex items-center gap-1 hover:underline ${
                                      lockedNow ? 'text-dusad-green-700' : 'text-dusad-warm-700'
                                    }`}
                                  >
                                    {lockedNow ? (
                                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{lockedNow ? 'Unlock' : 'Lock'}</span>
                                  </button>
                                )}
                              </>
                            )}
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => void handleStatusToggle(emp)}
                                className="text-sage-800 hover:text-status-danger hover:underline"
                              >
                                {emp.active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {filteredEmployees.map((emp) => {
                const status = getAccountStatusLabel(emp);
                const lockedNow = isAccountCurrentlyLocked(emp);
                const isSelf = emp.id === currentUser.id;
                return (
                  <li key={emp.id} className="flex flex-col gap-1.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-sage-900">{emp.name}</span>
                      <span className={`shrink-0 text-[11px] font-semibold ${status.className}`}>
                        {status.label}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-sage-900">
                      {emp.loginId || emp.employeeCode}
                    </p>
                    <p className="text-xs text-sage-700">
                      {ROLE_DISPLAY_LABELS[emp.role]} · {deptById.get(emp.departmentId) ?? emp.departmentId}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-semibold">
                      {canManageAccounts && (
                        <>
                          {supabaseEnabled && (
                            <button
                              type="button"
                              onClick={() => setAccessTarget(emp)}
                              className="text-sage-800 hover:text-dusad-green-700 hover:underline"
                            >
                              Access
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setResetTarget(emp)}
                            className="text-dusad-green-700 hover:underline"
                          >
                            Reset Password
                          </button>
                          {supabaseEnabled && !isSelf && (
                            <button
                              type="button"
                              onClick={() => setLockTarget(emp)}
                              className={lockedNow ? 'text-dusad-green-700 hover:underline' : 'text-dusad-warm-700 hover:underline'}
                            >
                              {lockedNow ? 'Unlock' : 'Lock'}
                            </button>
                          )}
                        </>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => void handleStatusToggle(emp)}
                          className="text-sage-800 hover:text-status-danger hover:underline"
                        >
                          {emp.active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>

      {canManageAccounts && (
        <>
          <div id="sheets-panel">
            <GoogleSheetsRegisterCard employees={dataset.employees} />
          </div>
          <div id="sync-panel">
            <SyncControlPanel
              employees={dataset.employees}
              queue={syncQueue}
              onQueueChange={setSyncQueue}
              onApplyApprovedNameUpdates={(updates) => {
                for (const u of updates) {
                  const target = dataset.employees.find((e) => e.id === u.employeeRecordId);
                  if (!target) continue;
                  const updated: EmployeeRecord = { ...target, name: u.newName };
                  recordSyncEvent('employee_updated', updated);
                  onEmployeeAccountUpdated?.(updated, `Updated display name for ${u.newName}.`);
                }
              }}
            />
          </div>
          <div id="login-history-panel">
            <EmployeeLoginHistoryCard
              employees={dataset.employees}
              currentUser={currentUser}
              auditLogs={auditLogs}
              liveBackendEnabled={supabaseEnabled}
            />
          </div>
          {onProcessEmployeeExit && onReactivateEmployee && (
            <div id="employee-exit-panel">
              <EmployeeExitManagementCard
                dataset={dataset}
                currentUser={currentUser}
                todayIso={todayIso ?? new Date().toISOString().slice(0, 10)}
                onProcessExit={onProcessEmployeeExit}
                onReactivate={onReactivateEmployee}
              />
            </div>
          )}
          {sessionRegistry && onTerminateEmployeeSessions && onLogoutAllDevices && (
            <div id="session-management-panel">
              <SessionManagementCard
                registry={sessionRegistry}
                currentUser={currentUser}
                currentSessionId={currentSessionId}
                liveBackendEnabled={supabaseEnabled}
                onTerminateEmployee={onTerminateEmployeeSessions}
                onLogoutAllDevices={onLogoutAllDevices}
              />
            </div>
          )}
        </>
      )}

      <CreateCompanyAccountModal
        open={createOpen}
        departments={dataset.departments}
        employees={dataset.employees}
        onClose={() => setCreateOpen(false)}
        onCreated={(emp) => {
          recordSyncEvent('employee_created', emp, 'temporary');
          const msg = `Account created for ${emp.name} (${emp.loginId ?? emp.employeeCode}).`;
          setActionNotice({ type: 'success', message: msg });
          onEmployeeAccountCreated?.(emp);
        }}
      />

      <AdminResetPasswordModal
        employee={resetTarget}
        onClose={() => setResetTarget(null)}
        onResetComplete={(empId, mustChange, sessionsRevoked, sessionRevocationNote) => {
          const target = dataset.employees.find((e) => e.id === empId);
          const details: string[] = [];
          if (mustChange) details.push('change required on next login');
          if (sessionsRevoked) details.push('existing sessions revoked');
          else if (sessionRevocationNote) details.push(sessionRevocationNote);
          const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
          const msg = `Password reset for ${target?.name ?? empId}${suffix}.`;
          setActionNotice({ type: 'success', message: msg });
          if (target) {
            recordSyncEvent('password_status_updated', target, mustChange ? 'reset_pending' : 'changed_by_employee');
            onEmployeeAccountUpdated?.({ ...target, mustChangePassword: mustChange, isLocked: false }, msg);
          }
        }}
      />

      <AdminLockAccountModal
        employee={lockTarget}
        onClose={() => setLockTarget(null)}
        onUpdated={(emp) => {
          recordSyncEvent('employee_updated', emp);
          const msg = `${emp.name} account ${emp.isLocked ? 'locked' : 'unlocked'}.`;
          setActionNotice({ type: 'success', message: msg });
          onEmployeeAccountUpdated?.(emp, msg);
        }}
      />

      <AdminEditAccessModal
        employee={accessTarget}
        departments={dataset.departments}
        currentUserId={currentUser.id}
        onClose={() => setAccessTarget(null)}
        onUpdated={(emp) => {
          recordSyncEvent('employee_updated', emp);
          const msg = `Updated role & department access for ${emp.name}.`;
          setActionNotice({ type: 'success', message: msg });
          onEmployeeAccountUpdated?.(emp, msg);
        }}
      />
    </div>
  );
}
