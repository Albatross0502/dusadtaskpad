import { useMemo, useState } from 'react';
import { Download, Info, Printer, Search } from 'lucide-react';
import type { DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  buildPerformanceCsv,
  computeCompanyPerformanceBreakdown,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
  computeEntityPerformance,
  filterTasksByPerformanceWindow,
  getTasksAssignedToEmployee,
  type PerformanceDateWindow,
  type PerformanceRouteId,
} from '../../utils/performance';
import { isTaskOverdue } from '../../utils/dashboard';
import { downloadUtf8Csv } from '../../utils/reports';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { HorizontalBarList } from './PerformanceBars';
import { PerformanceSubNav } from './PerformanceSubNav';

interface PerformanceViewProps {
  routeId: PerformanceRouteId;
  dataset: DemoDataset;
  currentRole: UserRole;
  actorId: string;
  actorName: string;
  todayIso: string;
  onNavigate: (routeId: PerformanceRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
}

const ROUTE_TITLES: Record<PerformanceRouteId, { title: string; subtitle: string }> = {
  'perf-my': {
    title: 'My Performance',
    subtitle: 'Personal task completion, timeliness, overdue, and review counts from local demo records.',
  },
  'perf-employee': {
    title: 'Employee Performance',
    subtitle: 'Provisional employee workload and completion breakdown across filtered demonstration records.',
  },
  'perf-department': {
    title: 'Department Performance',
    subtitle: 'Department completion rates, overdue load, and review backlogs calculated live.',
  },
  'perf-company': {
    title: 'Company Performance',
    subtitle: 'Executive provisional overview comparing departments, statuses, priorities, and categories.',
  },
};

const WINDOW_LABELS: Record<PerformanceDateWindow, string> = {
  all: 'All Dates',
  this_month: 'This Month',
  last_30_days: 'Last 30 Days',
};

const triggerCsvDownload = downloadUtf8Csv;

export function PerformanceView({
  routeId,
  dataset,
  currentRole,
  actorId,
  actorName,
  todayIso,
  onNavigate,
  onViewTask,
}: PerformanceViewProps) {
  const [dateWindow, setDateWindow] = useState<PerformanceDateWindow>('all');
  const [departmentId, setDepartmentId] = useState('all');
  const [query, setQuery] = useState('');
  const [empSort, setEmpSort] = useState<'completion_desc' | 'overdue_desc' | 'on_time_desc' | 'assigned_desc'>('completion_desc');
  const [deptSort, setDeptSort] = useState<'completion_desc' | 'overdue_desc' | 'open_desc'>('completion_desc');

  const meta = ROUTE_TITLES[routeId];

  const myTasks = useMemo(() => {
    const windowed = filterTasksByPerformanceWindow(dataset.tasks, dateWindow, todayIso);
    return getTasksAssignedToEmployee(windowed, actorId);
  }, [dataset.tasks, dateWindow, todayIso, actorId]);

  const myMetrics = useMemo(
    () => computeEntityPerformance(myTasks, todayIso),
    [myTasks, todayIso]
  );

  const deptIds = useMemo(
    () => new Set(dataset.departments.map((d) => d.id)),
    [dataset.departments]
  );
  const effectiveDepartmentId =
    departmentId !== 'all' && deptIds.has(departmentId) ? departmentId : 'all';

  const employeeRows = useMemo(
    () =>
      computeEmployeePerformanceRows(dataset, todayIso, {
        dateWindow,
        departmentId: effectiveDepartmentId,
        query,
        sortBy: empSort,
      }),
    [dataset, todayIso, dateWindow, effectiveDepartmentId, query, empSort]
  );

  const departmentRows = useMemo(
    () =>
      computeDepartmentPerformanceRows(dataset, todayIso, {
        dateWindow,
        sortBy: deptSort,
      }),
    [dataset, todayIso, dateWindow, deptSort]
  );

  const company = useMemo(
    () => computeCompanyPerformanceBreakdown(dataset, todayIso, dateWindow),
    [dataset, todayIso, dateWindow]
  );

  const myCategoryBars = useMemo(() => {
    const categories = ['Daily', 'Weekly', 'Monthly', 'Other'] as const;
    return categories.map((cat) => {
      const subset = myTasks.filter((t) => t.category === cat);
      const done = subset.filter((t) => t.status === 'Completed').length;
      const pct = subset.length > 0 ? Math.round((done / subset.length) * 100) : 0;
      return {
        id: cat,
        label: cat,
        sublabel: `${done} completed of ${subset.length} ${subset.length === 1 ? 'task' : 'tasks'}`,
        valueText: `${pct}%`,
        percent: pct,
        tone: (cat === 'Daily' ? 'green' : cat === 'Weekly' ? 'info' : cat === 'Monthly' ? 'gold' : 'slate') as 'green' | 'info' | 'gold' | 'slate',
      };
    });
  }, [myTasks]);

  function handleExportCsv() {
    if (routeId === 'perf-my') {
      const csv = buildPerformanceCsv(
        ['Employee', 'Period', 'Total', 'Open', 'Completed', 'Verified', 'Overdue', 'Returned', 'Completion %', 'On-Time %'],
        [
          [
            actorName,
            WINDOW_LABELS[dateWindow],
            myMetrics.total,
            myMetrics.open,
            myMetrics.completed,
            myMetrics.verifiedApproved,
            myMetrics.overdue,
            myMetrics.returned,
            myMetrics.completionRate,
            myMetrics.onTimeRate,
          ],
        ]
      );
      triggerCsvDownload(`dusad-my-performance-${todayIso}.csv`, csv);
      return;
    }

    if (routeId === 'perf-employee') {
      const csv = buildPerformanceCsv(
        ['Code', 'Employee', 'Department', 'Sub-Department', 'Total', 'Open', 'Overdue', 'Returned', 'Completed', 'Verified', 'Completion %', 'On-Time %'],
        employeeRows.map((r) => [
          r.employeeCode,
          r.name,
          r.departmentName,
          r.subDepartment ?? '',
          r.metrics.total,
          r.metrics.open,
          r.metrics.overdue,
          r.metrics.returned,
          r.metrics.completed,
          r.metrics.verifiedApproved,
          r.metrics.completionRate,
          r.metrics.onTimeRate,
        ])
      );
      triggerCsvDownload(`dusad-employee-performance-${todayIso}.csv`, csv);
      return;
    }

    const rows = routeId === 'perf-department' ? departmentRows : company.departments;
    const csv = buildPerformanceCsv(
      ['Department', 'Head', 'Active Staff', 'Total Tasks', 'Open', 'Under Review', 'Overdue', 'Completed', 'Verified', 'Completion %', 'On-Time %'],
      rows.map((r) => [
        r.departmentName,
        r.headName,
        r.activeStaff,
        r.metrics.total,
        r.metrics.open,
        r.metrics.underReview,
        r.metrics.overdue,
        r.metrics.completed,
        r.metrics.verifiedApproved,
        r.metrics.completionRate,
        r.metrics.onTimeRate,
      ])
    );
    triggerCsvDownload(`dusad-${routeId === 'perf-department' ? 'department' : 'company'}-performance-${todayIso}.csv`, csv);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Provisional metrics · {WINDOW_LABELS[dateWindow]}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {meta.title}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{meta.subtitle}</p>
        </div>

        <div className="no-print flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <select
            aria-label="Select performance date window"
            value={dateWindow}
            onChange={(e) => setDateWindow(e.target.value as PerformanceDateWindow)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:w-auto"
          >
            <option value="all">All Dates</option>
            <option value="this_month">This Month</option>
            <option value="last_30_days">Last 30 Days</option>
          </select>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              variant="secondary"
              size="md"
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={handleExportCsv}
              className="w-full sm:w-auto"
            >
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon={<Printer className="h-4 w-4" aria-hidden="true" />}
              onClick={() => window.print()}
              className="w-full sm:w-auto"
            >
              Print
            </Button>
          </div>
        </div>
      </div>

      {/* Honest Provisional Notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-4 py-3 text-xs leading-relaxed text-[#7A3B08]"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-[#7A3B08]">Provisional counts only:</strong> All
          percentages are calculated directly from fictional browser-side task records (Completion % =
          Completed ÷ Total; On-Time % = Completed on/before due date ÷ Completed with completion date).
          Final company appraisal weights and scoring rules are pending management confirmation.
        </span>
      </div>

      {/* Role-aware sub-navigation */}
      <PerformanceSubNav
        activeRouteId={routeId}
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* MY PERFORMANCE */}
      {routeId === 'perf-my' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Completion Rate</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                  {myMetrics.completionRate}%
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {myMetrics.completed} of {myMetrics.total} {myMetrics.total === 1 ? 'task' : 'tasks'}
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">On-Time Rate</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
                  {myMetrics.completed > 0 ? `${myMetrics.onTimeRate}%` : '—'}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {myMetrics.onTimeCompleted} on time · {myMetrics.lateCompleted} late
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Verified Approved</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
                  {myMetrics.verifiedApproved}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {myMetrics.unverifiedCompleted} unverified
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Overdue / Returned</p>
                <p
                  className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                    myMetrics.overdue > 0 || myMetrics.returned > 0
                      ? 'text-status-danger'
                      : 'text-sage-900'
                  }`}
                >
                  {myMetrics.overdue} / {myMetrics.returned}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {myMetrics.open} open {myMetrics.open === 1 ? 'task' : 'tasks'}
                </p>
              </div>
            </Surface>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                Completion by Task Category
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Task categories remain independent from recurrence frequency.
              </p>
              <div className="mt-4">
                <HorizontalBarList items={myCategoryBars} />
              </div>
            </Surface>

            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                My Open &amp; Recent Tasks
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Select any task to inspect or update progress in Task Details.
              </p>
              {myTasks.length === 0 ? (
                <div className="mt-3">
                  <EmptyState
                    title="No tasks in this date window"
                    description="Switch to All Dates to inspect every task assigned to your demo user."
                  />
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-sage-500/45">
                  {myTasks.slice(0, 6).map((task) => {
                    const isOverdue = isTaskOverdue(task, todayIso);
                    return (
                      <li key={task.id} className="flex items-start justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="block max-w-full truncate text-left text-sm font-medium text-sage-900 hover:text-brand-green hover:underline"
                          >
                            {task.title}
                          </button>
                          <p className="mt-0.5 text-[11px] text-sage-700">
                            <span className="font-mono">{task.id}</span> · {task.category} · {task.status}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-mono text-xs tabular-nums ${
                            isOverdue ? 'font-medium text-status-danger' : 'text-sage-700'
                          }`}
                        >
                          {task.dueDate}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Surface>
          </div>
        </>
      )}

      {/* EMPLOYEE PERFORMANCE */}
      {routeId === 'perf-employee' && (
        <>
          <Surface className="no-print p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="relative">
                <label htmlFor="perf-emp-search" className="sr-only">
                  Search employees
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                  aria-hidden="true"
                />
                <input
                  id="perf-emp-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search employee, code, role…"
                  className="min-h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
                />
              </div>

              <select
                aria-label="Filter employees by department"
                value={effectiveDepartmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
              >
                <option value="all">All Departments</option>
                {dataset.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort employee performance"
                value={empSort}
                onChange={(e) =>
                  setEmpSort(
                    e.target.value as 'completion_desc' | 'overdue_desc' | 'on_time_desc' | 'assigned_desc'
                  )
                }
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
              >
                <option value="completion_desc">Sort: Completion Rate</option>
                <option value="overdue_desc">Sort: Highest Overdue</option>
                <option value="on_time_desc">Sort: On-Time Rate</option>
                <option value="assigned_desc">Sort: Most Assigned</option>
              </select>
            </div>
          </Surface>

          <Surface className="overflow-hidden">
            {employeeRows.length === 0 ? (
              <EmptyState
                title="No employees match these filters"
                description="Try clearing the search query or selecting All Departments."
                actionLabel={
                  query.trim() || effectiveDepartmentId !== 'all' ? 'Reset filters' : undefined
                }
                onAction={
                  query.trim() || effectiveDepartmentId !== 'all'
                    ? () => {
                        setQuery('');
                        setDepartmentId('all');
                      }
                    : undefined
                }
              />
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-sage-300 bg-sage-100/80 text-xs font-semibold text-sage-800">
                        <th className="pl-4 pr-3 py-3">Employee</th>
                        <th className="px-3 py-3">Department</th>
                        <th className="whitespace-nowrap px-3 py-3 text-right">Assigned</th>
                        <th className="whitespace-nowrap px-3 py-3 text-right">Open / Rev.</th>
                        <th className="whitespace-nowrap px-3 py-3 text-right">Overdue</th>
                        <th className="whitespace-nowrap px-3 py-3 text-right">Done / Ver.</th>
                        <th className="whitespace-nowrap pl-3 pr-4 py-3 text-right">Completion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-300/70">
                      {employeeRows.map((row) => (
                        <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/60">
                          <td className="pl-4 pr-3 py-3">
                            <p className="font-medium text-sage-900">{row.name}</p>
                            <p className="text-[11px] text-sage-700">
                              <span className="font-mono">{row.employeeCode}</span> · {row.designation}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs text-sage-800">
                            {row.departmentName}
                            {row.subDepartment ? ` / ${row.subDepartment}` : ''}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                            {row.metrics.total}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.metrics.open} / {row.metrics.underReview}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                              row.metrics.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
                            }`}
                          >
                            {row.metrics.overdue}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                            {row.metrics.completed} / {row.metrics.verifiedApproved}
                          </td>
                          <td className="pl-3 pr-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                            {row.metrics.completionRate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-sage-300/70 md:hidden">
                  {employeeRows.map((row) => (
                    <li key={row.employeeId} className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-sage-900">{row.name}</p>
                          <p className="text-xs text-sage-700">
                            {row.departmentName}
                            {row.subDepartment ? ` / ${row.subDepartment}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold tabular-nums text-brand-green">
                          {row.metrics.completionRate}%
                        </span>
                      </div>
                      <p className="mt-2 font-mono text-xs tabular-nums text-sage-700">
                        Total {row.metrics.total} · Open {row.metrics.open} · Overdue{' '}
                        <span className={row.metrics.overdue > 0 ? 'font-semibold text-status-danger' : ''}>
                          {row.metrics.overdue}
                        </span>{' '}
                        · Done {row.metrics.completed} ({row.metrics.verifiedApproved} verified)
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Surface>
        </>
      )}

      {/* DEPARTMENT PERFORMANCE */}
      {routeId === 'perf-department' && (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Surface className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    Completion Rate by Department
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">
                    Calculated from tasks assigned to each department.
                  </p>
                </div>
                <select
                  aria-label="Sort departments"
                  value={deptSort}
                  onChange={(e) =>
                    setDeptSort(e.target.value as 'completion_desc' | 'overdue_desc' | 'open_desc')
                  }
                  className="no-print min-h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20 sm:w-auto sm:shrink-0"
                >
                  <option value="completion_desc">Completion %</option>
                  <option value="overdue_desc">Overdue Count</option>
                  <option value="open_desc">Open Workload</option>
                </select>
              </div>
              <div className="mt-4">
                <HorizontalBarList
                  items={departmentRows.map((d) => ({
                    id: d.departmentId,
                    label: d.departmentName,
                    sublabel: `${d.metrics.completed}/${d.metrics.total} completed · ${d.metrics.overdue} overdue`,
                    valueText: `${d.metrics.completionRate}%`,
                    percent: d.metrics.completionRate,
                    tone:
                      d.metrics.overdue > 0
                        ? 'gold'
                        : d.metrics.completionRate >= 50
                        ? 'green'
                        : 'info',
                  }))}
                />
              </div>
            </Surface>

            <Surface className="overflow-hidden">
              <div className="border-b border-sage-500/60 px-5 py-4">
                <h3 className="font-display text-base font-semibold text-sage-900">
                  Department Summary Table
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  Includes active headcount and verified vs. submitted completions.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-xs font-semibold text-sage-800">
                      <th className="pl-5 pr-2 py-2.5">Department</th>
                      <th className="px-2 py-2.5 text-right">Staff</th>
                      <th className="px-2 py-2.5 text-right">Open</th>
                      <th className="px-2 py-2.5 text-right">Overdue</th>
                      <th className="pl-2 pr-5 py-2.5 text-right">Done / Ver.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/50">
                    {departmentRows.map((row) => (
                      <tr key={row.departmentId} className="transition-colors hover:bg-sage-100/70">
                        <td className="pl-5 pr-2 py-2.5">
                          <p className="text-xs font-medium text-sage-900">{row.departmentName}</p>
                          <p className="text-[11px] text-sage-700">{row.headName}</p>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.activeStaff}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.metrics.open}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                            row.metrics.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
                          }`}
                        >
                          {row.metrics.overdue}
                        </td>
                        <td className="pl-2 pr-5 py-2.5 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                          {row.metrics.completed} / {row.metrics.verifiedApproved}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          </div>
        </>
      )}

      {/* COMPANY PERFORMANCE */}
      {routeId === 'perf-company' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Company Completion</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                  {company.totals.completionRate}%
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {company.totals.completed} of {company.totals.total}{' '}
                  {company.totals.total === 1 ? 'task' : 'tasks'}
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Verification Rate</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
                  {company.totals.verificationRate}%
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {company.totals.verifiedApproved} verified · {company.totals.unverifiedCompleted} pending
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Under Review</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
                  {company.totals.underReview}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {company.totals.returned} returned
                </p>
              </div>
            </Surface>
            <Surface className="overflow-hidden">
              <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
              <div className="p-4">
                <p className="text-xs font-medium text-sage-700">Overdue Tasks</p>
                <p
                  className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                    company.totals.overdue > 0 ? 'text-status-danger' : 'text-sage-900'
                  }`}
                >
                  {company.totals.overdue}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                  {company.totals.open} total open
                </p>
              </div>
            </Surface>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                Workflow Status Distribution
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Live breakdown across all 7 workflow states.
              </p>
              <div className="mt-4">
                <HorizontalBarList
                  items={company.statusDistribution.map((s) => ({
                    id: s.label,
                    label: s.label,
                    valueText: `${s.count} (${s.sharePercent}%)`,
                    percent: s.sharePercent,
                    tone: s.tone,
                  }))}
                />
              </div>
            </Surface>

            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                Department Completion Comparison
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Share of completed tasks within each department.
              </p>
              <div className="mt-4">
                <HorizontalBarList
                  items={company.departments.map((d) => ({
                    id: d.departmentId,
                    label: d.departmentName,
                    sublabel: `${d.metrics.total} ${d.metrics.total === 1 ? 'task' : 'tasks'} · ${d.metrics.overdue} overdue`,
                    valueText: `${d.metrics.completionRate}%`,
                    percent: d.metrics.completionRate,
                    tone: d.metrics.overdue > 0 ? 'gold' : 'green',
                  }))}
                />
              </div>
            </Surface>

            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                Priority &amp; Category Mix
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Approved priority levels (High, Medium, Low) and task categories.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <HorizontalBarList
                  items={company.priorityDistribution.map((p) => ({
                    id: p.label,
                    label: p.label.replace(' Priority', ''),
                    valueText: `${p.count}`,
                    percent: p.sharePercent,
                    tone: p.tone,
                  }))}
                />
                <HorizontalBarList
                  items={company.categoryDistribution.map((c) => ({
                    id: c.label,
                    label: c.label,
                    valueText: `${c.count}`,
                    percent: c.sharePercent,
                    tone: c.tone,
                  }))}
                />
              </div>
            </Surface>

            <Surface className="p-5">
              <h3 className="font-display text-base font-semibold text-sage-900">
                Follow-Up Attention List
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Employees with overdue or returned tasks requiring coordination.
              </p>
              {company.attentionEmployees.length === 0 ? (
                <p className="mt-4 text-sm text-sage-700">
                  No employees currently have overdue or returned items.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-sage-500/45">
                  {company.attentionEmployees.slice(0, 6).map((row) => (
                    <li
                      key={row.employeeId}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-sage-900">{row.name}</p>
                        <p className="truncate text-[11px] text-sage-700">
                          {row.departmentName}
                        </p>
                      </div>
                      <div className="shrink-0 font-mono tabular-nums text-sage-800">
                        <span className="font-semibold text-status-danger">
                          {row.metrics.overdue} overdue
                        </span>{' '}
                        · {row.metrics.returned} returned
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </div>
        </>
      )}
    </div>
  );
}
