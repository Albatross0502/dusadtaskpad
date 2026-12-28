import { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  FileSpreadsheet,
  Info,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  ACTIVITY_CATEGORIES,
  buildUserActivityCsv,
  buildUserActivityMatrix,
  buildUserActivitySummaries,
  classifyActivityCategory,
  filterActivityLogs,
  getActivityKpis,
  getDefaultActivityFilters,
  getScopedActivitiesForRole,
  ROLE_DISPLAY_LABELS,
  type ActivityCategory,
  type ActivityLogFilters,
  type ActivityRouteId,
} from '../../utils/activity';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import {
  formatDateRangeFilenameSuffix,
  formatDateRangeLabel,
} from '../../utils/dateRange';
import { getRoleLabel } from '../../utils/i18n';
import { downloadUtf8Csv } from '../../utils/reports';
import {
  paginateRows,
  readHiddenColumns,
  toggleColumnVisibility,
  writeHiddenColumns,
  type PageSizeOption,
} from '../../utils/tableControls';
import { downloadXlsxWorkbook, type XlsxSheetInput } from '../../utils/xlsxExport';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { DateRangePicker } from '../ui/DateRangePicker';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ColumnToggleMenu, TablePaginationBar, type ColumnOption } from '../ui/TableControls';
import { ActivitySubNav } from './ActivitySubNav';

interface UserActivityViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  departmentScopeId?: string | null;
  todayIso: string;
  onNavigate: (routeId: ActivityRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

const HIDDEN_COLS_KEY = 'dusad-user-activity-hidden-cols';

export function UserActivityView({
  dataset,
  currentRole,
  departmentScopeId,
  todayIso,
  onNavigate,
  onOpenTask,
}: UserActivityViewProps) {
  const { language, t } = useLanguage();
  const [filters, setFilters] = useState<ActivityLogFilters>(() =>
    getDefaultActivityFilters()
  );
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [hiddenCols, setHiddenCols] = useState<string[]>(() => readHiddenColumns(HIDDEN_COLS_KEY));

  const isColVisible = (colId: string) => !hiddenCols.includes(colId);

  const columnOptions = useMemo<ColumnOption[]>(
    () => [
      { id: 'user', label: t('activity.cols.user'), locked: true },
      { id: 'department', label: t('activity.cols.department') },
      { id: 'total', label: t('activity.cols.total'), locked: true },
      { id: 'tasks', label: t('activity.cols.tasks') },
      { id: 'approvals', label: t('activity.cols.approvals') },
      { id: 'collab', label: t('activity.cols.collab') },
      { id: 'orgSys', label: t('activity.cols.orgSys') },
      { id: 'lastAction', label: t('activity.cols.lastAction') },
      { id: 'lastActive', label: t('activity.cols.lastActive') },
    ],
    [t]
  );

  function handleToggleCol(colId: string) {
    const allIds = columnOptions.map((c) => c.id);
    const next = toggleColumnVisibility(hiddenCols, colId, allIds);
    setHiddenCols(next);
    writeHiddenColumns(HIDDEN_COLS_KEY, next);
  }

  function handleResetCols() {
    setHiddenCols([]);
    writeHiddenColumns(HIDDEN_COLS_KEY, []);
  }

  const scopedActivities = useMemo(
    () => getScopedActivitiesForRole(dataset, departmentScopeId),
    [dataset, departmentScopeId]
  );

  const filteredLogs = useMemo(
    () => filterActivityLogs(scopedActivities, dataset, filters),
    [scopedActivities, dataset, filters]
  );

  const summaries = useMemo(
    () => buildUserActivitySummaries(dataset, filteredLogs),
    [dataset, filteredLogs]
  );

  const pagedSummaries = useMemo(
    () => paginateRows(summaries, page, pageSize),
    [summaries, page, pageSize]
  );

  const kpis = useMemo(
    () => getActivityKpis(filteredLogs, dataset),
    [filteredLogs, dataset]
  );

  const taskById = useMemo(
    () => new Map(dataset.tasks.map((task) => [task.id, task])),
    [dataset.tasks]
  );

  const visibleDepartments = useMemo(() => {
    if (!departmentScopeId) {
      return dataset.departments;
    }
    return dataset.departments.filter((d) => d.id === departmentScopeId);
  }, [dataset.departments, departmentScopeId]);

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.actorId === selectedActorId) ?? null,
    [summaries, selectedActorId]
  );

  const selectedActorLogs = useMemo(
    () =>
      selectedActorId
        ? filteredLogs.filter((entry) => entry.actorId === selectedActorId)
        : [],
    [filteredLogs, selectedActorId]
  );

  const hasFilters =
    filters.query !== '' ||
    filters.role !== 'All' ||
    filters.departmentId !== 'All' ||
    filters.category !== 'All' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    isCustomDateSelectionActive(filters.customDates);

  function handleReset() {
    setFilters(getDefaultActivityFilters());
    setSelectedActorId(null);
    setPage(1);
  }

  function updateFilters(updater: (prev: ActivityLogFilters) => ActivityLogFilters) {
    setFilters(updater);
    setPage(1);
  }

  const getCategoryLabel = (cat: ActivityCategory) => t(`activity.categories.${cat}`);
  const getDisplayRole = (role: UserRole | 'unknown') =>
    role === 'unknown' ? t('activity.unknownUser') : getRoleLabel(language, role, ROLE_DISPLAY_LABELS[role]);

  const dateRangeLabel = formatDateRangeLabel(filters.dateFrom, filters.dateTo, language);
  const exportDateSuffix = formatDateRangeFilenameSuffix(
    filters.dateFrom,
    filters.dateTo,
    todayIso
  );

  function handleExportCsv() {
    const csv = buildUserActivityCsv(summaries);
    downloadUtf8Csv(`dusad-user-activity-${exportDateSuffix}.csv`, csv);
  }

  function handleExportExcel() {
    if (summaries.length === 0) {
      return;
    }
    const meta = [
      `${COMPANY_NAME} — ${APP_NAME} · ${t('activity.printTitle')}`,
      `${t('reports.printMeta', { date: todayIso })} · ${summaries.length} ${t('activity.kpi.activeUsers')}${
        dateRangeLabel ? ` · ${t('reports.printDateRange', { summary: dateRangeLabel })}` : ''
      }`,
    ];
    const totals = summaries.reduce(
      (acc, row) => ({
        totalEvents: acc.totalEvents + row.totalEvents,
        taskEvents: acc.taskEvents + row.taskEvents,
        approvalEvents: acc.approvalEvents + row.approvalEvents,
        collaborationEvents: acc.collaborationEvents + row.collaborationEvents,
        orgAndSystemEvents: acc.orgAndSystemEvents + row.orgAndSystemEvents,
        sensitiveEvents: acc.sensitiveEvents + row.sensitiveEvents,
      }),
      {
        totalEvents: 0,
        taskEvents: 0,
        approvalEvents: 0,
        collaborationEvents: 0,
        orgAndSystemEvents: 0,
        sensitiveEvents: 0,
      }
    );
    const summarySheet: XlsxSheetInput = {
      name: t('reports.sheetNames.summary'),
      metadataLines: meta,
      headers: [t('dailySummary.metricLabel'), t('dailySummary.countLabel'), t('activity.exportNoteCol')],
      rows: [
        [t('activity.kpi.activeUsers'), kpis.uniqueActors, t('activity.kpi.activeUsersSub')],
        [t('activity.kpi.totalActions'), kpis.totalEvents, t('activity.kpi.totalActionsSub')],
        [t('activity.kpi.approvalActions'), kpis.approvalEvents, t('activity.kpi.approvalActionsSub')],
        [t('audit.kpi.sensitiveEvents'), kpis.sensitiveEvents, t('audit.kpi.sensitiveEventsSub')],
        [t('audit.kpi.deptsCovered'), kpis.departmentsCovered, t('audit.kpi.deptsCoveredSub')],
      ],
    };
    const matrix = buildUserActivityMatrix(summaries);
    const activitySheet: XlsxSheetInput = {
      name: t('activity.sheetName'),
      metadataLines: meta,
      headers: [
        t('activity.cols.user'),
        t('activity.exportCodeCol'),
        t('activity.exportRoleCol'),
        t('activity.cols.department'),
        t('activity.cols.total'),
        t('activity.cols.tasks'),
        t('activity.cols.approvals'),
        t('activity.cols.collab'),
        t('activity.cols.orgSys'),
        t('audit.kpi.sensitiveEvents'),
        t('activity.cols.lastAction'),
        t('activity.cols.lastActive'),
      ],
      rows: matrix.rows,
      summaryRow: [
        t('activity.exportTotal'),
        String(summaries.length),
        '',
        '',
        totals.totalEvents,
        totals.taskEvents,
        totals.approvalEvents,
        totals.collaborationEvents,
        totals.orgAndSystemEvents,
        totals.sensitiveEvents,
        '',
        '',
      ],
    };
    downloadXlsxWorkbook(`dusad-user-activity-${exportDateSuffix}.xlsx`, [summarySheet, activitySheet]);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive letterhead */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-semibold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-medium text-sage-800">{t('activity.printTitle')}</p>
        <p className="mt-0.5 text-xs text-sage-700">
          {t('activity.printMeta', { date: todayIso })}
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="no-print text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('activity.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('activity.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {departmentScopeId ? t('activity.subtitleScoped') : t('activity.subtitleCompany')}
          </p>
        </div>
        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            {t('reports.printBtn')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={summaries.length === 0}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            {t('reports.exportCsvBtn')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={summaries.length === 0}
            icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportExcel}
          >
            {t('reports.exportExcelBtn')}
          </Button>
        </div>
      </div>

      {/* Honest Frontend-Only Notice */}
      <div className="no-print flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <span className="font-semibold text-sage-900">{t('activity.noticeStrong')}</span>{' '}
          {t('activity.noticeBody')}
        </p>
      </div>

      <ActivitySubNav
        activeRouteId="activity-user"
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">{t('activity.kpi.activeUsers')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.uniqueActors}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('activity.kpi.activeUsersSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-[11px] font-medium text-sage-700">{t('activity.kpi.totalActions')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.totalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('activity.kpi.totalActionsSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-[11px] font-medium text-sage-700">{t('activity.kpi.approvalActions')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.approvalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('activity.kpi.approvalActionsSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">{t('activity.kpi.mostActive')}</p>
          <p className="mt-1 truncate text-base font-semibold text-sage-900">
            {summaries[0]?.actorName ?? '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-sage-700">
            {summaries[0]
              ? t('activity.eventsCount', { count: summaries[0].totalEvents })
              : t('activity.noEvents')}
          </p>
        </Surface>
      </div>

      {/* Filters */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="user-activity-search" className="sr-only">
                {t('activity.searchLabel')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="user-activity-search"
                type="search"
                value={filters.query}
                onChange={(e) => updateFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder={t('activity.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ColumnToggleMenu
                columns={columnOptions}
                hiddenColumnIds={hiddenCols}
                onToggleColumn={handleToggleCol}
                onReset={handleResetCols}
                testId="activity-column-toggle"
              />
              <button
                type="button"
                onClick={handleReset}
                disabled={!hasFilters && !selectedActorId}
                className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('reports.resetBtn')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <select
              aria-label={t('activity.filterDeptAria')}
              value={filters.departmentId}
              onChange={(e) => updateFilters((p) => ({ ...p, departmentId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">
                {departmentScopeId ? t('activity.scopedDept') : t('reports.allDepartments')}
              </option>
              {visibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label={t('activity.filterRoleAria')}
              value={filters.role}
              onChange={(e) =>
                updateFilters((p) => ({ ...p, role: e.target.value as 'All' | UserRole }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('activity.allRoles')}</option>
              {(Object.keys(ROLE_DISPLAY_LABELS) as UserRole[]).map((role) => (
                <option key={role} value={role}>
                  {getRoleLabel(language, role, ROLE_DISPLAY_LABELS[role])}
                </option>
              ))}
            </select>

            <select
              aria-label={t('activity.filterCategoryAria')}
              value={filters.category}
              onChange={(e) =>
                updateFilters((p) => ({
                  ...p,
                  category: e.target.value as 'All' | ActivityCategory,
                }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('reports.allCategories')}</option>
              {ACTIVITY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-sage-300/80 pt-3">
            <DateRangePicker
              idPrefix="user-activity-date-range"
              from={filters.dateFrom}
              to={filters.dateTo}
              todayIso={todayIso}
              onChange={({ from, to }) =>
                updateFilters((p) => ({ ...p, dateFrom: from, dateTo: to }))
              }
            />
            <CustomDateFilter
              idPrefix="user-activity-custom-dates"
              value={filters.customDates ?? createEmptyCustomDateSelection()}
              onApply={(next) => updateFilters((p) => ({ ...p, customDates: next }))}
              onReset={() =>
                updateFilters((p) => ({
                  ...p,
                  customDates: createEmptyCustomDateSelection(),
                }))
              }
            />
          </div>
        </div>
      </Surface>

      {/* User Activity Summary Table */}
      <Surface className="overflow-hidden">
        {summaries.length === 0 ? (
          <EmptyState
            title={t('activity.emptyTitle')}
            description={t('activity.emptyDesc')}
            actionLabel={t('reports.empty.resetAction')}
            onAction={handleReset}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">{t('activity.cols.user')}</th>
                    {isColVisible('department') && (
                      <th className="px-3 py-3">{t('activity.cols.department')}</th>
                    )}
                    <th className="whitespace-nowrap px-3 py-3 text-right">{t('activity.cols.total')}</th>
                    {isColVisible('tasks') && (
                      <th className="whitespace-nowrap px-3 py-3 text-right">{t('activity.cols.tasks')}</th>
                    )}
                    {isColVisible('approvals') && (
                      <th className="whitespace-nowrap px-3 py-3 text-right">{t('activity.cols.approvals')}</th>
                    )}
                    {isColVisible('collab') && (
                      <th className="whitespace-nowrap px-3 py-3 text-right">{t('activity.cols.collab')}</th>
                    )}
                    {isColVisible('orgSys') && (
                      <th className="whitespace-nowrap px-3 py-3 text-right">{t('activity.cols.orgSys')}</th>
                    )}
                    {isColVisible('lastAction') && (
                      <th className="px-3 py-3">{t('activity.cols.lastAction')}</th>
                    )}
                    {isColVisible('lastActive') && (
                      <th className="whitespace-nowrap px-4 py-3 text-right">{t('activity.cols.lastActive')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {pagedSummaries.items.map((row) => {
                    const isSelected = selectedActorId === row.actorId;
                    return (
                      <tr
                        key={row.actorId}
                        onClick={() =>
                          setSelectedActorId((prev) =>
                            prev === row.actorId ? null : row.actorId
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-dusad-green-100/45' : 'hover:bg-sage-100/70'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedActorId((prev) =>
                                prev === row.actorId ? null : row.actorId
                              );
                            }}
                            className="text-left focus:outline-none focus-visible:underline"
                          >
                            <p className="font-medium text-sage-900">{row.actorName}</p>
                            <p className="text-[11px] text-sage-700">
                              <span className="font-mono">{row.employeeCode}</span> ·{' '}
                              {getDisplayRole(row.role)}
                            </p>
                          </button>
                        </td>
                        {isColVisible('department') && (
                          <td className="px-3 py-3 text-xs text-sage-800">{row.departmentName}</td>
                        )}
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-sage-900">
                          {row.totalEvents}
                        </td>
                        {isColVisible('tasks') && (
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.taskEvents}
                          </td>
                        )}
                        {isColVisible('approvals') && (
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.approvalEvents}
                          </td>
                        )}
                        {isColVisible('collab') && (
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.collaborationEvents}
                          </td>
                        )}
                        {isColVisible('orgSys') && (
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.orgAndSystemEvents}
                          </td>
                        )}
                        {isColVisible('lastAction') && (
                          <td className="px-3 py-3 text-xs text-sage-800">{row.lastAction}</td>
                        )}
                        {isColVisible('lastActive') && (
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-700">
                            {row.lastTimestamp}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {pagedSummaries.items.map((row) => {
                const isSelected = selectedActorId === row.actorId;
                return (
                  <li key={row.actorId} className={isSelected ? 'bg-dusad-green-100/35' : ''}>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedActorId((prev) =>
                          prev === row.actorId ? null : row.actorId
                        )
                      }
                      className="flex w-full flex-col gap-1 p-4 text-left focus:outline-none focus-visible:underline"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-sage-900">
                          {row.actorName}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-sage-900">
                          {t('activity.eventsCount', { count: row.totalEvents })}
                        </span>
                      </div>
                      <span className="text-xs text-sage-700">
                        {row.departmentName} · {getDisplayRole(row.role)}
                      </span>
                      <span className="text-xs text-sage-800">
                        {t('activity.lastPrefix', { action: row.lastAction })}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-sage-700">
                        {row.lastTimestamp}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <TablePaginationBar
              meta={pagedSummaries.meta}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              testIdPrefix="activity-pagination"
            />
          </>
        )}
      </Surface>

      {/* Selected User Timeline Panel */}
      {selectedSummary && (
        <Surface className="p-5">
          <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                {t('activity.timelineTitle', { name: selectedSummary.actorName })}
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                {t('activity.eventsCount', { count: selectedActorLogs.length })} ·{' '}
                {selectedSummary.departmentName}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('activity.closeTimelineAria')}
              onClick={() => setSelectedActorId(null)}
              className="no-print inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ol className="mt-3 divide-y divide-sage-500/45">
            {selectedActorLogs.map((entry) => {
              const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-sage-900">
                        {entry.action}
                      </span>
                      <span className="text-[11px] font-medium text-sage-700">
                        {getCategoryLabel(classifyActivityCategory(entry.action))}
                      </span>
                      {entry.taskId &&
                        (linkedTask ? (
                          <button
                            type="button"
                            onClick={() => onOpenTask(linkedTask)}
                            className="font-mono text-xs tabular-nums text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                          >
                            {entry.taskId}
                          </button>
                        ) : (
                          <span className="font-mono text-xs tabular-nums text-sage-700">
                            {entry.taskId}
                          </span>
                        ))}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-sage-800">
                      {entry.detail}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-sage-700">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{entry.timestamp}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </Surface>
      )}
    </div>
  );
}
