import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FolderOpen,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type {
  DashboardFilters,
  DateRangeFilter,
  DemoDataset,
  TaskCategory,
  TaskRecord,
} from '../../types/domain';
import {
  computeDepartmentSummaries,
  computeEmployeeSummaries,
  computeTaskSummary,
  filterTasks,
  isTaskUpcoming,
} from '../../utils/dashboard';
import {
  DEFAULT_DASHBOARD_FILTERS,
  applyDepartmentFilterChange,
  getEmployeesForDepartment,
  normalizeDashboardFilters,
} from '../../utils/dashboardFilters';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import {
  DashboardHero,
  DepartmentCompletionChart,
  KpiCard,
  PanelHeader,
  TaskCompactList,
  TaskStatusBreakdownBar,
} from './DashboardShared';

interface DirectorDashboardProps {
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

const DEFAULT_FILTERS: DashboardFilters = DEFAULT_DASHBOARD_FILTERS;

export function DirectorDashboard({
  dataset,
  todayIso,
  onNavigate,
  onViewTask,
}: DirectorDashboardProps) {
  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_FILTERS);

  const effectiveFilters = useMemo(
    () => normalizeDashboardFilters(filters, dataset.departments, dataset.employees),
    [filters, dataset.departments, dataset.employees]
  );

  const availableEmployees = useMemo(
    () => getEmployeesForDepartment(dataset.employees, effectiveFilters.departmentId),
    [dataset.employees, effectiveFilters.departmentId]
  );

  const visibleDepartments = useMemo(
    () =>
      effectiveFilters.departmentId === 'all'
        ? dataset.departments
        : dataset.departments.filter((d) => d.id === effectiveFilters.departmentId),
    [dataset.departments, effectiveFilters.departmentId]
  );

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const filteredTasks = useMemo(
    () => filterTasks(dataset.tasks, effectiveFilters, todayIso),
    [dataset.tasks, effectiveFilters, todayIso]
  );

  const summary = useMemo(
    () => computeTaskSummary(filteredTasks, todayIso),
    [filteredTasks, todayIso]
  );

  const departmentRows = useMemo(
    () => computeDepartmentSummaries(visibleDepartments, filteredTasks, todayIso),
    [visibleDepartments, filteredTasks, todayIso]
  );

  const employeeRows = useMemo(
    () => computeEmployeeSummaries(availableEmployees, dataset.departments, filteredTasks, todayIso),
    [availableEmployees, dataset.departments, filteredTasks, todayIso]
  );

  const highPriorityTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.priority === 'High' && t.status !== 'Completed' && !t.closedIncomplete)
        .slice(0, 6),
    [filteredTasks]
  );

  const upcomingTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => isTaskUpcoming(t, todayIso, 7))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 6),
    [filteredTasks, todayIso]
  );

  const pendingApprovals = useMemo(
    () => filteredTasks.filter((t) => t.status === 'Under Review' && !t.closedIncomplete),
    [filteredTasks]
  );

  const isFiltered =
    effectiveFilters.departmentId !== 'all' ||
    effectiveFilters.employeeId !== 'all' ||
    effectiveFilters.category !== 'All' ||
    effectiveFilters.dateRange !== 'all';

  function getTaskSubtitle(task: TaskRecord): string {
    const dept = deptNameById.get(task.departmentId) ?? 'Department';
    const assignee = empNameById.get(task.assigneeId) ?? 'Unassigned';
    return `${dept} · ${assignee}`;
  }

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow="Director / Company Overview"
        title="Executive Operations Snapshot"
        description="Live browser-side totals calculated from fictional demonstration records across all departments."
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('tasks-create')}
          >
            Create Task
          </Button>
        }
      />

      {/* Compact Filter Bar */}
      <Surface className="p-3.5 sm:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-dept" className="text-[11px] font-semibold text-sage-700">
              Department
            </label>
            <select
              id="dir-filter-dept"
              value={effectiveFilters.departmentId}
              onChange={(e) => {
                const nextDeptId = e.target.value;
                setFilters((prev) =>
                  applyDepartmentFilterChange(prev, nextDeptId, dataset.departments, dataset.employees)
                );
              }}
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/55 px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            >
              <option value="all">All Departments</option>
              {dataset.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-emp" className="text-[11px] font-semibold text-sage-700">
              Employee
            </label>
            <select
              id="dir-filter-emp"
              value={effectiveFilters.employeeId}
              onChange={(e) => {
                const nextEmpId = e.target.value;
                setFilters((prev) =>
                  normalizeDashboardFilters(
                    { ...prev, employeeId: nextEmpId },
                    dataset.departments,
                    dataset.employees
                  )
                );
              }}
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/55 px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            >
              <option value="all">
                {availableEmployees.length === 0 ? 'All Employees (0)' : 'All Employees'}
              </option>
              {availableEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-cat" className="text-[11px] font-semibold text-sage-700">
              Category
            </label>
            <select
              id="dir-filter-cat"
              value={effectiveFilters.category}
              onChange={(e) =>
                setFilters((prev) =>
                  normalizeDashboardFilters(
                    { ...prev, category: e.target.value as 'All' | TaskCategory },
                    dataset.departments,
                    dataset.employees
                  )
                )
              }
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/55 px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            >
              <option value="All">All Categories</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-date" className="text-[11px] font-semibold text-sage-700">
              Date Range
            </label>
            <select
              id="dir-filter-date"
              value={effectiveFilters.dateRange}
              onChange={(e) =>
                setFilters((prev) =>
                  normalizeDashboardFilters(
                    { ...prev, dateRange: e.target.value as DateRangeFilter },
                    dataset.departments,
                    dataset.employees
                  )
                )
              }
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/55 px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Due Today</option>
              <option value="next_7_days">Next 7 Days</option>
              <option value="overdue">Overdue Only</option>
              <option value="this_month">This Month</option>
            </select>
          </div>

          <div className="flex items-end sm:col-span-2 sm:justify-end lg:col-span-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={!isFiltered}
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="h-9 w-full sm:w-auto lg:w-full"
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </Surface>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="Total Tasks"
          value={summary.total}
          subtext={`${summary.dueToday} due today`}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Open Tasks"
          value={summary.open}
          subtext={`${summary.notStarted} not started`}
          icon={<FolderOpen className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          subtext={`${summary.onHold} on hold`}
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Awaiting Approval"
          value={summary.awaitingApproval}
          subtext={`${summary.returned} returned`}
          tone="warning"
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label="Completed"
          value={summary.completed}
          subtext={`${summary.verifiedCompleted} verified`}
          tone="success"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-completed')}
        />
        <KpiCard
          label="Overdue"
          value={summary.overdue}
          subtext="Past deadline"
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Visual Status & Department Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TaskStatusBreakdownBar
          summary={summary}
          title="Company Task Status Distribution"
          subtitle="Workflow breakdown across filtered tasks"
          columns={2}
        />
        <DepartmentCompletionChart
          rows={departmentRows}
          onViewAll={() => onNavigate('perf-department')}
        />
      </div>

      {/* Department Workload & Completion Table */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Department Workload & Completion"
          subtitle="Calculated from filtered demo tasks. Completed counts distinguish submitted vs. verified items."
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-department')}
              className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
            >
              View Department Performance
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">Department</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Open</th>
                <th className="px-4 py-2.5 text-right">Overdue</th>
                <th className="px-4 py-2.5 text-right">Pending Review</th>
                <th className="px-4 py-2.5 text-right">Completed / Verified</th>
                <th className="px-5 py-2.5">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {departmentRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-7 text-center text-xs text-sage-700">
                    No department records match the active filters.
                  </td>
                </tr>
              ) : (
                departmentRows.map((row) => (
                <tr key={row.departmentId} className="transition-colors hover:bg-sage-100/60">
                  <td className="px-5 py-2.5 font-medium text-sage-900">{row.departmentName}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                    {row.total}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                    {row.open}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${
                      row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
                    }`}
                  >
                    {row.overdue}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${
                      row.awaitingApproval > 0
                        ? 'font-semibold text-dusad-warm-700'
                        : 'text-sage-700'
                    }`}
                  >
                    {row.awaitingApproval}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                    {row.completed} / {row.verifiedCompleted}
                  </td>
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-sage-300">
                        <div
                          className="bg-grad-leaf h-full rounded-full"
                          style={{ width: `${row.completionPercent}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-sage-800">
                        {row.completionPercent}%
                      </span>
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* High Priority & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="High-Priority Open Tasks"
            subtitle="Requires attention or management tracking"
            icon={<AlertTriangle className="h-4 w-4 text-status-danger" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks-all')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                All Tasks
              </button>
            }
          />
          <TaskCompactList
            tasks={highPriorityTasks}
            todayIso={todayIso}
            emptyText="No high-priority open tasks match the active filters."
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Upcoming Deadlines (Next 7 Days)"
            subtitle="Open tasks due today or within the next week"
            icon={<CalendarClock className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('planning-calendar')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Calendar
              </button>
            }
          />
          <TaskCompactList
            tasks={upcomingTasks}
            todayIso={todayIso}
            emptyText="No upcoming open tasks within 7 days for these filters."
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>

      {/* Pending Approvals & Recent Company Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Pending Management Approvals"
            subtitle="Submitted tasks awaiting verification or approval"
            icon={<CheckCircle2 className="h-4 w-4 text-dusad-warm-700" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('approvals-pending')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Approval Queue
              </button>
            }
          />
          <TaskCompactList
            tasks={pendingApprovals}
            todayIso={todayIso}
            emptyText="No tasks are currently awaiting approval for these filters."
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Recent Company Activity"
            subtitle="Browser-side demonstration activity log"
            icon={<Activity className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('activity-task')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Task History
              </button>
            }
          />
          <ul className="divide-y divide-sage-300/80">
            {dataset.activities.slice(0, 5).map((act, index) => (
              <li key={act.id} className="flex gap-3 px-5 py-3">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    index === 0 ? 'bg-brand-green' : 'bg-brand-lime'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-sage-900">{act.action}</p>
                    <span className="font-mono text-[11px] tabular-nums text-sage-700">
                      {act.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-sage-800">{act.detail}</p>
                  <p className="mt-0.5 text-[11px] text-sage-700">{act.actorName}</p>
                </div>
              </li>
            ))}
          </ul>
        </Surface>
      </div>

      {/* Employee Performance Overview */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Employee Performance Overview (Provisional)"
          subtitle="Counts only — final company scoring rules are pending confirmation."
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-employee')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              Employee Performance
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">Employee</th>
                <th className="px-4 py-2.5">Department</th>
                <th className="px-4 py-2.5 text-right">Assigned</th>
                <th className="px-4 py-2.5 text-right">In Progress</th>
                <th className="px-4 py-2.5 text-right">Under Review</th>
                <th className="px-4 py-2.5 text-right">Overdue</th>
                <th className="px-5 py-2.5 text-right">Completed / Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {employeeRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-7 text-center text-xs text-sage-700">
                    No employee task records match the active filters.
                  </td>
                </tr>
              ) : (
                employeeRows.map((row) => (
                  <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/60">
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-sage-900">{row.employeeName}</p>
                      <p className="text-xs text-sage-700">{row.designation}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-sage-800">{row.departmentName}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                      {row.total}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                      {row.inProgress}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${
                        row.awaitingApproval > 0
                          ? 'font-semibold text-dusad-warm-700'
                          : 'text-sage-700'
                      }`}
                    >
                      {row.awaitingApproval}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${
                        row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
                      }`}
                    >
                      {row.overdue}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                      {row.completed} / {row.verifiedCompleted}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
