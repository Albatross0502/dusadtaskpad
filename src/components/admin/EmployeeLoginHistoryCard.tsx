import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  MonitorSmartphone,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AuthAuditLogItem } from '../../lib/auth/companyAuthClient';
import type { DemoUser, EmployeeRecord } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  buildEmployeeLoginSummaries,
  buildLoginHistoryCsv,
  canViewLoginHistory,
  filterLoginAuditEvents,
  filterLoginSummaries,
  getDefaultLoginHistoryFilters,
  LOGIN_HISTORY_RETENTION_DAYS,
  mergeLoginAuditEvents,
  summarizeLoginHistoryKpis,
  type LoginAccountStatus,
  type LoginHistoryFilters,
} from '../../utils/loginHistory';
import { loadFailedLogins } from '../../utils/reliability';
import { downloadUtf8Csv } from '../../utils/reports';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface EmployeeLoginHistoryCardProps {
  employees: EmployeeRecord[];
  currentUser: DemoUser;
  auditLogs: AuthAuditLogItem[];
  liveBackendEnabled: boolean;
}

const STATUS_CLASS: Record<LoginAccountStatus, string> = {
  Active: 'text-dusad-green-700',
  'Reset Required': 'text-dusad-warm-700',
  'Temp Locked': 'text-status-danger',
  Locked: 'text-status-danger',
  Deactivated: 'text-status-danger',
  Archived: 'text-sage-700',
};

const ALL_STATUSES: LoginAccountStatus[] = [
  'Active',
  'Reset Required',
  'Temp Locked',
  'Locked',
  'Deactivated',
  'Archived',
];

function detectCurrentDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Current browser session';
  const ua = navigator.userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS/i.test(ua)
      ? 'macOS'
      : /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad/i.test(ua)
          ? 'iOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${browser} on ${os}`;
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'Not Recorded';
  return iso.slice(0, 16).replace('T', ' ');
}

export function EmployeeLoginHistoryCard({
  employees,
  currentUser,
  auditLogs,
  liveBackendEnabled,
}: EmployeeLoginHistoryCardProps) {
  const allowed = canViewLoginHistory(currentUser.role);
  const [tab, setTab] = useState<'employees' | 'events'>('employees');
  const [filters, setFilters] = useState<LoginHistoryFilters>(() =>
    getDefaultLoginHistoryFilters()
  );

  const failedAttempts = useMemo(() => (allowed ? loadFailedLogins() : []), [allowed]);
  const deviceLabel = useMemo(() => detectCurrentDeviceLabel(), []);

  const allSummaries = useMemo(
    () =>
      allowed
        ? buildEmployeeLoginSummaries(employees, failedAttempts, auditLogs, {
            currentUserId: currentUser.id,
            currentDeviceLabel: deviceLabel,
          })
        : [],
    [allowed, employees, failedAttempts, auditLogs, currentUser.id, deviceLabel]
  );

  const allEvents = useMemo(
    () => (allowed ? mergeLoginAuditEvents(auditLogs, failedAttempts, LOGIN_HISTORY_RETENTION_DAYS) : []),
    [allowed, auditLogs, failedAttempts]
  );

  const filteredSummaries = useMemo(
    () => filterLoginSummaries(allSummaries, filters),
    [allSummaries, filters]
  );

  const filteredEvents = useMemo(
    () => filterLoginAuditEvents(allEvents, filters),
    [allEvents, filters]
  );

  const kpis = useMemo(
    () => summarizeLoginHistoryKpis(filteredSummaries, filteredEvents),
    [filteredSummaries, filteredEvents]
  );

  if (!allowed) {
    return (
      <Surface className="p-5">
        <div className="flex items-start gap-2.5 text-sm text-sage-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
          <div>
            <p className="font-semibold text-sage-900">Restricted to Authorised Administrators</p>
            <p className="mt-0.5 text-xs text-sage-700">
              Employee login history and suspicious-activity investigation tools are hidden from
              ordinary employees and only accessible to Director and Super Administrator accounts.
            </p>
          </div>
        </div>
      </Surface>
    );
  }

  const hasFilters =
    filters.query !== '' ||
    filters.employeeId !== 'All' ||
    filters.status !== 'All' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.suspiciousOnly;

  function handleExportCsv() {
    const csv = buildLoginHistoryCsv(filteredSummaries);
    downloadUtf8Csv('dusad-employee-login-history.csv', csv);
  }

  return (
    <Surface className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-sage-400/70 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Security & Access · {LOGIN_HISTORY_RETENTION_DAYS}-Day Retention
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Employee Login History
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Track last successful sign-ins, failed attempts, activation status, password change
            dates, and suspicious activity. Zero employee passwords are ever exposed.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredSummaries.length === 0}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 border-b border-sage-400/60 bg-sage-50/70 px-4 py-3 sm:px-5 lg:grid-cols-4">
        <div>
          <p className="text-[11px] font-medium text-sage-700">Tracked Accounts</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-sage-900">
            {kpis.totalAccounts}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-sage-700">With Successful Login</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-dusad-green-700">
            {kpis.signedInCount}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-sage-700">Failed Attempts</p>
          <p
            className={`font-mono text-lg font-semibold tabular-nums ${
              kpis.totalFailedAttempts > 0 ? 'text-status-danger' : 'text-sage-900'
            }`}
          >
            {kpis.totalFailedAttempts}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-sage-700">Suspicious Activity</p>
          <p
            className={`font-mono text-lg font-semibold tabular-nums ${
              kpis.suspiciousAccounts > 0 ? 'text-status-danger' : 'text-sage-900'
            }`}
          >
            {kpis.suspiciousAccounts}
          </p>
        </div>
      </div>

      {/* Filters & Tabs */}
      <div className="flex flex-col gap-3 border-b border-sage-400/60 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Login history views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'employees'}
              onClick={() => setTab('employees')}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'employees'
                  ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-800'
                  : 'border-sage-500/60 bg-white text-sage-800 hover:bg-sage-100'
              }`}
            >
              Employee Status ({filteredSummaries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'events'}
              onClick={() => setTab('events')}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'events'
                  ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-800'
                  : 'border-sage-500/60 bg-white text-sage-800 hover:bg-sage-100'
              }`}
            >
              Login Events ({filteredEvents.length})
            </button>
          </div>

          <span className="text-[11px] text-sage-700">
            {liveBackendEnabled
              ? 'Live Backend + Retention Window'
              : 'Local Browser Preview (Connect Firebase/Backend for org-wide device sessions)'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search employee login history"
              value={filters.query}
              onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
              placeholder="Search name, ID, Login ID…"
              className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-8 pr-2.5 text-xs text-sage-900 placeholder:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <select
            aria-label="Filter login history by employee"
            value={filters.employeeId}
            onChange={(e) => setFilters((p) => ({ ...p, employeeId: e.target.value }))}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} ({emp.employeeCode})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter login history by status"
            value={filters.status}
            onChange={(e) =>
              setFilters((p) => ({ ...p, status: e.target.value as 'All' | LoginAccountStatus }))
            }
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Statuses</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Login history from date"
            value={filters.dateFrom}
            onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />

          <input
            type="date"
            aria-label="Login history to date"
            value={filters.dateTo}
            onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-sage-800">
            <input
              type="checkbox"
              checked={filters.suspiciousOnly}
              onChange={(e) => setFilters((p) => ({ ...p, suspiciousOnly: e.target.checked }))}
              className="h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green/30"
            />
            <span>Show suspicious activity only (locked, ≥3 failures, reset required)</span>
          </label>
          <button
            type="button"
            disabled={!hasFilters}
            onClick={() => setFilters(getDefaultLoginHistoryFilters())}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sage-700 transition hover:bg-sage-200/70 hover:text-sage-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Clear Filters
          </button>
        </div>
      </div>

      {tab === 'employees' ? (
        filteredSummaries.length === 0 ? (
          <EmptyState
            title="No login history records match these filters"
            description="Clear or widen your employee, status, or date filters."
            actionLabel="Clear Filters"
            onAction={() => setFilters(getDefaultLoginHistoryFilters())}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-400/60 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-2.5">Employee / Login ID</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Last Login</th>
                    <th className="px-3 py-2.5">Failed</th>
                    <th className="px-3 py-2.5">Password Changed</th>
                    <th className="px-3 py-2.5">Session / Device</th>
                    <th className="px-4 py-2.5">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-400/45">
                  {filteredSummaries.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-sage-100/60">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-sage-900">{row.name}</p>
                        <p className="font-mono text-[11px] text-sage-700">
                          {row.loginId} · {ROLE_DISPLAY_LABELS[row.role]}
                        </p>
                      </td>
                      <td className={`whitespace-nowrap px-3 py-2.5 font-semibold ${STATUS_CLASS[row.accountStatus]}`}>
                        {row.accountStatus}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-sage-800">
                        {formatDateTimeShort(row.lastLoginAt)}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-2.5 font-mono font-semibold tabular-nums ${
                          row.failedLoginCount > 0 ? 'text-status-danger' : 'text-sage-700'
                        }`}
                      >
                        {row.failedLoginCount}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-sage-800">
                        {formatDateTimeShort(row.passwordChangedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-sage-700">
                        <span className="inline-flex items-center gap-1">
                          <MonitorSmartphone className="h-3.5 w-3.5 shrink-0 text-sage-600" aria-hidden="true" />
                          {row.activeSessionInfo}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {row.suspicious ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-status-danger">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {row.suspiciousReasons.join(', ')}
                          </span>
                        ) : (
                          <span className="text-sage-700">Normal</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-400/45 md:hidden">
              {filteredSummaries.map((row) => (
                <li key={row.employeeId} className="space-y-1 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sage-900">{row.name}</p>
                    <span className={`font-semibold ${STATUS_CLASS[row.accountStatus]}`}>
                      {row.accountStatus}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-sage-700">
                    {row.loginId} · {ROLE_DISPLAY_LABELS[row.role]}
                  </p>
                  <p className="text-[11px] text-sage-800">
                    Last login: <span className="font-mono">{formatDateTimeShort(row.lastLoginAt)}</span> · Failed:{' '}
                    <span className={row.failedLoginCount > 0 ? 'font-semibold text-status-danger' : ''}>
                      {row.failedLoginCount}
                    </span>
                  </p>
                  <p className="text-[11px] text-sage-700">
                    Password changed: <span className="font-mono">{formatDateTimeShort(row.passwordChangedAt)}</span>
                  </p>
                  <p className="text-[11px] text-sage-700">{row.activeSessionInfo}</p>
                  {row.suspicious && (
                    <p className="flex items-center gap-1 font-semibold text-status-danger">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {row.suspiciousReasons.join(', ')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          title="No login events recorded in this window"
          description={`Events older than ${LOGIN_HISTORY_RETENTION_DAYS} days are excluded under the retention policy.`}
          actionLabel="Clear Filters"
          onAction={() => setFilters(getDefaultLoginHistoryFilters())}
        />
      ) : (
        <div className="max-h-80 overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sage-400/60 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">Login ID</th>
                <th className="px-3 py-2.5">Result</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-4 py-2.5">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/45">
              {filteredEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-sage-100/60">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-sage-700">
                    {formatDateTimeShort(ev.timestamp)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-sage-900">
                    {ev.eventType}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-sage-800">{ev.loginId}</td>
                  <td
                    className={`whitespace-nowrap px-3 py-2 font-semibold ${
                      ev.success ? 'text-dusad-green-700' : 'text-status-danger'
                    }`}
                  >
                    {ev.success ? 'Success' : 'Failed'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[11px] text-sage-700">
                    {ev.source}
                  </td>
                  <td className="px-4 py-2 text-[11px] text-sage-700">{ev.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Surface>
  );
}
