import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeDepartmentSummaries,
  computeTaskSummary,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import { DepartmentComparisonChart } from '../charts/AnalyticsCharts';
import {
  DashboardHero,
  KpiCard,
  PanelHeader,
  TaskCompactList,
  TaskStatusBreakdownBar,
} from './DashboardShared';

interface ReviewerDashboardProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function ReviewerDashboard({
  dataset,
  activeEmployee,
  todayIso,
  onNavigate,
  onViewTask,
}: ReviewerDashboardProps) {
  const { t } = useLanguage();
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');

  const scopedTasks = useMemo(
    () =>
      selectedDeptId === 'all'
        ? dataset.tasks
        : dataset.tasks.filter((task) => task.departmentId === selectedDeptId),
    [dataset.tasks, selectedDeptId]
  );

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const summary = useMemo(
    () => computeTaskSummary(scopedTasks, todayIso),
    [scopedTasks, todayIso]
  );

  const departmentRows = useMemo(
    () => computeDepartmentSummaries(dataset.departments, scopedTasks, todayIso),
    [dataset.departments, scopedTasks, todayIso]
  );

  const pendingQueue = useMemo(
    () =>
      scopedTasks
        .filter((task) => task.status === 'Under Review' && !task.closedIncomplete)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [scopedTasks]
  );

  const returnedAndIncomplete = useMemo(
    () =>
      scopedTasks
        .filter(
          (task) => task.status === 'Changes Requested' || Boolean(task.closedIncomplete)
        )
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [scopedTasks]
  );

  const upcomingDeadlines = useMemo(
    () =>
      scopedTasks
        .filter((task) => isTaskUpcoming(task, todayIso, 7))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [scopedTasks, todayIso]
  );

  function getSubtitle(task: TaskRecord): string {
    const dept = deptNameById.get(task.departmentId) ?? t('dashboard.shared.departmentFallback');
    const assignee = empNameById.get(task.assigneeId) ?? t('dashboard.shared.unassigned');
    return `${dept} · ${assignee}`;
  }

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow={t('dashboard.reviewer.eyebrow')}
        title={activeEmployee?.name ?? t('dashboard.reviewer.fallbackTitle')}
        description={t('dashboard.reviewer.description')}
        actions={
          <div className="flex w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
            <label htmlFor="reviewer-dept-filter" className="text-xs font-medium text-sage-800">
              {t('dashboard.deptManager.deptSelectLabel')}
            </label>
            <select
              id="reviewer-dept-filter"
              aria-label={t('dashboard.deptManager.deptSelectAria')}
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              className="h-9 w-full max-w-full rounded-lg border border-sage-500 bg-white px-3 text-xs font-medium text-sage-900 shadow-xs focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:w-auto"
            >
              <option value="all">{t('dashboard.reviewer.allDepartments')}</option>
              {dataset.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Reviewer KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label={t('dashboard.reviewer.kpiPending')}
          value={summary.awaitingApproval}
          subtext={t('dashboard.reviewer.kpiPendingSub')}
          tone="warning"
          icon={<ClipboardCheck className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-my-reviews')}
        />
        <KpiCard
          label={t('dashboard.reviewer.kpiReturned')}
          value={summary.returned}
          subtext={t('dashboard.reviewer.kpiReturnedSub')}
          tone={summary.returned > 0 ? 'warning' : 'neutral'}
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-returned')}
        />
        <KpiCard
          label={t('dashboard.reviewer.kpiVerified')}
          value={summary.verifiedCompleted}
          subtext={t('dashboard.reviewer.kpiVerifiedSub', { count: summary.completed })}
          tone="success"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-approved')}
        />
        <KpiCard
          label={t('dashboard.reviewer.kpiIncomplete')}
          value={summary.closedIncomplete}
          subtext={t('dashboard.reviewer.kpiIncompleteSub')}
          tone={summary.closedIncomplete > 0 ? 'warning' : 'neutral'}
          icon={<Ban className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-rejected')}
        />
        <KpiCard
          label={t('dashboard.reviewer.kpiOverdue')}
          value={summary.overdue}
          subtext={t('dashboard.reviewer.kpiOverdueSub')}
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Scope Status Breakdown & Department Comparison */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <TaskStatusBreakdownBar
          summary={summary}
          title={t('dashboard.reviewer.breakdownTitle')}
          subtitle={t('dashboard.reviewer.breakdownSubtitle')}
        />
        <DepartmentComparisonChart
          title={t('charts.deptComparisonTitle')}
          subtitle={t('charts.deptComparisonSub')}
          data={departmentRows
            .filter((d) => d.total > 0)
            .map((d) => ({
              name: d.departmentName,
              completed: d.completed,
              open: d.open,
              overdue: d.overdue,
              completionRate: d.completionPercent,
            }))}
        />
      </div>

      {/* Pending Review Queue & Returned / Incomplete Closures */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.reviewer.queueTitle')}
            subtitle={t('dashboard.reviewer.queueSubtitle')}
            icon={<ClipboardCheck className="h-4 w-4 text-dusad-warm-700" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('approvals-my-reviews')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.reviewer.openApprovals')}
              </button>
            }
          />
          <TaskCompactList
            tasks={pendingQueue}
            todayIso={todayIso}
            emptyText={t('dashboard.reviewer.queueEmpty')}
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.reviewer.returnedTitle')}
            subtitle={t('dashboard.reviewer.returnedSubtitle')}
            icon={<AlertTriangle className="h-4 w-4 text-dusad-warm-700" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('approvals-returned')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.reviewer.openReturned')}
              </button>
            }
          />
          <TaskCompactList
            tasks={returnedAndIncomplete}
            todayIso={todayIso}
            emptyText={t('dashboard.reviewer.returnedEmpty')}
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>

      {/* Upcoming Deadlines */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title={t('dashboard.reviewer.deadlinesTitle')}
          subtitle={t('dashboard.reviewer.deadlinesSubtitle')}
          icon={<CalendarClock className="h-4 w-4" />}
          action={
            <button
              type="button"
              onClick={() => onNavigate('planning-calendar')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.shared.calendar')}
            </button>
          }
        />
        <TaskCompactList
          tasks={upcomingDeadlines}
          todayIso={todayIso}
          emptyText={t('dashboard.reviewer.deadlinesEmpty')}
          getSubtitle={getSubtitle}
          onSelectTask={onViewTask}
        />
      </Surface>
    </div>
  );
}
