import { useMemo, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { CustomDateSelection, DemoDataset, TaskRecord } from '../../types/domain';
import { formatCustomDateSummary, isCustomDateSelectionActive } from '../../utils/customDates';
import {
  buildDailySummaryBundle,
  type DailySummaryScope,
} from '../../utils/dailySummaries';
import {
  formatDateRangeFilenameSuffix,
  formatDateRangeLabel,
  isDateInIsoRange,
} from '../../utils/dateRange';
import { buildPerformanceCsv } from '../../utils/performance';
import { downloadUtf8Csv } from '../../utils/reports';
import { downloadXlsxWorkbook, type XlsxSheetInput } from '../../utils/xlsxExport';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ReportsDistributionCharts } from './ReportsDistributionCharts';

interface DailySummaryPanelProps {
  dataset: DemoDataset;
  tasksScope: TaskRecord[];
  todayIso: string;
  dateFrom?: string;
  dateTo?: string;
  customDates?: CustomDateSelection;
  departmentId?: string;
  onOpenTask?: (task: TaskRecord) => void;
}

export function DailySummaryPanel({
  dataset,
  tasksScope,
  todayIso,
  dateFrom = '',
  dateTo = '',
  customDates,
  departmentId = 'All',
  onOpenTask,
}: DailySummaryPanelProps) {
  const { language, t } = useLanguage();
  const [scope, setScope] = useState<DailySummaryScope>('employee');
  const [focusDate, setFocusDate] = useState(todayIso);
  const [onlyOnDate, setOnlyOnDate] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const customActive = isCustomDateSelectionActive(customDates);
  const customSummary = formatCustomDateSummary(customDates, language, 3);
  const rangeActive = Boolean(dateFrom || dateTo);
  const rangeLabel = formatDateRangeLabel(dateFrom, dateTo, language);
  const filteredTasksScope = useMemo(
    () =>
      rangeActive
        ? tasksScope.filter((task) => isDateInIsoRange(task.dueDate, dateFrom, dateTo))
        : tasksScope,
    [tasksScope, rangeActive, dateFrom, dateTo]
  );

  const bundle = useMemo(
    () =>
      buildDailySummaryBundle(dataset, filteredTasksScope, {
        targetDate: focusDate,
        todayIso,
        customDates,
        departmentId,
        onlyActiveTasksOnDate: onlyOnDate,
      }),
    [dataset, filteredTasksScope, focusDate, todayIso, customDates, departmentId, onlyOnDate]
  );

  const taskMap = useMemo(
    () => new Map(dataset.tasks.map((item) => [item.id, item])),
    [dataset.tasks]
  );

  function buildSheets(): XlsxSheetInput[] {
    const scopeLabel = customActive
      ? `Custom Dates: ${customSummary}`
      : rangeActive
        ? `Range: ${rangeLabel}`
        : focusDate;
    const metadataLines = [
      `DUSAD TASKPAD — Daily Summary (${scopeLabel})`,
      `Generated: ${todayIso} · Scope: ${departmentId}`,
    ];

    const empSheet: XlsxSheetInput = {
      name: t('dailySummary.sheetEmployee'),
      metadataLines,
      headers: [
        'Code',
        t('dailySummary.cols.employee'),
        t('dailySummary.cols.department'),
        t('dailySummary.cols.total'),
        t('dailySummary.cols.due'),
        t('dailySummary.cols.open'),
        t('dailySummary.cols.overdue'),
        t('dailySummary.cols.completed'),
        t('dailySummary.cols.verified'),
        t('dailySummary.cols.early'),
        t('dailySummary.cols.notChecked'),
        t('dailySummary.cols.closedInc'),
      ],
      rows: bundle.employees.map((r) => [
        r.employeeCode,
        r.name,
        r.departmentName,
        r.counts.total,
        r.counts.dueInPeriod,
        r.counts.open,
        r.counts.overdue,
        r.counts.completed,
        r.counts.verifiedApproved,
        r.counts.earlyCompleted,
        r.counts.notChecked,
        r.counts.closedIncomplete,
      ]),
    };

    const deptSheet: XlsxSheetInput = {
      name: t('dailySummary.sheetDepartment'),
      metadataLines,
      headers: [
        t('dailySummary.cols.department'),
        t('dailySummary.cols.head'),
        t('dailySummary.cols.staff'),
        t('dailySummary.cols.total'),
        t('dailySummary.cols.due'),
        t('dailySummary.cols.open'),
        t('dailySummary.cols.overdue'),
        t('dailySummary.cols.completed'),
        t('dailySummary.cols.verified'),
        t('dailySummary.cols.early'),
        t('dailySummary.cols.notChecked'),
        t('dailySummary.cols.closedInc'),
      ],
      rows: bundle.departments.map((r) => [
        r.departmentName,
        r.headName,
        r.activeStaff,
        r.counts.total,
        r.counts.dueInPeriod,
        r.counts.open,
        r.counts.overdue,
        r.counts.completed,
        r.counts.verifiedApproved,
        r.counts.earlyCompleted,
        r.counts.notChecked,
        r.counts.closedIncomplete,
      ]),
    };

    const companySheet: XlsxSheetInput = {
      name: t('dailySummary.sheetCompany'),
      metadataLines,
      headers: [t('dailySummary.metricLabel'), t('dailySummary.countLabel')],
      rows: [
        ['Total Tasks', bundle.companyTotals.total],
        ['Due in Period', bundle.companyTotals.dueInPeriod],
        ['Open', bundle.companyTotals.open],
        ['In Progress', bundle.companyTotals.inProgress],
        ['Under Review', bundle.companyTotals.underReview],
        ['Returned', bundle.companyTotals.returned],
        ['Completed', bundle.companyTotals.completed],
        ['Verified Approved', bundle.companyTotals.verifiedApproved],
        ['Early Completed', bundle.companyTotals.earlyCompleted],
        ['On-Time Completed', bundle.companyTotals.onTimeCompleted],
        ['Late Completed', bundle.companyTotals.lateCompleted],
        ['Not Checked', bundle.companyTotals.notChecked],
        ['Overdue', bundle.companyTotals.overdue],
        ['Closed But Incomplete', bundle.companyTotals.closedIncomplete],
      ],
    };

    const closuresSheet: XlsxSheetInput = {
      name: t('dailySummary.sheetClosures'),
      metadataLines,
      headers: [
        'Task ID',
        t('dailySummary.cols.task'),
        t('dailySummary.cols.department'),
        t('dailySummary.cols.status'),
        t('dailySummary.cols.closedBy'),
        'Closed Date',
        'Closed Time',
        t('dailySummary.cols.reason'),
      ],
      rows: bundle.recentClosures.map((c) => [
        c.taskId,
        c.title,
        c.departmentName,
        c.status,
        c.closedByName,
        c.closedDate,
        c.closedTime,
        c.reason,
      ]),
    };

    return [empSheet, deptSheet, companySheet, closuresSheet];
  }

  function handleExportCsv() {
    const sheets = buildSheets();
    const targetSheet =
      scope === 'employee' ? sheets[0] : scope === 'department' ? sheets[1] : sheets[2];
    const csv = buildPerformanceCsv(
      targetSheet.headers,
      targetSheet.rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))))
    );
    const fileSuffix = customActive
      ? 'custom'
      : rangeActive
        ? formatDateRangeFilenameSuffix(dateFrom, dateTo, focusDate)
        : focusDate;
    downloadUtf8Csv(`dusad-daily-${scope}-summary-${fileSuffix}.csv`, csv);
  }

  function handleExportExcel() {
    const fileSuffix = customActive
      ? 'custom'
      : rangeActive
        ? formatDateRangeFilenameSuffix(dateFrom, dateTo, focusDate)
        : focusDate;
    downloadXlsxWorkbook(`dusad-daily-summaries-${fileSuffix}.xlsx`, buildSheets());
  }

  async function handleExportPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const { downloadDailySummaryPdf } = await import('../../utils/reportsPdfExport');
      const scopeLabel = customActive
        ? customSummary
        : rangeActive
          ? rangeLabel
          : focusDate;
      downloadDailySummaryPdf({
        bundle,
        todayIso,
        scopeLabel,
        departmentScope: departmentId,
      });
    } finally {
      setExportingPdf(false);
    }
  }

  const c = bundle.companyTotals;

  return (
    <div className="flex flex-col gap-4">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
              {t('dailySummary.eyebrow')}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-sage-900">
              {t('dailySummary.title')}
            </h3>
            <p className="mt-1 text-xs text-sage-700">{t('dailySummary.subtitle')}</p>
          </div>

          <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportCsv}
            >
              {t('dailySummary.exportCsv')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportExcel}
            >
              {t('dailySummary.exportExcel')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={exportingPdf}
              icon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportPdf}
            >
              {t('reports.exportPdfBtn')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => window.print()}
            >
              {t('dailySummary.print')}
            </Button>
          </div>
        </div>

        <div className="no-print mt-4 flex flex-col gap-3 border-t border-sage-300/80 pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label={t('dailySummary.scopeAria')}
            className="inline-flex flex-wrap gap-1.5"
          >
            {(
              [
                { id: 'employee', label: t('dailySummary.scopeEmployee') },
                { id: 'department', label: t('dailySummary.scopeDepartment') },
                { id: 'company', label: t('dailySummary.scopeCompany') },
              ] as const
            ).map((tab) => {
              const active = scope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setScope(tab.id)}
                  className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                      : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {customActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-green/40 bg-dusad-green-100 px-2.5 py-1.5 text-xs font-medium text-dusad-green-700">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                {t('dailySummary.customActiveBadge', { summary: customSummary })}
              </span>
            ) : (
              <>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-sage-800">
                  <span>{t('dailySummary.focusDateLabel')}</span>
                  <input
                    type="date"
                    value={focusDate}
                    onChange={(e) => setFocusDate(e.target.value || todayIso)}
                    className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={onlyOnDate}
                    onChange={(e) => setOnlyOnDate(e.target.checked)}
                    className="h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green"
                  />
                  <span>{t('dailySummary.onlyMatchingDate')}</span>
                </label>
              </>
            )}
          </div>
        </div>
      </Surface>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">{t('dailySummary.kpi.totalTasks')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
              {c.total}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
              {t('dailySummary.kpi.dueInPeriod', { count: c.dueInPeriod })}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">
              {t('dailySummary.kpi.completedVerified')}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
              {c.completed} / {c.verifiedApproved}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
              {t('dailySummary.kpi.notCheckedSub', { count: c.notChecked })}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">{t('dailySummary.kpi.earlyOnTime')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
              {c.earlyCompleted} / {c.onTimeCompleted}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
              {t('dailySummary.kpi.lateSub', { count: c.lateCompleted })}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">
              {t('dailySummary.kpi.overdueClosed')}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
              {c.overdue} / {c.closedIncomplete}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
              {t('dailySummary.kpi.openSub', { open: c.open, review: c.underReview })}
            </p>
          </div>
        </Surface>
      </div>

      <ReportsDistributionCharts
        tasks={bundle.matchedTasks}
        subtitle={t('reports.charts.dailySub')}
      />

      {/* Scope Tables */}
      {scope === 'employee' && (
        <Surface className="overflow-hidden">
          {bundle.employees.length === 0 ? (
            <EmptyState
              title={t('dailySummary.emptyTitle')}
              description={t('dailySummary.emptyDesc')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">{t('dailySummary.cols.employee')}</th>
                    <th className="px-3 py-3">{t('dailySummary.cols.department')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.total')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.due')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.open')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.overdue')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.completed')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.verified')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.early')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.notChecked')}</th>
                    <th className="px-4 py-3 text-right">{t('dailySummary.cols.closedInc')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {bundle.employees.map((r) => (
                    <tr key={r.employeeId} className="hover:bg-sage-100/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-sage-900">{r.name}</p>
                        <p className="text-[11px] text-sage-700">
                          <span className="font-mono">{r.employeeCode}</span> · {r.designation}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-xs text-sage-800">{r.departmentName}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.total}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.dueInPeriod}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.open}</td>
                      <td className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${r.counts.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'}`}>
                        {r.counts.overdue}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">{r.counts.completed}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">{r.counts.verifiedApproved}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.earlyCompleted}</td>
                      <td className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${r.counts.notChecked > 0 ? 'font-semibold text-dusad-warm-700' : 'text-sage-700'}`}>
                        {r.counts.notChecked}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${r.counts.closedIncomplete > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'}`}>
                        {r.counts.closedIncomplete}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {scope === 'department' && (
        <Surface className="overflow-hidden">
          {bundle.departments.length === 0 ? (
            <EmptyState
              title={t('dailySummary.emptyTitle')}
              description={t('dailySummary.emptyDesc')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">{t('dailySummary.cols.department')}</th>
                    <th className="px-3 py-3">{t('dailySummary.cols.head')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.staff')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.total')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.due')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.open')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.overdue')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.completed')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.early')}</th>
                    <th className="px-2.5 py-3 text-right">{t('dailySummary.cols.notChecked')}</th>
                    <th className="px-4 py-3 text-right">{t('dailySummary.cols.closedInc')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {bundle.departments.map((r) => (
                    <tr key={r.departmentId} className="hover:bg-sage-100/60">
                      <td className="px-4 py-3 font-medium text-sage-900">{r.departmentName}</td>
                      <td className="px-3 py-3 text-xs text-sage-800">{r.headName}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.activeStaff}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.total}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.dueInPeriod}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.open}</td>
                      <td className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${r.counts.overdue > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'}`}>
                        {r.counts.overdue}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">{r.counts.completed}</td>
                      <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{r.counts.earlyCompleted}</td>
                      <td className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${r.counts.notChecked > 0 ? 'font-semibold text-dusad-warm-700' : 'text-sage-700'}`}>
                        {r.counts.notChecked}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${r.counts.closedIncomplete > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'}`}>
                        {r.counts.closedIncomplete}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {scope === 'company' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Surface className="overflow-hidden">
            <div className="border-b border-sage-300 px-5 py-4">
              <h4 className="font-display text-sm font-semibold text-sage-900">
                {t('dailySummary.companyBreakdownTitle')}
              </h4>
              <p className="mt-0.5 text-xs text-sage-700">
                {t('dailySummary.companyBreakdownSub')}
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-300 bg-sage-100/80 text-[11px] font-semibold uppercase text-sage-800">
                  <th className="px-5 py-2.5">{t('dailySummary.metricLabel')}</th>
                  <th className="px-5 py-2.5 text-right">{t('dailySummary.countLabel')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-300/60">
                {[
                  ['Total Tasks', c.total, 'text-sage-900'],
                  ['Due in Period', c.dueInPeriod, 'text-sage-900'],
                  ['Open', c.open, 'text-sage-800'],
                  ['In Progress', c.inProgress, 'text-sage-800'],
                  ['Under Review', c.underReview, 'text-dusad-warm-700'],
                  ['Returned', c.returned, 'text-status-danger'],
                  ['Completed', c.completed, 'text-dusad-green-700'],
                  ['Verified Approved', c.verifiedApproved, 'text-dusad-green-700'],
                  ['Early Completed', c.earlyCompleted, 'text-dusad-green-700'],
                  ['On-Time Completed', c.onTimeCompleted, 'text-sage-900'],
                  ['Late Completed', c.lateCompleted, 'text-dusad-warm-700'],
                  ['Not Checked', c.notChecked, 'text-dusad-warm-700'],
                  ['Overdue', c.overdue, 'text-status-danger'],
                  ['Closed But Incomplete', c.closedIncomplete, 'text-status-danger'],
                ].map(([label, val, color]) => (
                  <tr key={label as string}>
                    <td className="px-5 py-2 font-medium text-sage-800">{label}</td>
                    <td className={`px-5 py-2 text-right font-mono font-semibold tabular-nums ${color}`}>
                      {val}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Surface>

          <Surface className="overflow-hidden">
            <div className="border-b border-sage-300 px-5 py-4">
              <h4 className="font-display text-sm font-semibold text-sage-900">
                {t('dailySummary.closuresTitle')}
              </h4>
              <p className="mt-0.5 text-xs text-sage-700">{t('dailySummary.closuresSub')}</p>
            </div>
            {bundle.recentClosures.length === 0 ? (
              <div className="p-5 text-xs text-sage-700">{t('dailySummary.closuresEmpty')}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-sage-300 bg-sage-100/80 text-[11px] font-semibold uppercase text-sage-800">
                      <th className="px-4 py-2.5">{t('dailySummary.cols.task')}</th>
                      <th className="px-3 py-2.5">{t('dailySummary.cols.closedBy')}</th>
                      <th className="px-3 py-2.5">{t('dailySummary.cols.status')}</th>
                      <th className="px-4 py-2.5 text-right">{t('dailySummary.cols.closedAt')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-300/60">
                    {bundle.recentClosures.map((item) => {
                      const taskRef = taskMap.get(item.taskId);
                      return (
                        <tr key={item.taskId} className="hover:bg-sage-100/60">
                          <td className="px-4 py-2.5">
                            {taskRef && onOpenTask ? (
                              <button
                                type="button"
                                onClick={() => onOpenTask(taskRef)}
                                className="text-left hover:text-dusad-green-700 hover:underline"
                              >
                                <span className="block font-mono text-[11px] font-semibold text-sage-700">
                                  {item.taskId}
                                </span>
                                <span className="block max-w-[200px] truncate font-medium text-sage-900">
                                  {item.title}
                                </span>
                              </button>
                            ) : (
                              <>
                                <span className="block font-mono text-[11px] font-semibold text-sage-700">
                                  {item.taskId}
                                </span>
                                <span className="block max-w-[200px] truncate font-medium text-sage-900">
                                  {item.title}
                                </span>
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={
                                item.isHistoricalUnknown
                                  ? 'italic text-sage-700'
                                  : 'font-medium text-sage-900'
                              }
                            >
                              {item.closedByName}
                            </span>
                            {item.reason && (
                              <span className="block max-w-[160px] truncate text-[11px] text-sage-700">
                                {item.reason}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                item.status === 'Closed But Incomplete'
                                  ? 'bg-status-danger/10 text-status-danger'
                                  : 'bg-dusad-green-100 text-dusad-green-700'
                              }`}
                            >
                              {item.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-sage-700">
                            {item.closedDate}
                            <span className="block text-[10px]">{item.closedTime}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      )}
    </div>
  );
}
