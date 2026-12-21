import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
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
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import {
  DemoDataNote,
  KpiCard,
  PanelHeader,
  TaskCompactList,
} from './DashboardShared';

interface DirectorDashboardProps {
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

const DEFAULT_FILTERS: DashboardFilters = {
  departmentId: 'all',
  employeeId: 'all',
  category: 'All',
  dateRange: 'all',
};

export function DirectorDashboard({
  dataset,
  todayIso,
  onNavigate,
}: DirectorDashboardProps) {
  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_FILTERS);

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const filteredTasks = useMemo(
    () => filterTasks(dataset.tasks, filters, todayIso),
    [dataset.tasks, filters, todayIso]
  );

  const summary = useMemo(
    () => computeTaskSummary(filteredTasks, todayIso),
    [filteredTasks, todayIso]
  );

  const departmentRows = useMemo(
    () => computeDepartmentSummaries(dataset.departments, filteredTasks, todayIso),
    [dataset.departments, filteredTasks, todayIso]
  );

  const employeeRows = useMemo(
    () => computeEmployeeSummaries(dataset.employees, dataset.departments, filteredTasks, todayIso),
    [dataset.employees, dataset.departments, filteredTasks, todayIso]
  );

  const highPriorityTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.priority === 'High' && t.status !== 'Completed')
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
    () => filteredTasks.filter((t) => t.status === 'Under Review'),
    [filteredTasks]
  );

  const isFiltered =
    filters.departmentId !== 'all' ||
    filters.employeeId !== 'all' ||
    filters.category !== 'All' ||
    filters.dateRange !== 'all';

  function getTaskSubtitle(task: TaskRecord): string {
    const dept = deptNameById.get(task.departmentId) ?? 'Department';
    const assignee = empNameById.get(task.assigneeId) ?? 'Unassigned';
    return `${dept} · ${assignee}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <DemoDataNote scopeLabel="Director / Company Overview." />

      {/* Filter Bar */}
      <Surface className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-dept" className="text-xs font-medium text-charcoal-600">
              Department
            </label>
            <select
              id="dir-filter-dept"
              value={filters.departmentId}
              onChange={(e) => setFilters((prev) => ({ ...prev, departmentId: e.target.value }))}
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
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
            <label htmlFor="dir-filter-emp" className="text-xs font-medium text-charcoal-600">
              Employee
            </label>
            <select
              id="dir-filter-emp"
              value={filters.employeeId}
              onChange={(e) => setFilters((prev) => ({ ...prev, employeeId: e.target.value }))}
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
            >
              <option value="all">All Employees</option>
              {dataset.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-cat" className="text-xs font-medium text-charcoal-600">
              Category
            </label>
            <select
              id="dir-filter-cat"
              value={filters.category}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  category: e.target.value as 'All' | TaskCategory,
                }))
              }
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
            >
              <option value="All">All Categories</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-date" className="text-xs font-medium text-charcoal-600">
              Date Range
            </label>
            <select
              id="dir-filter-date"
              value={filters.dateRange}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  dateRange: e.target.value as DateRangeFilter,
                }))
              }
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-900 focus:border-brand-green"
            >
              <option value="all">All Dates</option>
              <option value="today">Due Today</option>
              <option value="next_7_days">Next 7 Days</option>
              <option value="overdue">Overdue Only</option>
              <option value="this_month">This Month</option>
            </select>
          </div>

          <div className="flex items-end">
            <Button
              variant="secondary"
              size="sm"
              disabled={!isFiltered}
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="w-full"
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </Surface>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="Total Tasks"
          value={summary.total}
          subtext={`${summary.dueToday} due today`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Open Tasks"
          value={summary.open}
          subtext={`${summary.notStarted} not started`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          subtext={`${summary.onHold} on hold`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Awaiting Approval"
          value={summary.awaitingApproval}
          subtext={`${summary.returned} returned`}
          tone="warning"
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label="Completed"
          value={summary.completed}
          subtext={`${summary.verifiedCompleted} verified`}
          tone="success"
          onClick={() => onNavigate('tasks-completed')}
        />
        <KpiCard
          label="Overdue"
          value={summary.overdue}
          subtext="Past deadline"
          tone="danger"
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Department Workload & Completion */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Department Workload & Completion"
          subtitle="Calculated from filtered demo tasks. Completed counts distinguish submitted vs. verified items."
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-department')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              View Department Performance
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Department</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Open</th>
                <th className="px-4 py-3 text-right">Overdue</th>
                <th className="px-4 py-3 text-right">Pending Review</th>
                <th className="px-4 py-3 text-right">Completed / Verified</th>
                <th className="px-6 py-3">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {departmentRows.map((row) => (
                <tr key={row.departmentId} className="hover:bg-charcoal-50/50">
                  <td className="px-6 py-3 font-medium text-charcoal-900">{row.departmentName}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
                    {row.total}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
                    {row.open}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                      row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-charcoal-500'
                    }`}
                  >
                    {row.overdue}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-status-warning">
                    {row.awaitingApproval}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
                    {row.completed} / {row.verifiedCompleted}
                  </td>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-charcoal-100">
                        <div
                          className="h-full rounded-full bg-brand-green"
                          style={{ width: `${row.completionPercent}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-charcoal-600">
                        {row.completionPercent}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* High Priority & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="High-Priority Open Tasks"
            subtitle="Requires attention or management tracking"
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
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Upcoming Deadlines (Next 7 Days)"
            subtitle="Open tasks due today or within the next week"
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
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>
      </div>

      {/* Pending Approvals & Recent Company Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Pending Management Approvals"
            subtitle="Submitted tasks awaiting verification or approval"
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
            onSelectTask={() => onNavigate('approvals-pending')}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Recent Company Activity"
            subtitle="Browser-side demonstration activity log"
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
          <ul className="divide-y divide-charcoal-100">
            {dataset.activities.slice(0, 5).map((act) => (
              <li key={act.id} className="px-6 py-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-charcoal-900">{act.action}</p>
                  <span className="font-mono text-[11px] tabular-nums text-charcoal-500">
                    {act.timestamp}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-charcoal-600">{act.detail}</p>
                <p className="mt-0.5 text-[11px] text-charcoal-500">{act.actorName}</p>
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
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Employee</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3 text-right">Assigned</th>
                <th className="px-4 py-3 text-right">In Progress</th>
                <th className="px-4 py-3 text-right">Under Review</th>
                <th className="px-4 py-3 text-right">Overdue</th>
                <th className="px-6 py-3 text-right">Completed / Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {employeeRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-charcoal-500">
                    No employee task records match the active filters.
                  </td>
                </tr>
              ) : (
                employeeRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-charcoal-50/50">
                    <td className="px-6 py-3">
                      <p className="font-medium text-charcoal-900">{row.employeeName}</p>
                      <p className="text-xs text-charcoal-500">{row.designation}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-charcoal-600">{row.departmentName}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
                      {row.total}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
                      {row.inProgress}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-status-warning">
                      {row.awaitingApproval}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                        row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-charcoal-500'
                      }`}
                    >
                      {row.overdue}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-charcoal-700">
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
