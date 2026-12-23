import { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  Info,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import type { DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  ACTIVITY_CATEGORIES,
  buildUserActivityCsv,
  buildUserActivitySummaries,
  classifyActivityCategory,
  filterActivityLogs,
  getActivityKpis,
  getDefaultActivityFilters,
  getScopedActivitiesForRole,
  ROLE_DISPLAY_LABELS,
  type ActivityCategory,
  type ActivityLogFilters,
  type ActivityRouteId,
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

interface UserActivityViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  departmentScopeId?: string | null;
  todayIso: string;
  onNavigate: (routeId: ActivityRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

export function UserActivityView({
  dataset,
  currentRole,
  departmentScopeId,
  todayIso,
  onNavigate,
  onOpenTask,
}: UserActivityViewProps) {
  const [filters, setFilters] = useState<ActivityLogFilters>(() =>
    getDefaultActivityFilters()
  );
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);

  const scopedActivities = useMemo(
    () => getScopedActivitiesForRole(dataset, departmentScopeId),
    [dataset, departmentScopeId]
  );

  const filteredLogs = useMemo(
    () => filterActivityLogs(scopedActivities, dataset, filters),
    [scopedActivities, dataset, filters]
  );

  const summaries = useMemo(
    () => buildUserActivitySummaries(dataset, filteredLogs),
    [dataset, filteredLogs]
  );

  const kpis = useMemo(
    () => getActivityKpis(filteredLogs, dataset),
    [filteredLogs, dataset]
  );

  const taskById = useMemo(
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
  );

  const visibleDepartments = useMemo(() => {
    if (!departmentScopeId) {
      return dataset.departments;
    }
    return dataset.departments.filter((d) => d.id === departmentScopeId);
  }, [dataset.departments, departmentScopeId]);

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.actorId === selectedActorId) ?? null,
    [summaries, selectedActorId]
  );

  const selectedActorLogs = useMemo(
    () =>
      selectedActorId
        ? filteredLogs.filter((entry) => entry.actorId === selectedActorId)
        : [],
    [filteredLogs, selectedActorId]
  );

  const hasFilters =
    filters.query !== '' ||
    filters.role !== 'All' ||
    filters.departmentId !== 'All' ||
    filters.category !== 'All' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    isCustomDateSelectionActive(filters.customDates);

  function handleReset() {
    setFilters(getDefaultActivityFilters());
    setSelectedActorId(null);
  }

  function handleExportCsv() {
    const csv = buildUserActivityCsv(summaries);
    downloadUtf8Csv(`dusad-user-activity-${todayIso}.csv`, csv);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive letterhead */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-semibold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-medium text-sage-800">User Activity Summary</p>
        <p className="mt-0.5 text-xs text-sage-700">
          Generated on {todayIso} · Browser-local demonstration data (not a server activity monitor)
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="no-print text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Activity
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            User Activity
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Recent demonstration actions grouped by user
            {departmentScopeId ? ' within your assigned department scope.' : ' across the company.'}
          </p>
        </div>
        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={summaries.length === 0}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* Honest Frontend-Only Notice */}
      <div className="no-print flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <span className="font-semibold text-sage-900">Demonstration log notice:</span>{' '}
          User activity totals reflect browser-local actions recorded in LocalStorage. No live
          session tracking, IP logging, or server-side user monitoring is connected.
        </p>
      </div>

      <ActivitySubNav
        activeRouteId="activity-user"
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">Active Users</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.uniqueActors}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">With recorded events</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-[11px] font-medium text-sage-700">Total Actions</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.totalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Matching filters</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-[11px] font-medium text-sage-700">Approval Actions</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.approvalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Reviews, returns &amp; sign-offs</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">Most Active User</p>
          <p className="mt-1 truncate text-base font-semibold text-sage-900">
            {summaries[0]?.actorName ?? '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-sage-700">
            {summaries[0]
              ? `${summaries[0].totalEvents} ${summaries[0].totalEvents === 1 ? 'action' : 'actions'}`
              : 'No events'}
          </p>
        </Surface>
      </div>

      {/* Filters */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="user-activity-search" className="sr-only">
                Search user activity
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="user-activity-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder="Search user, action, task ID, or detail..."
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasFilters && !selectedActorId}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter by department"
              value={filters.departmentId}
              onChange={(e) => setFilters((p) => ({ ...p, departmentId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">
                {departmentScopeId ? 'Scoped Department' : 'All Departments'}
              </option>
              {visibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by role"
              value={filters.role}
              onChange={(e) =>
                setFilters((p) => ({ ...p, role: e.target.value as 'All' | UserRole }))
              }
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
              idPrefix="user-activity-custom-dates"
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

      {/* User Activity Summary Table */}
      <Surface className="overflow-hidden">
        {summaries.length === 0 ? (
          <EmptyState
            title="No user activity matches these filters"
            description="Adjust your search, role, category, or date filters to view recorded user actions."
            actionLabel="Reset filters"
            onAction={handleReset}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">User</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Total</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Tasks</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Approvals</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Collab</th>
                    <th className="whitespace-nowrap px-3 py-3 text-right">Org/Sys</th>
                    <th className="px-3 py-3">Last Action</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {summaries.map((row) => {
                    const isSelected = selectedActorId === row.actorId;
                    return (
                      <tr
                        key={row.actorId}
                        onClick={() =>
                          setSelectedActorId((prev) =>
                            prev === row.actorId ? null : row.actorId
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-dusad-green-100/45' : 'hover:bg-sage-100/70'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedActorId((prev) =>
                                prev === row.actorId ? null : row.actorId
                              );
                            }}
                            className="text-left focus:outline-none focus-visible:underline"
                          >
                            <p className="font-medium text-sage-900">{row.actorName}</p>
                            <p className="text-[11px] text-sage-700">
                              <span className="font-mono">{row.employeeCode}</span> ·{' '}
                              {row.role === 'unknown' ? 'User' : ROLE_DISPLAY_LABELS[row.role]}
                            </p>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">{row.departmentName}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-sage-900">
                          {row.totalEvents}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.taskEvents}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.approvalEvents}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.collaborationEvents}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.orgAndSystemEvents}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">{row.lastAction}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-700">
                          {row.lastTimestamp}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {summaries.map((row) => {
                const isSelected = selectedActorId === row.actorId;
                return (
                  <li key={row.actorId} className={isSelected ? 'bg-dusad-green-100/35' : ''}>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedActorId((prev) =>
                          prev === row.actorId ? null : row.actorId
                        )
                      }
                      className="flex w-full flex-col gap-1 p-4 text-left focus:outline-none focus-visible:underline"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-sage-900">
                          {row.actorName}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-sage-900">
                          {row.totalEvents} {row.totalEvents === 1 ? 'event' : 'events'}
                        </span>
                      </div>
                      <span className="text-xs text-sage-700">
                        {row.departmentName} ·{' '}
                        {row.role === 'unknown' ? 'User' : ROLE_DISPLAY_LABELS[row.role]}
                      </span>
                      <span className="text-xs text-sage-800">
                        Last: {row.lastAction}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-sage-700">
                        {row.lastTimestamp}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>

      {/* Selected User Timeline Panel */}
      {selectedSummary && (
        <Surface className="p-5">
          <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                Recent Actions — {selectedSummary.actorName}
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                {selectedActorLogs.length}{' '}
                {selectedActorLogs.length === 1 ? 'event' : 'events'} · {selectedSummary.departmentName}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close user timeline"
              onClick={() => setSelectedActorId(null)}
              className="no-print inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ol className="mt-3 divide-y divide-sage-500/45">
            {selectedActorLogs.map((entry) => {
              const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-sage-900">
                        {entry.action}
                      </span>
                      <span className="text-[11px] font-medium text-sage-700">
                        {classifyActivityCategory(entry.action)}
                      </span>
                      {entry.taskId &&
                        (linkedTask ? (
                          <button
                            type="button"
                            onClick={() => onOpenTask(linkedTask)}
                            className="font-mono text-xs tabular-nums text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                          >
                            {entry.taskId}
                          </button>
                        ) : (
                          <span className="font-mono text-xs tabular-nums text-sage-700">
                            {entry.taskId}
                          </span>
                        ))}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-sage-800">
                      {entry.detail}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-sage-700">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{entry.timestamp}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </Surface>
      )}
    </div>
  );
}
