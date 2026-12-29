import { useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Download, FileSpreadsheet, FileText, Info, Printer, Search } from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import type { CustomDateSelection, DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import {
  buildPerformanceCsv,
  computeCompanyPerformanceBreakdown,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
  computeEntityPerformance,
  computeWeightedPerformanceScore,
  filterTasksByPerformanceWindow,
  getTasksAssignedToEmployee,
  type PerformanceDateWindow,
  type PerformanceRouteId,
} from '../../utils/performance';
import { getDefaultPerformanceScoring, type PerformanceScoringConfig } from '../../utils/admin';
import { isTaskOverdue } from '../../utils/dashboard';
import { downloadUtf8Csv } from '../../utils/reports';
import { downloadXlsxWorkbook, type XlsxSheetInput } from '../../utils/xlsxExport';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { DailySummaryPanel } from '../reports/DailySummaryPanel';
import {
  CategoryCompletionChart,
  CompletionRateBarChart,
  DepartmentComparisonChart,
  EmployeeWorkloadChart,
} from '../charts/AnalyticsCharts';
import { HorizontalBarList } from './PerformanceBars';
import { PerformanceSubNav } from './PerformanceSubNav';

interface PerformanceViewProps {
  routeId: PerformanceRouteId;
  dataset: DemoDataset;
  currentRole: UserRole;
  actorId: string;
  actorName: string;
  todayIso: string;
  scoringConfig?: PerformanceScoringConfig;
  onNavigate: (routeId: PerformanceRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
}

const triggerCsvDownload = downloadUtf8Csv;

export function PerformanceView({
  routeId,
  dataset,
  currentRole,
  actorId,
  actorName,
  todayIso,
  scoringConfig,
  onNavigate,
  onViewTask,
}: PerformanceViewProps) {
  const activeScoring = scoringConfig ?? getDefaultPerformanceScoring();
  const { language, t } = useLanguage();
  const [dateWindow, setDateWindow] = useState<PerformanceDateWindow>('all');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );
  const [departmentId, setDepartmentId] = useState('all');
  const [query, setQuery] = useState('');
  const [empSort, setEmpSort] = useState<
    'completion_desc' | 'overdue_desc' | 'on_time_desc' | 'assigned_desc'
  >('completion_desc');
  const [deptSort, setDeptSort] = useState<'completion_desc' | 'overdue_desc' | 'open_desc'>(
    'completion_desc'
  );
  const [viewMode, setViewMode] = useState<'metrics' | 'daily'>('metrics');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const activePeriodLabel =
    dateWindow === 'custom'
      ? formatCustomDateSummary(customDates, language, 2) || t('perf.windows.custom')
      : t(`perf.windows.${dateWindow}`);

  const myTasks = useMemo(() => {
    const windowed = filterTasksByPerformanceWindow(
      dataset.tasks,
      dateWindow,
      todayIso,
      customDates
    );
    return getTasksAssignedToEmployee(windowed, actorId);
  }, [dataset.tasks, dateWindow, todayIso, customDates, actorId]);

  const myMetrics = useMemo(
    () => computeEntityPerformance(myTasks, todayIso),
    [myTasks, todayIso]
  );

  const deptIds = useMemo(
    () => new Set(dataset.departments.map((d) => d.id)),
    [dataset.departments]
  );
  const effectiveDepartmentId =
    departmentId !== 'all' && deptIds.has(departmentId) ? departmentId : 'all';

  const employeeRows = useMemo(
    () =>
      computeEmployeePerformanceRows(dataset, todayIso, {
        dateWindow,
        customDates,
        departmentId: effectiveDepartmentId,
        query,
        sortBy: empSort,
      }),
    [dataset, todayIso, dateWindow, customDates, effectiveDepartmentId, query, empSort]
  );

  const departmentRows = useMemo(
    () =>
      computeDepartmentPerformanceRows(dataset, todayIso, {
        dateWindow,
        customDates,
        sortBy: deptSort,
      }),
    [dataset, todayIso, dateWindow, customDates, deptSort]
  );

  const company = useMemo(
    () => computeCompanyPerformanceBreakdown(dataset, todayIso, dateWindow, customDates),
    [dataset, todayIso, dateWindow, customDates]
  );

  function buildExportSheet(): XlsxSheetInput {
    const metadataLines = [
      `${COMPANY_NAME} — ${APP_NAME} · ${t(`perf.titles.${routeId}`)}`,
      t('perf.printMeta', { date: todayIso, period: activePeriodLabel }),
    ];

    if (routeId === 'perf-my') {
      return {
        name: 'My Performance',
        metadataLines,
        headers: [
          'Employee',
          'Period',
          'Total',
          'Open',
          'Completed',
          'Verified',
          'Not Checked',
          'Early',
          'On-Time',
          'Late',
          'Overdue',
          'Returned',
          'Closed But Incomplete',
          'Completion %',
          'Early %',
          'On-Time %',
        ],
        rows: [
          [
            actorName,
            activePeriodLabel,
            myMetrics.total,
            myMetrics.open,
            myMetrics.completed,
            myMetrics.verifiedApproved,
            myMetrics.notChecked,
            myMetrics.earlyCompleted,
            myMetrics.onTimeCompleted,
            myMetrics.lateCompleted,
            myMetrics.overdue,
            myMetrics.returned,
            myMetrics.rejectedIncomplete,
            myMetrics.completionRate,
            myMetrics.earlyRate,
            myMetrics.onTimeRate,
          ],
        ],
      };
    }

    if (routeId === 'perf-employee') {
      return {
        name: 'Employee Performance',
        metadataLines,
        headers: [
          'Code',
          'Employee',
          'Department',
          'Sub-Department',
          'Total',
          'Open',
          'Overdue',
          'Returned',
          'Early',
          'Not Checked',
          'Closed But Incomplete',
          'Completed',
          'Verified',
          'Completion %',
          'On-Time %',
        ],
        rows: employeeRows.map((r) => [
          r.employeeCode,
          r.name,
          r.departmentName,
          r.subDepartment ?? '',
          r.metrics.total,
          r.metrics.open,
          r.metrics.overdue,
          r.metrics.returned,
          r.metrics.earlyCompleted,
          r.metrics.notChecked,
          r.metrics.rejectedIncomplete,
          r.metrics.completed,
          r.metrics.verifiedApproved,
          r.metrics.completionRate,
          r.metrics.onTimeRate,
        ]),
      };
    }

    const rows = routeId === 'perf-department' ? departmentRows : company.departments;
    return {
      name: routeId === 'perf-department' ? 'Department Performance' : 'Company Performance',
      metadataLines,
      headers: [
        'Department',
        'Head',
        'Active Staff',
        'Total Tasks',
        'Open',
        'Under Review',
        'Overdue',
        'Early',
        'Not Checked',
        'Closed But Incomplete',
        'Completed',
        'Verified',
        'Completion %',
        'On-Time %',
      ],
      rows: rows.map((r) => [
        r.departmentName,
        r.headName,
        r.activeStaff,
        r.metrics.total,
        r.metrics.open,
        r.metrics.underReview,
        r.metrics.overdue,
        r.metrics.earlyCompleted,
        r.metrics.notChecked,
        r.metrics.rejectedIncomplete,
        r.metrics.completed,
        r.metrics.verifiedApproved,
        r.metrics.completionRate,
        r.metrics.onTimeRate,
      ]),
    };
  }

  function handleExportCsv() {
    const sheet = buildExportSheet();
    const csv = buildPerformanceCsv(
      sheet.headers,
      sheet.rows.map((row) => row.map((v) => (v === null || v === undefined ? '' : String(v))))
    );
    const suffix = routeId.replace('perf-', '');
    triggerCsvDownload(`dusad-${suffix}-performance-${todayIso}.csv`, csv);
  }

  function handleExportExcel() {
    const sheet = buildExportSheet();
    const sheets: XlsxSheetInput[] = [sheet];
    if (routeId === 'perf-company') {
      sheets.push({
        name: 'Workflow Status',
        metadataLines: sheet.metadataLines,
        headers: ['Status', 'Count', 'Share %'],
        rows: company.statusDistribution.map((s) => [s.label, s.count, s.sharePercent]),
      });
    }
    const suffix = routeId.replace('perf-', '');
    downloadXlsxWorkbook(`dusad-${suffix}-performance-${todayIso}.xlsx`, sheets);
  }

  async function handleExportPdf() {
    if (exportingPdf) return;
    setPdfError(null);
    setExportingPdf(true);
    try {
      const { downloadExecutiveReportPdf } = await import('../../utils/reportsPdfExport');
      const sheet = buildExportSheet();
      const suffix = routeId.replace('perf-', '');
      const filterParts: string[] = [`Period: ${activePeriodLabel}`];
      if (effectiveDepartmentId !== 'all') {
        const deptName = dataset.departments.find((d) => d.id === effectiveDepartmentId)?.name ?? effectiveDepartmentId;
        filterParts.push(`Department: ${deptName}`);
      }
      if (query.trim()) {
        filterParts.push(`Search: "${query.trim()}"`);
      }

      let kpis: Array<{ label: string; value: string; sub?: string; tone?: 'default' | 'green' | 'warning' | 'danger' }> = [];
      let badgeText = '';
      let rightAlignCols: number[] = [];

      if (routeId === 'perf-my') {
        badgeText = actorName;
        rightAlignCols = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
        kpis = [
          { label: 'Total Tasks', value: String(myMetrics.total), sub: `${myMetrics.open} open` },
          { label: 'Completed', value: String(myMetrics.completed), sub: `${myMetrics.verifiedApproved} verified`, tone: 'green' },
          { label: 'Completion Rate', value: `${myMetrics.completionRate}%`, sub: `${myMetrics.onTimeRate}% on-time`, tone: 'green' },
          { label: 'Overdue', value: String(myMetrics.overdue), sub: `${myMetrics.returned} returned`, tone: myMetrics.overdue > 0 ? 'danger' : 'default' },
          { label: 'Early / Not Checked', value: `${myMetrics.earlyCompleted} / ${myMetrics.notChecked}`, tone: 'warning' },
          { label: 'Closed Incomplete', value: String(myMetrics.rejectedIncomplete), tone: myMetrics.rejectedIncomplete > 0 ? 'warning' : 'default' },
        ];
      } else if (routeId === 'perf-employee') {
        badgeText = `${employeeRows.length} EMPLOYEES`;
        rightAlignCols = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
        const totalAssigned = employeeRows.reduce((s, r) => s + r.metrics.total, 0);
        const totalCompleted = employeeRows.reduce((s, r) => s + r.metrics.completed, 0);
        const totalOverdue = employeeRows.reduce((s, r) => s + r.metrics.overdue, 0);
        const avgRate = employeeRows.length > 0
          ? Math.round(employeeRows.reduce((s, r) => s + r.metrics.completionRate, 0) / employeeRows.length)
          : 0;
        kpis = [
          { label: 'Employees Shown', value: String(employeeRows.length) },
          { label: 'Total Tasks', value: String(totalAssigned) },
          { label: 'Completed', value: String(totalCompleted), tone: 'green' },
          { label: 'Avg Completion', value: `${avgRate}%`, tone: 'green' },
          { label: 'Overdue', value: String(totalOverdue), tone: totalOverdue > 0 ? 'danger' : 'default' },
        ];
      } else {
        const deptList = routeId === 'perf-department' ? departmentRows : company.departments;
        badgeText = `${deptList.length} DEPTS`;
        rightAlignCols = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
        const totalTasks = deptList.reduce((s, r) => s + r.metrics.total, 0);
        const totalCompleted = deptList.reduce((s, r) => s + r.metrics.completed, 0);
        const totalOverdue = deptList.reduce((s, r) => s + r.metrics.overdue, 0);
        const totalVerified = deptList.reduce((s, r) => s + r.metrics.verifiedApproved, 0);
        const completionPct = totalTasks > 0 ? Math.round((totalCompleted / totalTasks) * 100) : 0;
        kpis = [
          { label: 'Departments', value: String(deptList.length) },
          { label: 'Total Tasks', value: String(totalTasks) },
          { label: 'Completed', value: String(totalCompleted), sub: `${totalVerified} verified`, tone: 'green' },
          { label: 'Completion Rate', value: `${completionPct}%`, tone: 'green' },
          { label: 'Overdue', value: String(totalOverdue), tone: totalOverdue > 0 ? 'danger' : 'default' },
        ];
      }

      const sections: Array<{
        title: string;
        headers: string[];
        rows: Array<Array<string | number>>;
        rightAlignCols: number[];
      }> = [
        {
          title: sheet.name,
          headers: sheet.headers,
          rows: sheet.rows.map((row) =>
            row.map((v) =>
              v === null || v === undefined
                ? ''
                : typeof v === 'boolean'
                  ? v
                    ? 'Yes'
                    : 'No'
                  : v
            )
          ),
          rightAlignCols,
        },
      ];

      if (routeId === 'perf-company' && company.statusDistribution.length > 0) {
        sections.push({
          title: 'Workflow Status Distribution',
          headers: ['Status', 'Count', 'Share %'],
          rows: company.statusDistribution.map((s) => [s.label, s.count, `${s.sharePercent}%`]),
          rightAlignCols: [1, 2],
        });
      }

      downloadExecutiveReportPdf({
        reportKey: `${suffix}-performance`,
        title: t(`perf.titles.${routeId}`),
        subtitle: t(`perf.subtitles.${routeId}`),
        todayIso,
        filterSummary: filterParts.join(' | '),
        badgeText,
        kpis,
        sections,
        filenameSuffix: filterParts.length > 1 || dateWindow !== 'all' ? 'filtered' : undefined,
      });
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Failed to generate PDF document.');
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive header */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-bold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-semibold text-sage-800">{t(`perf.titles.${routeId}`)}</p>
        <p className="mt-0.5 text-xs text-sage-700">
          {t('perf.printMeta', { date: todayIso, period: activePeriodLabel })}
        </p>
      </div>

      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('perf.eyebrow', { period: activePeriodLabel })}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t(`perf.titles.${routeId}`)}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t(`perf.subtitles.${routeId}`)}</p>
        </div>

        <div className="no-print flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <select
            aria-label={t('perf.windowAria')}
            value={dateWindow}
            onChange={(e) => setDateWindow(e.target.value as PerformanceDateWindow)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:w-auto"
          >
            <option value="all">{t('perf.windows.all')}</option>
            <option value="this_month">{t('perf.windows.this_month')}</option>
            <option value="last_30_days">{t('perf.windows.last_30_days')}</option>
            <option value="custom">{t('perf.windows.custom')}</option>
          </select>
          <CustomDateFilter
            idPrefix="perf-custom-dates"
            value={customDates}
            onApply={(next) => {
              setCustomDates(next);
              setDateWindow(isCustomDateSelectionActive(next) ? 'custom' : 'all');
            }}
            onReset={() => {
              setCustomDates(createEmptyCustomDateSelection());
              if (dateWindow === 'custom') {
                setDateWindow('all');
              }
            }}
            className="min-h-10"
          />
          {viewMode === 'metrics' && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleExportCsv}
              >
                {t('perf.exportCsv')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleExportExcel}
              >
                {t('perf.exportExcel')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={exportingPdf}
                disabled={exportingPdf}
                data-testid="perf-export-pdf-btn"
                icon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleExportPdf}
              >
                {exportingPdf ? t('tasks.list.exportPdfGenerating') : t('reports.exportPdfBtn')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => window.print()}
              >
                {t('perf.print')}
              </Button>
            </div>
          )}
        </div>
      </div>

      {pdfError && (
        <div
          role="alert"
          className="no-print flex items-center justify-between gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-4 py-2.5 text-xs text-status-danger"
        >
          <span>{pdfError}</span>
          <button
            type="button"
            onClick={() => setPdfError(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Honest Provisional Notice + Active Weighted Score Formula */}
      <div
        role="note"
        className="flex flex-col gap-1.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-4 py-3 text-xs leading-relaxed text-[#7A3B08]"
      >
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-[#7A3B08]">{t('perf.noticeStrong')}</strong>{' '}
            {t('perf.noticeBody')}
          </span>
        </div>
        {activeScoring.enabled && (
          <p className="pl-6 font-medium text-[#7A3B08]" data-testid="perf-active-formula">
            Active score weights: Completion {activeScoring.completionWeight}% · On-Time{' '}
            {activeScoring.onTimeWeight}% · Verified {activeScoring.verificationWeight}% · Early{' '}
            {activeScoring.earlyWeight}% · Penalties −{activeScoring.overduePenalty}/overdue, −
            {activeScoring.reworkPenalty}/returned (editable in Admin → System Settings).
          </p>
        )}
      </div>

      {/* Role-aware sub-navigation + Mode toggle */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PerformanceSubNav
          activeRouteId={routeId}
          currentRole={currentRole}
          onNavigate={(next) => {
            setViewMode('metrics');
            onNavigate(next);
          }}
        />
        <div
          role="group"
          aria-label={t('perf.modeAria')}
          className="inline-flex shrink-0 overflow-hidden rounded-lg border border-sage-500/80 bg-sage-300/70 p-0.5"
        >
          <button
            type="button"
            onClick={() => setViewMode('metrics')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              viewMode === 'metrics'
                ? 'bg-white text-dusad-green-700 shadow-xs'
                : 'text-sage-800 hover:text-sage-900'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('perf.modeMetrics')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              viewMode === 'daily'
                ? 'bg-white text-dusad-green-700 shadow-xs'
                : 'text-sage-800 hover:text-sage-900'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            {t('perf.modeDaily')}
          </button>
        </div>
      </div>

      {viewMode === 'daily' ? (
        <DailySummaryPanel
          dataset={dataset}
          tasksScope={
            routeId === 'perf-my'
              ? getTasksAssignedToEmployee(dataset.tasks, actorId)
              : dataset.tasks
          }
          todayIso={todayIso}
          customDates={dateWindow === 'custom' ? customDates : undefined}
          departmentId={effectiveDepartmentId === 'all' ? 'All' : effectiveDepartmentId}
          onOpenTask={onViewTask}
        />
      ) : (
        <>
          {/* MY PERFORMANCE */}
          {routeId === 'perf-my' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.completionRate')}</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                      {myMetrics.completionRate}%
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.ofTasks', { done: myMetrics.completed, total: myMetrics.total })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.earlyRate')}</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                      {myMetrics.earlyCompleted}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.earlySub', {
                        count: myMetrics.earlyCompleted,
                        rate: myMetrics.earlyRate,
                      })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.onTimeRate')}</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
                      {myMetrics.completed > 0 ? `${myMetrics.onTimeRate}%` : '—'}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.onTimeSub', {
                        onTime: myMetrics.onTimeCompleted,
                        late: myMetrics.lateCompleted,
                      })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.verifiedApproved')}
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
                      {myMetrics.verifiedApproved}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.notCheckedSub', { count: myMetrics.notChecked })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.overdueReturned')}
                    </p>
                    <p
                      className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                        myMetrics.overdue > 0 || myMetrics.returned > 0
                          ? 'text-status-danger'
                          : 'text-sage-900'
                      }`}
                    >
                      {myMetrics.overdue} / {myMetrics.returned}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.openSub', { count: myMetrics.open })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.closedIncompleteLabel')}
                    </p>
                    <p
                      className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                        myMetrics.rejectedIncomplete > 0 ? 'text-status-danger' : 'text-sage-900'
                      }`}
                    >
                      {myMetrics.rejectedIncomplete}
                    </p>
                    <p className="mt-0.5 text-[11px] text-sage-700">
                      {t('perf.kpi.closedIncompleteSub')}
                    </p>
                  </div>
                </Surface>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <CategoryCompletionChart
                  title={t('perf.my.categoryTitle')}
                  subtitle={t('perf.my.categorySub')}
                  data={(['Daily', 'Weekly', 'Monthly', 'Other'] as const).map((cat) => {
                    const subset = myTasks.filter((tk) => tk.category === cat);
                    const done = subset.filter((tk) => tk.status === 'Completed').length;
                    const pct = subset.length > 0 ? Math.round((done / subset.length) * 100) : 0;
                    return {
                      category: t(`taskMeta.category.${cat}`),
                      completed: done,
                      remaining: Math.max(0, subset.length - done),
                      completionRate: pct,
                    };
                  })}
                />

                <Surface className="p-5">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.my.recentTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.my.recentSub')}</p>
                  {myTasks.length === 0 ? (
                    <div className="mt-3">
                      <EmptyState
                        title={t('perf.my.emptyTitle')}
                        description={t('perf.my.emptyDesc')}
                      />
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-sage-500/45">
                      {myTasks.slice(0, 6).map((task) => {
                        const isOverdue = isTaskOverdue(task, todayIso);
                        return (
                          <li key={task.id} className="flex items-start justify-between gap-3 py-2.5">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onViewTask(task)}
                                className="block max-w-full truncate text-left text-sm font-medium text-sage-900 hover:text-brand-green hover:underline"
                              >
                                {task.title}
                              </button>
                              <p className="mt-0.5 text-[11px] text-sage-700">
                                <span className="font-mono">{task.id}</span> · {task.category} ·{' '}
                                {task.status}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-xs tabular-nums ${
                                isOverdue ? 'font-medium text-status-danger' : 'text-sage-700'
                              }`}
                            >
                              {task.dueDate}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Surface>
              </div>
            </>
          )}

          {/* EMPLOYEE PERFORMANCE */}
          {routeId === 'perf-employee' && (
            <>
              <Surface className="no-print p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="relative">
                    <label htmlFor="perf-emp-search" className="sr-only">
                      {t('perf.emp.searchLabel')}
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                      aria-hidden="true"
                    />
                    <input
                      id="perf-emp-search"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t('perf.emp.searchPlaceholder')}
                      className="min-h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
                    />
                  </div>

                  <select
                    aria-label={t('perf.emp.deptFilterAria')}
                    value={effectiveDepartmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
                  >
                    <option value="all">{t('perf.emp.allDepts')}</option>
                    {dataset.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={t('perf.emp.sortAria')}
                    value={empSort}
                    onChange={(e) =>
                      setEmpSort(
                        e.target.value as
                          | 'completion_desc'
                          | 'overdue_desc'
                          | 'on_time_desc'
                          | 'assigned_desc'
                      )
                    }
                    className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
                  >
                    <option value="completion_desc">{t('perf.emp.sortCompletion')}</option>
                    <option value="overdue_desc">{t('perf.emp.sortOverdue')}</option>
                    <option value="on_time_desc">{t('perf.emp.sortOnTime')}</option>
                    <option value="assigned_desc">{t('perf.emp.sortAssigned')}</option>
                  </select>
                </div>
              </Surface>

              {employeeRows.length > 0 && (
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                  <EmployeeWorkloadChart
                    title={t('charts.empWorkloadTitle')}
                    subtitle={t('charts.empWorkloadSub')}
                    maxItems={10}
                    data={employeeRows
                      .filter((r) => r.metrics.total > 0)
                      .map((r) => ({
                        name: r.name,
                        completed: r.metrics.completed,
                        inProgress: Math.max(
                          0,
                          r.metrics.open - r.metrics.underReview - r.metrics.overdue
                        ),
                        review: r.metrics.underReview,
                        overdue: r.metrics.overdue,
                      }))}
                  />
                  <CompletionRateBarChart
                    title={t('charts.completionRateTitle')}
                    subtitle={t('charts.completionVsOnTimeSub')}
                    showOnTime
                    data={employeeRows
                      .filter((r) => r.metrics.total > 0)
                      .slice(0, 10)
                      .map((r) => ({
                        name: r.name,
                        completionRate: r.metrics.completionRate,
                        onTimeRate: r.metrics.onTimeRate,
                        overdue: r.metrics.overdue,
                      }))}
                  />
                </div>
              )}

              <Surface className="overflow-hidden">
                {employeeRows.length === 0 ? (
                  <EmptyState
                    title={t('perf.emp.emptyTitle')}
                    description={t('perf.emp.emptyDesc')}
                    actionLabel={
                      query.trim() || effectiveDepartmentId !== 'all'
                        ? t('perf.emp.resetFilters')
                        : undefined
                    }
                    onAction={
                      query.trim() || effectiveDepartmentId !== 'all'
                        ? () => {
                            setQuery('');
                            setDepartmentId('all');
                          }
                        : undefined
                    }
                  />
                ) : (
                  <>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-sage-300 bg-sage-100/80 text-xs font-semibold text-sage-800">
                            <th className="py-3 pl-4 pr-3">{t('perf.emp.colEmployee')}</th>
                            <th className="px-3 py-3">{t('perf.emp.colDepartment')}</th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colAssigned')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colOpenRev')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colOverdue')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colEarly')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colNotChecked')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colClosedInc')}
                            </th>
                            <th className="whitespace-nowrap px-2.5 py-3 text-right">
                              {t('perf.emp.colDoneVer')}
                            </th>
                            <th className="whitespace-nowrap py-3 pl-2.5 pr-4 text-right">
                              {t('perf.emp.colCompletion')}
                            </th>
                            {activeScoring.enabled && (
                              <th className="whitespace-nowrap py-3 pl-2 pr-4 text-right">
                                Score
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sage-300/70">
                          {employeeRows.map((row) => (
                            <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/60">
                              <td className="py-3 pl-4 pr-3">
                                <p className="font-medium text-sage-900">{row.name}</p>
                                <p className="text-[11px] text-sage-700">
                                  <span className="font-mono">{row.employeeCode}</span> ·{' '}
                                  {row.designation}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-xs text-sage-800">
                                {row.departmentName}
                                {row.subDepartment ? ` / ${row.subDepartment}` : ''}
                              </td>
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                                {row.metrics.total}
                              </td>
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                                {row.metrics.open} / {row.metrics.underReview}
                              </td>
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.overdue > 0
                                    ? 'font-semibold text-status-danger'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.overdue}
                              </td>
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                                {row.metrics.earlyCompleted}
                              </td>
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.notChecked > 0
                                    ? 'font-semibold text-dusad-warm-700'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.notChecked}
                              </td>
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.rejectedIncomplete > 0
                                    ? 'font-semibold text-status-danger'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.rejectedIncomplete}
                              </td>
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                                {row.metrics.completed} / {row.metrics.verifiedApproved}
                              </td>
                              <td className="py-3 pl-2.5 pr-4 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                                {row.metrics.completionRate}%
                              </td>
                              {activeScoring.enabled && (() => {
                                const weighted = computeWeightedPerformanceScore(row.metrics, activeScoring);
                                return (
                                  <td className="whitespace-nowrap py-3 pl-2 pr-4 text-right font-mono text-xs font-semibold tabular-nums">
                                    {weighted ? (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                                          weighted.score >= 85
                                            ? 'bg-dusad-green-100 text-dusad-green-700'
                                            : weighted.score >= 70
                                              ? 'bg-brand-orange-soft text-[#9E470A]'
                                              : 'bg-status-danger/10 text-status-danger'
                                        }`}
                                      >
                                        {weighted.score}
                                        <span className="text-[10px] opacity-80">{weighted.grade}</span>
                                      </span>
                                    ) : (
                                      <span className="text-sage-600">—</span>
                                    )}
                                  </td>
                                );
                              })()}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <ul className="divide-y divide-sage-300/70 md:hidden">
                      {employeeRows.map((row) => (
                        <li key={row.employeeId} className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-sage-900">{row.name}</p>
                              <p className="text-xs text-sage-700">
                                {row.departmentName}
                                {row.subDepartment ? ` / ${row.subDepartment}` : ''}
                              </p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span className="font-mono text-sm font-semibold tabular-nums text-brand-green">
                                {row.metrics.completionRate}%
                              </span>
                              {activeScoring.enabled && (() => {
                                const weighted = computeWeightedPerformanceScore(row.metrics, activeScoring);
                                return weighted ? (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                                      weighted.score >= 85
                                        ? 'bg-dusad-green-100 text-dusad-green-700'
                                        : weighted.score >= 70
                                          ? 'bg-brand-orange-soft text-[#9E470A]'
                                          : 'bg-status-danger/10 text-status-danger'
                                    }`}
                                  >
                                    Score {weighted.score} ({weighted.grade})
                                  </span>
                                ) : null;
                              })()}
                            </div>
                          </div>
                          <p className="mt-2 font-mono text-xs tabular-nums text-sage-700">
                            {t('perf.emp.colAssigned')} {row.metrics.total} ·{' '}
                            {t('perf.emp.colOverdue')}{' '}
                            <span
                              className={
                                row.metrics.overdue > 0 ? 'font-semibold text-status-danger' : ''
                              }
                            >
                              {row.metrics.overdue}
                            </span>{' '}
                            · {t('perf.emp.colEarly')} {row.metrics.earlyCompleted} ·{' '}
                            {t('perf.emp.colNotChecked')} {row.metrics.notChecked} ·{' '}
                            {t('perf.emp.colClosedInc')} {row.metrics.rejectedIncomplete}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Surface>
            </>
          )}

          {/* DEPARTMENT PERFORMANCE */}
          {routeId === 'perf-department' && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <DepartmentComparisonChart
                  title={t('charts.deptComparisonTitle')}
                  subtitle={t('charts.deptComparisonSub')}
                  data={departmentRows.map((d) => ({
                    name: d.departmentName,
                    completed: d.metrics.completed,
                    open: d.metrics.open,
                    overdue: d.metrics.overdue,
                    completionRate: d.metrics.completionRate,
                  }))}
                />
                <CompletionRateBarChart
                  title={t('charts.deptCompletionTitle')}
                  subtitle={t('charts.completionVsOnTimeSub')}
                  showOnTime
                  data={departmentRows.map((d) => ({
                    name: d.departmentName,
                    completionRate: d.metrics.completionRate,
                    onTimeRate: d.metrics.onTimeRate,
                    overdue: d.metrics.overdue,
                  }))}
                />
              </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <Surface className="p-5 xl:col-span-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-sage-900">
                      {t('perf.dept.chartTitle')}
                    </h3>
                    <p className="mt-0.5 text-xs text-sage-700">{t('perf.dept.chartSub')}</p>
                  </div>
                  <select
                    aria-label={t('perf.dept.sortAria')}
                    value={deptSort}
                    onChange={(e) =>
                      setDeptSort(
                        e.target.value as 'completion_desc' | 'overdue_desc' | 'open_desc'
                      )
                    }
                    className="no-print min-h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20 sm:w-auto sm:shrink-0"
                  >
                    <option value="completion_desc">{t('perf.dept.sortCompletion')}</option>
                    <option value="overdue_desc">{t('perf.dept.sortOverdue')}</option>
                    <option value="open_desc">{t('perf.dept.sortOpen')}</option>
                  </select>
                </div>
                <div className="mt-4">
                  <HorizontalBarList
                    items={departmentRows.map((d) => ({
                      id: d.departmentId,
                      label: d.departmentName,
                      sublabel: `${d.metrics.completed}/${d.metrics.total} · ${d.metrics.earlyCompleted} early · ${d.metrics.notChecked} not checked · ${d.metrics.rejectedIncomplete} inc.`,
                      valueText: `${d.metrics.completionRate}%`,
                      percent: d.metrics.completionRate,
                      tone:
                        d.metrics.overdue > 0
                          ? 'gold'
                          : d.metrics.completionRate >= 50
                            ? 'green'
                            : 'info',
                    }))}
                  />
                </div>
              </Surface>

              <Surface className="overflow-hidden xl:col-span-7">
                <div className="border-b border-sage-500/60 px-5 py-4">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.dept.tableTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.dept.tableSub')}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-sage-500/70 bg-sage-100/90 text-xs font-semibold text-sage-800">
                        <th className="py-2.5 pl-5 pr-2">{t('perf.dept.colDepartment')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colStaff')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colOpen')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colEarly')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colNotChecked')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colClosedInc')}</th>
                        <th className="px-2 py-2.5 text-right">{t('perf.dept.colOverdue')}</th>
                        <th className="py-2.5 pl-2 pr-5 text-right">{t('perf.dept.colDoneVer')}</th>
                        {activeScoring.enabled && (
                          <th className="whitespace-nowrap py-2.5 pl-2 pr-5 text-right">Score</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-500/50">
                      {departmentRows.map((row) => (
                        <tr key={row.departmentId} className="transition-colors hover:bg-sage-100/70">
                          <td className="py-2.5 pl-5 pr-2">
                            <p className="text-xs font-medium text-sage-900">{row.departmentName}</p>
                            <p className="text-[11px] text-sage-700">{row.headName}</p>
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.activeStaff}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-sage-800">
                            {row.metrics.open}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                            {row.metrics.earlyCompleted}
                          </td>
                          <td
                            className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                              row.metrics.notChecked > 0
                                ? 'font-semibold text-dusad-warm-700'
                                : 'text-sage-700'
                            }`}
                          >
                            {row.metrics.notChecked}
                          </td>
                          <td
                            className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                              row.metrics.rejectedIncomplete > 0
                                ? 'font-semibold text-status-danger'
                                : 'text-sage-700'
                            }`}
                          >
                            {row.metrics.rejectedIncomplete}
                          </td>
                          <td
                            className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                              row.metrics.overdue > 0
                                ? 'font-semibold text-status-danger'
                                : 'text-sage-700'
                            }`}
                          >
                            {row.metrics.overdue}
                          </td>
                          <td className="py-2.5 pl-2 pr-5 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                            {row.metrics.completed} / {row.metrics.verifiedApproved}
                          </td>
                          {activeScoring.enabled && (() => {
                            const weighted = computeWeightedPerformanceScore(row.metrics, activeScoring);
                            return (
                              <td className="whitespace-nowrap py-2.5 pl-2 pr-5 text-right font-mono text-xs font-semibold tabular-nums">
                                {weighted ? (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                                      weighted.score >= 85
                                        ? 'bg-dusad-green-100 text-dusad-green-700'
                                        : weighted.score >= 70
                                          ? 'bg-brand-orange-soft text-[#9E470A]'
                                          : 'bg-status-danger/10 text-status-danger'
                                    }`}
                                  >
                                    {weighted.score}
                                    <span className="text-[10px] opacity-80">{weighted.grade}</span>
                                  </span>
                                ) : (
                                  <span className="text-sage-600">—</span>
                                )}
                              </td>
                            );
                          })()}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>
            </div>
            </div>
          )}

          {/* COMPANY PERFORMANCE */}
          {routeId === 'perf-company' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.companyCompletion')}
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                      {company.totals.completionRate}%
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.ofTasks', {
                        done: company.totals.completed,
                        total: company.totals.total,
                      })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.earlyRate')}</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                      {company.totals.earlyCompleted}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.earlySub', {
                        count: company.totals.earlyCompleted,
                        rate: company.totals.earlyRate,
                      })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.verificationRate')}
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
                      {company.totals.verificationRate}%
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.verifiedPendingSub', {
                        verified: company.totals.verifiedApproved,
                        pending: company.totals.notChecked,
                      })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.underReview')}</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
                      {company.totals.underReview}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.returnedSub', { count: company.totals.returned })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">{t('perf.kpi.overdueTasks')}</p>
                    <p
                      className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                        company.totals.overdue > 0 ? 'text-status-danger' : 'text-sage-900'
                      }`}
                    >
                      {company.totals.overdue}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {t('perf.kpi.totalOpenSub', { count: company.totals.open })}
                    </p>
                  </div>
                </Surface>
                <Surface className="overflow-hidden">
                  <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
                  <div className="p-4">
                    <p className="text-xs font-medium text-sage-700">
                      {t('perf.kpi.closedIncompleteLabel')}
                    </p>
                    <p
                      className={`mt-1 font-display text-2xl font-semibold tabular-nums ${
                        company.totals.rejectedIncomplete > 0
                          ? 'text-status-danger'
                          : 'text-sage-900'
                      }`}
                    >
                      {company.totals.rejectedIncomplete}
                    </p>
                    <p className="mt-0.5 text-[11px] text-sage-700">
                      {t('perf.kpi.closedIncompleteSub')}
                    </p>
                  </div>
                </Surface>
              </div>

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <DepartmentComparisonChart
                  title={t('charts.deptComparisonTitle')}
                  subtitle={t('charts.deptComparisonSub')}
                  data={company.departments.map((d) => ({
                    name: d.departmentName,
                    completed: d.metrics.completed,
                    open: d.metrics.open,
                    overdue: d.metrics.overdue,
                    completionRate: d.metrics.completionRate,
                  }))}
                />
                <CompletionRateBarChart
                  title={t('charts.deptCompletionTitle')}
                  subtitle={t('charts.completionVsOnTimeSub')}
                  showOnTime
                  data={company.departments.map((d) => ({
                    name: d.departmentName,
                    completionRate: d.metrics.completionRate,
                    onTimeRate: d.metrics.onTimeRate,
                    overdue: d.metrics.overdue,
                  }))}
                />
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Surface className="p-5">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.company.statusTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.company.statusSub')}</p>
                  <div className="mt-4">
                    <HorizontalBarList
                      items={company.statusDistribution.map((s) => ({
                        id: s.label,
                        label: s.label,
                        valueText: `${s.count} (${s.sharePercent}%)`,
                        percent: s.sharePercent,
                        tone: s.tone,
                      }))}
                    />
                  </div>
                </Surface>

                <Surface className="p-5">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.company.deptTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.company.deptSub')}</p>
                  <div className="mt-4">
                    <HorizontalBarList
                      items={company.departments.map((d) => ({
                        id: d.departmentId,
                        label: d.departmentName,
                        sublabel: `${d.metrics.total} tasks · ${d.metrics.overdue} overdue · ${d.metrics.notChecked} not checked`,
                        valueText: `${d.metrics.completionRate}%`,
                        percent: d.metrics.completionRate,
                        tone: d.metrics.overdue > 0 ? 'gold' : 'green',
                      }))}
                    />
                  </div>
                </Surface>

                <Surface className="p-5">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.company.mixTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.company.mixSub')}</p>
                  <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <HorizontalBarList
                      items={company.priorityDistribution.map((p) => ({
                        id: p.label,
                        label: p.label.replace(' Priority', ''),
                        valueText: `${p.count}`,
                        percent: p.sharePercent,
                        tone: p.tone,
                      }))}
                    />
                    <HorizontalBarList
                      items={company.categoryDistribution.map((c) => ({
                        id: c.label,
                        label: t(`taskMeta.category.${c.label}`),
                        valueText: `${c.count}`,
                        percent: c.sharePercent,
                        tone: c.tone,
                      }))}
                    />
                  </div>
                </Surface>

                <Surface className="p-5">
                  <h3 className="font-display text-base font-semibold text-sage-900">
                    {t('perf.company.attentionTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-sage-700">{t('perf.company.attentionSub')}</p>
                  {company.attentionEmployees.length === 0 ? (
                    <p className="mt-4 text-sm text-sage-700">
                      {t('perf.company.attentionEmpty')}
                    </p>
                  ) : (
                    <ul className="mt-4 divide-y divide-sage-500/45">
                      {company.attentionEmployees.slice(0, 6).map((row) => (
                        <li
                          key={row.employeeId}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-sage-900">{row.name}</p>
                            <p className="truncate text-[11px] text-sage-700">
                              {row.departmentName}
                            </p>
                          </div>
                          <div className="shrink-0 font-mono tabular-nums text-sage-800">
                            <span className="font-semibold text-status-danger">
                              {row.metrics.overdue} overdue
                            </span>{' '}
                            · {row.metrics.returned} returned
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Surface>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
