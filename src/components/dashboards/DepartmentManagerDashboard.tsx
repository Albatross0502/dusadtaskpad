import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  ClipboardList,
  Clock,
  Repeat,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoDataset, EmployeeRecord, TaskRecord } from '../../types/domain';
import {
  computeEmployeeSummaries,
  computeTaskSummary,
  isTaskUpcoming,
} from '../../utils/dashboard';
import { getRecurrenceFrequencyLabel } from '../../utils/i18n';
import { Surface } from '../ui/StateDisplay';
import { EmployeeWorkloadChart } from '../charts/AnalyticsCharts';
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
  selectedDepartmentId?: string | null;
  isAdminManagementView?: boolean;
  actorLabel?: string;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
  onSelectDepartment?: (departmentId: string) => void;
  onBackToAdminPanel?: () => void;
}

export function DepartmentManagerDashboard({
  dataset,
  activeEmployee,
  allowDepartmentSwitch,
  selectedDepartmentId,
  isAdminManagementView = false,
  actorLabel,
  todayIso,
  onNavigate,
  onViewTask,
  onSelectDepartment,
  onBackToAdminPanel,
}: DepartmentManagerDashboardProps) {
  const { language, t } = useLanguage();
  const fallbackDeptId =
    activeEmployee?.departmentId && activeEmployee.departmentId !== 'dept-dir'
      ? activeEmployee.departmentId
      : dataset.departments.find((d) => d.id === 'dept-acc')?.id ??
        dataset.departments[0]?.id ??
        '';

  const [selectedDeptId, setSelectedDeptId] = useState(
    selectedDepartmentId || fallbackDeptId
  );

  useEffect(() => {
    if (allowDepartmentSwitch && selectedDepartmentId) {
      setSelectedDeptId(selectedDepartmentId);
      return;
    }
    setSelectedDeptId(fallbackDeptId);
  }, [activeEmployee?.id, fallbackDeptId, allowDepartmentSwitch, selectedDepartmentId]);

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
    const assignee = empNameById.get(task.assigneeId) ?? t('dashboard.shared.unassigned');
    return `${assignee}${sub}`;
  }

  if (!activeDepartment) {
    return (
      <div className="flex flex-col gap-5">
        <DashboardHero
          eyebrow={t('dashboard.deptManager.eyebrow')}
          title={t('dashboard.deptManager.noDeptTitle')}
          description={t('dashboard.deptManager.noDeptDesc')}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5" data-testid="department-panel-view">
      {isAdminManagementView && (
        <div
          data-testid="admin-dept-access-banner"
          className="flex flex-col gap-3 rounded-xl border border-brand-green/35 bg-dusad-green-100/75 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('dashboard.deptManager.adminViewBannerTitle', {
                  department: activeDepartment.name,
                })}
              </p>
              <p className="mt-0.5 text-xs text-sage-800">
                {t('dashboard.deptManager.adminViewBannerBody', {
                  actor: actorLabel ?? activeEmployee?.name ?? 'Admin',
                })}
              </p>
            </div>
          </div>
          {onBackToAdminPanel && (
            <button
              type="button"
              data-testid="back-to-admin-panel-btn"
              onClick={onBackToAdminPanel}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-brand-green/40 bg-white px-3 py-1.5 text-xs font-semibold text-dusad-green-700 shadow-xs transition-colors hover:bg-brand-green hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('dashboard.deptManager.backToAdminPanel')}</span>
            </button>
          )}
        </div>
      )}

      <DashboardHero
        eyebrow={t('dashboard.deptManager.eyebrow')}
        title={activeDepartment.name}
        description={t('dashboard.deptManager.description')}
        actions={
          allowDepartmentSwitch ? (
            <div className="flex w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
              <label htmlFor="dept-mgr-switch" className="text-xs font-medium text-sage-800">
                {t('dashboard.deptManager.deptSelectLabel')}
              </label>
              <select
                id="dept-mgr-switch"
                aria-label={t('dashboard.deptManager.deptSelectAria')}
                value={activeDepartment.id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedDeptId(nextId);
                  onSelectDepartment?.(nextId);
                }}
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
          label={t('dashboard.deptManager.kpiDeptTasks')}
          value={summary.total}
          subtext={t('dashboard.deptManager.kpiDeptTasksSub', { count: summary.completed })}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.deptManager.kpiStaff')}
          value={deptEmployees.length}
          subtext={t('dashboard.deptManager.kpiStaffSub')}
          icon={<Users className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label={t('dashboard.deptManager.kpiDueToday')}
          value={summary.dueToday}
          subtext={t('dashboard.deptManager.kpiDueTodaySub')}
          tone="warning"
          icon={<CalendarClock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.deptManager.kpiOverdue')}
          value={summary.overdue}
          subtext={t('dashboard.deptManager.kpiOverdueSub')}
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
        <KpiCard
          label={t('dashboard.deptManager.kpiPendingReviews')}
          value={summary.awaitingApproval}
          subtext={t('dashboard.deptManager.kpiPendingReviewsSub', {
            returned: summary.returned,
            incomplete: summary.closedIncomplete,
          })}
          tone="warning"
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
      </div>

      {/* Department Status Breakdown & Workload Chart */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <TaskStatusBreakdownBar
          summary={summary}
          title={t('dashboard.deptManager.breakdownTitle', { department: activeDepartment.name })}
          subtitle={t('dashboard.deptManager.breakdownSubtitle')}
        />
        <EmployeeWorkloadChart
          title={t('charts.empWorkloadTitle')}
          subtitle={t('charts.empWorkloadDeptSub', { department: activeDepartment.name })}
          data={employeeRows
            .filter((e) => e.total > 0)
            .sort((a, b) => b.total - a.total)
            .map((e) => ({
              name: e.employeeName,
              completed: e.completed,
              inProgress: e.inProgress,
              review: e.awaitingApproval,
              overdue: e.overdue,
            }))}
        />
      </div>

      {/* Employee-wise Task Status */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title={t('dashboard.deptManager.empStatusTitle')}
          subtitle={t('dashboard.deptManager.empStatusSubtitle', { department: activeDepartment.name })}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">{t('dashboard.shared.colEmployee')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colAssigned')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colInProgress')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colUnderReview')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colOverdue')}</th>
                <th className="px-5 py-2.5 text-right">{t('dashboard.shared.colCompletedVerified')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {employeeRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-7 text-center text-xs text-sage-700">
                    {t('dashboard.deptManager.empStatusEmpty', { department: activeDepartment.name })}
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
            title={t('dashboard.deptManager.recurringTitle')}
            subtitle={t('dashboard.deptManager.recurringSubtitle')}
            icon={<Repeat className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('planning-recurring')}
                className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.deptManager.recurringLink')}
              </button>
            }
          />
          {recurringForDept.length === 0 ? (
            <p className="px-5 py-7 text-center text-xs text-sage-700">
              {t('dashboard.deptManager.recurringEmpty', { department: activeDepartment.name })}
            </p>
          ) : (
            <ul className="divide-y divide-sage-300/80">
              {recurringForDept.map((tpl) => (
                <li key={tpl.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-sage-900">{tpl.title}</p>
                    <span className="rounded-md border border-dusad-warm-200 bg-brand-orange-soft px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-brand-orange-text">
                      {getRecurrenceFrequencyLabel(language, tpl.frequency)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-sage-700">
                    {t('dashboard.deptManager.nextOccurrence')}{' '}
                    <span className="font-mono tabular-nums text-sage-900">{tpl.nextOccurrence}</span>{' '}
                    · {t('dashboard.shared.duePrefix', { date: tpl.dueTime })} ·{' '}
                    {empNameById.get(tpl.assigneeId) ?? t('dashboard.shared.unassigned')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.deptManager.upcomingTitle')}
            subtitle={t('dashboard.deptManager.upcomingSubtitle')}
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
            tasks={upcomingTasks}
            todayIso={todayIso}
            emptyText={t('dashboard.deptManager.upcomingEmpty', { department: activeDepartment.name })}
            getSubtitle={getSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>
    </div>
  );
}
