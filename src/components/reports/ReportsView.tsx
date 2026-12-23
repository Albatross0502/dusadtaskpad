import { useMemo, useState } from 'react';
import {
  Download,
  Info,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import { isClosedIncompleteTask } from '../../utils/foundationSchema';
import {
  buildPerformanceCsv,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
} from '../../utils/performance';
import {
  buildApprovalHistoryCsv,
  buildApprovalQueueCsv,
  buildOverdueCsv,
  buildTasksCsv,
  downloadUtf8Csv,
  filterTasksForReport,
  getApprovalLogReportRows,
  getApprovalQueueReportRows,
  getDefaultReportFilters,
  getOverdueReportRows,
  type ApprovalReportMode,
  type ReportFilters,
  type ReportsRouteId,
  type TaskReportPreset,
} from '../../utils/reports';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ReportsSubNav } from './ReportsSubNav';

interface ReportsViewProps {
  routeId: ReportsRouteId;
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  todayIso: string;
  onNavigate: (routeId: ReportsRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

const ROUTE_META: Record<ReportsRouteId, { title: string; subtitle: string }> = {
  'reports-tasks': {
    title: 'Task Reports',
    subtitle: 'Filter tasks by category, priority, status, department, and due date window for CSV export or printing.',
  },
  'reports-employees': {
    title: 'Employee Reports',
    subtitle: 'Employee-wise workload and provisional completion counts calculated from local demo records.',
  },
  'reports-departments': {
    title: 'Department Reports',
    subtitle: 'Department-level workload, overdue totals, verification rates, and staff summary.',
  },
  'reports-overdue': {
    title: 'Overdue Reports',
    subtitle: 'Actionable list of open overdue tasks ordered by days past deadline for follow-up.',
  },
  'reports-approvals': {
    title: 'Approval Reports',
    subtitle: 'Track pending review queues, returned/rejected items, verified approvals, and approval action logs.',
  },
};

const ALL_STATUSES: TaskStatus[] = [
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
];

export function ReportsView({
  routeId,
  dataset,
  authorisedTasks,
  todayIso,
  onNavigate,
  onOpenTask,
}: ReportsViewProps) {
  const [filters, setFilters] = useState<ReportFilters>(() => getDefaultReportFilters());
  const meta = ROUTE_META[routeId];

  const deptMap = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );
  const taskMap = useMemo(
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
  );

  const effectiveDepartmentId =
    filters.departmentId !== 'All' && deptMap.has(filters.departmentId)
      ? filters.departmentId
      : 'All';

  const departmentEmployees = useMemo(
    () =>
      effectiveDepartmentId === 'All'
        ? dataset.employees
        : dataset.employees.filter((e) => e.departmentId === effectiveDepartmentId),
    [dataset.employees, effectiveDepartmentId]
  );

  const effectiveEmployeeId =
    filters.employeeId !== 'All' &&
    departmentEmployees.some((e) => e.id === filters.employeeId)
      ? filters.employeeId
      : 'All';

  const effectiveFilters: ReportFilters = useMemo(
    () => ({
      ...filters,
      departmentId: effectiveDepartmentId,
      employeeId: effectiveEmployeeId,
    }),
    [filters, effectiveDepartmentId, effectiveEmployeeId]
  );

  const hasInvalidDateRange = Boolean(
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
  );

  // Scoped dataset for performance-based reports (employee/department)
  const scopedDateTasks = useMemo(
    () =>
      authorisedTasks.filter((t) => {
        if (effectiveFilters.dateFrom && t.dueDate < effectiveFilters.dateFrom) return false;
        if (effectiveFilters.dateTo && t.dueDate > effectiveFilters.dateTo) return false;
        return true;
      }),
    [authorisedTasks, effectiveFilters.dateFrom, effectiveFilters.dateTo]
  );

  const taskRows = useMemo(
    () => filterTasksForReport(authorisedTasks, dataset, effectiveFilters),
    [authorisedTasks, dataset, effectiveFilters]
  );

  const employeeRows = useMemo(() => {
    const scopedDataset: DemoDataset = { ...dataset, tasks: scopedDateTasks };
    return computeEmployeePerformanceRows(scopedDataset, todayIso, {
      query: effectiveFilters.query,
      departmentId: effectiveFilters.departmentId === 'All' ? 'all' : effectiveFilters.departmentId,
      dateWindow: 'all',
      sortBy: 'overdue_desc',
    });
  }, [dataset, scopedDateTasks, todayIso, effectiveFilters.query, effectiveFilters.departmentId]);

  const departmentRows = useMemo(() => {
    const scopedDataset: DemoDataset = { ...dataset, tasks: scopedDateTasks };
    const q = effectiveFilters.query.trim().toLowerCase();
    return computeDepartmentPerformanceRows(scopedDataset, todayIso, {
      dateWindow: 'all',
      sortBy: 'overdue_desc',
    }).filter((r) => {
      if (effectiveFilters.departmentId !== 'All' && r.departmentId !== effectiveFilters.departmentId) return false;
      if (q && !`${r.departmentName} ${r.headName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dataset, scopedDateTasks, todayIso, effectiveFilters.departmentId, effectiveFilters.query]);

  const overdueRows = useMemo(
    () => getOverdueReportRows(dataset, authorisedTasks, todayIso, effectiveFilters),
    [dataset, authorisedTasks, todayIso, effectiveFilters]
  );

  const approvalQueueRows = useMemo(
    () => getApprovalQueueReportRows(dataset, authorisedTasks, effectiveFilters),
    [dataset, authorisedTasks, effectiveFilters]
  );

  const approvalHistoryRows = useMemo(
    () => getApprovalLogReportRows(dataset, effectiveFilters),
    [dataset, effectiveFilters]
  );

  function handleExportCsv() {
    let filename = `dusad-report-${todayIso}.csv`;
    let csv = '';

    switch (routeId) {
      case 'reports-tasks':
        filename = `dusad-task-report-${todayIso}.csv`;
        csv = buildTasksCsv(dataset, taskRows);
        break;
      case 'reports-employees':
        filename = `dusad-employee-report-${todayIso}.csv`;
        csv = buildPerformanceCsv(
          [
            'Code',
            'Employee',
            'Department',
            'Designation',
            'Total',
            'Open',
            'Completed',
            'Verified',
            'Overdue',
            'Under Review',
            'Returned',
            'Completion % (Provisional)',
            'On-Time % (Provisional)',
          ],
          employeeRows.map((r) => [
            r.employeeCode,
            r.name,
            r.departmentName,
            r.designation,
            r.metrics.total,
            r.metrics.open,
            r.metrics.completed,
            r.metrics.verifiedApproved,
            r.metrics.overdue,
            r.metrics.underReview,
            r.metrics.returned,
            r.metrics.completionRate,
            r.metrics.onTimeRate,
          ])
        );
        break;
      case 'reports-departments':
        filename = `dusad-department-report-${todayIso}.csv`;
        csv = buildPerformanceCsv(
          [
            'Department',
            'Head',
            'Active Staff',
            'Total',
            'Open',
            'Completed',
            'Verified',
            'Overdue',
            'Under Review',
            'Completion % (Provisional)',
            'Verification % (Provisional)',
          ],
          departmentRows.map((r) => [
            r.departmentName,
            r.headName,
            r.activeStaff,
            r.metrics.total,
            r.metrics.open,
            r.metrics.completed,
            r.metrics.verifiedApproved,
            r.metrics.overdue,
            r.metrics.underReview,
            r.metrics.completionRate,
            r.metrics.verificationRate,
          ])
        );
        break;
      case 'reports-overdue':
        filename = `dusad-overdue-report-${todayIso}.csv`;
        csv = buildOverdueCsv(overdueRows);
        break;
      case 'reports-approvals':
        if (filters.approvalMode === 'history') {
          filename = `dusad-approval-history-${todayIso}.csv`;
          csv = buildApprovalHistoryCsv(approvalHistoryRows);
        } else {
          filename = `dusad-approval-queue-${todayIso}.csv`;
          csv = buildApprovalQueueCsv(approvalQueueRows);
        }
        break;
    }

    downloadUtf8Csv(filename, csv);
  }

  function handleResetFilters() {
    setFilters(getDefaultReportFilters());
  }

  // Dynamic KPI summary cards per report
  const kpis = useMemo(() => {
    switch (routeId) {
      case 'reports-tasks': {
        const completed = taskRows.filter((t) => t.status === 'Completed' && !isClosedIncompleteTask(t)).length;
        const verified = taskRows.filter((t) => t.status === 'Completed' && t.verifiedApproved && !isClosedIncompleteTask(t)).length;
        const openActive = taskRows.filter((t) => t.status !== 'Completed' && !isClosedIncompleteTask(t)).length;
        const high = taskRows.filter((t) => t.priority === 'High' && t.status !== 'Completed' && !isClosedIncompleteTask(t)).length;
        return [
          { label: 'Matching Tasks', value: String(taskRows.length), sub: 'Current filter set', bar: 'bg-brand-green' },
          { label: 'Open / Active', value: String(openActive), sub: 'Excl. completed & closed', bar: 'bg-sage-700' },
          { label: 'Completed / Verified', value: `${completed} / ${verified}`, sub: 'Submitted vs approved', bar: 'bg-brand-lime' },
          { label: 'High Priority Open', value: String(high), sub: 'Needs close tracking', bar: high > 0 ? 'bg-dusad-warm-500' : 'bg-sage-500' },
        ];
      }
      case 'reports-employees': {
        const totalTasks = employeeRows.reduce((s, r) => s + r.metrics.total, 0);
        const totalOverdue = employeeRows.reduce((s, r) => s + r.metrics.overdue, 0);
        const avgCompletion =
          employeeRows.length > 0
            ? Math.round(
                employeeRows.reduce((s, r) => s + r.metrics.completionRate, 0) / employeeRows.length
              )
            : 0;
        return [
          { label: 'Employees Listed', value: String(employeeRows.length), sub: 'In current filter', bar: 'bg-brand-green' },
          { label: 'Task Assignments', value: String(totalTasks), sub: 'Incl. shared tasks', bar: 'bg-sage-700' },
          { label: 'Avg Completion (Prov.)', value: `${avgCompletion}%`, sub: 'Unweighted mean', bar: 'bg-brand-lime' },
          { label: 'Total Overdue Items', value: String(totalOverdue), sub: 'Across listed staff', bar: totalOverdue > 0 ? 'bg-status-danger' : 'bg-brand-lime' },
        ];
      }
      case 'reports-departments': {
        const totalTasks = departmentRows.reduce((s, r) => s + r.metrics.total, 0);
        const totalVerified = departmentRows.reduce((s, r) => s + r.metrics.verifiedApproved, 0);
        const totalOverdue = departmentRows.reduce((s, r) => s + r.metrics.overdue, 0);
        return [
          { label: 'Departments', value: String(departmentRows.length), sub: 'Active / matching', bar: 'bg-brand-green' },
          { label: 'Total Tasks', value: String(totalTasks), sub: 'In selected window', bar: 'bg-sage-700' },
          { label: 'Verified Tasks', value: String(totalVerified), sub: 'Approved & verified', bar: 'bg-brand-lime' },
          { label: 'Overdue Load', value: String(totalOverdue), sub: 'Open past deadline', bar: totalOverdue > 0 ? 'bg-status-danger' : 'bg-brand-lime' },
        ];
      }
      case 'reports-overdue': {
        const maxDays = overdueRows[0]?.daysOverdue ?? 0;
        const highCount = overdueRows.filter((r) => r.task.priority === 'High').length;
        const depts = new Set(overdueRows.map((r) => r.task.departmentId)).size;
        return [
          { label: 'Overdue Tasks', value: String(overdueRows.length), sub: 'Open past due date', bar: overdueRows.length > 0 ? 'bg-status-danger' : 'bg-brand-lime' },
          { label: 'Max Days Overdue', value: `${maxDays}d`, sub: 'Oldest open item', bar: maxDays > 0 ? 'bg-dusad-warm-500' : 'bg-sage-500' },
          { label: 'High Priority', value: String(highCount), sub: 'Urgent follow-up', bar: highCount > 0 ? 'bg-status-danger' : 'bg-sage-500' },
          { label: 'Departments Impacted', value: String(depts), sub: 'With overdue tasks', bar: 'bg-sage-700' },
        ];
      }
      case 'reports-approvals': {
        const pending = approvalQueueRows.filter(
          (r) => r.queueState === 'Pending Review' || r.queueState === 'Unverified Completed'
        ).length;
        const returned = approvalQueueRows.filter((r) => r.queueState === 'Returned').length;
        const verified = approvalQueueRows.filter((r) => r.queueState === 'Verified Approved').length;
        return [
          { label: 'Awaiting Action', value: String(pending), sub: 'Review or verify', bar: pending > 0 ? 'bg-dusad-warm-500' : 'bg-brand-lime' },
          { label: 'Returned', value: String(returned), sub: 'Correction requested', bar: returned > 0 ? 'bg-status-danger' : 'bg-sage-500' },
          { label: 'Verified Approved', value: String(verified), sub: 'Signed off', bar: 'bg-brand-green' },
          { label: 'Approval Log Events', value: String(approvalHistoryRows.length), sub: 'Filtered actions', bar: 'bg-sage-700' },
        ];
      }
    }
  }, [routeId, taskRows, employeeRows, departmentRows, overdueRows, approvalQueueRows, approvalHistoryRows]);

  const showCategoryAndPreset = routeId === 'reports-tasks';
  const showPriority = routeId === 'reports-tasks' || routeId === 'reports-overdue' || routeId === 'reports-approvals';
  const showStatus = routeId === 'reports-tasks' || (routeId === 'reports-approvals' && filters.approvalMode === 'queue');
  const showEmployee = routeId === 'reports-tasks' || routeId === 'reports-overdue';

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive header */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-bold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-semibold text-sage-800">{meta.title}</p>
        <p className="mt-0.5 text-xs text-sage-700">
          Generated on {todayIso} · Demonstration Data (Provisional browser-local records)
        </p>
      </div>

      {/* Screen Header */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Reports
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">{meta.title}</h2>
          <p className="mt-1 text-sm text-sage-700">{meta.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print Report
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>

      <div className="no-print flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-sage-900">Frontend export notice:</strong> CSV
          files use UTF-8 encoding (supporting English &amp; Hindi text in Excel) and reflect your
          active filters over browser-local demonstration records.
        </p>
      </div>

      <ReportsSubNav activeRouteId={routeId} onNavigate={onNavigate} />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Surface key={kpi.label} className="relative overflow-hidden p-4">
            <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${kpi.bar}`} />
            <p className="text-xs font-medium text-sage-700">{kpi.label}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
              {kpi.value}
            </p>
            <p className="mt-0.5 text-[11px] text-sage-700">{kpi.sub}</p>
          </Surface>
        ))}
      </div>

      {/* Filters Toolbar */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <label htmlFor="report-search" className="sr-only">
                Search report rows
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="report-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder="Search ID, title, employee, department..."
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {routeId === 'reports-approvals' && (
                <div className="inline-flex overflow-hidden rounded-lg border border-sage-500/70 bg-sage-300/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setFilters((p) => ({ ...p, approvalMode: 'queue' as ApprovalReportMode }))}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
                      filters.approvalMode === 'queue'
                        ? 'bg-white text-dusad-green-700 shadow-xs'
                        : 'text-sage-800 hover:text-sage-900'
                    }`}
                  >
                    Queue Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilters((p) => ({ ...p, approvalMode: 'history' as ApprovalReportMode }))}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
                      filters.approvalMode === 'history'
                        ? 'bg-white text-dusad-green-700 shadow-xs'
                        : 'text-sage-800 hover:text-sage-900'
                    }`}
                  >
                    Action History
                  </button>
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleResetFilters}
              >
                Reset
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter by department"
              value={effectiveDepartmentId}
              onChange={(e) => {
                const nextDept = e.target.value;
                setFilters((p) => {
                  const keepEmp =
                    nextDept === 'All' ||
                    p.employeeId === 'All' ||
                    dataset.employees.some(
                      (emp) => emp.id === p.employeeId && emp.departmentId === nextDept
                    );
                  return {
                    ...p,
                    departmentId: nextDept,
                    employeeId: keepEmp ? p.employeeId : 'All',
                  };
                });
              }}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Departments</option>
              {dataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            {showEmployee && (
              <select
                aria-label="Filter by employee"
                value={effectiveEmployeeId}
                onChange={(e) => setFilters((p) => ({ ...p, employeeId: e.target.value }))}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">All Employees</option>
                {departmentEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            )}

            {showCategoryAndPreset && (
              <select
                aria-label="Filter by category"
                value={filters.category}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, category: e.target.value as 'All' | TaskCategory }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">All Categories</option>
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
                <option value="Other">Other</option>
              </select>
            )}

            {showPriority && (
              <select
                aria-label="Filter by priority"
                value={filters.priority}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, priority: e.target.value as 'All' | TaskPriority }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">All Priorities</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            )}

            {showStatus && (
              <select
                aria-label="Filter by status"
                value={filters.status}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, status: e.target.value as 'All' | TaskStatus }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">All Statuses</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}

            {showCategoryAndPreset && (
              <select
                aria-label="Report quick preset"
                value={filters.preset}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, preset: e.target.value as TaskReportPreset }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="all">Preset: All Tasks</option>
                <option value="completed_verified">Completed &amp; Verified</option>
                <option value="high_open">High Priority Open</option>
                <option value="submitted">Submitted for Review</option>
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <label htmlFor="report-date-from" className="sr-only">
                Due date from
              </label>
              <input
                id="report-date-from"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))}
                className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                title="From date"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="report-date-to" className="sr-only">
                Due date to
              </label>
              <input
                id="report-date-to"
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))}
                className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                title="To date"
              />
            </div>
          </div>
          {hasInvalidDateRange && (
            <p role="alert" className="text-xs font-medium text-status-danger">
              Start date ({filters.dateFrom}) is after end date ({filters.dateTo}). Adjust the date range to see matching records.
            </p>
          )}
        </div>
      </Surface>

      {/* Report Table Body */}
      <Surface className="overflow-hidden">
        {routeId === 'reports-tasks' && (
          taskRows.length === 0 ? (
            <EmptyState
              title="No tasks match these filters"
              description="Reset or widen your date range, category, or status filters."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      <th className="px-4 py-3">Task</th>
                      <th className="px-3 py-3">Department</th>
                      <th className="whitespace-nowrap px-3 py-3">Category</th>
                      <th className="whitespace-nowrap px-3 py-3">Priority</th>
                      <th className="whitespace-nowrap px-3 py-3">Status</th>
                      <th className="px-3 py-3">Assignee</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/45">
                    {taskRows.map((task) => (
                      <tr key={task.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenTask(task)}
                            className="group text-left focus:outline-none focus-visible:underline"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                              {task.id}
                            </span>
                            <span className="block min-w-[190px] max-w-[280px] text-sm font-medium leading-snug text-sage-900 group-hover:text-dusad-green-700">
                              {task.title}
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          {deptMap.get(task.departmentId) ?? task.departmentId}
                          {task.subDepartment ? ` · ${task.subDepartment}` : ''}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">{task.category}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium text-sage-800">{task.priority}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                          {task.status}
                          {task.status === 'Completed' && (
                            <span className="ml-1 text-[11px] text-sage-700">
                              ({task.verifiedApproved ? 'Verified' : 'Pending'})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          {empMap.get(task.assigneeId) ?? 'Unassigned'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-700">
                          {task.dueDate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-sage-500/45 md:hidden">
                {taskRows.map((task) => (
                  <li key={task.id} className="p-4">
                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                    >
                      <span className="font-mono text-[11px] font-semibold text-sage-700">
                        {task.id} · {task.category} · {task.priority}
                      </span>
                      <span className="text-sm font-semibold text-sage-900">{task.title}</span>
                      <span className="text-xs text-sage-700">
                        {deptMap.get(task.departmentId) ?? task.departmentId} · {task.status} · Due {task.dueDate}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )
        )}

        {routeId === 'reports-employees' && (
          employeeRows.length === 0 ? (
            <EmptyState
              title="No employees match"
              description="Try clearing search or department filter."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Open</th>
                      <th className="px-4 py-3 text-right">Completed / Ver.</th>
                      <th className="px-4 py-3 text-right">Overdue</th>
                      <th className="px-4 py-3 text-right">Comp. %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/45">
                    {employeeRows.map((row) => (
                      <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-sage-900">{row.name}</p>
                          <p className="text-[11px] text-sage-700">{row.employeeCode} · {row.designation}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.departmentName}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-900">{row.metrics.total}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">{row.metrics.open}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.metrics.completed} / {row.metrics.verifiedApproved}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                            row.metrics.overdue > 0 ? 'text-status-danger' : 'text-sage-700'
                          }`}
                        >
                          {row.metrics.overdue}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                          {row.metrics.completionRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-sage-500/45 md:hidden">
                {employeeRows.map((row) => (
                  <li key={row.employeeId} className="flex flex-col gap-1 p-4">
                    <p className="text-sm font-semibold text-sage-900">{row.name}</p>
                    <p className="text-xs text-sage-700">{row.departmentName} · {row.designation}</p>
                    <p className="font-mono text-xs tabular-nums text-sage-800">
                      Total {row.metrics.total} · Done {row.metrics.completed}/{row.metrics.verifiedApproved} · Overdue {row.metrics.overdue} · {row.metrics.completionRate}%
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )
        )}

        {routeId === 'reports-departments' && (
          departmentRows.length === 0 ? (
            <EmptyState
              title="No departments match"
              description="Try clearing search or department filter."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Head</th>
                      <th className="px-4 py-3 text-right">Staff</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Open</th>
                      <th className="px-4 py-3 text-right">Completed / Ver.</th>
                      <th className="px-4 py-3 text-right">Overdue</th>
                      <th className="px-4 py-3 text-right">Comp. %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/45">
                    {departmentRows.map((row) => (
                      <tr key={row.departmentId} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3 font-medium text-sage-900">{row.departmentName}</td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.headName}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">{row.activeStaff}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-900">{row.metrics.total}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">{row.metrics.open}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.metrics.completed} / {row.metrics.verifiedApproved}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                            row.metrics.overdue > 0 ? 'text-status-danger' : 'text-sage-700'
                          }`}
                        >
                          {row.metrics.overdue}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                          {row.metrics.completionRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-sage-500/45 md:hidden">
                {departmentRows.map((row) => (
                  <li key={row.departmentId} className="flex flex-col gap-1 p-4">
                    <p className="text-sm font-semibold text-sage-900">{row.departmentName}</p>
                    <p className="text-xs text-sage-700">Head: {row.headName} · {row.activeStaff} active staff</p>
                    <p className="font-mono text-xs tabular-nums text-sage-800">
                      Total {row.metrics.total} · Done {row.metrics.completed}/{row.metrics.verifiedApproved} · Overdue {row.metrics.overdue} · {row.metrics.completionRate}%
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )
        )}

        {routeId === 'reports-overdue' && (
          overdueRows.length === 0 ? (
            <EmptyState
              title="No overdue tasks in this view"
              description="All matching open tasks are within their due date."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      <th className="px-4 py-3">Task</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3">Assignee</th>
                      <th className="whitespace-nowrap px-4 py-3">Due Date</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Days Overdue</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/45">
                    {overdueRows.map((row) => (
                      <tr key={row.task.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenTask(row.task)}
                            className="group text-left focus:outline-none focus-visible:underline"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                              {row.task.id}
                            </span>
                            <span className="block min-w-[200px] max-w-[340px] font-medium leading-snug text-sage-900 group-hover:text-dusad-green-700">
                              {row.task.title}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.departmentName}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-sage-800">{row.task.priority}</td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.assigneeName}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-sage-700">
                          {row.task.dueDate}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-status-danger">
                          {row.daysOverdue}d
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                          {row.task.progressPercent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-sage-500/45 md:hidden">
                {overdueRows.map((row) => (
                  <li key={row.task.id} className="p-4">
                    <button
                      type="button"
                      onClick={() => onOpenTask(row.task)}
                      className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-sage-700">
                          {row.task.id} · {row.task.priority}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-status-danger">
                          {row.daysOverdue}d overdue
                        </span>
                      </div>
                      <span className="text-sm font-semibold text-sage-900">{row.task.title}</span>
                      <span className="text-xs text-sage-700">
                        {row.assigneeName} · {row.departmentName} · Due {row.task.dueDate}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )
        )}

        {routeId === 'reports-approvals' && filters.approvalMode === 'queue' && (
          approvalQueueRows.length === 0 ? (
            <EmptyState
              title="No approval items match"
              description="Try clearing search or filters."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      <th className="px-4 py-3">Task</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Queue State</th>
                      <th className="px-4 py-3">Assignee</th>
                      <th className="px-4 py-3">Reviewer</th>
                      <th className="px-4 py-3">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-500/45">
                    {approvalQueueRows.map((row) => (
                      <tr key={row.task.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenTask(row.task)}
                            className="group text-left focus:outline-none focus-visible:underline"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                              {row.task.id}
                            </span>
                            <span className="block max-w-[260px] truncate font-medium text-sage-900 group-hover:text-dusad-green-700">
                              {row.task.title}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.departmentName}</td>
                        <td className="px-4 py-3 text-xs font-medium text-sage-900">{row.queueState}</td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.assigneeName}</td>
                        <td className="px-4 py-3 text-xs text-sage-800">{row.reviewerName}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-sage-700">
                          {row.task.dueDate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-sage-500/45 md:hidden">
                {approvalQueueRows.map((row) => (
                  <li key={row.task.id} className="p-4">
                    <button
                      type="button"
                      onClick={() => onOpenTask(row.task)}
                      className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                    >
                      <span className="font-mono text-[11px] font-semibold text-sage-700">
                        {row.task.id} · {row.queueState}
                      </span>
                      <span className="text-sm font-semibold text-sage-900">{row.task.title}</span>
                      <span className="text-xs text-sage-700">
                        Reviewer: {row.reviewerName} · Due {row.task.dueDate}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )
        )}

        {routeId === 'reports-approvals' && filters.approvalMode === 'history' && (
          approvalHistoryRows.length === 0 ? (
            <EmptyState
              title="No approval log events match"
              description="Try widening your date range or clearing search."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <ul className="divide-y divide-sage-500/45">
              {approvalHistoryRows.map((act) => {
                const targetTask = act.taskId ? taskMap.get(act.taskId) : undefined;
                return (
                  <li key={act.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-semibold text-sage-900">{act.action}</span>
                        {act.taskId &&
                          (targetTask ? (
                            <button
                              type="button"
                              onClick={() => onOpenTask(targetTask)}
                              className="font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                            >
                              {act.taskId}
                            </button>
                          ) : (
                            <span className="font-mono font-semibold text-sage-700">
                              {act.taskId}
                            </span>
                          ))}
                        <span className="text-sage-700/60">·</span>
                        <span className="text-sage-800">{act.actorName}</span>
                      </div>
                      <p className="mt-1 text-sm text-sage-800">{act.detail}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-sage-700">
                      {act.timestamp}
                    </span>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </Surface>
    </div>
  );
}
