import { useMemo } from 'react';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeTaskSummary,
  isTaskDueToday,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import {
  DemoDataNote,
  KpiCard,
  PanelHeader,
  TaskCompactList,
} from './DashboardShared';

interface EmployeeDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

export function EmployeeDashboard({
  dataset,
  activeEmployee,
  todayIso,
  onNavigate,
}: EmployeeDashboardProps) {
  const empId = activeEmployee?.id ?? 'emp-005';

  const myTasks = useMemo(
    () =>
      dataset.tasks.filter(
        (t) => t.assigneeId === empId || t.additionalAssigneeIds.includes(empId)
      ),
    [dataset.tasks, empId]
  );

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const summary = useMemo(
    () => computeTaskSummary(myTasks, todayIso),
    [myTasks, todayIso]
  );

  const todaysTasks = useMemo(
    () => myTasks.filter((t) => isTaskDueToday(t, todayIso)),
    [myTasks, todayIso]
  );

  const upcomingTasks = useMemo(
    () =>
      myTasks
        .filter((t) => isTaskUpcoming(t, todayIso, 7))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [myTasks, todayIso]
  );

  const returnedTasks = useMemo(
    () => myTasks.filter((t) => t.status === 'Changes Requested'),
    [myTasks]
  );

  const myTaskIds = useMemo(() => new Set(myTasks.map((t) => t.id)), [myTasks]);

  const recentDiscussions = useMemo(
    () => dataset.comments.filter((c) => myTaskIds.has(c.taskId)),
    [dataset.comments, myTaskIds]
  );

  function getSubtitle(task: TaskRecord): string {
    return `${task.category} · ${deptNameById.get(task.departmentId) ?? 'Department'}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <DemoDataNote scopeLabel={`My Dashboard (${activeEmployee?.name ?? 'Employee'}).`} />

      {/* Personal KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="My Total Tasks"
          value={summary.total}
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="Pending"
          value={summary.notStarted}
          subtext="Not started"
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="Submitted"
          value={summary.awaitingApproval}
          subtext="Under review"
          tone="warning"
          onClick={() => onNavigate('tasks-submitted')}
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

      {/* Returned Tasks Alert List */}
      {returnedTasks.length > 0 && (
        <Surface className="overflow-hidden border-amber-200">
          <PanelHeader
            title="Returned Tasks Needing Action"
            subtitle="Review feedback and re-submit after corrections"
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks-returned')}
                className="text-xs font-semibold text-status-warning hover:underline"
              >
                Open Returned Tasks
              </button>
            }
          />
          <ul className="divide-y divide-charcoal-100">
            {returnedTasks.map((task) => (
              <li key={task.id} className="px-6 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-charcoal-900">
                    <span className="mr-2 font-mono text-xs text-charcoal-500">{task.id}</span>
                    {task.title}
                  </p>
                  <span className="font-mono text-xs tabular-nums text-status-danger">
                    Due {task.dueDate}
                  </span>
                </div>
                {task.returnReason && (
                  <p className="mt-1 text-xs text-amber-900">
                    Reviewer note: {task.returnReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Surface>
      )}

      {/* Today's Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Today's Tasks"
            subtitle={`Deadlines scheduled for ${todayIso}`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks-my')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                My Tasks
              </button>
            }
          />
          <TaskCompactList
            tasks={todaysTasks}
            todayIso={todayIso}
            emptyText="No open tasks are due today."
            getSubtitle={getSubtitle}
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Upcoming Deadlines (Next 7 Days)"
            subtitle="Plan ahead for daily, weekly, and monthly items"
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
            emptyText="No upcoming deadlines within the next 7 days."
            getSubtitle={getSubtitle}
            onSelectTask={() => onNavigate('tasks-details')}
          />
        </Surface>
      </div>

      {/* Performance Overview & Recent Task Discussions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="p-6">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-charcoal-900">
              Performance Overview (Provisional)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('perf-my')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              Details
            </button>
          </div>
          <p className="mt-1 text-xs text-charcoal-500">
            Calculated live from demo records. Verified completions are counted separately from
            self-marked completions.
          </p>

          <dl className="mt-5 divide-y divide-charcoal-100 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-charcoal-600">Completion Rate (Submitted/Closed)</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-charcoal-900">
                {summary.completionRate}%
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-charcoal-600">Verified / Approved Rate</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-status-success">
                {summary.verificationRate}%
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-charcoal-600">Returned for Correction</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-status-warning">
                {summary.returned}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-charcoal-600">Currently Overdue</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-status-danger">
                {summary.overdue}
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Recent Task Discussions"
            subtitle="English and Hindi messages linked to your tasks"
            action={
              <button
                type="button"
                onClick={() => onNavigate('comm-discussion')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Open Discussions
              </button>
            }
          />
          {recentDiscussions.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-charcoal-500">
              No recent comments on your assigned tasks.
            </p>
          ) : (
            <ul className="divide-y divide-charcoal-100">
              {recentDiscussions.map((comment) => (
                <li key={comment.id} className="px-6 py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-charcoal-900">
                      {comment.authorName}{' '}
                      <span className="font-mono font-normal text-charcoal-500">
                        · {comment.taskId}
                      </span>
                    </p>
                    <span className="font-mono text-[11px] tabular-nums text-charcoal-500">
                      {comment.createdAt}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-charcoal-600">{comment.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>
    </div>
  );
}
