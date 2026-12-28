import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Printer,
  RotateCcw,
  Search,
  Table2,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import { isClosedIncompleteTask, resolveClosureDisplay } from '../../utils/foundationSchema';
import { isValidIsoDate } from '../../utils/dashboard';
import {
  buildPerformanceCsv,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
} from '../../utils/performance';
import {
  buildApprovalHistoryCsv,
  buildApprovalHistoryMatrix,
  buildApprovalQueueCsv,
  buildApprovalQueueMatrix,
  buildOverdueCsv,
  buildOverdueMatrix,
  buildTasksCsv,
  buildTasksTableMatrix,
  downloadUtf8Csv,
  filterTasksForReport,
  getApprovalLogReportRows,
  getApprovalQueueReportRows,
  getDefaultReportFilters,
  getOverdueReportRows,
  type ApprovalReportMode,
  type ReportFilters,
  type ReportsRouteId,
  type TaskReportPreset,
} from '../../utils/reports';
import {
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
} from '../../utils/customDates';
import {
  formatDateRangeFilenameSuffix,
  formatDateRangeLabel,
} from '../../utils/dateRange';
import { downloadXlsxWorkbook, type XlsxSheetInput } from '../../utils/xlsxExport';
import {
  paginateRows,
  readHiddenColumns,
  toggleColumnVisibility,
  writeHiddenColumns,
  type PageSizeOption,
} from '../../utils/tableControls';
import { getTaskCategoryLabel, getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { DateRangePicker } from '../ui/DateRangePicker';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ColumnToggleMenu, TablePaginationBar, type ColumnOption } from '../ui/TableControls';
import { DailySummaryPanel } from './DailySummaryPanel';
import { ReportsDistributionCharts } from './ReportsDistributionCharts';
import { ReportsSubNav } from './ReportsSubNav';

interface ReportsViewProps {
  routeId: ReportsRouteId;
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  todayIso: string;
  onNavigate: (routeId: ReportsRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
}

const ALL_STATUSES: TaskStatus[] = [
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
];

export function ReportsView({
  routeId,
  dataset,
  authorisedTasks,
  todayIso,
  onNavigate,
  onOpenTask,
}: ReportsViewProps) {
  const { language, t } = useLanguage();
  const [filters, setFilters] = useState<ReportFilters>(() => getDefaultReportFilters());
  const [viewMode, setViewMode] = useState<'table' | 'daily'>('table');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const reportColStorageKey = `dusad-reports-hidden-cols-${routeId}`;
  const [hiddenColsByRoute, setHiddenColsByRoute] = useState<Record<string, string[]>>({});
  const hiddenCols = hiddenColsByRoute[routeId] ?? readHiddenColumns(reportColStorageKey);
  const isColVisible = (colId: string) => !hiddenCols.includes(colId);

  const deptMap = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );
  const taskMap = useMemo(
    () => new Map(dataset.tasks.map((item) => [item.id, item])),
    [dataset.tasks]
  );

  const effectiveDepartmentId =
    filters.departmentId !== 'All' && deptMap.has(filters.departmentId)
      ? filters.departmentId
      : 'All';

  const departmentEmployees = useMemo(
    () =>
      effectiveDepartmentId === 'All'
        ? dataset.employees
        : dataset.employees.filter((e) => e.departmentId === effectiveDepartmentId),
    [dataset.employees, effectiveDepartmentId]
  );

  const effectiveEmployeeId =
    filters.employeeId !== 'All' &&
    departmentEmployees.some((e) => e.id === filters.employeeId)
      ? filters.employeeId
      : 'All';

  const effectiveFilters: ReportFilters = useMemo(
    () => ({
      ...filters,
      departmentId: effectiveDepartmentId,
      employeeId: effectiveEmployeeId,
    }),
    [filters, effectiveDepartmentId, effectiveEmployeeId]
  );

  const hasInvalidDateRange = Boolean(
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
  );

  const customDateSummary = formatCustomDateSummary(effectiveFilters.customDates, language, 3);
  const dateRangeLabel = formatDateRangeLabel(effectiveFilters.dateFrom, effectiveFilters.dateTo, language);
  const exportDateSuffix = formatDateRangeFilenameSuffix(
    effectiveFilters.dateFrom,
    effectiveFilters.dateTo,
    todayIso
  );

  // Scoped dataset for performance-based reports (employee/department)
  const scopedDateTasks = useMemo(
    () =>
      authorisedTasks.filter((task) => {
        if (effectiveFilters.dateFrom && task.dueDate < effectiveFilters.dateFrom) return false;
        if (effectiveFilters.dateTo && task.dueDate > effectiveFilters.dateTo) return false;
        if (
          isCustomDateSelectionActive(effectiveFilters.customDates) &&
          !matchesCustomDateSelection(task.dueDate, effectiveFilters.customDates)
        ) {
          return false;
        }
        return true;
      }),
    [
      authorisedTasks,
      effectiveFilters.dateFrom,
      effectiveFilters.dateTo,
      effectiveFilters.customDates,
    ]
  );

  const taskRows = useMemo(
    () => filterTasksForReport(authorisedTasks, dataset, effectiveFilters),
    [authorisedTasks, dataset, effectiveFilters]
  );

  const employeeRows = useMemo(() => {
    const scopedDataset: DemoDataset = { ...dataset, tasks: scopedDateTasks };
    return computeEmployeePerformanceRows(scopedDataset, todayIso, {
      query: effectiveFilters.query,
      departmentId: effectiveFilters.departmentId === 'All' ? 'all' : effectiveFilters.departmentId,
      dateWindow: 'all',
      sortBy: 'overdue_desc',
    });
  }, [dataset, scopedDateTasks, todayIso, effectiveFilters.query, effectiveFilters.departmentId]);

  const departmentRows = useMemo(() => {
    const scopedDataset: DemoDataset = { ...dataset, tasks: scopedDateTasks };
    const q = effectiveFilters.query.trim().toLowerCase();
    return computeDepartmentPerformanceRows(scopedDataset, todayIso, {
      dateWindow: 'all',
      sortBy: 'overdue_desc',
    }).filter((r) => {
      if (
        effectiveFilters.departmentId !== 'All' &&
        r.departmentId !== effectiveFilters.departmentId
      ) {
        return false;
      }
      if (q && !`${r.departmentName} ${r.headName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dataset, scopedDateTasks, todayIso, effectiveFilters.departmentId, effectiveFilters.query]);

  const overdueRows = useMemo(
    () => getOverdueReportRows(dataset, authorisedTasks, todayIso, effectiveFilters),
    [dataset, authorisedTasks, todayIso, effectiveFilters]
  );

  const approvalQueueRows = useMemo(
    () => getApprovalQueueReportRows(dataset, authorisedTasks, effectiveFilters),
    [dataset, authorisedTasks, effectiveFilters]
  );

  const approvalHistoryRows = useMemo(
    () => getApprovalLogReportRows(dataset, effectiveFilters),
    [dataset, effectiveFilters]
  );

  // Dynamic KPI summary cards per report
  const kpis = useMemo(() => {
    switch (routeId) {
      case 'reports-tasks': {
        const completed = taskRows.filter(
          (item) => item.status === 'Completed' && !isClosedIncompleteTask(item)
        ).length;
        const verified = taskRows.filter(
          (item) =>
            item.status === 'Completed' && item.verifiedApproved && !isClosedIncompleteTask(item)
        ).length;
        const notChecked = Math.max(0, completed - verified);
        const early = taskRows.filter(
          (item) =>
            item.status === 'Completed' &&
            !isClosedIncompleteTask(item) &&
            item.completedAt &&
            isValidIsoDate(item.completedAt) &&
            isValidIsoDate(item.dueDate) &&
            item.completedAt < item.dueDate
        ).length;
        const closedInc = taskRows.filter((item) => isClosedIncompleteTask(item)).length;
        const openActive = taskRows.filter(
          (item) => item.status !== 'Completed' && !isClosedIncompleteTask(item)
        ).length;
        return [
          {
            label: t('reports.kpi.matchingTasks'),
            value: String(taskRows.length),
            sub: t('reports.kpi.currentFilter'),
            bar: 'bg-brand-green',
          },
          {
            label: t('reports.kpi.openActive'),
            value: String(openActive),
            sub: t('reports.kpi.openActiveSub'),
            bar: 'bg-sage-700',
          },
          {
            label: t('reports.kpi.completedVerified'),
            value: `${completed} / ${verified}`,
            sub: t('reports.kpi.completedVerifiedSub', { notChecked, early }),
            bar: 'bg-brand-lime',
          },
          {
            label: t('reports.kpi.closedIncomplete'),
            value: String(closedInc),
            sub: t('reports.kpi.closedIncompleteSub'),
            bar: closedInc > 0 ? 'bg-status-danger' : 'bg-sage-500',
          },
        ];
      }
      case 'reports-employees': {
        const totalTasks = employeeRows.reduce((s, r) => s + r.metrics.total, 0);
        const totalEarly = employeeRows.reduce((s, r) => s + r.metrics.earlyCompleted, 0);
        const totalNotChecked = employeeRows.reduce((s, r) => s + r.metrics.notChecked, 0);
        const avgCompletion =
          employeeRows.length > 0
            ? Math.round(
                employeeRows.reduce((s, r) => s + r.metrics.completionRate, 0) /
                  employeeRows.length
              )
            : 0;
        return [
          {
            label: t('reports.kpi.employeesListed'),
            value: String(employeeRows.length),
            sub: t('reports.kpi.inCurrentFilter'),
            bar: 'bg-brand-green',
          },
          {
            label: t('reports.kpi.taskAssignments'),
            value: String(totalTasks),
            sub: t('reports.kpi.inclShared'),
            bar: 'bg-sage-700',
          },
          {
            label: t('reports.kpi.avgCompletion'),
            value: `${avgCompletion}%`,
            sub: t('reports.kpi.unweightedMean'),
            bar: 'bg-brand-lime',
          },
          {
            label: t('reports.kpi.earlyNotChecked'),
            value: `${totalEarly} / ${totalNotChecked}`,
            sub: t('reports.kpi.acrossListedStaff'),
            bar: totalNotChecked > 0 ? 'bg-dusad-warm-500' : 'bg-brand-lime',
          },
        ];
      }
      case 'reports-departments': {
        const totalTasks = departmentRows.reduce((s, r) => s + r.metrics.total, 0);
        const totalVerified = departmentRows.reduce((s, r) => s + r.metrics.verifiedApproved, 0);
        const totalNotChecked = departmentRows.reduce((s, r) => s + r.metrics.notChecked, 0);
        const totalClosed = departmentRows.reduce((s, r) => s + r.metrics.rejectedIncomplete, 0);
        const totalOverdue = departmentRows.reduce((s, r) => s + r.metrics.overdue, 0);
        return [
          {
            label: t('reports.kpi.departments'),
            value: String(departmentRows.length),
            sub: t('reports.kpi.activeMatching'),
            bar: 'bg-brand-green',
          },
          {
            label: t('reports.kpi.totalTasks'),
            value: String(totalTasks),
            sub: t('reports.kpi.inSelectedWindow'),
            bar: 'bg-sage-700',
          },
          {
            label: t('reports.kpi.verifiedTasks'),
            value: String(totalVerified),
            sub: t('reports.kpi.verifiedSub', {
              notChecked: totalNotChecked,
              closed: totalClosed,
            }),
            bar: 'bg-brand-lime',
          },
          {
            label: t('reports.kpi.overdueLoad'),
            value: String(totalOverdue),
            sub: t('reports.kpi.openPastDeadline'),
            bar: totalOverdue > 0 ? 'bg-status-danger' : 'bg-brand-lime',
          },
        ];
      }
      case 'reports-overdue': {
        const maxDays = overdueRows[0]?.daysOverdue ?? 0;
        const highCount = overdueRows.filter((r) => r.task.priority === 'High').length;
        const depts = new Set(overdueRows.map((r) => r.task.departmentId)).size;
        return [
          {
            label: t('reports.kpi.overdueTasks'),
            value: String(overdueRows.length),
            sub: t('reports.kpi.openPastDeadline'),
            bar: overdueRows.length > 0 ? 'bg-status-danger' : 'bg-brand-lime',
          },
          {
            label: t('reports.kpi.maxDaysOverdue'),
            value: `${maxDays}d`,
            sub: t('reports.kpi.oldestOpenItem'),
            bar: maxDays > 0 ? 'bg-dusad-warm-500' : 'bg-sage-500',
          },
          {
            label: t('reports.kpi.highPriority'),
            value: String(highCount),
            sub: t('reports.kpi.urgentFollowUp'),
            bar: highCount > 0 ? 'bg-status-danger' : 'bg-sage-500',
          },
          {
            label: t('reports.kpi.deptsImpacted'),
            value: String(depts),
            sub: t('reports.kpi.withOverdue'),
            bar: 'bg-sage-700',
          },
        ];
      }
      case 'reports-approvals': {
        const pending = approvalQueueRows.filter(
          (r) => r.queueState === 'Pending Review' || r.queueState === 'Unverified Completed'
        ).length;
        const returned = approvalQueueRows.filter((r) => r.queueState === 'Returned').length;
        const verified = approvalQueueRows.filter(
          (r) => r.queueState === 'Verified Approved'
        ).length;
        return [
          {
            label: t('reports.kpi.awaitingAction'),
            value: String(pending),
            sub: t('reports.kpi.reviewOrVerify'),
            bar: pending > 0 ? 'bg-dusad-warm-500' : 'bg-brand-lime',
          },
          {
            label: t('reports.kpi.returned'),
            value: String(returned),
            sub: t('reports.kpi.correctionRequested'),
            bar: returned > 0 ? 'bg-status-danger' : 'bg-sage-500',
          },
          {
            label: t('reports.kpi.verifiedApproved'),
            value: String(verified),
            sub: t('reports.kpi.signedOff'),
            bar: 'bg-brand-green',
          },
          {
            label: t('reports.kpi.approvalLogEvents'),
            value: String(approvalHistoryRows.length),
            sub: t('reports.kpi.filteredActions'),
            bar: 'bg-sage-700',
          },
        ];
      }
    }
  }, [
    routeId,
    taskRows,
    employeeRows,
    departmentRows,
    overdueRows,
    approvalQueueRows,
    approvalHistoryRows,
    t,
  ]);

  function getEmployeeExportMatrix() {
    return {
      headers: [
        'Code',
        'Employee',
        'Department',
        'Designation',
        'Total',
        'Open',
        'Completed',
        'Verified',
        'Not Checked',
        'Early',
        'Closed But Incomplete',
        'Overdue',
        'Under Review',
        'Returned',
        'Completion % (Provisional)',
        'On-Time % (Provisional)',
      ],
      rows: employeeRows.map((r) => [
        r.employeeCode,
        r.name,
        r.departmentName,
        r.designation,
        r.metrics.total,
        r.metrics.open,
        r.metrics.completed,
        r.metrics.verifiedApproved,
        r.metrics.notChecked,
        r.metrics.earlyCompleted,
        r.metrics.rejectedIncomplete,
        r.metrics.overdue,
        r.metrics.underReview,
        r.metrics.returned,
        r.metrics.completionRate,
        r.metrics.onTimeRate,
      ]),
    };
  }

  function getDepartmentExportMatrix() {
    return {
      headers: [
        'Department',
        'Head',
        'Active Staff',
        'Total',
        'Open',
        'Completed',
        'Verified',
        'Not Checked',
        'Early',
        'Closed But Incomplete',
        'Overdue',
        'Under Review',
        'Completion % (Provisional)',
        'Verification % (Provisional)',
      ],
      rows: departmentRows.map((r) => [
        r.departmentName,
        r.headName,
        r.activeStaff,
        r.metrics.total,
        r.metrics.open,
        r.metrics.completed,
        r.metrics.verifiedApproved,
        r.metrics.notChecked,
        r.metrics.earlyCompleted,
        r.metrics.rejectedIncomplete,
        r.metrics.overdue,
        r.metrics.underReview,
        r.metrics.completionRate,
        r.metrics.verificationRate,
      ]),
    };
  }

  function handleExportCsv() {
    let filename = `dusad-report-${exportDateSuffix}.csv`;
    let csv = '';

    switch (routeId) {
      case 'reports-tasks':
        filename = `dusad-task-report-${exportDateSuffix}.csv`;
        csv = buildTasksCsv(dataset, taskRows);
        break;
      case 'reports-employees': {
        filename = `dusad-employee-report-${exportDateSuffix}.csv`;
        const matrix = getEmployeeExportMatrix();
        csv = buildPerformanceCsv(matrix.headers, matrix.rows);
        break;
      }
      case 'reports-departments': {
        filename = `dusad-department-report-${exportDateSuffix}.csv`;
        const matrix = getDepartmentExportMatrix();
        csv = buildPerformanceCsv(matrix.headers, matrix.rows);
        break;
      }
      case 'reports-overdue':
        filename = `dusad-overdue-report-${exportDateSuffix}.csv`;
        csv = buildOverdueCsv(overdueRows);
        break;
      case 'reports-approvals':
        if (filters.approvalMode === 'history') {
          filename = `dusad-approval-history-${exportDateSuffix}.csv`;
          csv = buildApprovalHistoryCsv(approvalHistoryRows);
        } else {
          filename = `dusad-approval-queue-${exportDateSuffix}.csv`;
          csv = buildApprovalQueueCsv(approvalQueueRows);
        }
        break;
    }

    downloadUtf8Csv(filename, csv);
  }

  function handleExportExcel() {
    const metadataLines = [
      `${COMPANY_NAME} — ${APP_NAME} · ${t(`reports.tabs.${routeId}`)}`,
      `${t('reports.printMeta', { date: todayIso })}${
        dateRangeLabel ? ` · ${t('reports.printDateRange', { summary: dateRangeLabel })}` : ''
      }${
        customDateSummary
          ? ` · ${t('reports.printCustomDates', { summary: customDateSummary })}`
          : ''
      }`,
    ];

    const summarySheet: XlsxSheetInput = {
      name: t('reports.sheetNames.summary'),
      metadataLines,
      headers: ['Metric', 'Value', 'Note'],
      rows: kpis.map((k) => [k.label, k.value, k.sub]),
    };

    let dataSheet: XlsxSheetInput;
    let filename = `dusad-report-${exportDateSuffix}.xlsx`;

    switch (routeId) {
      case 'reports-tasks': {
        filename = `dusad-task-report-${exportDateSuffix}.xlsx`;
        const matrix = buildTasksTableMatrix(dataset, taskRows);
        dataSheet = {
          name: t('reports.sheetNames.tasks'),
          metadataLines,
          headers: matrix.headers,
          rows: matrix.rows,
        };
        break;
      }
      case 'reports-employees': {
        filename = `dusad-employee-report-${exportDateSuffix}.xlsx`;
        const matrix = getEmployeeExportMatrix();
        dataSheet = {
          name: t('reports.sheetNames.employees'),
          metadataLines,
          headers: matrix.headers,
          rows: matrix.rows,
        };
        break;
      }
      case 'reports-departments': {
        filename = `dusad-department-report-${exportDateSuffix}.xlsx`;
        const matrix = getDepartmentExportMatrix();
        dataSheet = {
          name: t('reports.sheetNames.departments'),
          metadataLines,
          headers: matrix.headers,
          rows: matrix.rows,
        };
        break;
      }
      case 'reports-overdue': {
        filename = `dusad-overdue-report-${exportDateSuffix}.xlsx`;
        const matrix = buildOverdueMatrix(overdueRows);
        dataSheet = {
          name: t('reports.sheetNames.overdue'),
          metadataLines,
          headers: matrix.headers,
          rows: matrix.rows,
        };
        break;
      }
      case 'reports-approvals': {
        if (filters.approvalMode === 'history') {
          filename = `dusad-approval-history-${exportDateSuffix}.xlsx`;
          const matrix = buildApprovalHistoryMatrix(approvalHistoryRows);
          dataSheet = {
            name: t('reports.sheetNames.approvalHistory'),
            metadataLines,
            headers: matrix.headers,
            rows: matrix.rows,
          };
        } else {
          filename = `dusad-approval-queue-${exportDateSuffix}.xlsx`;
          const matrix = buildApprovalQueueMatrix(approvalQueueRows);
          dataSheet = {
            name: t('reports.sheetNames.approvalQueue'),
            metadataLines,
            headers: matrix.headers,
            rows: matrix.rows,
          };
        }
        break;
      }
    }

    downloadXlsxWorkbook(filename, [summarySheet, dataSheet]);
  }

  async function handleExportPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const filterParts: string[] = [];
      if (effectiveFilters.query.trim()) filterParts.push(`Search: "${effectiveFilters.query.trim()}"`);
      if (effectiveFilters.departmentId !== 'All') {
        filterParts.push(`Department: ${deptMap.get(effectiveFilters.departmentId) ?? effectiveFilters.departmentId}`);
      }
      if (effectiveFilters.employeeId !== 'All') {
        filterParts.push(`Employee: ${empMap.get(effectiveFilters.employeeId) ?? effectiveFilters.employeeId}`);
      }
      if (dateRangeLabel) filterParts.push(`Date Range: ${dateRangeLabel}`);
      if (customDateSummary) filterParts.push(`Custom Dates: ${customDateSummary}`);
      const filterSummary = filterParts.join(' | ') || 'All records in authorised scope';

      if (routeId === 'reports-tasks') {
        const { downloadTasksSummaryPdf } = await import('../../utils/taskPdfReport');
        downloadTasksSummaryPdf({
          title: t('reports.tabs.reports-tasks'),
          subtitle: t('reports.subtitles.reports-tasks'),
          tasks: taskRows,
          dataset,
          todayIso,
          filters: {
            searchQuery: effectiveFilters.query,
            departmentId: effectiveFilters.departmentId === 'All' ? 'all' : effectiveFilters.departmentId,
            category: effectiveFilters.category,
            priority: effectiveFilters.priority,
            status: effectiveFilters.status,
            blockedOnly: false,
            dateFrom: effectiveFilters.dateFrom,
            dateTo: effectiveFilters.dateTo,
            customDates: effectiveFilters.customDates,
          },
          isFiltered: filterParts.length > 0,
        });
        return;
      }

      const { downloadExecutiveReportPdf } = await import('../../utils/reportsPdfExport');
      const pdfKpis = kpis.map((k) => ({
        label: k.label,
        value: k.value,
        sub: k.sub,
        tone: (k.bar.includes('danger')
          ? 'danger'
          : k.bar.includes('warm')
            ? 'warning'
            : k.bar.includes('green') || k.bar.includes('lime')
              ? 'green'
              : 'default') as 'default' | 'green' | 'warning' | 'danger',
      }));

      if (routeId === 'reports-employees') {
        const matrix = getEmployeeExportMatrix();
        downloadExecutiveReportPdf({
          reportKey: 'employee-report',
          title: 'Employee Performance Report',
          subtitle: 'Task completion, timeliness, verification, and overdue breakdown by employee.',
          todayIso,
          filterSummary,
          badgeText: `${employeeRows.length} EMPLOYEES`,
          kpis: pdfKpis,
          sections: [
            {
              title: 'Employee Breakdown',
              headers: matrix.headers,
              rows: matrix.rows,
              rightAlignCols: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
            },
          ],
          filenameSuffix: filterParts.length > 0 ? 'filtered' : undefined,
        });
      } else if (routeId === 'reports-departments') {
        const matrix = getDepartmentExportMatrix();
        downloadExecutiveReportPdf({
          reportKey: 'department-report',
          title: 'Department Performance Report',
          subtitle: 'Department-level workload, completion rate, overdue tasks, and verification status.',
          todayIso,
          filterSummary,
          badgeText: `${departmentRows.length} DEPTS`,
          kpis: pdfKpis,
          sections: [
            {
              title: 'Department Summary',
              headers: matrix.headers,
              rows: matrix.rows,
              rightAlignCols: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
            },
          ],
          filenameSuffix: filterParts.length > 0 ? 'filtered' : undefined,
        });
      } else if (routeId === 'reports-overdue') {
        const matrix = buildOverdueMatrix(overdueRows);
        downloadExecutiveReportPdf({
          reportKey: 'overdue-report',
          title: 'Overdue Tasks Report',
          subtitle: 'Actionable list of overdue tasks sorted by aging days and priority.',
          todayIso,
          filterSummary,
          badgeText: `${overdueRows.length} OVERDUE`,
          kpis: pdfKpis,
          sections: [
            {
              title: 'Overdue Items',
              headers: matrix.headers,
              rows: matrix.rows,
            },
          ],
          filenameSuffix: filterParts.length > 0 ? 'filtered' : undefined,
        });
      } else if (routeId === 'reports-approvals') {
        if (filters.approvalMode === 'history') {
          const matrix = buildApprovalHistoryMatrix(approvalHistoryRows);
          downloadExecutiveReportPdf({
            reportKey: 'approval-history',
            title: 'Approval History Report',
            subtitle: 'Chronological log of approval reviews, returns, and sign-offs.',
            todayIso,
            filterSummary,
            badgeText: `${approvalHistoryRows.length} EVENTS`,
            kpis: pdfKpis,
            sections: [
              {
                title: 'Approval Log',
                headers: matrix.headers,
                rows: matrix.rows,
              },
            ],
            filenameSuffix: filterParts.length > 0 ? 'filtered' : undefined,
          });
        } else {
          const matrix = buildApprovalQueueMatrix(approvalQueueRows);
          downloadExecutiveReportPdf({
            reportKey: 'approval-queue',
            title: 'Approval Queue Report',
            subtitle: 'Tasks awaiting review sign-off, unverified completions, and incomplete closures.',
            todayIso,
            filterSummary,
            badgeText: `${approvalQueueRows.length} ITEMS`,
            kpis: pdfKpis,
            sections: [
              {
                title: 'Approval Queue',
                headers: matrix.headers,
                rows: matrix.rows,
              },
            ],
            filenameSuffix: filterParts.length > 0 ? 'filtered' : undefined,
          });
        }
      }
    } finally {
      setExportingPdf(false);
    }
  }

  function handleResetFilters() {
    setFilters(getDefaultReportFilters());
    setPage(1);
  }

  const reportColumnOptions = useMemo<ColumnOption[]>(() => {
    if (routeId === 'reports-tasks') {
      return [
        { id: 'task', label: t('reports.cols.task'), locked: true },
        { id: 'department', label: t('reports.cols.department') },
        { id: 'category', label: t('reports.cols.category') },
        { id: 'priority', label: t('reports.cols.priority') },
        { id: 'status', label: t('reports.cols.status') },
        { id: 'assignee', label: t('reports.cols.assignee') },
        { id: 'closedBy', label: t('reports.cols.closedBy') },
        { id: 'due', label: t('reports.cols.due') },
      ];
    }
    if (routeId === 'reports-employees') {
      return [
        { id: 'employee', label: t('reports.cols.employee'), locked: true },
        { id: 'department', label: t('reports.cols.department') },
        { id: 'early', label: t('reports.cols.early') },
        { id: 'notChecked', label: t('reports.cols.notChecked') },
        { id: 'closedInc', label: t('reports.cols.closedInc') },
      ];
    }
    if (routeId === 'reports-departments') {
      return [
        { id: 'department', label: t('reports.cols.department'), locked: true },
        { id: 'head', label: t('reports.cols.head') },
        { id: 'early', label: t('reports.cols.early') },
        { id: 'notChecked', label: t('reports.cols.notChecked') },
        { id: 'closedInc', label: t('reports.cols.closedInc') },
      ];
    }
    return [];
  }, [routeId, t]);

  function handleToggleReportCol(colId: string) {
    const allIds = reportColumnOptions.map((c) => c.id);
    const next = toggleColumnVisibility(hiddenCols, colId, allIds);
    writeHiddenColumns(reportColStorageKey, next);
    setHiddenColsByRoute((prev) => ({ ...prev, [routeId]: next }));
  }

  function handleResetReportCols() {
    writeHiddenColumns(reportColStorageKey, []);
    setHiddenColsByRoute((prev) => ({ ...prev, [routeId]: [] }));
  }

  const pagedTasks = useMemo(() => paginateRows(taskRows, page, pageSize), [taskRows, page, pageSize]);
  const pagedEmployees = useMemo(() => paginateRows(employeeRows, page, pageSize), [employeeRows, page, pageSize]);
  const pagedDepartments = useMemo(() => paginateRows(departmentRows, page, pageSize), [departmentRows, page, pageSize]);
  const pagedOverdue = useMemo(() => paginateRows(overdueRows, page, pageSize), [overdueRows, page, pageSize]);
  const pagedApprovalQueue = useMemo(() => paginateRows(approvalQueueRows, page, pageSize), [approvalQueueRows, page, pageSize]);
  const pagedApprovalHistory = useMemo(() => paginateRows(approvalHistoryRows, page, pageSize), [approvalHistoryRows, page, pageSize]);

  const showCategoryAndPreset = routeId === 'reports-tasks';
  const showPriority =
    routeId === 'reports-tasks' || routeId === 'reports-overdue' || routeId === 'reports-approvals';
  const showStatus =
    routeId === 'reports-tasks' ||
    (routeId === 'reports-approvals' && filters.approvalMode === 'queue');
  const showEmployee = routeId === 'reports-tasks' || routeId === 'reports-overdue';

  return (
    <div className="flex flex-col gap-5">
      {/* Print-only executive header */}
      <div className="hidden border-b border-sage-500 pb-3 print:block">
        <p className="font-display text-lg font-bold text-sage-900">
          {COMPANY_NAME} — {APP_NAME}
        </p>
        <p className="text-sm font-semibold text-sage-800">{t(`reports.tabs.${routeId}`)}</p>
        <p className="mt-0.5 text-xs text-sage-700">
          {t('reports.printMeta', { date: todayIso })}
          {dateRangeLabel
            ? ` · ${t('reports.printDateRange', { summary: dateRangeLabel })}`
            : ''}
          {customDateSummary
            ? ` · ${t('reports.printCustomDates', { summary: customDateSummary })}`
            : ''}
        </p>
      </div>

      {/* Screen Header */}
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('reports.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t(`reports.tabs.${routeId}`)}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t(`reports.subtitles.${routeId}`)}</p>
        </div>
        {viewMode === 'table' && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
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
              icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportCsv}
            >
              {t('reports.exportCsvBtn')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={exportingPdf}
              icon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportPdf}
            >
              {exportingPdf ? t('tasks.list.exportPdfGenerating') : t('reports.exportPdfBtn')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExportExcel}
            >
              {t('reports.exportExcelBtn')}
            </Button>
          </div>
        )}
      </div>

      <div className="no-print flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-sage-900">{t('reports.noticeStrong')}</strong>{' '}
          {t('reports.noticeBody')}
        </p>
      </div>

      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ReportsSubNav
          activeRouteId={routeId}
          onNavigate={(next) => {
            setViewMode('table');
            setPage(1);
            onNavigate(next);
          }}
        />
        <div
          role="group"
          aria-label={t('reports.modeAria')}
          className="inline-flex shrink-0 overflow-hidden rounded-lg border border-sage-500/80 bg-sage-300/70 p-0.5"
        >
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              viewMode === 'table'
                ? 'bg-white text-dusad-green-700 shadow-xs'
                : 'text-sage-800 hover:text-sage-900'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('reports.modeReport')}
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
            {t('reports.modeDaily')}
          </button>
        </div>
      </div>

      {/* Filters Toolbar (kept visible for both table and daily summary so Custom Dates stay unified) */}
      <Surface className="no-print p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <label htmlFor="report-search" className="sr-only">
                {t('reports.searchLabel')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="report-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder={t('reports.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {viewMode === 'table' && routeId === 'reports-approvals' && (
                <div className="inline-flex overflow-hidden rounded-lg border border-sage-500/70 bg-sage-300/70 p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((p) => ({ ...p, approvalMode: 'queue' as ApprovalReportMode }))
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
                      filters.approvalMode === 'queue'
                        ? 'bg-white text-dusad-green-700 shadow-xs'
                        : 'text-sage-800 hover:text-sage-900'
                    }`}
                  >
                    {t('reports.approvalQueueMode')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((p) => ({ ...p, approvalMode: 'history' as ApprovalReportMode }))
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
                      filters.approvalMode === 'history'
                        ? 'bg-white text-dusad-green-700 shadow-xs'
                        : 'text-sage-800 hover:text-sage-900'
                    }`}
                  >
                    {t('reports.approvalHistoryMode')}
                  </button>
                </div>
              )}
              {viewMode === 'table' && reportColumnOptions.length > 0 && (
                <ColumnToggleMenu
                  columns={reportColumnOptions}
                  hiddenColumnIds={hiddenCols}
                  onToggleColumn={handleToggleReportCol}
                  onReset={handleResetReportCols}
                  testId="reports-column-toggle"
                />
              )}
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleResetFilters}
              >
                {t('reports.resetBtn')}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label={t('reports.cols.department')}
              value={effectiveDepartmentId}
              onChange={(e) => {
                const nextDept = e.target.value;
                setFilters((p) => {
                  const keepEmp =
                    nextDept === 'All' ||
                    p.employeeId === 'All' ||
                    dataset.employees.some(
                      (emp) => emp.id === p.employeeId && emp.departmentId === nextDept
                    );
                  return {
                    ...p,
                    departmentId: nextDept,
                    employeeId: keepEmp ? p.employeeId : 'All',
                  };
                });
              }}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('reports.allDepartments')}</option>
              {dataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            {viewMode === 'table' && showEmployee && (
              <select
                aria-label={t('reports.cols.employee')}
                value={effectiveEmployeeId}
                onChange={(e) => setFilters((p) => ({ ...p, employeeId: e.target.value }))}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">{t('reports.allEmployees')}</option>
                {departmentEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            )}

            {viewMode === 'table' && showCategoryAndPreset && (
              <select
                aria-label={t('reports.cols.category')}
                value={filters.category}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, category: e.target.value as 'All' | TaskCategory }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">{t('reports.allCategories')}</option>
                <option value="Daily">{getTaskCategoryLabel(language, 'Daily')}</option>
                <option value="Weekly">{getTaskCategoryLabel(language, 'Weekly')}</option>
                <option value="Monthly">{getTaskCategoryLabel(language, 'Monthly')}</option>
                <option value="Other">{getTaskCategoryLabel(language, 'Other')}</option>
              </select>
            )}

            {viewMode === 'table' && showPriority && (
              <select
                aria-label={t('reports.cols.priority')}
                value={filters.priority}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, priority: e.target.value as 'All' | TaskPriority }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">{t('reports.allPriorities')}</option>
                <option value="High">{getTaskPriorityLabel(language, 'High')}</option>
                <option value="Medium">{getTaskPriorityLabel(language, 'Medium')}</option>
                <option value="Low">{getTaskPriorityLabel(language, 'Low')}</option>
              </select>
            )}

            {viewMode === 'table' && showStatus && (
              <select
                aria-label={t('reports.cols.status')}
                value={filters.status}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, status: e.target.value as 'All' | TaskStatus }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="All">{t('reports.allStatuses')}</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {getTaskStatusLabel(language, s)}
                  </option>
                ))}
              </select>
            )}

          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <DateRangePicker
                idPrefix="reports-date-range"
                from={filters.dateFrom}
                to={filters.dateTo}
                todayIso={todayIso}
                onChange={({ from, to }) =>
                  setFilters((p) => ({ ...p, dateFrom: from, dateTo: to }))
                }
              />
              <CustomDateFilter
                idPrefix="reports-custom-dates"
                value={filters.customDates ?? createEmptyCustomDateSelection()}
                onApply={(next) => setFilters((p) => ({ ...p, customDates: next }))}
                onReset={() =>
                  setFilters((p) => ({
                    ...p,
                    customDates: createEmptyCustomDateSelection(),
                  }))
                }
              />
            </div>
            {viewMode === 'table' && showCategoryAndPreset && (
              <select
                aria-label={t('reports.presetLabel')}
                value={filters.preset}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, preset: e.target.value as TaskReportPreset }))
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="all">{t('reports.presets.all')}</option>
                <option value="completed_verified">{t('reports.presets.completed_verified')}</option>
                <option value="not_checked">{t('reports.presets.not_checked')}</option>
                <option value="early_completed">{t('reports.presets.early_completed')}</option>
                <option value="closed_incomplete">{t('reports.presets.closed_incomplete')}</option>
                <option value="high_open">{t('reports.presets.high_open')}</option>
                <option value="submitted">{t('reports.presets.submitted')}</option>
              </select>
            )}
          </div>
          {hasInvalidDateRange && (
            <p role="alert" className="text-xs font-medium text-status-danger">
              {t('reports.invalidDateRange', { from: filters.dateFrom, to: filters.dateTo })}
            </p>
          )}
        </div>
      </Surface>

      {viewMode === 'daily' ? (
        <DailySummaryPanel
          dataset={dataset}
          tasksScope={authorisedTasks}
          todayIso={todayIso}
          dateFrom={effectiveFilters.dateFrom}
          dateTo={effectiveFilters.dateTo}
          customDates={effectiveFilters.customDates}
          departmentId={effectiveDepartmentId}
          onOpenTask={onOpenTask}
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {kpis.map((kpi) => (
              <Surface key={kpi.label} className="relative overflow-hidden p-4">
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${kpi.bar}`} />
                <p className="text-xs font-medium text-sage-700">{kpi.label}</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
                  {kpi.value}
                </p>
                <p className="mt-0.5 text-[11px] text-sage-700">{kpi.sub}</p>
              </Surface>
            ))}
          </div>

          {routeId === 'reports-tasks' && <ReportsDistributionCharts tasks={taskRows} />}

          {/* Report Table Body */}
          <Surface className="overflow-hidden">
            {routeId === 'reports-tasks' &&
              (taskRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.tasksTitle')}
                  description={t('reports.empty.tasksDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                          <th className="px-4 py-3">{t('reports.cols.task')}</th>
                          {isColVisible('department') && (
                            <th className="px-3 py-3">{t('reports.cols.department')}</th>
                          )}
                          {isColVisible('category') && (
                            <th className="whitespace-nowrap px-3 py-3">{t('reports.cols.category')}</th>
                          )}
                          {isColVisible('priority') && (
                            <th className="whitespace-nowrap px-3 py-3">{t('reports.cols.priority')}</th>
                          )}
                          {isColVisible('status') && (
                            <th className="whitespace-nowrap px-3 py-3">{t('reports.cols.status')}</th>
                          )}
                          {isColVisible('assignee') && (
                            <th className="px-3 py-3">{t('reports.cols.assignee')}</th>
                          )}
                          {isColVisible('closedBy') && (
                            <th className="whitespace-nowrap px-3 py-3">{t('reports.cols.closedBy')}</th>
                          )}
                          {isColVisible('due') && (
                            <th className="whitespace-nowrap px-4 py-3 text-right">{t('reports.cols.due')}</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-500/45">
                        {pagedTasks.items.map((task) => {
                          const closure = resolveClosureDisplay(task);
                          return (
                            <tr key={task.id} className="transition-colors hover:bg-sage-100/70">
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => onOpenTask(task)}
                                  className="group text-left focus:outline-none focus-visible:underline"
                                >
                                  <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                                    {task.id}
                                  </span>
                                  <span className="block min-w-[170px] max-w-[260px] text-sm font-medium leading-snug text-sage-900 group-hover:text-dusad-green-700">
                                    {task.title}
                                  </span>
                                </button>
                              </td>
                              {isColVisible('department') && (
                                <td className="px-3 py-3 text-xs text-sage-800">
                                  {deptMap.get(task.departmentId) ?? task.departmentId}
                                  {task.subDepartment ? ` · ${task.subDepartment}` : ''}
                                </td>
                              )}
                              {isColVisible('category') && (
                                <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                                  {getTaskCategoryLabel(language, task.category)}
                                </td>
                              )}
                              {isColVisible('priority') && (
                                <td className="whitespace-nowrap px-3 py-3 text-xs font-medium text-sage-800">
                                  {getTaskPriorityLabel(language, task.priority)}
                                </td>
                              )}
                              {isColVisible('status') && (
                                <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                                  <span
                                    className={
                                      isClosedIncompleteTask(task)
                                        ? 'font-semibold text-status-danger'
                                        : ''
                                    }
                                  >
                                    {getTaskStatusLabel(language, task.status)}
                                  </span>
                                  {task.status === 'Completed' && (
                                    <span className="ml-1 text-[11px] text-sage-700">
                                      ({task.verifiedApproved
                                        ? t('reports.verifiedTag')
                                        : t('reports.notCheckedTag')})
                                    </span>
                                  )}
                                </td>
                              )}
                              {isColVisible('assignee') && (
                                <td className="px-3 py-3 text-xs text-sage-800">
                                  {empMap.get(task.assigneeId) ?? t('tasks.common.unassigned')}
                                </td>
                              )}
                              {isColVisible('closedBy') && (
                                <td className="px-3 py-3 text-xs">
                                  {closure ? (
                                    <div>
                                      <span
                                        className={
                                          closure.isHistoricalUnknown
                                            ? 'italic text-sage-700'
                                            : 'font-medium text-sage-900'
                                        }
                                      >
                                        {closure.closedByName}
                                      </span>
                                      <span className="block font-mono text-[10px] text-sage-700">
                                        {closure.closedDate}
                                        {closure.closedTime !== 'Not Available'
                                          ? ` · ${closure.closedTime}`
                                          : ''}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-sage-700/60">—</span>
                                  )}
                                </td>
                              )}
                              {isColVisible('due') && (
                                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-700">
                                  {task.dueDate}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ul className="divide-y divide-sage-500/45 md:hidden">
                    {pagedTasks.items.map((task) => {
                      const closure = resolveClosureDisplay(task);
                      return (
                        <li key={task.id} className="p-4">
                          <button
                            type="button"
                            onClick={() => onOpenTask(task)}
                            className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sage-700">
                              {task.id} · {getTaskCategoryLabel(language, task.category)} · {getTaskPriorityLabel(language, task.priority)}
                            </span>
                            <span className="text-sm font-semibold text-sage-900">{task.title}</span>
                            <span className="text-xs text-sage-700">
                              {deptMap.get(task.departmentId) ?? task.departmentId} · {getTaskStatusLabel(language, task.status)}{' '}
                              · {task.dueDate}
                            </span>
                            {closure && (
                              <span className="text-[11px] text-sage-700">
                                {t('reports.cols.closedBy')}: {closure.closedByName} (
                                {closure.closedDate})
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <TablePaginationBar
                    meta={pagedTasks.meta}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
                      setPage(1);
                    }}
                    testIdPrefix="reports-tasks-pagination"
                  />
                </>
              ))}

            {routeId === 'reports-employees' &&
              (employeeRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.employeesTitle')}
                  description={t('reports.empty.employeesDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                          <th className="px-4 py-3">{t('reports.cols.employee')}</th>
                          {isColVisible('department') && (
                            <th className="px-3 py-3">{t('reports.cols.department')}</th>
                          )}
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.total')}</th>
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.open')}</th>
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.completedVer')}</th>
                          {isColVisible('early') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.early')}</th>
                          )}
                          {isColVisible('notChecked') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.notChecked')}</th>
                          )}
                          {isColVisible('closedInc') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.closedInc')}</th>
                          )}
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.overdue')}</th>
                          <th className="px-4 py-3 text-right">{t('reports.cols.compPct')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-500/45">
                        {pagedEmployees.items.map((row) => (
                          <tr key={row.employeeId} className="transition-colors hover:bg-sage-100/70">
                            <td className="px-4 py-3">
                              <p className="font-medium text-sage-900">{row.name}</p>
                              <p className="text-[11px] text-sage-700">
                                {row.employeeCode} · {row.designation}
                              </p>
                            </td>
                            {isColVisible('department') && (
                              <td className="px-3 py-3 text-xs text-sage-800">{row.departmentName}</td>
                            )}
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                              {row.metrics.total}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.metrics.open}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.metrics.completed} / {row.metrics.verifiedApproved}
                            </td>
                            {isColVisible('early') && (
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                                {row.metrics.earlyCompleted}
                              </td>
                            )}
                            {isColVisible('notChecked') && (
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.notChecked > 0
                                    ? 'font-semibold text-dusad-warm-700'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.notChecked}
                              </td>
                            )}
                            {isColVisible('closedInc') && (
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.rejectedIncomplete > 0
                                    ? 'font-semibold text-status-danger'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.rejectedIncomplete}
                              </td>
                            )}
                            <td
                              className={`px-2.5 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                                row.metrics.overdue > 0 ? 'text-status-danger' : 'text-sage-700'
                              }`}
                            >
                              {row.metrics.overdue}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                              {row.metrics.completionRate}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="divide-y divide-sage-500/45 md:hidden">
                    {pagedEmployees.items.map((row) => (
                      <li key={row.employeeId} className="flex flex-col gap-1 p-4">
                        <p className="text-sm font-semibold text-sage-900">{row.name}</p>
                        <p className="text-xs text-sage-700">
                          {row.departmentName} · {row.designation}
                        </p>
                        <p className="font-mono text-xs tabular-nums text-sage-800">
                          Total {row.metrics.total} · Done {row.metrics.completed}/
                          {row.metrics.verifiedApproved} · Early {row.metrics.earlyCompleted} · Not
                          Chk. {row.metrics.notChecked} · Inc. {row.metrics.rejectedIncomplete} ·
                          Overdue {row.metrics.overdue} · {row.metrics.completionRate}%
                        </p>
                      </li>
                    ))}
                  </ul>
                  <TablePaginationBar
                    meta={pagedEmployees.meta}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
                      setPage(1);
                    }}
                    testIdPrefix="reports-employees-pagination"
                  />
                </>
              ))}

            {routeId === 'reports-departments' &&
              (departmentRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.departmentsTitle')}
                  description={t('reports.empty.departmentsDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                          <th className="px-4 py-3">{t('reports.cols.department')}</th>
                          {isColVisible('head') && (
                            <th className="px-3 py-3">{t('reports.cols.head')}</th>
                          )}
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.staff')}</th>
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.total')}</th>
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.open')}</th>
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.completedVer')}</th>
                          {isColVisible('early') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.early')}</th>
                          )}
                          {isColVisible('notChecked') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.notChecked')}</th>
                          )}
                          {isColVisible('closedInc') && (
                            <th className="px-2.5 py-3 text-right">{t('reports.cols.closedInc')}</th>
                          )}
                          <th className="px-2.5 py-3 text-right">{t('reports.cols.overdue')}</th>
                          <th className="px-4 py-3 text-right">{t('reports.cols.compPct')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-500/45">
                        {pagedDepartments.items.map((row) => (
                          <tr
                            key={row.departmentId}
                            className="transition-colors hover:bg-sage-100/70"
                          >
                            <td className="px-4 py-3 font-medium text-sage-900">
                              {row.departmentName}
                            </td>
                            {isColVisible('head') && (
                              <td className="px-3 py-3 text-xs text-sage-800">{row.headName}</td>
                            )}
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.activeStaff}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-900">
                              {row.metrics.total}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.metrics.open}
                            </td>
                            <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.metrics.completed} / {row.metrics.verifiedApproved}
                            </td>
                            {isColVisible('early') && (
                              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-dusad-green-700">
                                {row.metrics.earlyCompleted}
                              </td>
                            )}
                            {isColVisible('notChecked') && (
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.notChecked > 0
                                    ? 'font-semibold text-dusad-warm-700'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.notChecked}
                              </td>
                            )}
                            {isColVisible('closedInc') && (
                              <td
                                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                                  row.metrics.rejectedIncomplete > 0
                                    ? 'font-semibold text-status-danger'
                                    : 'text-sage-700'
                                }`}
                              >
                                {row.metrics.rejectedIncomplete}
                              </td>
                            )}
                            <td
                              className={`px-2.5 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                                row.metrics.overdue > 0 ? 'text-status-danger' : 'text-sage-700'
                              }`}
                            >
                              {row.metrics.overdue}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                              {row.metrics.completionRate}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="divide-y divide-sage-500/45 md:hidden">
                    {pagedDepartments.items.map((row) => (
                      <li key={row.departmentId} className="flex flex-col gap-1 p-4">
                        <p className="text-sm font-semibold text-sage-900">{row.departmentName}</p>
                        <p className="text-xs text-sage-700">
                          Head: {row.headName} · {row.activeStaff} active staff
                        </p>
                        <p className="font-mono text-xs tabular-nums text-sage-800">
                          Total {row.metrics.total} · Done {row.metrics.completed}/
                          {row.metrics.verifiedApproved} · Early {row.metrics.earlyCompleted} · Not
                          Chk. {row.metrics.notChecked} · Inc. {row.metrics.rejectedIncomplete} ·
                          Overdue {row.metrics.overdue} · {row.metrics.completionRate}%
                        </p>
                      </li>
                    ))}
                  </ul>
                  <TablePaginationBar
                    meta={pagedDepartments.meta}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
                      setPage(1);
                    }}
                    testIdPrefix="reports-departments-pagination"
                  />
                </>
              ))}

            {routeId === 'reports-overdue' &&
              (overdueRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.overdueTitle')}
                  description={t('reports.empty.overdueDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                          <th className="px-4 py-3">{t('reports.cols.task')}</th>
                          <th className="px-4 py-3">{t('reports.cols.department')}</th>
                          <th className="px-4 py-3">{t('reports.cols.priority')}</th>
                          <th className="px-4 py-3">{t('reports.cols.assignee')}</th>
                          <th className="whitespace-nowrap px-4 py-3">{t('reports.cols.dueDate')}</th>
                          <th className="whitespace-nowrap px-4 py-3 text-right">
                            {t('reports.cols.daysOverdue')}
                          </th>
                          <th className="whitespace-nowrap px-4 py-3 text-right">
                            {t('reports.cols.progress')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-500/45">
                        {pagedOverdue.items.map((row) => (
                          <tr key={row.task.id} className="transition-colors hover:bg-sage-100/70">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => onOpenTask(row.task)}
                                className="group text-left focus:outline-none focus-visible:underline"
                              >
                                <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                                  {row.task.id}
                                </span>
                                <span className="block min-w-[200px] max-w-[340px] font-medium leading-snug text-sage-900 group-hover:text-dusad-green-700">
                                  {row.task.title}
                                </span>
                              </button>
                            </td>
                            <td className="px-4 py-3 text-xs text-sage-800">{row.departmentName}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-sage-800">
                              {row.task.priority}
                            </td>
                            <td className="px-4 py-3 text-xs text-sage-800">{row.assigneeName}</td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-sage-700">
                              {row.task.dueDate}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-status-danger">
                              {row.daysOverdue}d
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-800">
                              {row.task.progressPercent}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="divide-y divide-sage-500/45 md:hidden">
                    {pagedOverdue.items.map((row) => (
                      <li key={row.task.id} className="p-4">
                        <button
                          type="button"
                          onClick={() => onOpenTask(row.task)}
                          className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-sage-700">
                              {row.task.id} · {row.task.priority}
                            </span>
                            <span className="font-mono text-xs font-semibold tabular-nums text-status-danger">
                              {row.daysOverdue}d overdue
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-sage-900">
                            {row.task.title}
                          </span>
                          <span className="text-xs text-sage-700">
                            {row.assigneeName} · {row.departmentName} · Due {row.task.dueDate}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <TablePaginationBar
                    meta={pagedOverdue.meta}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
                      setPage(1);
                    }}
                    testIdPrefix="reports-overdue-pagination"
                  />
                </>
              ))}

            {routeId === 'reports-approvals' &&
              filters.approvalMode === 'queue' &&
              (approvalQueueRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.approvalsTitle')}
                  description={t('reports.empty.approvalsDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                          <th className="px-4 py-3">{t('reports.cols.task')}</th>
                          <th className="px-3 py-3">{t('reports.cols.department')}</th>
                          <th className="px-3 py-3">{t('reports.cols.queueState')}</th>
                          <th className="px-3 py-3">{t('reports.cols.assignee')}</th>
                          <th className="px-3 py-3">{t('reports.cols.reviewer')}</th>
                          <th className="px-3 py-3">{t('reports.cols.closedBy')}</th>
                          <th className="px-4 py-3 text-right">{t('reports.cols.due')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-500/45">
                        {pagedApprovalQueue.items.map((row) => {
                          const closure = resolveClosureDisplay(row.task);
                          return (
                            <tr
                              key={row.task.id}
                              className="transition-colors hover:bg-sage-100/70"
                            >
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => onOpenTask(row.task)}
                                  className="group text-left focus:outline-none focus-visible:underline"
                                >
                                  <span className="font-mono text-[11px] font-semibold text-sage-700 group-hover:text-dusad-green-700">
                                    {row.task.id}
                                  </span>
                                  <span className="block max-w-[240px] truncate font-medium text-sage-900 group-hover:text-dusad-green-700">
                                    {row.task.title}
                                  </span>
                                </button>
                              </td>
                              <td className="px-3 py-3 text-xs text-sage-800">
                                {row.departmentName}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                                <span
                                  className={
                                    row.queueState === 'Closed But Incomplete'
                                      ? 'font-semibold text-status-danger'
                                      : row.queueState === 'Unverified Completed'
                                        ? 'font-semibold text-dusad-warm-700'
                                        : 'text-sage-900'
                                  }
                                >
                                  {row.queueState === 'Unverified Completed'
                                    ? t('reports.notCheckedTag')
                                    : row.queueState}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-xs text-sage-800">
                                {row.assigneeName}
                              </td>
                              <td className="px-3 py-3 text-xs text-sage-800">
                                {row.reviewerName}
                              </td>
                              <td className="px-3 py-3 text-xs">
                                {closure ? (
                                  <div>
                                    <span
                                      className={
                                        closure.isHistoricalUnknown
                                          ? 'italic text-sage-700'
                                          : 'font-medium text-sage-900'
                                      }
                                    >
                                      {closure.closedByName}
                                    </span>
                                    <span className="block font-mono text-[10px] text-sage-700">
                                      {closure.closedDate}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-sage-700/60">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-sage-700">
                                {row.task.dueDate}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ul className="divide-y divide-sage-500/45 md:hidden">
                    {pagedApprovalQueue.items.map((row) => {
                      const closure = resolveClosureDisplay(row.task);
                      return (
                        <li key={row.task.id} className="p-4">
                          <button
                            type="button"
                            onClick={() => onOpenTask(row.task)}
                            className="flex w-full flex-col gap-1 text-left focus:outline-none focus-visible:underline"
                          >
                            <span className="font-mono text-[11px] font-semibold text-sage-700">
                              {row.task.id} ·{' '}
                              {row.queueState === 'Unverified Completed'
                                ? t('reports.notCheckedTag')
                                : row.queueState}
                            </span>
                            <span className="text-sm font-semibold text-sage-900">
                              {row.task.title}
                            </span>
                            <span className="text-xs text-sage-700">
                              Reviewer: {row.reviewerName} · Due {row.task.dueDate}
                            </span>
                            {closure && (
                              <span className="text-[11px] text-sage-700">
                                {t('reports.cols.closedBy')}: {closure.closedByName} (
                                {closure.closedDate})
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <TablePaginationBar
                    meta={pagedApprovalQueue.meta}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
                      setPage(1);
                    }}
                    testIdPrefix="reports-approval-queue-pagination"
                  />
                </>
              ))}

            {routeId === 'reports-approvals' &&
              filters.approvalMode === 'history' &&
              (approvalHistoryRows.length === 0 ? (
                <EmptyState
                  title={t('reports.empty.historyTitle')}
                  description={t('reports.empty.historyDesc')}
                  actionLabel={t('reports.empty.resetAction')}
                  onAction={handleResetFilters}
                />
              ) : (
                <>
                <ul className="divide-y divide-sage-500/45">
                  {pagedApprovalHistory.items.map((act) => {
                    const targetTask = act.taskId ? taskMap.get(act.taskId) : undefined;
                    return (
                      <li
                        key={act.id}
                        className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-semibold text-sage-900">{act.action}</span>
                            {act.taskId &&
                              (targetTask ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenTask(targetTask)}
                                  className="font-mono font-semibold text-dusad-green-700 hover:underline focus:outline-none focus-visible:underline"
                                >
                                  {act.taskId}
                                </button>
                              ) : (
                                <span className="font-mono font-semibold text-sage-700">
                                  {act.taskId}
                                </span>
                              ))}
                            <span className="text-sage-700/60">·</span>
                            <span className="text-sage-800">{act.actorName}</span>
                          </div>
                          <p className="mt-1 text-sm text-sage-800">{act.detail}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-sage-700">
                          {act.timestamp}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <TablePaginationBar
                  meta={pagedApprovalHistory.meta}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(next) => {
                    setPageSize(next);
                    setPage(1);
                  }}
                  testIdPrefix="reports-approval-history-pagination"
                />
                </>
              ))}
          </Surface>
        </>
      )}
    </div>
  );
}
