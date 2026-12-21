import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { DEMO_PASSWORD, DEMO_USERS } from '../../constants/demoUsers';
import type { DemoDataset, DemoUser, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS, type ActivityRouteId } from '../../utils/activity';
import type { AdminRouteId } from '../../utils/admin';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { AdminSubNav } from './AdminSubNav';

interface AdminUsersViewProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
  onNavigate: (routeId: AdminRouteId | ActivityRouteId | 'org-employees') => void;
  onSwitchUser: (user: DemoUser) => void;
  onToggleEmployeeActive: (employeeId: string) => void;
}

export function AdminUsersView({
  dataset,
  currentUser,
  onNavigate,
  onSwitchUser,
  onToggleEmployeeActive,
}: AdminUsersViewProps) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const demoUserById = useMemo(
    () => new Map(DEMO_USERS.map((u) => [u.id, u])),
    []
  );

  const filteredEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.employees.filter((emp) => {
      if (roleFilter !== 'All' && emp.role !== roleFilter) return false;
      if (statusFilter === 'Active' && !emp.active) return false;
      if (statusFilter === 'Inactive' && emp.active) return false;
      if (q) {
        const deptName = deptById.get(emp.departmentId) ?? '';
        const hay = `${emp.name} ${emp.employeeCode} ${emp.email} ${emp.designation} ${deptName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.employees, deptById, query, roleFilter, statusFilter]);

  const activeCount = dataset.employees.filter((e) => e.active).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            Users &amp; Demo Accounts
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Inspect the 6 built-in demonstration login accounts and manage active status for local
            employee directory profiles.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => onNavigate('org-employees')}
        >
          Manage Directory
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
        <p>
          <span className="font-semibold">Demonstration accounts only:</span> No real user
          authentication, password hashing, or backend account provisioning exists. All 6 sample
          logins share the placeholder password <span className="font-mono font-semibold">{DEMO_PASSWORD}</span>{' '}
          strictly for frontend role testing.
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-users" onNavigate={onNavigate} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-charcoal-500">Demo Login Accounts</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {DEMO_USERS.length}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">One per role</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-charcoal-500">Directory Profiles</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {dataset.employees.length}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">Stored in LocalStorage</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-charcoal-500">Active Profiles</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {activeCount}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">
            {dataset.employees.length - activeCount} inactive
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-charcoal-500">Active Session Role</p>
          <p className="mt-1 truncate text-base font-semibold text-charcoal-900">
            {currentUser.roleLabel}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-charcoal-500">{currentUser.name}</p>
        </Surface>
      </div>

      {/* 6 Built-in Demo Login Cards */}
      <Surface className="p-5">
        <div className="mb-3">
          <h3 className="font-display text-base font-semibold text-charcoal-900">
            Built-in Demonstration Logins (6 Roles)
          </h3>
          <p className="mt-0.5 text-xs text-charcoal-500">
            Quickly switch your active browser session to verify role-scoped screens and menus.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DEMO_USERS.map((demoUser) => {
            const isCurrent = demoUser.id === currentUser.id;
            return (
              <div
                key={demoUser.id}
                className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 ${
                  isCurrent
                    ? 'border-brand-green/40 bg-brand-green-soft/30'
                    : 'border-charcoal-200 bg-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-charcoal-900">
                      {demoUser.name}
                    </p>
                    {isCurrent && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-green-text">
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-charcoal-700">{demoUser.roleLabel}</p>
                  <p className="mt-1 truncate font-mono text-[11px] text-charcoal-500">
                    {demoUser.email}
                  </p>
                  <p className="truncate text-[11px] text-charcoal-500">{demoUser.department}</p>
                </div>
                <Button
                  variant={isCurrent ? 'secondary' : 'dark'}
                  size="sm"
                  disabled={isCurrent}
                  onClick={() => onSwitchUser(demoUser)}
                >
                  {isCurrent ? 'Current Session' : `Switch to ${demoUser.roleLabel}`}
                </Button>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Filter Toolbar for Directory Profiles */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="admin-users-search" className="sr-only">
              Search directory profiles
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
              aria-hidden="true"
            />
            <input
              id="admin-users-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, code, email, or department..."
              className="h-9 w-full rounded-lg border border-charcoal-200 bg-charcoal-50 pl-9 pr-3 text-xs text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green focus:bg-white"
            />
          </div>

          <select
            aria-label="Filter users by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
            className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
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
              setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive')
            }
            className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>
        </div>
      </Surface>

      {/* Directory Profiles Table */}
      <Surface className="overflow-hidden">
        {filteredEmployees.length === 0 ? (
          <EmptyState
            title="No directory profiles match"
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
                  <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">
                    <th className="px-4 py-3">User Profile</th>
                    <th className="px-3 py-3">Role</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-3 py-3">Linked Login</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal-100">
                  {filteredEmployees.map((emp) => {
                    const linked = emp.linkedDemoUserId
                      ? demoUserById.get(emp.linkedDemoUserId)
                      : undefined;
                    return (
                      <tr key={emp.id} className="hover:bg-charcoal-50/60">
                        <td className="px-4 py-3">
                          <p className="font-medium text-charcoal-900">{emp.name}</p>
                          <p className="text-[11px] text-charcoal-500">
                            <span className="font-mono">{emp.employeeCode}</span> · {emp.email}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-charcoal-700">
                          {ROLE_DISPLAY_LABELS[emp.role]}
                        </td>
                        <td className="px-3 py-3 text-xs text-charcoal-600">
                          {deptById.get(emp.departmentId) ?? emp.departmentId}
                        </td>
                        <td className="px-3 py-3 text-xs text-charcoal-600">
                          {linked ? (
                            <span className="font-mono text-[11px] text-charcoal-700">
                              {linked.email}
                            </span>
                          ) : (
                            <span className="text-[11px] text-charcoal-400">Directory only</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                          <span
                            className={
                              emp.active ? 'text-brand-green-text' : 'text-status-danger'
                            }
                          >
                            {emp.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleEmployeeActive(emp.id)}
                            className="text-xs font-semibold text-charcoal-700 hover:text-brand-green hover:underline"
                          >
                            {emp.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-charcoal-100 md:hidden">
              {filteredEmployees.map((emp) => (
                <li key={emp.id} className="flex flex-col gap-1.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-charcoal-900">{emp.name}</span>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        emp.active ? 'text-brand-green-text' : 'text-status-danger'
                      }`}
                    >
                      {emp.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-charcoal-500">
                    {ROLE_DISPLAY_LABELS[emp.role]} ·{' '}
                    {deptById.get(emp.departmentId) ?? emp.departmentId}
                  </p>
                  <p className="truncate font-mono text-[11px] text-charcoal-500">
                    {emp.employeeCode} · {emp.email}
                  </p>
                  <div className="mt-1">
                    <button
                      type="button"
                      onClick={() => onToggleEmployeeActive(emp.id)}
                      className="text-xs font-semibold text-brand-green hover:underline"
                    >
                      {emp.active ? 'Deactivate Profile' : 'Activate Profile'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Surface>
    </div>
  );
}
