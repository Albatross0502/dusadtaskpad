import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  ClipboardList,
  Clock,
  Repeat,
  Users,
} from 'lucide-react';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeEmployeeSummaries,
  computeTaskSummary,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import {
  DashboardHero,
  KpiCard,
  PanelHeader,
  TaskCompactList,
  TaskStatusBreakdownBar,
} from './DashboardShared';

interface DepartmentManagerDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  allowDepartmentSwitch: boolean;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function DepartmentManagerDashboard({
  dataset,
  activeEmployee,
  allowDepartmentSwitch,
  todayIso,
  onNavigate,
  onViewTask,
}: DepartmentManagerDashboardProps) {
  const fallbackDeptId =
    activeEmployee?.departmentId && activeEmployee.departmentId !== 'dept-dir'
      ? activeEmployee.departmentId
      : dataset.departments.find((d) => d.id === 'dept-acc')?.id ??
        dataset.departments[0]?.id ??
        '';

  const [selectedDeptId, setSelectedDeptId] = useState(fallbackDeptId);

  useEffect(() => {
    setSelectedDeptId(fallbackDeptId);
  }, [activeEmployee?.id, fallbackDeptId, allowDepartmentSwitch]);

  const effectiveDeptId = allowDepartmentSwitch ? selectedDeptId : fallbackDeptId;

  const activeDepartment =
    dataset.departments.find((d) => d.id === effectiveDeptId) ??
    dataset.departments.find((d) => d.id === fallbackDeptId) ??
    dataset.departments[0];

  const activeDepartmentId = activeDepartment?.id ?? '';

  const deptTasks = useMemo(
    () => (activeDepartmentId ? dataset.tasks.filter((t) => t.departmentId === activeDepartmentId) : []),
    [dataset.tasks, activeDepartmentId]
  );

  const deptEmployees = useMemo(
    () => (activeDepartmentId ? dataset.employees.filter((e) => e.departmentId === activeDepartmentId) : []),
    [dataset.employees, activeDepartmentId]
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
    () =>
      activeDepartmentId
        ? dataset.recurringTemplates.filter((r) => r.departmentId === activeDepartmentId)
        : [],
    [dataset.recurringTemplates, activeDepartmentId]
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

  if (!activeDepartment) {
    return (
      <div className="flex flex-col gap-5">
        <DashboardHero
          eyebrow="Department Manager View"
          title="No Department Available"
          description="No department records exist in the current browser demonstration dataset."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow="Department Manager View"
        title={activeDepartment.name}
        description="Calculated department workload, recurring schedules, and provisional employee task counts."
        actions={
          allowDepartmentSwitch ? (
            <div className="flex w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
              <label htmlFor="dept-mgr-switch" className="text-xs font-medium text-sage-800">
                Department:
              </label>
              <select
                id="dept-mgr-switch"
                aria-label="Select department"
                value={activeDepartment.id}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                className="h-9 w-full max-w-full rounded-lg border border-sage-500 bg-white px-3 text-xs font-medium text-sage-900 shadow-xs focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:w-auto"
              >
                {dataset.departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>
          ) : undefined
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Department Tasks"
          value={summary.total}
          subtext={`${summary.completed} completed`}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Assigned to Staff"
          value={deptEmployees.length}
          subtext="Active demo records"
          icon={<Users className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label="Due Today"
          value={summary.dueToday}
          subtext="Open deadline today"
          tone="warning"
          icon={<CalendarClock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Overdue"
          value={summary.overdue}
          subtext="Needs follow-up"
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
        <KpiCard
          label="Pending Reviews"
          value={summary.awaitingApproval}
          subtext={`${summary.returned} returned`}
          tone="warning"
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
      </div>

      {/* Department Status Breakdown */}
      <TaskStatusBreakdownBar
        summary={summary}
        title={`${activeDepartment.name} Task Status Breakdown`}
        subtitle="Workflow balance for this department"
      />

      {/* Employee-wise Task Status */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Employee-Wise Task Status"
          subtitle={`Breakdown for ${activeDepartment.name} (provisional counts)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">Employee</th>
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
                  <td colSpan={6} className="px-5 py-7 text-center text-xs text-sage-700">
                    No tasks assigned to employees in {activeDepartment.name} yet.
                  </td>
                </tr>
              ) : (
                employeeRows.map((row) => (
                  <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/60">
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-sage-900">{row.employeeName}</p>
                      <p className="text-xs text-sage-700">{row.designation}</p>
                    </td>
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

      {/* Recurring Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Department Recurring Tasks"
            subtitle="Active recurring task templates configured for this department"
            icon={<Repeat className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('planning-recurring')}
                className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
              >
                Recurring Tasks
              </button>
            }
          />
          {recurringForDept.length === 0 ? (
            <p className="px-5 py-7 text-center text-xs text-sage-700">
              No recurring templates configured for {activeDepartment.name}.
            </p>
          ) : (
            <ul className="divide-y divide-sage-300/80">
              {recurringForDept.map((tpl) => (
                <li key={tpl.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-sage-900">{tpl.title}</p>
                    <span className="rounded-md border border-dusad-warm-200 bg-brand-orange-soft px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-brand-orange-text">
                      {tpl.frequency}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-sage-700">
                    Next occurrence:{' '}
                    <span className="font-mono tabular-nums text-sage-900">{tpl.nextOccurrence}</span>{' '}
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
            emptyText={`No upcoming open tasks in ${activeDepartment.name} for the next 7 days.`}
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>
    </div>
  );
}
