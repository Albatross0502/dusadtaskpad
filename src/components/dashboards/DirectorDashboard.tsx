import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  FolderOpen,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DashboardFilters,
  DateRangeFilter,
  DemoDataset,
  TaskCategory,
  TaskRecord,
} from '../../types/domain';
import { getTaskCategoryLabel } from '../../utils/i18n';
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
import {
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { Surface } from '../ui/StateDisplay';
import { DepartmentComparisonChart, EmployeeWorkloadChart } from '../charts/AnalyticsCharts';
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
  const { language, t } = useLanguage();
  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_FILTERS);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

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

  const activeFilterCount =
    (effectiveFilters.departmentId !== 'all' ? 1 : 0) +
    (effectiveFilters.employeeId !== 'all' ? 1 : 0) +
    (effectiveFilters.category !== 'All' ? 1 : 0) +
    (effectiveFilters.dateRange !== 'all' ? 1 : 0);
  const isFiltered = activeFilterCount > 0;

  const customDateSummary = formatCustomDateSummary(effectiveFilters.customDates, language, 3);

  function getTaskSubtitle(task: TaskRecord): string {
    const dept = deptNameById.get(task.departmentId) ?? t('dashboard.shared.departmentFallback');
    const assignee = empNameById.get(task.assigneeId) ?? t('dashboard.shared.unassigned');
    return `${dept} · ${assignee}`;
  }

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow={t('dashboard.director.eyebrow')}
        title={t('dashboard.director.title')}
        description={t('dashboard.director.description')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('tasks-create')}
          >
            {t('dashboard.shared.createTask')}
          </Button>
        }
      />

      {/* Compact Filter Bar (collapsible on mobile so KPI cards stay above the fold) */}
      <Surface className="p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 sm:hidden">
          <button
            type="button"
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="inline-flex min-h-9 flex-1 items-center justify-between gap-2 rounded-lg border border-sage-400 bg-sage-100/70 px-3 py-1.5 text-xs font-semibold text-sage-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
              Filters
              {activeFilterCount > 0 && (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-md bg-brand-green px-1 font-mono text-[10px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-sage-700 transition-transform ${
                mobileFiltersOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
          {isFiltered && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="shrink-0 px-2 text-xs font-semibold text-dusad-green-700 hover:underline"
            >
              Reset
            </button>
          )}
        </div>

        <div
          className={`${
            mobileFiltersOpen ? 'mt-3 grid' : 'hidden sm:grid'
          } grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end`}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-dept" className="text-[11px] font-semibold text-sage-700">
              {t('dashboard.director.filterDepartment')}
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
              <option value="all">{t('dashboard.director.filterAllDepartments')}</option>
              {dataset.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-emp" className="text-[11px] font-semibold text-sage-700">
              {t('dashboard.director.filterEmployee')}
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
                {availableEmployees.length === 0
                  ? t('dashboard.director.filterAllEmployeesEmpty')
                  : t('dashboard.director.filterAllEmployees')}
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
              {t('dashboard.director.filterCategory')}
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
              <option value="All">{t('dashboard.director.filterAllCategories')}</option>
              <option value="Daily">{getTaskCategoryLabel(language, 'Daily')}</option>
              <option value="Weekly">{getTaskCategoryLabel(language, 'Weekly')}</option>
              <option value="Monthly">{getTaskCategoryLabel(language, 'Monthly')}</option>
              <option value="Other">{getTaskCategoryLabel(language, 'Other')}</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="dir-filter-date" className="text-[11px] font-semibold text-sage-700">
              {t('dashboard.director.filterDateRange')}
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
              <option value="all">{t('dashboard.director.dateAll')}</option>
              <option value="today">{t('dashboard.director.dateToday')}</option>
              <option value="next_7_days">{t('dashboard.director.dateNext7')}</option>
              <option value="overdue">{t('dashboard.director.dateOverdue')}</option>
              <option value="this_month">{t('dashboard.director.dateThisMonth')}</option>
              <option value="custom">{t('dashboard.shared.customDatesSlot')}</option>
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
              {t('dashboard.shared.resetFilters')}
            </Button>
          </div>
        </div>
        {effectiveFilters.dateRange === 'custom' ? (
          <CustomDateFilter
            variant="inline"
            idPrefix="director-custom-dates"
            value={effectiveFilters.customDates ?? createEmptyCustomDateSelection()}
            onApply={(next) =>
              setFilters((prev) => ({
                ...prev,
                dateRange: isCustomDateSelectionActive(next) ? 'custom' : 'all',
                customDates: next,
              }))
            }
            onReset={() =>
              setFilters((prev) => ({
                ...prev,
                dateRange: 'all',
                customDates: createEmptyCustomDateSelection(),
              }))
            }
            className="mt-3"
          />
        ) : (
          <p className="mt-2.5 text-[11px] text-sage-700">
            {t('dashboard.shared.customDatesHint')}
            {customDateSummary ? ` · ${customDateSummary}` : ''}
          </p>
        )}
      </Surface>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label={t('dashboard.director.kpiTotal')}
          value={summary.total}
          subtext={t('dashboard.director.kpiTotalSub', { count: summary.dueToday })}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.director.kpiOpen')}
          value={summary.open}
          subtext={t('dashboard.director.kpiOpenSub', { count: summary.notStarted })}
          icon={<FolderOpen className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.director.kpiInProgress')}
          value={summary.inProgress}
          subtext={t('dashboard.director.kpiInProgressSub', {
            hold: summary.onHold,
            incomplete: summary.closedIncomplete,
          })}
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.director.kpiAwaiting')}
          value={summary.awaitingApproval}
          subtext={t('dashboard.director.kpiAwaitingSub', { count: summary.returned })}
          tone="warning"
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label={t('dashboard.director.kpiCompleted')}
          value={summary.completed}
          subtext={t('dashboard.director.kpiCompletedSub', { count: summary.verifiedCompleted })}
          tone="success"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-completed')}
        />
        <KpiCard
          label={t('dashboard.director.kpiOverdue')}
          value={summary.overdue}
          subtext={t('dashboard.director.kpiOverdueSub')}
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Visual Status & Department Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TaskStatusBreakdownBar
          summary={summary}
          title={t('dashboard.director.chartTitle')}
          subtitle={t('dashboard.director.chartSubtitle')}
          columns={2}
        />
        <DepartmentCompletionChart
          rows={departmentRows}
          onViewAll={() => onNavigate('perf-department')}
        />
      </div>

      {/* Recharts Interactive Comparisons */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <DepartmentComparisonChart
          title={t('charts.deptComparisonTitle')}
          subtitle={t('charts.deptComparisonSub')}
          data={departmentRows.map((d) => ({
            name: d.departmentName,
            completed: d.completed,
            open: d.open,
            overdue: d.overdue,
            completionRate: d.completionPercent,
          }))}
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-department')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.director.viewDeptPerf')}
            </button>
          }
        />
        <EmployeeWorkloadChart
          title={t('charts.empWorkloadTitle')}
          subtitle={t('charts.empWorkloadSub')}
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
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-employee')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.director.empOverviewLink')}
            </button>
          }
        />
      </div>

      {/* Department Workload & Completion Table */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title={t('dashboard.director.deptTableTitle')}
          subtitle={t('dashboard.director.deptTableSubtitle')}
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-department')}
              className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.director.viewDeptPerf')}
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">{t('dashboard.shared.colDepartment')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colTotal')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colOpen')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colOverdue')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colPendingReview')}</th>
                <th className="px-4 py-2.5 text-right">{t('dashboard.shared.colCompletedVerified')}</th>
                <th className="px-5 py-2.5">{t('dashboard.shared.colCompletion')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {departmentRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-7 text-center text-xs text-sage-700">
                    {t('dashboard.director.deptTableEmpty')}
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
            title={t('dashboard.director.highPriorityTitle')}
            subtitle={t('dashboard.director.highPrioritySubtitle')}
            icon={<AlertTriangle className="h-4 w-4 text-status-danger" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks-all')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.shared.allTasks')}
              </button>
            }
          />
          <TaskCompactList
            tasks={highPriorityTasks}
            todayIso={todayIso}
            emptyText={t('dashboard.director.highPriorityEmpty')}
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.director.upcomingTitle')}
            subtitle={t('dashboard.director.upcomingSubtitle')}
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
            emptyText={t('dashboard.director.upcomingEmpty')}
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>
      </div>

      {/* Pending Approvals & Recent Company Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.director.pendingApprovalsTitle')}
            subtitle={t('dashboard.director.pendingApprovalsSubtitle')}
            icon={<CheckCircle2 className="h-4 w-4 text-dusad-warm-700" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('approvals-pending')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.director.approvalQueue')}
              </button>
            }
          />
          <TaskCompactList
            tasks={pendingApprovals}
            todayIso={todayIso}
            emptyText={t('dashboard.director.pendingApprovalsEmpty')}
            getSubtitle={getTaskSubtitle}
            onSelectTask={onViewTask}
          />
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.director.recentActivityTitle')}
            subtitle={t('dashboard.director.recentActivitySubtitle')}
            icon={<Activity className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('activity-task')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.director.taskHistory')}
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
          title={t('dashboard.director.empOverviewTitle')}
          subtitle={t('dashboard.director.empOverviewSubtitle')}
          action={
            <button
              type="button"
              onClick={() => onNavigate('perf-employee')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.director.empOverviewLink')}
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">{t('dashboard.shared.colEmployee')}</th>
                <th className="px-4 py-2.5">{t('dashboard.shared.colDepartment')}</th>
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
                  <td colSpan={7} className="px-5 py-7 text-center text-xs text-sage-700">
                    {t('dashboard.director.empTableEmpty')}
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
