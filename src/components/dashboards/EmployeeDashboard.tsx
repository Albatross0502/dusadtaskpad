import { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  ClipboardList,
  Clock,
  MessageSquare,
  Send,
  TrendingUp,
} from 'lucide-react';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeTaskSummary,
  isTaskDueToday,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import {
  DashboardHero,
  KpiCard,
  PanelHeader,
  TaskCompactList,
} from './DashboardShared';

interface EmployeeDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function EmployeeDashboard({
  dataset,
  activeEmployee,
  todayIso,
  onNavigate,
  onViewTask,
}: EmployeeDashboardProps) {
  const empId = activeEmployee?.id ?? '';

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

  const myDepartmentName = activeEmployee
    ? deptNameById.get(activeEmployee.departmentId) ?? 'Assigned Department'
    : 'Demo Workspace';

  function getSubtitle(task: TaskRecord): string {
    return `${task.category} · ${deptNameById.get(task.departmentId) ?? 'Department'}`;
  }

  function getInitials(name: string): string {
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow={`My Dashboard · ${myDepartmentName}`}
        title={activeEmployee?.name ?? 'Employee'}
        description="Your personal deadlines, returned items, recent discussions, and provisional completion metrics."
      />

      {/* Personal KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="My Total Tasks"
          value={summary.total}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="Pending"
          value={summary.notStarted}
          subtext="Not started"
          icon={<CircleDot className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="In Progress"
          value={summary.inProgress}
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-my')}
        />
        <KpiCard
          label="Submitted"
          value={summary.awaitingApproval}
          subtext="Under review"
          tone="warning"
          icon={<Send className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-submitted')}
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

      {/* Returned Tasks Alert List (Official DUSAD Warm Orange tokens) */}
      {returnedTasks.length > 0 && (
        <Surface className="overflow-hidden border-dusad-warm-200">
          <div className="flex flex-col gap-2 border-b border-dusad-warm-200 bg-brand-orange-soft px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-semibold text-[#7A3B08]">
                  Returned Tasks Needing Action ({returnedTasks.length})
                </h2>
                <p className="mt-0.5 text-xs text-brand-orange-text">
                  Review feedback and re-submit after corrections
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks-returned')}
              className="shrink-0 text-xs font-semibold text-brand-orange-text hover:underline"
            >
              Open Returned Tasks
            </button>
          </div>
          <ul className="divide-y divide-dusad-warm-200/70">
            {returnedTasks.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  onClick={() => onViewTask(task)}
                  className="group flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-brand-orange-soft/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-sage-900 group-hover:text-[#7A3B08]">
                        <span className="mr-2 font-mono text-xs text-sage-700">{task.id}</span>
                        {task.title}
                      </p>
                      <span className="font-mono text-xs tabular-nums text-status-danger">
                        Due {task.dueDate}
                      </span>
                    </div>
                    {task.returnReason && (
                      <p className="mt-1 text-xs text-[#7A3B08]">
                        Reviewer note: {task.returnReason}
                      </p>
                    )}
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-dusad-warm-700/70 transition-transform group-hover:translate-x-0.5 group-hover:text-dusad-warm-700"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </Surface>
      )}

      {/* Today's Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Today's Tasks"
            subtitle={`Deadlines scheduled for ${todayIso}`}
            icon={<Clock className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks-my')}
                className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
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
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Upcoming Deadlines (Next 7 Days)"
            subtitle="Plan ahead for daily, weekly, and monthly items"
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
            emptyText="No upcoming deadlines within the next 7 days."
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>

      {/* Performance Overview & Recent Task Discussions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Performance Overview (Provisional)"
            subtitle="Verified completions are counted separately from self-marked completions."
            icon={<TrendingUp className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('perf-my')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Details
              </button>
            }
          />

          <div className="flex flex-col gap-4 p-5">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-sage-800">
                  Completion Rate (Submitted / Closed)
                </span>
                <span className="font-mono font-semibold tabular-nums text-sage-900">
                  {summary.completionRate}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sage-300">
                <div
                  className="bg-grad-leaf h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${summary.completionRate}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-sage-800">Verified / Approved Rate</span>
                <span className="font-mono font-semibold tabular-nums text-status-success">
                  {summary.verificationRate}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sage-300">
                <div
                  className="h-full rounded-full bg-brand-green transition-[width] duration-300"
                  style={{ width: `${summary.verificationRate}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 border-t border-sage-300 pt-4">
              <div className="rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/60 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-brand-orange-text">
                  Returned for Correction
                </dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#7A3B08]">
                  {summary.returned}
                </dd>
              </div>
              <div className="rounded-lg border border-status-danger/20 bg-status-danger/8 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-status-danger">Currently Overdue</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-status-danger">
                  {summary.overdue}
                </dd>
              </div>
            </dl>
          </div>
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Recent Task Discussions"
            subtitle="English and Hindi messages linked to your tasks"
            icon={<MessageSquare className="h-4 w-4" />}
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
            <p className="px-5 py-7 text-center text-xs text-sage-700">
              No recent comments on your assigned tasks.
            </p>
          ) : (
            <ul className="divide-y divide-sage-300/80">
              {recentDiscussions.map((comment) => (
                <li key={comment.id} className="flex gap-3 px-5 py-3.5">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-dusad-green-100 font-display text-[11px] font-semibold text-dusad-green-700"
                    aria-hidden="true"
                  >
                    {getInitials(comment.authorName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-xs font-semibold text-sage-900">
                        {comment.authorName}{' '}
                        <span className="font-mono font-normal text-sage-700">
                          · {comment.taskId}
                        </span>
                      </p>
                      <span className="font-mono text-[11px] tabular-nums text-sage-700">
                        {comment.createdAt}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-sage-800">{comment.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>
    </div>
  );
}
