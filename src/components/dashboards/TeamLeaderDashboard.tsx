import { useMemo } from 'react';
import {
  CalendarClock,
  CheckSquare,
  CircleDot,
  ClipboardList,
  Clock,
  Send,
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

interface TeamLeaderDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function TeamLeaderDashboard({
  dataset,
  activeEmployee,
  todayIso,
  onNavigate,
  onViewTask,
}: TeamLeaderDashboardProps) {
  const tlId = activeEmployee?.id ?? '';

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
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow="Team Leader View"
        title={activeEmployee?.name ?? 'Team Lead'}
        description={`Tracking deadlines and active workload across ${teamMembers.length} reporting team members.`}
      />

      {/* Team Summary KPIs */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Team Tasks"
          value={summary.total}
          subtext={`${teamMembers.length} team members`}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Assigned / Open"
          value={summary.notStarted}
          subtext="Not started yet"
          icon={<CircleDot className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          subtext={`${summary.overdue} overdue`}
          tone={summary.overdue > 0 ? 'danger' : 'neutral'}
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Awaiting Submission"
          value={awaitingSubmission}
          subtext={`${summary.returned} returned`}
          icon={<Send className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Awaiting Review"
          value={summary.awaitingApproval}
          subtext="Pending supervisor check"
          tone="warning"
          icon={<CheckSquare className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-my-reviews')}
        />
      </div>

      {/* Team Status Breakdown */}
      <TaskStatusBreakdownBar
        summary={summary}
        title="Team Task Status Distribution"
        subtitle="Progress across assigned tasks for your reporting members"
      />

      {/* Team Deadlines & Team Member Workload */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Team Deadlines (Next 7 Days)"
            subtitle="Open tasks assigned to your team"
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
            tasks={teamDeadlines}
            todayIso={todayIso}
            emptyText="No upcoming team deadlines in the next 7 days."
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Team-Member Workload"
            subtitle="Active task distribution across reporting members"
            icon={<Users className="h-4 w-4" />}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                  <th className="px-5 py-2.5">Member</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">In Progress</th>
                  <th className="px-4 py-2.5 text-right">Review</th>
                  <th className="px-5 py-2.5 text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-300/75">
                {workloadRows.map((row) => (
                  <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/60">
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-sage-900">{row.employeeName}</p>
                      <p className="text-xs text-sage-700">{row.departmentName}</p>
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
                      className={`px-5 py-2.5 text-right font-mono text-xs tabular-nums ${
                        row.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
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
