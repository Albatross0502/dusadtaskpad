import { useMemo } from 'react';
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

interface TeamLeaderDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

export function TeamLeaderDashboard({
  dataset,
  activeEmployee,
  todayIso,
  onNavigate,
}: TeamLeaderDashboardProps) {
  const tlId = activeEmployee?.id ?? 'emp-004';

  const teamMembers = useMemo(
    () =>
      dataset.employees.filter(
        (emp) => emp.id === tlId || emp.teamLeaderId === tlId
      ),
    [dataset.employees, tlId]
  );

  const memberIds = useMemo(
    () => new Set(teamMembers.map((m) => m.id)),
    [teamMembers]
  );

  const teamTasks = useMemo(
    () =>
      dataset.tasks.filter(
        (t) =>
          memberIds.has(t.assigneeId) ||
          t.additionalAssigneeIds.some((id) => memberIds.has(id))
      ),
    [dataset.tasks, memberIds]
  );

  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const summary = useMemo(
    () => computeTaskSummary(teamTasks, todayIso),
    [teamTasks, todayIso]
  );

  const workloadRows = useMemo(
    () => computeEmployeeSummaries(teamMembers, dataset.departments, teamTasks, todayIso),
    [teamMembers, dataset.departments, teamTasks, todayIso]
  );

  const awaitingSubmission = teamTasks.filter(
    (t) =>
      t.status === 'Assigned' ||
      t.status === 'Not Started' ||
      t.status === 'In Progress' ||
      t.status === 'Changes Requested'
  ).length;

  const teamDeadlines = useMemo(
    () =>
      teamTasks
        .filter((t) => isTaskUpcoming(t, todayIso, 7))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [teamTasks, todayIso]
  );

  function getSubtitle(task: TaskRecord): string {
    return empNameById.get(task.assigneeId) ?? 'Unassigned';
  }

  return (
    <div className="flex flex-col gap-6">
      <DemoDataNote scopeLabel={`Team Leader View (${activeEmployee?.name ?? 'Team Lead'}).`} />

      {/* Team Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Team Tasks"
          value={summary.total}
          subtext={`${teamMembers.length} team members`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Assigned / Open"
          value={summary.notStarted}
          subtext="Not started yet"
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          subtext={`${summary.overdue} overdue`}
          tone={summary.overdue > 0 ? 'danger' : 'neutral'}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Awaiting Submission"
          value={awaitingSubmission}
          subtext={`${summary.returned} returned`}
          onClick={() => onNavigate('tasks-submitted')}
        />
        <KpiCard
          label="Awaiting Review"
          value={summary.awaitingApproval}
          subtext="Pending supervisor check"
          tone="warning"
          onClick={() => onNavigate('approvals-my-reviews')}
        />
      </div>

      {/* Team Deadlines & Team Member Workload */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Team Deadlines (Next 7 Days)"
            subtitle="Open tasks assigned to your team"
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
            tasks={teamDeadlines}
            todayIso={todayIso}
            emptyText="No upcoming team deadlines in the next 7 days."
            getSubtitle={getSubtitle}
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Team-Member Workload"
            subtitle="Active task distribution across reporting members"
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                  <th className="px-6 py-3">Member</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">In Progress</th>
                  <th className="px-4 py-3 text-right">Review</th>
                  <th className="px-6 py-3 text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {workloadRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-charcoal-50/50">
                    <td className="px-6 py-3">
                      <p className="font-medium text-charcoal-900">{row.employeeName}</p>
                      <p className="text-xs text-charcoal-500">{row.departmentName}</p>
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
                      className={`px-6 py-3 text-right font-mono text-xs tabular-nums ${
                        row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-charcoal-500'
                      }`}
                    >
                      {row.overdue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      </div>
    </div>
  );
}
