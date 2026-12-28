import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME, COMPANY_NAME } from '../constants/foundation';
import { sanitizePdfText } from './pdfText';
export { sanitizePdfText };
import type {
  CustomDateSelection,
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/domain';
import { formatCustomDateSummary, isCustomDateSelectionActive } from './customDates';
import { formatDateRangeLabel } from './dateRange';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask } from './foundationSchema';
import { getDependencyState } from './productivity';

export interface TaskPdfFilterContext {
  searchQuery: string;
  departmentId: string;
  category: 'All' | TaskCategory;
  priority: 'All' | TaskPriority;
  status: 'All' | TaskStatus;
  blockedOnly: boolean;
  dateFrom?: string;
  dateTo?: string;
  customDates?: CustomDateSelection;
}

export interface TaskPdfBreakdownItem {
  label: string;
  count: number;
  percent: number;
}

export interface TaskPdfSummaryStats {
  total: number;
  open: number;
  inProgress: number;
  underReview: number;
  completed: number;
  verified: number;
  closedIncomplete: number;
  overdue: number;
  highPriority: number;
  avgProgressPercent: number;
  statusBreakdown: TaskPdfBreakdownItem[];
  priorityBreakdown: TaskPdfBreakdownItem[];
}

export interface TaskPdfRowData {
  id: string;
  title: string;
  department: string;
  assignee: string;
  category: string;
  priority: TaskPriority;
  status: string;
  dueDate: string;
  dueTime: string;
  progressPercent: number;
  notes: string;
  isOverdue: boolean;
  isBlocked: boolean;
  isClosedIncomplete: boolean;
}

export interface TasksPdfReportData {
  companyName: string;
  appName: string;
  reportTitle: string;
  viewSubtitle: string;
  generatedDate: string;
  isFiltered: boolean;
  filterLabels: string[];
  filename: string;
  stats: TaskPdfSummaryStats;
  rows: TaskPdfRowData[];
}

export interface GenerateTasksPdfParams {
  title: string;
  subtitle: string;
  tasks: TaskRecord[];
  dataset: DemoDataset;
  todayIso: string;
  filters: TaskPdfFilterContext;
  isFiltered: boolean;
}

const PDF_COLORS = {
  deepPine: [15, 41, 26] as [number, number, number],
  brandGreen: [0, 138, 46] as [number, number, number],
  greenDark: [0, 107, 35] as [number, number, number],
  greenSoft: [228, 245, 233] as [number, number, number],
  sageBg: [247, 251, 248] as [number, number, number],
  sageBorder: [207, 224, 212] as [number, number, number],
  textHeading: [17, 36, 24] as [number, number, number],
  textBody: [59, 82, 68] as [number, number, number],
  textMuted: [100, 122, 109] as [number, number, number],
  danger: [237, 50, 55] as [number, number, number],
  dangerSoft: [254, 238, 238] as [number, number, number],
  warning: [220, 110, 30] as [number, number, number],
  warningSoft: [255, 242, 230] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};



export function buildTasksPdfFilename(
  viewTitle: string,
  todayIso: string,
  isFiltered = false
): string {
  const slug = viewTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const safeBase = slug || 'tasks';
  const safeDate = isValidIsoDate(todayIso) ? todayIso : 'report';
  const filterSuffix = isFiltered ? '-filtered' : '';
  return `dusad-${safeBase}-summary${filterSuffix}-${safeDate}.pdf`;
}

export function buildActiveFilterLabels(
  filters: TaskPdfFilterContext,
  dataset: DemoDataset
): string[] {
  const labels: string[] = [];
  const trimmedSearch = filters.searchQuery.trim();
  if (trimmedSearch) {
    labels.push(`Search: "${sanitizePdfText(trimmedSearch)}"`);
  }
  if (filters.departmentId !== 'all') {
    const deptName =
      dataset.departments.find((d) => d.id === filters.departmentId)?.name ??
      filters.departmentId;
    labels.push(`Department: ${sanitizePdfText(deptName)}`);
  }
  if (filters.category !== 'All') {
    labels.push(`Category: ${filters.category}`);
  }
  if (filters.priority !== 'All') {
    labels.push(`Priority: ${filters.priority}`);
  }
  if (filters.status !== 'All') {
    labels.push(`Status: ${filters.status}`);
  }
  if (filters.blockedOnly) {
    labels.push('Blocked Only: Yes');
  }
  if (filters.dateFrom || filters.dateTo) {
    const rangeSummary = formatDateRangeLabel(filters.dateFrom ?? '', filters.dateTo ?? '', 'en');
    if (rangeSummary) {
      labels.push(`Date Range: ${sanitizePdfText(rangeSummary)}`);
    }
  }
  if (isCustomDateSelectionActive(filters.customDates)) {
    const dateSummary = formatCustomDateSummary(filters.customDates, 'en', 4);
    if (dateSummary) {
      labels.push(`Dates: ${sanitizePdfText(dateSummary)}`);
    }
  }
  return labels;
}

export function computeTaskPdfSummaryStats(
  tasks: TaskRecord[],
  todayIso: string
): TaskPdfSummaryStats {
  const total = tasks.length;
  let open = 0;
  let inProgress = 0;
  let underReview = 0;
  let completed = 0;
  let verified = 0;
  let closedIncomplete = 0;
  let overdue = 0;
  let highPriority = 0;
  let progressSum = 0;

  const statusCounts = new Map<string, number>();
  const priorityCounts: Record<TaskPriority, number> = {
    High: 0,
    Medium: 0,
    Low: 0,
  };

  for (const task of tasks) {
    const closedInc = isClosedIncompleteTask(task);
    const taskOverdue = isTaskOverdue(task, todayIso) && !closedInc;
    progressSum += Number.isFinite(task.progressPercent) ? task.progressPercent : 0;

    if (task.priority === 'High') highPriority += 1;
    priorityCounts[task.priority] = (priorityCounts[task.priority] ?? 0) + 1;

    if (closedInc) {
      closedIncomplete += 1;
      statusCounts.set('Closed But Incomplete', (statusCounts.get('Closed But Incomplete') ?? 0) + 1);
    } else {
      statusCounts.set(task.status, (statusCounts.get(task.status) ?? 0) + 1);
      if (task.status === 'Completed') {
        completed += 1;
        if (task.verifiedApproved) verified += 1;
      } else {
        open += 1;
        if (task.status === 'In Progress') inProgress += 1;
        if (task.status === 'Under Review') underReview += 1;
      }
    }

    if (taskOverdue) overdue += 1;
  }

  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  const statusBreakdown: TaskPdfBreakdownItem[] = Array.from(statusCounts.entries())
    .map(([label, count]) => ({ label, count, percent: pct(count) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const priorityBreakdown: TaskPdfBreakdownItem[] = (['High', 'Medium', 'Low'] as TaskPriority[]).map(
    (p) => ({
      label: p,
      count: priorityCounts[p],
      percent: pct(priorityCounts[p]),
    })
  );

  return {
    total,
    open,
    inProgress,
    underReview,
    completed,
    verified,
    closedIncomplete,
    overdue,
    highPriority,
    avgProgressPercent: total > 0 ? Math.round(progressSum / total) : 0,
    statusBreakdown,
    priorityBreakdown,
  };
}

export function buildTasksPdfReportData(params: GenerateTasksPdfParams): TasksPdfReportData {
  const { title, subtitle, tasks, dataset, todayIso, filters, isFiltered } = params;
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));

  const safeDate = isValidIsoDate(todayIso) ? todayIso : 'N/A';
  const filterLabels = buildActiveFilterLabels(filters, dataset);
  const stats = computeTaskPdfSummaryStats(tasks, todayIso);

  const rows: TaskPdfRowData[] = tasks.map((task) => {
    const deptName = deptMap.get(task.departmentId) ?? task.departmentId;
    const deptLabel = task.subDepartment ? `${deptName} / ${task.subDepartment}` : deptName;
    const assigneeName = empMap.get(task.assigneeId) ?? 'Unassigned';
    const isClosedInc = isClosedIncompleteTask(task);
    const overdue = isTaskOverdue(task, todayIso) && !isClosedInc;
    const blocked = getDependencyState(task, dataset.tasks).isBlocked;

    const noteTags: string[] = [];
    if (isClosedInc) {
      noteTags.push('Closed Incomplete');
    } else if (task.status === 'Completed') {
      if (task.verifiedApproved) noteTags.push('Verified');
      else noteTags.push('Unverified');
      if (task.completedAt && isValidIsoDate(task.completedAt) && isValidIsoDate(task.dueDate)) {
        if (task.completedAt < task.dueDate) noteTags.push('Early');
        else if (task.completedAt === task.dueDate) noteTags.push('On Time');
        else noteTags.push('Late');
      }
    } else if (overdue) {
      noteTags.push('Overdue');
    }
    if (blocked) noteTags.push('Blocked');

    return {
      id: task.id,
      title: sanitizePdfText(task.title),
      department: sanitizePdfText(deptLabel),
      assignee: sanitizePdfText(assigneeName),
      category: task.category,
      priority: task.priority,
      status: isClosedInc ? 'Closed But Incomplete' : task.status,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      progressPercent: task.progressPercent,
      notes: noteTags.join(' | ') || '-',
      isOverdue: overdue,
      isBlocked: blocked,
      isClosedIncomplete: isClosedInc,
    };
  });

  return {
    companyName: COMPANY_NAME,
    appName: APP_NAME,
    reportTitle: sanitizePdfText(title) || 'Task Summary Report',
    viewSubtitle: sanitizePdfText(subtitle),
    generatedDate: safeDate,
    isFiltered,
    filterLabels,
    filename: buildTasksPdfFilename(title, todayIso, isFiltered),
    stats,
    rows,
  };
}

function drawFooter(doc: jsPDF, data: TasksPdfReportData): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...PDF_COLORS.sageBorder);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text(
      `${data.appName} | ${data.companyName} | Local Browser Summary Export | Generated ${data.generatedDate}`,
      marginX,
      pageHeight - 5.5
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }
}

export function generateTasksSummaryPdf(params: GenerateTasksPdfParams): jsPDF {
  const data = buildTasksPdfReportData(params);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: `${data.reportTitle} — Summary Report`,
    subject: `${data.companyName} filtered task summary (${data.stats.total} tasks)`,
    creator: data.appName,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  // Top brand accent strip
  doc.setFillColor(...PDF_COLORS.brandGreen);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  // Letterhead
  let y = 11.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.greenDark);
  doc.text(`${data.companyName}  •  ${data.appName}`, marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.textMuted);
  doc.text(`Generated: ${data.generatedDate}`, pageWidth - marginX, y, { align: 'right' });

  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...PDF_COLORS.deepPine);
  doc.text(`${data.reportTitle} — Summary Report`, marginX, y);

  // Scope pill on right
  const badgeText = data.isFiltered
    ? `FILTERED (${data.stats.total})`
    : `ALL VISIBLE (${data.stats.total})`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const badgeW = doc.getTextWidth(badgeText) + 7;
  doc.setFillColor(...(data.isFiltered ? PDF_COLORS.warningSoft : PDF_COLORS.greenSoft));
  doc.setDrawColor(...(data.isFiltered ? PDF_COLORS.warning : PDF_COLORS.brandGreen));
  doc.setLineWidth(0.25);
  doc.roundedRect(pageWidth - marginX - badgeW, y - 5, badgeW, 6.5, 1.5, 1.5, 'FD');
  doc.setTextColor(...(data.isFiltered ? PDF_COLORS.warning : PDF_COLORS.greenDark));
  doc.text(badgeText, pageWidth - marginX - badgeW / 2, y - 0.6, { align: 'center' });

  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.textBody);
  doc.text(
    data.viewSubtitle || 'Operational task list summary exported from current view filters.',
    marginX,
    y
  );

  // Active filters strip
  y += 4;
  const filterText =
    data.filterLabels.length > 0
      ? data.filterLabels.join('   |   ')
      : 'None (showing all authorised tasks in this view)';
  const wrappedFilters = doc.splitTextToSize(`Active Filters: ${filterText}`, contentWidth - 6);
  const filterBoxH = Math.max(7.5, wrappedFilters.length * 3.8 + 3.2);

  doc.setFillColor(...PDF_COLORS.sageBg);
  doc.setDrawColor(...PDF_COLORS.sageBorder);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentWidth, filterBoxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...PDF_COLORS.textBody);
  doc.text(wrappedFilters, marginX + 3, y + 4.7);

  y += filterBoxH + 4;

  // 6-card KPI Summary Row
  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    accent: [number, number, number];
  }> = [
    {
      label: 'TOTAL SHOWN',
      value: String(data.stats.total),
      sub: `${data.stats.highPriority} high priority`,
      accent: PDF_COLORS.deepPine,
    },
    {
      label: 'OPEN TASKS',
      value: String(data.stats.open),
      sub: `${data.stats.closedIncomplete} closed incomplete`,
      accent: PDF_COLORS.textHeading,
    },
    {
      label: 'IN PROGRESS',
      value: String(data.stats.inProgress),
      sub: `Avg progress ${data.stats.avgProgressPercent}%`,
      accent: PDF_COLORS.greenDark,
    },
    {
      label: 'UNDER REVIEW',
      value: String(data.stats.underReview),
      sub: 'Awaiting sign-off',
      accent: PDF_COLORS.warning,
    },
    {
      label: 'COMPLETED',
      value: String(data.stats.completed),
      sub: `${data.stats.verified} verified`,
      accent: PDF_COLORS.brandGreen,
    },
    {
      label: 'OVERDUE',
      value: String(data.stats.overdue),
      sub: 'Past due date',
      accent: data.stats.overdue > 0 ? PDF_COLORS.danger : PDF_COLORS.textMuted,
    },
  ];

  const cardGap = 3;
  const cardW = (contentWidth - cardGap * (kpiCards.length - 1)) / kpiCards.length;
  const cardH = 16.5;

  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (cardW + cardGap);
    doc.setFillColor(...PDF_COLORS.white);
    doc.setDrawColor(...PDF_COLORS.sageBorder);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFillColor(...card.accent);
    doc.rect(cx, y, cardW, 1.3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text(card.label, cx + 3, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...card.accent);
    doc.text(card.value, cx + 3, y + 10.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text(card.sub, cx + 3, y + 14.5);
  });

  y += cardH + 3.5;

  // Compact Status & Priority distribution summary line
  const statusLine =
    data.stats.statusBreakdown.length > 0
      ? data.stats.statusBreakdown.map((s) => `${s.label}: ${s.count} (${s.percent}%)`).join('  |  ')
      : 'No tasks';
  const priorityLine = data.stats.priorityBreakdown
    .map((p) => `${p.label}: ${p.count} (${p.percent}%)`)
    .join('  |  ');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...PDF_COLORS.textHeading);
  doc.text('Priority Mix:', marginX, y + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_COLORS.textBody);
  doc.text(priorityLine, marginX + 19, y + 2.5);

  y += 4.3;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...PDF_COLORS.textHeading);
  doc.text('Status Mix:', marginX, y + 2.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...PDF_COLORS.textBody);
  const wrappedStatus = doc.splitTextToSize(statusLine, contentWidth - 19);
  doc.text(wrappedStatus, marginX + 19, y + 2.5);

  y += wrappedStatus.length * 3.8 + 3;

  // Paginated Printable Table
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, bottom: 14 },
    showHead: 'everyPage',
    head: [
      [
        'ID',
        'Task Title',
        'Department',
        'Assignee',
        'Category',
        'Priority',
        'Status',
        'Due Date',
        'Prog.',
        'State / Timeliness',
      ],
    ],
    body: data.rows.map((row) => [
      row.id,
      row.title,
      row.department,
      row.assignee,
      row.category,
      row.priority,
      row.status,
      `${row.dueDate}\n${row.dueTime}`,
      `${row.progressPercent}%`,
      row.notes,
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
      textColor: PDF_COLORS.textBody,
      lineColor: PDF_COLORS.sageBorder,
      lineWidth: 0.15,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: PDF_COLORS.deepPine,
      textColor: PDF_COLORS.white,
      fontStyle: 'bold',
      fontSize: 7.3,
      cellPadding: { top: 2.6, right: 2, bottom: 2.6, left: 2 },
    },
    alternateRowStyles: {
      fillColor: PDF_COLORS.sageBg,
    },
    columnStyles: {
      0: { cellWidth: 18, fontStyle: 'bold', textColor: PDF_COLORS.textHeading },
      1: { cellWidth: 66, textColor: PDF_COLORS.textHeading },
      2: { cellWidth: 34 },
      3: { cellWidth: 32 },
      4: { cellWidth: 17 },
      5: { cellWidth: 16, halign: 'center' },
      6: { cellWidth: 26 },
      7: { cellWidth: 22, halign: 'center' },
      8: { cellWidth: 13, halign: 'right' },
      9: { cellWidth: 29 },
    },
    didParseCell(hookData) {
      if (hookData.section !== 'body') return;
      const row = data.rows[hookData.row.index];
      if (!row) return;

      if (hookData.column.index === 5) {
        if (row.priority === 'High') {
          hookData.cell.styles.textColor = PDF_COLORS.danger;
          hookData.cell.styles.fontStyle = 'bold';
        } else if (row.priority === 'Medium') {
          hookData.cell.styles.textColor = PDF_COLORS.warning;
          hookData.cell.styles.fontStyle = 'bold';
        }
      }

      if (hookData.column.index === 6 && row.status === 'Completed') {
        hookData.cell.styles.textColor = PDF_COLORS.brandGreen;
        hookData.cell.styles.fontStyle = 'bold';
      }

      if ((hookData.column.index === 6 || hookData.column.index === 9) && row.isOverdue) {
        hookData.cell.styles.textColor = PDF_COLORS.danger;
        hookData.cell.styles.fontStyle = 'bold';
      }

      if (hookData.column.index === 9 && row.isBlocked && !row.isOverdue) {
        hookData.cell.styles.textColor = PDF_COLORS.warning;
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  drawFooter(doc, data);
  return doc;
}

export function downloadTasksSummaryPdf(params: GenerateTasksPdfParams): string {
  const filename = buildTasksPdfFilename(params.title, params.todayIso, params.isFiltered);
  const doc = generateTasksSummaryPdf(params);
  doc.save(filename);
  return filename;
}
