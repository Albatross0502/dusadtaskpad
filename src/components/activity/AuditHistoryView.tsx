import { Fragment, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import type { ActivitySource, DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_SOURCES,
  AUDIT_SEVERITIES,
  buildAuditLogCsv,
  buildAuditLogMatrix,
  classifyActivityCategory,
  classifyActivityOutcome,
  classifyAuditSeverity,
  filterActivityLogs,
  getActivityKpis,
  getDefaultActivityFilters,
  redactSensitiveAuditText,
  ROLE_DISPLAY_LABELS,
  type ActivityCategory,
  type ActivityLogFilters,
  type ActivityRouteId,
  type AuditSeverity,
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

interface AuditHistoryViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  todayIso: string;
  onNavigate: (routeId: ActivityRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

const SEVERITY_TEXT_CLASS: Record<AuditSeverity, string> = {
  Sensitive: 'font-semibold text-status-danger',
  Standard: 'font-medium text-sage-900',
  Info: 'text-sage-700',
};

const HIDDEN_COLS_KEY = 'dusad-audit-history-hidden-cols';

export function AuditHistoryView({
  dataset,
  currentRole,
  todayIso,
  onNavigate,
  onOpenTask,
}: AuditHistoryViewProps) {
  const { language, t } = useLanguage();
  const [filters, setFilters] = useState<ActivityLogFilters>(() =>
    getDefaultActivityFilters()
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [hiddenCols, setHiddenCols] = useState<string[]>(() => readHiddenColumns(HIDDEN_COLS_KEY));

  const isColVisible = (colId: string) => !hiddenCols.includes(colId);

  const columnOptions = useMemo<ColumnOption[]>(
    () => [
      { id: 'timestamp', label: t('audit.cols.timestamp'), locked: true },
      { id: 'category', label: t('audit.cols.categoryLevel') },
      { id: 'action', label: t('audit.cols.action'), locked: true },
      { id: 'actor', label: t('audit.cols.actor') },
      { id: 'department', label: t('audit.cols.department') },
      { id: 'outcome', label: t('audit.cols.outcome') },
      { id: 'detail', label: t('audit.cols.detail') },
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

  const visibleColCount = columnOptions.filter((c) => isColVisible(c.id)).length;

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const taskById = useMemo(
    () => new Map(dataset.tasks.map((task) => [task.id, task])),
    [dataset.tasks]
  );

  const uniqueActions = useMemo(
    () => Array.from(new Set(dataset.activities.map((a) => a.action))).sort(),
    [dataset.activities]
  );

  const filteredLogs = useMemo(
    () => filterActivityLogs(dataset.activities, dataset, filters),
    [dataset, filters]
  );

  const pagedLogs = useMemo(
    () => paginateRows(filteredLogs, page, pageSize),
    [filteredLogs, page, pageSize]
  );

  const kpis = useMemo(
    () => getActivityKpis(filteredLogs, dataset),
    [filteredLogs, dataset]
  );

  const hasFilters =
    filters.query !== '' ||
    filters.actorId !== 'All' ||
    filters.departmentId !== 'All' ||
    filters.category !== 'All' ||
    filters.severity !== 'All' ||
    (filters.source !== undefined && filters.source !== 'All') ||
    filters.action !== 'All' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    isCustomDateSelectionActive(filters.customDates);

  function handleReset() {
    setFilters(getDefaultActivityFilters());
    setExpandedId(null);
    setPage(1);
  }

  function updateFilters(updater: (prev: ActivityLogFilters) => ActivityLogFilters) {
    setFilters(updater);
    setPage(1);
  }

  const getCategoryLabel = (cat: ActivityCategory) => t(`activity.categories.${cat}`);
  const getSeverityLabel = (sev: AuditSeverity) => t(`audit.severities.${sev}`);

  const dateRangeLabel = formatDateRangeLabel(filters.dateFrom, filters.dateTo, language);
  const exportDateSuffix = formatDateRangeFilenameSuffix(
    filters.dateFrom,
    filters.dateTo,
    todayIso
  );

  function handleExportCsv() {
    const csv = buildAuditLogCsv(dataset, filteredLogs);
    downloadUtf8Csv(`dusad-audit-history-${exportDateSuffix}.csv`, csv);
  }

  function handleExportExcel() {
    if (filteredLogs.length === 0) {
      return;
    }
    const meta = [
      `${COMPANY_NAME} — ${APP_NAME} · ${t('audit.printTitle')}`,
      `${t('reports.printMeta', { date: todayIso })} · ${t('activity.eventsCount', { count: filteredLogs.length })}${
        dateRangeLabel ? ` · ${t('reports.printDateRange', { summary: dateRangeLabel })}` : ''
      }`,
    ];
    const summarySheet: XlsxSheetInput = {
      name: t('reports.sheetNames.summary'),
      metadataLines: meta,
      headers: [t('dailySummary.metricLabel'), t('dailySummary.countLabel'), t('activity.exportNoteCol')],
      rows: [
        [t('audit.kpi.auditEvents'), kpis.totalEvents, t('audit.kpi.auditEventsSub')],
        [t('audit.kpi.sensitiveEvents'), kpis.sensitiveEvents, t('audit.kpi.sensitiveEventsSub')],
        [t('audit.kpi.activeActors'), kpis.uniqueActors, t('audit.kpi.activeActorsSub')],
        [t('activity.kpi.approvalActions'), kpis.approvalEvents, t('activity.kpi.approvalActionsSub')],
        [t('audit.kpi.deptsCovered'), kpis.departmentsCovered, t('audit.kpi.deptsCoveredSub')],
      ],
    };
    const matrix = buildAuditLogMatrix(dataset, filteredLogs);
    const auditSheet: XlsxSheetInput = {
      name: t('audit.sheetName'),
      metadataLines: meta,
      headers: [
        t('audit.detail.eventId'),
        t('audit.cols.timestamp'),
        t('audit.cols.category'),
        t('audit.cols.severity'),
        t('audit.cols.action'),
        t('audit.cols.actor'),
        t('activity.exportRoleCol'),
        t('audit.cols.department'),
        t('audit.cols.taskId'),
        t('audit.cols.detail'),
        t('audit.cols.employeeId'),
        t('audit.cols.affectedRecord'),
        t('audit.cols.source'),
        t('audit.cols.previousValue'),
        t('audit.cols.updatedValue'),
      ],
      rows: matrix.rows,
    };
    downloadXlsxWorkbook(`dusad-audit-history-${exportDateSuffix}.xlsx`, [summarySheet, auditSheet]);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive letterhead */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-semibold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-medium text-sage-800">{t('audit.printTitle')}</p>
        <p className="mt-0.5 text-xs text-sage-700">
          {t('audit.printMeta', { date: todayIso })}
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="no-print text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('activity.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('audit.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('audit.subtitle')}</p>
        </div>
        <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            {t('audit.printBtn')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredLogs.length === 0}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            {t('reports.exportCsvBtn')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={filteredLogs.length === 0}
            icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportExcel}
          >
            {t('reports.exportExcelBtn')}
          </Button>
        </div>
      </div>

      {/* Honest Security Limitation Notice */}
      <div className="no-print flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">{t('audit.noticeStrong')}</span>{' '}
          {t('audit.noticeBody')}
        </p>
      </div>

      <ActivitySubNav
        activeRouteId="activity-audit"
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-[11px] font-medium text-sage-700">{t('audit.kpi.auditEvents')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.totalEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('audit.kpi.auditEventsSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 h-[3px] ${
              kpis.sensitiveEvents > 0 ? 'bg-status-danger' : 'bg-sage-500'
            }`}
          />
          <p className="text-[11px] font-medium text-sage-700">{t('audit.kpi.sensitiveEvents')}</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              kpis.sensitiveEvents > 0 ? 'text-status-danger' : 'text-sage-900'
            }`}
          >
            {kpis.sensitiveEvents}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('audit.kpi.sensitiveEventsSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">{t('audit.kpi.activeActors')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.uniqueActors}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('audit.kpi.activeActorsSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">{t('audit.kpi.deptsCovered')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {kpis.departmentsCovered}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('audit.kpi.deptsCoveredSub')}</p>
        </Surface>
      </div>

      {/* Filters */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <label htmlFor="audit-search" className="sr-only">
                {t('audit.searchLabel')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="audit-search"
                type="search"
                value={filters.query}
                onChange={(e) => updateFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder={t('audit.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ColumnToggleMenu
                columns={columnOptions}
                hiddenColumnIds={hiddenCols}
                onToggleColumn={handleToggleCol}
                onReset={handleResetCols}
                testId="audit-column-toggle"
              />
              <button
                type="button"
                onClick={handleReset}
                disabled={!hasFilters}
                className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-300/60 hover:text-sage-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('reports.resetBtn')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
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

            <select
              aria-label={t('audit.filterSeverityAria')}
              value={filters.severity}
              onChange={(e) =>
                updateFilters((p) => ({
                  ...p,
                  severity: e.target.value as 'All' | AuditSeverity,
                }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('audit.allSeverities')}</option>
              {AUDIT_SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {getSeverityLabel(sev)}
                </option>
              ))}
            </select>

            <select
              aria-label={t('audit.filterActionAria')}
              value={filters.action}
              onChange={(e) => updateFilters((p) => ({ ...p, action: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('audit.allActions')}</option>
              {uniqueActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            <select
              aria-label={t('activity.filterDeptAria')}
              value={filters.departmentId}
              onChange={(e) => updateFilters((p) => ({ ...p, departmentId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('reports.allDepartments')}</option>
              {dataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label={t('audit.filterActorAria')}
              value={filters.actorId}
              onChange={(e) => updateFilters((p) => ({ ...p, actorId: e.target.value }))}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('audit.allActors')}</option>
              {dataset.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>

            <select
              aria-label={t('audit.filterSourceAria')}
              value={filters.source ?? 'All'}
              onChange={(e) =>
                updateFilters((p) => ({
                  ...p,
                  source: e.target.value as 'All' | ActivitySource,
                }))
              }
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('audit.allSources')}</option>
              {ACTIVITY_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {t(`audit.sources.${src}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-sage-300/80 pt-3">
            <DateRangePicker
              idPrefix="audit-history-date-range"
              from={filters.dateFrom}
              to={filters.dateTo}
              todayIso={todayIso}
              onChange={({ from, to }) =>
                updateFilters((p) => ({ ...p, dateFrom: from, dateTo: to }))
              }
            />
            <CustomDateFilter
              idPrefix="audit-history-custom-dates"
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

      {/* Audit Table */}
      <Surface className="overflow-hidden">
        {filteredLogs.length === 0 ? (
          <EmptyState
            title={t('audit.emptyTitle')}
            description={t('audit.emptyDesc')}
            actionLabel={t('reports.empty.resetAction')}
            onAction={handleReset}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="whitespace-nowrap px-4 py-3">{t('audit.cols.timestamp')}</th>
                    {isColVisible('category') && (
                      <th className="whitespace-nowrap px-3 py-3">{t('audit.cols.categoryLevel')}</th>
                    )}
                    <th className="px-3 py-3">{t('audit.cols.action')}</th>
                    {isColVisible('actor') && (
                      <th className="px-3 py-3">{t('audit.cols.actor')}</th>
                    )}
                    {isColVisible('department') && (
                      <th className="px-3 py-3">{t('audit.cols.department')}</th>
                    )}
                    {isColVisible('outcome') && (
                      <th className="whitespace-nowrap px-3 py-3">{t('audit.cols.outcome')}</th>
                    )}
                    {isColVisible('detail') && (
                      <th className="px-4 py-3">{t('audit.cols.detail')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {pagedLogs.items.map((entry) => {
                    const category = classifyActivityCategory(entry.action);
                    const severity = classifyAuditSeverity(entry.action);
                    const outcome = classifyActivityOutcome(entry);
                    const actor = empById.get(entry.actorId);
                    const effectiveDeptId = entry.departmentId ?? actor?.departmentId ?? '';
                    const deptLabel = deptById.get(effectiveDeptId) ?? '—';
                    const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;
                    const isExpanded = expandedId === entry.id;

                    return (
                      <Fragment key={entry.id}>
                        <tr
                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded ? 'bg-dusad-green-100/35' : 'hover:bg-sage-100/70'
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-sage-700">
                            <span className="inline-flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="no-print h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="no-print h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                              )}
                              {entry.timestamp}
                            </span>
                          </td>
                          {isColVisible('category') && (
                            <td className="whitespace-nowrap px-3 py-3 text-xs">
                              <span className="block font-medium text-sage-900">
                                {getCategoryLabel(category)}
                              </span>
                              <span className={`block text-[11px] ${SEVERITY_TEXT_CLASS[severity]}`}>
                                {getSeverityLabel(severity)}
                              </span>
                            </td>
                          )}
                          <td className="px-3 py-3 text-xs font-semibold text-sage-900">
                            {entry.action}
                          </td>
                          {isColVisible('actor') && (
                            <td className="px-3 py-3 text-xs">
                              <span className="block font-medium text-sage-900">
                                {entry.actorName}
                              </span>
                              <span className="block text-[11px] text-sage-700">
                                <span className="font-mono">
                                  {entry.actorEmployeeCode ?? actor?.employeeCode ?? entry.actorId}
                                </span>
                                {' · '}
                                {actor
                                  ? getRoleLabel(language, actor.role, ROLE_DISPLAY_LABELS[actor.role])
                                  : t('activity.unknownUser')}
                              </span>
                            </td>
                          )}
                          {isColVisible('department') && (
                            <td className="px-3 py-3 text-xs text-sage-800">{deptLabel}</td>
                          )}
                          {isColVisible('outcome') && (
                            <td className="whitespace-nowrap px-3 py-3 text-xs font-semibold">
                              <span
                                className={
                                  outcome === 'Failed'
                                    ? 'text-status-danger'
                                    : 'text-status-success'
                                }
                              >
                                {t(`audit.outcomes.${outcome}`)}
                              </span>
                            </td>
                          )}
                          {isColVisible('detail') && (
                            <td className="px-4 py-3 text-xs text-sage-800">
                              {entry.taskId &&
                                (linkedTask ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenTask(linkedTask);
                                    }}
                                    className="mr-1.5 font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                                  >
                                    {entry.taskId}
                                  </button>
                                ) : (
                                  <span className="mr-1.5 font-mono font-semibold text-sage-700">
                                    {entry.taskId}
                                  </span>
                                ))}
                              <span className="leading-snug">{redactSensitiveAuditText(entry.detail)}</span>
                            </td>
                          )}
                        </tr>
                        {isExpanded && (
                          <tr className="no-print bg-sage-100/75">
                            <td colSpan={visibleColCount} className="px-6 py-3">
                              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.eventId')}
                                  </dt>
                                  <dd className="font-mono text-sage-900">{entry.id}</dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.cols.timestamp')}
                                  </dt>
                                  <dd className="font-mono tabular-nums text-sage-900">
                                    {entry.timestamp}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.cols.categoryLevel')}
                                  </dt>
                                  <dd className="text-sage-900">
                                    {getCategoryLabel(category)} · {getSeverityLabel(severity)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.cols.outcome')}
                                  </dt>
                                  <dd
                                    className={`font-semibold ${
                                      outcome === 'Failed'
                                        ? 'text-status-danger'
                                        : 'text-status-success'
                                    }`}
                                  >
                                    {t(`audit.outcomes.${outcome}`)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.employeeId')}
                                  </dt>
                                  <dd className="font-mono text-sage-900">
                                    {entry.actorEmployeeCode ?? actor?.employeeCode ?? entry.actorId}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.affectedRecord')}
                                  </dt>
                                  <dd className="font-mono text-sage-900">
                                    {entry.affectedRecordId ?? entry.taskId ?? '—'}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.source')}
                                  </dt>
                                  <dd className="text-sage-900">
                                    {t(`audit.sources.${entry.source ?? 'website'}`)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.storageOrigin')}
                                  </dt>
                                  <dd className="text-sage-800">{t('audit.detail.storageValue')}</dd>
                                </div>
                                {(entry.previousValue || entry.updatedValue) && (
                                  <>
                                    <div className="col-span-2">
                                      <dt className="text-[11px] font-medium text-sage-700">
                                        {t('audit.detail.previousValue')}
                                      </dt>
                                      <dd className="mt-0.5 break-words rounded bg-white/80 px-2 py-1 font-mono text-[11px] text-sage-800">
                                        {entry.previousValue
                                          ? redactSensitiveAuditText(entry.previousValue)
                                          : '—'}
                                      </dd>
                                    </div>
                                    <div className="col-span-2">
                                      <dt className="text-[11px] font-medium text-sage-700">
                                        {t('audit.detail.updatedValue')}
                                      </dt>
                                      <dd className="mt-0.5 break-words rounded bg-white/80 px-2 py-1 font-mono text-[11px] text-sage-900">
                                        {entry.updatedValue
                                          ? redactSensitiveAuditText(entry.updatedValue)
                                          : '—'}
                                      </dd>
                                    </div>
                                  </>
                                )}
                                <div className="col-span-2 sm:col-span-4">
                                  <dt className="text-[11px] font-medium text-sage-700">
                                    {t('audit.detail.recordedDetail')}
                                  </dt>
                                  <dd className="mt-0.5 text-sage-800">
                                    {redactSensitiveAuditText(entry.detail)}
                                  </dd>
                                  <p className="mt-1 text-[11px] text-sage-600">
                                    {t('audit.detail.immutableNote')}
                                  </p>
                                </div>
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-sage-500/45 md:hidden">
              {pagedLogs.items.map((entry) => {
                const category = classifyActivityCategory(entry.action);
                const severity = classifyAuditSeverity(entry.action);
                const outcome = classifyActivityOutcome(entry);
                const actor = empById.get(entry.actorId);
                const effectiveDeptId = entry.departmentId ?? actor?.departmentId ?? '';
                const deptLabel = deptById.get(effectiveDeptId) ?? '—';
                const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;

                return (
                  <li key={entry.id} className="flex flex-col gap-1 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-sage-900">
                        {entry.action}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-[11px]">
                        <span
                          className={`font-semibold ${
                            outcome === 'Failed' ? 'text-status-danger' : 'text-status-success'
                          }`}
                        >
                          {t(`audit.outcomes.${outcome}`)}
                        </span>
                        <span className={SEVERITY_TEXT_CLASS[severity]}>
                          {getSeverityLabel(severity)}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-sage-700">
                      <span>{getCategoryLabel(category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{entry.timestamp}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{entry.id}</span>
                    </div>
                    <p className="text-xs leading-snug text-sage-800">
                      {entry.taskId &&
                        (linkedTask ? (
                          <button
                            type="button"
                            onClick={() => onOpenTask(linkedTask)}
                            className="mr-1.5 font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                          >
                            {entry.taskId}
                          </button>
                        ) : (
                          <span className="mr-1.5 font-mono font-semibold text-sage-700">
                            {entry.taskId}
                          </span>
                        ))}
                      {redactSensitiveAuditText(entry.detail)}
                    </p>
                    <p className="text-[11px] text-sage-700">
                      {entry.actorName} (
                      <span className="font-mono">
                        {entry.actorEmployeeCode ?? actor?.employeeCode ?? entry.actorId}
                      </span>
                      {' · '}
                      {deptLabel}) · {t(`audit.sources.${entry.source ?? 'website'}`)}
                    </p>
                  </li>
                );
              })}
            </ul>

            <TablePaginationBar
              meta={pagedLogs.meta}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              testIdPrefix="audit-pagination"
            />
          </>
        )}
      </Surface>
    </div>
  );
}
