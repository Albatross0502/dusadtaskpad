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
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Administration
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Users &amp; Demo Accounts
          </h2>
          <p className="mt-1 text-sm text-sage-700">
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

      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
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
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">Demo Login Accounts</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {DEMO_USERS.length}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">One per role</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-[11px] font-medium text-sage-700">Directory Profiles</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {dataset.employees.length}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Stored in LocalStorage</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">Active Profiles</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {activeCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            {dataset.employees.length - activeCount} inactive
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-[11px] font-medium text-sage-700">Active Session Role</p>
          <p className="mt-1 truncate text-base font-semibold text-sage-900">
            {currentUser.roleLabel}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-sage-700">{currentUser.name}</p>
        </Surface>
      </div>

      {/* 6 Built-in Demo Login Cards */}
      <Surface className="p-5">
        <div className="mb-3">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Built-in Demonstration Logins (6 Roles)
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Quickly switch your active browser session to verify role-scoped screens and menus.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DEMO_USERS.map((demoUser) => {
            const isCurrent = demoUser.id === currentUser.id;
            return (
              <div
                key={demoUser.id}
                className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 transition-colors ${
                  isCurrent
                    ? 'border-brand-green/50 bg-dusad-green-100/50'
                    : 'border-sage-500/75 bg-white hover:border-sage-500'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-sage-900">
                      {demoUser.name}
                    </p>
                    {isCurrent && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-dusad-green-700">
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-sage-800">{demoUser.roleLabel}</p>
                  <p className="mt-1 truncate font-mono text-[11px] text-sage-700">
                    {demoUser.email}
                  </p>
                  <p className="truncate text-[11px] text-sage-700">{demoUser.department}</p>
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
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="admin-users-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, code, email, or department..."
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
              setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive')
            }
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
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
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">User Profile</th>
                    <th className="px-3 py-3">Role</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-3 py-3">Linked Login</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredEmployees.map((emp) => {
                    const linked = emp.linkedDemoUserId
                      ? demoUserById.get(emp.linkedDemoUserId)
                      : undefined;
                    return (
                      <tr key={emp.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-sage-900">{emp.name}</p>
                          <p className="text-[11px] text-sage-700">
                            <span className="font-mono">{emp.employeeCode}</span> · {emp.email}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                          {ROLE_DISPLAY_LABELS[emp.role]}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          {deptById.get(emp.departmentId) ?? emp.departmentId}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          {linked ? (
                            <span className="font-mono text-[11px] text-sage-800">
                              {linked.email}
                            </span>
                          ) : (
                            <span className="text-[11px] text-sage-700">Directory only</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                          <span
                            className={
                              emp.active ? 'text-dusad-green-700' : 'text-status-danger'
                            }
                          >
                            {emp.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleEmployeeActive(emp.id)}
                            className="text-xs font-semibold text-sage-800 hover:text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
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

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {filteredEmployees.map((emp) => (
                <li key={emp.id} className="flex flex-col gap-1.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-sage-900">{emp.name}</span>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        emp.active ? 'text-dusad-green-700' : 'text-status-danger'
                      }`}
                    >
                      {emp.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-sage-700">
                    {ROLE_DISPLAY_LABELS[emp.role]} ·{' '}
                    {deptById.get(emp.departmentId) ?? emp.departmentId}
                  </p>
                  <p className="truncate font-mono text-[11px] text-sage-700">
                    {emp.employeeCode} · {emp.email}
                  </p>
                  <div className="mt-1">
                    <button
                      type="button"
                      onClick={() => onToggleEmployeeActive(emp.id)}
                      className="text-xs font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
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
