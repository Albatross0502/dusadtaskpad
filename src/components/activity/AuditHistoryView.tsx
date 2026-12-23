import { Fragment, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import type { DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  ACTIVITY_CATEGORIES,
  AUDIT_SEVERITIES,
  buildAuditLogCsv,
  classifyActivityCategory,
  classifyAuditSeverity,
  filterActivityLogs,
  getActivityKpis,
  getDefaultActivityFilters,
  ROLE_DISPLAY_LABELS,
  type ActivityCategory,
  type ActivityLogFilters,
  type ActivityRouteId,
  type AuditSeverity,
} from '../../utils/activity';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import { downloadUtf8Csv } from '../../utils/reports';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ActivitySubNav } from './ActivitySubNav';

interface AuditHistoryViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  todayIso: string;
  onNavigate: (routeId: ActivityRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

const SEVERITY_TEXT_CLASS: Record<AuditSeverity, string> = {
  Sensitive: 'font-semibold text-status-danger',
  Standard: 'font-medium text-sage-900',
  Info: 'text-sage-700',
};

export function AuditHistoryView({
  dataset,
  currentRole,
  todayIso,
  onNavigate,
  onOpenTask,
}: AuditHistoryViewProps) {
  const [filters, setFilters] = useState<ActivityLogFilters>(() =>
    getDefaultActivityFilters()
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const taskById = useMemo(
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
  );

  const uniqueActions = useMemo(
    () => Array.from(new Set(dataset.activities.map((a) => a.action))).sort(),
    [dataset.activities]
  );

  const filteredLogs = useMemo(
    () => filterActivityLogs(dataset.activities, dataset, filters),
    [dataset, filters]
  );

  const kpis = useMemo(
    () => getActivityKpis(filteredLogs, dataset),
    [filteredLogs, dataset]
  );

  const hasFilters =
    filters.query !== '' ||
    filters.actorId !== 'All' ||
    filters.departmentId !== 'All' ||
    filters.category !== 'All' ||
    filters.severity !== 'All' ||
    filters.action !== 'All' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    isCustomDateSelectionActive(filters.customDates);

  function handleReset() {
    setFilters(getDefaultActivityFilters());
    setExpandedId(null);
  }

  function handleExportCsv() {
    const csv = buildAuditLogCsv(dataset, filteredLogs);
    downloadUtf8Csv(`dusad-audit-history-${todayIso}.csv`, csv);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive letterhead */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-semibold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-medium text-sage-800">Audit History</p>
        <p className="mt-0.5 text-xs text-sage-700">
          Generated on {todayIso} · Local browser demonstration log (not an immutable server audit trail)
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="no-print text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Activity
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Audit History
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Filterable chronology of workflow transitions, organisation changes, document links, and
            configuration checks.
          </p>
        </div>
        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print Log
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={filteredLogs.length === 0}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* Honest Security Limitation Notice */}
      <div className="no-print flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">Frontend-only audit disclaimer:</span> Entries are stored
          in browser <span className="font-mono">LocalStorage</span> for demonstration. They can be
          cleared or modified in the browser and do <span className="font-semibold">not</span>{' '}
          constitute an immutable or tamper-proof server-side compliance log.
        </p>
      </div>

      <ActivitySubNav
        activeRouteId="activity-audit"
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-[11px] font-medium text-sage-700">Audit Events</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.totalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Matching current filters</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 h-[3px] ${
              kpis.sensitiveEvents > 0 ? 'bg-status-danger' : 'bg-sage-500'
            }`}
          />
          <p className="text-[11px] font-medium text-sage-700">Sensitive Events</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              kpis.sensitiveEvents > 0 ? 'text-status-danger' : 'text-sage-900'
            }`}
          >
            {kpis.sensitiveEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Deletes, rejects &amp; config</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">Active Actors</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.uniqueActors}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Distinct demo users</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">Departments Covered</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.departmentsCovered}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">With logged events</p>
        </Surface>
      </div>

      {/* Filters */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="audit-search" className="sr-only">
                Search audit history
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="audit-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder="Search event ID, actor, task ID, action, or detail..."
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasFilters}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Filter by category"
              value={filters.category}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  category: e.target.value as 'All' | ActivityCategory,
                }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Categories</option>
              {ACTIVITY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by severity"
              value={filters.severity}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  severity: e.target.value as 'All' | AuditSeverity,
                }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Severities</option>
              {AUDIT_SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by action"
              value={filters.action}
              onChange={(e) => setFilters((p) => ({ ...p, action: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Actions</option>
              {uniqueActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by department"
              value={filters.departmentId}
              onChange={(e) => setFilters((p) => ({ ...p, departmentId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Departments</option>
              {dataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by actor"
              value={filters.actorId}
              onChange={(e) => setFilters((p) => ({ ...p, actorId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Actors</option>
              {dataset.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="From date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
            <input
              type="date"
              aria-label="To date"
              value={filters.dateTo}
              onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
            <CustomDateFilter
              idPrefix="audit-history-custom-dates"
              value={filters.customDates ?? createEmptyCustomDateSelection()}
              onApply={(next) => setFilters((p) => ({ ...p, customDates: next }))}
              onReset={() =>
                setFilters((p) => ({
                  ...p,
                  customDates: createEmptyCustomDateSelection(),
                }))
              }
            />
          </div>
        </div>
      </Surface>

      {/* Audit Table */}
      <Surface className="overflow-hidden">
        {filteredLogs.length === 0 ? (
          <EmptyState
            title="No audit records match these filters"
            description="Reset or widen your filters to inspect recorded browser-side events."
            actionLabel="Reset filters"
            onAction={handleReset}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="whitespace-nowrap px-4 py-3">Timestamp</th>
                    <th className="whitespace-nowrap px-3 py-3">Category / Level</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-4 py-3">Reference &amp; Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredLogs.map((entry) => {
                    const category = classifyActivityCategory(entry.action);
                    const severity = classifyAuditSeverity(entry.action);
                    const actor = empById.get(entry.actorId);
                    const effectiveDeptId = entry.departmentId ?? actor?.departmentId ?? '';
                    const deptLabel = deptById.get(effectiveDeptId) ?? '—';
                    const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;
                    const isExpanded = expandedId === entry.id;

                    return (
                      <Fragment key={entry.id}>
                        <tr
                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded ? 'bg-dusad-green-100/35' : 'hover:bg-sage-100/70'
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-sage-700">
                            <span className="inline-flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="no-print h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="no-print h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                              )}
                              {entry.timestamp}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-xs">
                            <span className="block font-medium text-sage-900">{category}</span>
                            <span className={`block text-[11px] ${SEVERITY_TEXT_CLASS[severity]}`}>
                              {severity}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-xs font-semibold text-sage-900">
                            {entry.action}
                          </td>
                          <td className="px-3 py-3 text-xs">
                            <span className="block font-medium text-sage-900">
                              {entry.actorName}
                            </span>
                            <span className="block text-[11px] text-sage-700">
                              {actor ? ROLE_DISPLAY_LABELS[actor.role] : 'User'}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-xs text-sage-800">{deptLabel}</td>
                          <td className="px-4 py-3 text-xs text-sage-800">
                            {entry.taskId &&
                              (linkedTask ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenTask(linkedTask);
                                  }}
                                  className="mr-1.5 font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                                >
                                  {entry.taskId}
                                </button>
                              ) : (
                                <span className="mr-1.5 font-mono font-semibold text-sage-700">
                                  {entry.taskId}
                                </span>
                              ))}
                            <span className="leading-snug">{entry.detail}</span>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="no-print bg-sage-100/75">
                            <td colSpan={6} className="px-6 py-3">
                              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    Event ID
                                  </dt>
                                  <dd className="font-mono text-sage-900">{entry.id}</dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    Timestamp
                                  </dt>
                                  <dd className="font-mono tabular-nums text-sage-900">
                                    {entry.timestamp}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    Category / Severity
                                  </dt>
                                  <dd className="text-sage-900">
                                    {category} · {severity}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    Storage Origin
                                  </dt>
                                  <dd className="text-sage-800">Browser LocalStorage (Demo)</dd>
                                </div>
                                <div className="col-span-2 sm:col-span-4">
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    Recorded Detail
                                  </dt>
                                  <dd className="mt-0.5 text-sage-800">{entry.detail}</dd>
                                </div>
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {filteredLogs.map((entry) => {
                const category = classifyActivityCategory(entry.action);
                const severity = classifyAuditSeverity(entry.action);
                const actor = empById.get(entry.actorId);
                const effectiveDeptId = entry.departmentId ?? actor?.departmentId ?? '';
                const deptLabel = deptById.get(effectiveDeptId) ?? '—';
                const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;

                return (
                  <li key={entry.id} className="flex flex-col gap-1 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-sage-900">
                        {entry.action}
                      </span>
                      <span className={`shrink-0 text-[11px] ${SEVERITY_TEXT_CLASS[severity]}`}>
                        {severity}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-sage-700">
                      <span>{category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{entry.timestamp}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{entry.id}</span>
                    </div>
                    <p className="text-xs leading-snug text-sage-800">
                      {entry.taskId &&
                        (linkedTask ? (
                          <button
                            type="button"
                            onClick={() => onOpenTask(linkedTask)}
                            className="mr-1.5 font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                          >
                            {entry.taskId}
                          </button>
                        ) : (
                          <span className="mr-1.5 font-mono font-semibold text-sage-700">
                            {entry.taskId}
                          </span>
                        ))}
                      {entry.detail}
                    </p>
                    <p className="text-[11px] text-sage-700">
                      {entry.actorName} ({deptLabel})
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>
    </div>
  );
}
