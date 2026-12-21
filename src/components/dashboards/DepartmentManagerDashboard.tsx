import { useMemo, useState } from 'react';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeEmployeeSummaries,
  computeTaskSummary,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import {
  DemoDataNote,
  KpiCard,
  PanelHeader,
  TaskCompactList,
} from './DashboardShared';

interface DepartmentManagerDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  allowDepartmentSwitch: boolean;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

export function DepartmentManagerDashboard({
  dataset,
  activeEmployee,
  allowDepartmentSwitch,
  todayIso,
  onNavigate,
}: DepartmentManagerDashboardProps) {
  const defaultDeptId = activeEmployee?.departmentId ?? 'dept-acc';
  const [selectedDeptId, setSelectedDeptId] = useState(
    defaultDeptId === 'dept-dir' ? 'dept-acc' : defaultDeptId
  );

  const activeDepartment =
    dataset.departments.find((d) => d.id === selectedDeptId) ?? dataset.departments[1];

  const deptTasks = useMemo(
    () => dataset.tasks.filter((t) => t.departmentId === activeDepartment.id),
    [dataset.tasks, activeDepartment.id]
  );

  const deptEmployees = useMemo(
    () => dataset.employees.filter((e) => e.departmentId === activeDepartment.id),
    [dataset.employees, activeDepartment.id]
  );

  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const summary = useMemo(
    () => computeTaskSummary(deptTasks, todayIso),
    [deptTasks, todayIso]
  );

  const employeeRows = useMemo(
    () => computeEmployeeSummaries(deptEmployees, dataset.departments, deptTasks, todayIso),
    [deptEmployees, dataset.departments, deptTasks, todayIso]
  );

  const recurringForDept = useMemo(
    () => dataset.recurringTemplates.filter((r) => r.departmentId === activeDepartment.id),
    [dataset.recurringTemplates, activeDepartment.id]
  );

  const upcomingTasks = useMemo(
    () =>
      deptTasks
        .filter((t) => isTaskUpcoming(t, todayIso, 7))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [deptTasks, todayIso]
  );

  function getSubtitle(task: TaskRecord): string {
    const sub = task.subDepartment ? ` / ${task.subDepartment}` : '';
    const assignee = empNameById.get(task.assigneeId) ?? 'Unassigned';
    return `${assignee}${sub}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <DemoDataNote scopeLabel={`Department Manager View (${activeDepartment.name}).`} />

      {allowDepartmentSwitch && (
        <Surface className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-charcoal-900">Viewing Department</p>
            <p className="text-xs text-charcoal-500">
              Switch departments to preview calculated department manager metrics.
            </p>
          </div>
          <select
            aria-label="Select department"
            value={activeDepartment.id}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            className="h-9 rounded-lg border border-charcoal-200 bg-white px-3 text-xs text-charcoal-900 focus:border-brand-green"
          >
            {dataset.departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </Surface>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Department Tasks"
          value={summary.total}
          subtext={`${summary.completed} completed`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Assigned to Staff"
          value={deptEmployees.length}
          subtext="Active demo records"
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label="Due Today"
          value={summary.dueToday}
          subtext="Open deadline today"
          tone="warning"
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Overdue"
          value={summary.overdue}
          subtext="Needs follow-up"
          tone="danger"
          onClick={() => onNavigate('tasks-overdue')}
        />
        <KpiCard
          label="Pending Reviews"
          value={summary.awaitingApproval}
          subtext={`${summary.returned} returned`}
          tone="warning"
          onClick={() => onNavigate('approvals-pending')}
        />
      </div>

      {/* Employee-wise Task Status */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Employee-Wise Task Status"
          subtitle={`Breakdown for ${activeDepartment.name} (provisional counts)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Employee</th>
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
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-charcoal-500">
                    No tasks assigned to employees in {activeDepartment.name} yet.
                  </td>
                </tr>
              ) : (
                employeeRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-charcoal-50/50">
                    <td className="px-6 py-3">
                      <p className="font-medium text-charcoal-900">{row.employeeName}</p>
                      <p className="text-xs text-charcoal-500">{row.designation}</p>
                    </td>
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

      {/* Recurring Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Department Recurring Tasks"
            subtitle="Preview of active recurring templates (management UI in Phase F8)"
            action={
              <button
                type="button"
                onClick={() => onNavigate('planning-recurring')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Recurring Tasks
              </button>
            }
          />
          {recurringForDept.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-charcoal-500">
              No recurring templates configured for {activeDepartment.name}.
            </p>
          ) : (
            <ul className="divide-y divide-charcoal-100">
              {recurringForDept.map((tpl) => (
                <li key={tpl.id} className="px-6 py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-charcoal-900">{tpl.title}</p>
                    <span className="font-mono text-xs tabular-nums text-brand-gold-text">
                      {tpl.frequency}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-charcoal-500">
                    Next occurrence: <span className="font-mono tabular-nums">{tpl.nextOccurrence}</span>{' '}
                    · Due {tpl.dueTime} · {empNameById.get(tpl.assigneeId) ?? 'Unassigned'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Upcoming Department Deadlines"
            subtitle="Open tasks due today or within 7 days"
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
            emptyText={`No upcoming open tasks in ${activeDepartment.name} for the next 7 days.`}
            getSubtitle={getSubtitle}
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>
      </div>
    </div>
  );
}
