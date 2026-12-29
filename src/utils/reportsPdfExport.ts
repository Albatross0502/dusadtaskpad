import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME, COMPANY_NAME } from '../constants/foundation';
import type { DailySummaryBundle } from './dailySummaries';
import { isValidIsoDate } from './dashboard';
import { sanitizePdfText } from './pdfText';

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
  warning: [220, 110, 30] as [number, number, number],
  warningSoft: [255, 242, 230] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

export interface ReportPdfKpiCard {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'green' | 'warning' | 'danger';
}

export interface ReportPdfSection {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  rightAlignCols?: number[];
}

export interface ExecutiveReportPdfParams {
  reportKey: string;
  title: string;
  subtitle: string;
  todayIso: string;
  filterSummary?: string;
  badgeText?: string;
  kpis: ReportPdfKpiCard[];
  sections: ReportPdfSection[];
  filenameSuffix?: string;
}

export function buildExecutiveReportFilename(
  reportKey: string,
  todayIso: string,
  suffix?: string
): string {
  const safeKey = reportKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'report';
  const safeDate = isValidIsoDate(todayIso) ? todayIso : 'export';
  const safeSuffix = suffix
    ? `-${suffix.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')}`
    : '';
  return `dusad-${safeKey}${safeSuffix}-${safeDate}.pdf`;
}

function getToneColor(tone?: ReportPdfKpiCard['tone']): [number, number, number] {
  if (tone === 'green') return PDF_COLORS.brandGreen;
  if (tone === 'warning') return PDF_COLORS.warning;
  if (tone === 'danger') return PDF_COLORS.danger;
  return PDF_COLORS.deepPine;
}

function drawExecutiveFooter(doc: jsPDF, generatedDate: string): void {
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
      `${APP_NAME} | ${COMPANY_NAME} | Local Browser Executive Report | Generated ${generatedDate}`,
      marginX,
      pageHeight - 5.5
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }
}

export function generateExecutiveReportPdf(params: ExecutiveReportPdfParams): jsPDF {
  const safeDate = isValidIsoDate(params.todayIso) ? params.todayIso : 'N/A';
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: sanitizePdfText(params.title),
    subject: sanitizePdfText(`${COMPANY_NAME} — ${params.subtitle}`),
    creator: APP_NAME,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  // Brand top accent strip
  doc.setFillColor(...PDF_COLORS.brandGreen);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  let y = 11.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.greenDark);
  doc.text(`${COMPANY_NAME}  •  ${APP_NAME}`, marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.textMuted);
  doc.text(`Generated: ${safeDate}`, pageWidth - marginX, y, { align: 'right' });

  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...PDF_COLORS.deepPine);
  doc.text(sanitizePdfText(params.title), marginX, y);

  if (params.badgeText) {
    const cleanBadge = sanitizePdfText(params.badgeText);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const badgeW = doc.getTextWidth(cleanBadge) + 7;
    doc.setFillColor(...PDF_COLORS.greenSoft);
    doc.setDrawColor(...PDF_COLORS.brandGreen);
    doc.setLineWidth(0.25);
    doc.roundedRect(pageWidth - marginX - badgeW, y - 5, badgeW, 6.5, 1.5, 1.5, 'FD');
    doc.setTextColor(...PDF_COLORS.greenDark);
    doc.text(cleanBadge, pageWidth - marginX - badgeW / 2, y - 0.6, { align: 'center' });
  }

  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.textBody);
  doc.text(sanitizePdfText(params.subtitle), marginX, y);

  // Filter summary pill box
  y += 4;
  const filterText = sanitizePdfText(params.filterSummary || 'All records in current scope');
  const wrappedFilters = doc.splitTextToSize(`Scope / Filters: ${filterText}`, contentWidth - 6);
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

  // KPI strip
  if (params.kpis.length > 0) {
    const visibleKpis = params.kpis.slice(0, 6);
    const gap = 3;
    const cardW = (contentWidth - gap * (visibleKpis.length - 1)) / visibleKpis.length;
    const cardH = 16;

    visibleKpis.forEach((card, idx) => {
      const cx = marginX + idx * (cardW + gap);
      const accent = getToneColor(card.tone);
      doc.setFillColor(...PDF_COLORS.white);
      doc.setDrawColor(...PDF_COLORS.sageBorder);
      doc.setLineWidth(0.25);
      doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, 'FD');

      doc.setFillColor(...accent);
      doc.rect(cx, y, cardW, 1.3, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...PDF_COLORS.textMuted);
      doc.text(sanitizePdfText(card.label).toUpperCase().slice(0, 26), cx + 3, y + 5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(...accent);
      doc.text(sanitizePdfText(card.value).slice(0, 18), cx + 3, y + 10.6);

      if (card.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(...PDF_COLORS.textMuted);
        doc.text(sanitizePdfText(card.sub).slice(0, 32), cx + 3, y + 14.3);
      }
    });
    y += cardH + 4.5;
  }

  // Sections
  params.sections.forEach((section, sIdx) => {
    if (sIdx > 0 && y > pageHeight - 42) {
      doc.addPage();
      y = 14;
    }

    if (params.sections.length > 1 || section.title) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PDF_COLORS.deepPine);
      doc.text(sanitizePdfText(section.title), marginX, y + 3);
      y += 5;
    }

    const colStyles: Record<number, { halign: 'right' }> = {};
    (section.rightAlignCols ?? []).forEach((cIdx) => {
      colStyles[cIdx] = { halign: 'right' };
    });

    const colCount = section.headers.length;
    const bodyFontSize = colCount >= 14 ? 6.4 : colCount >= 11 ? 6.8 : 7.4;
    const headFontSize = colCount >= 14 ? 6.2 : colCount >= 11 ? 6.6 : 7.2;
    const padX = colCount >= 14 ? 1.2 : colCount >= 11 ? 1.5 : 2;
    const padY = colCount >= 14 ? 1.8 : 2.2;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 14 },
      showHead: 'everyPage',
      head: [section.headers.map((h) => sanitizePdfText(h))],
      body:
        section.rows.length > 0
          ? section.rows.map((row) =>
              row.map((cell) =>
                typeof cell === 'number' ? String(cell) : sanitizePdfText(String(cell ?? ''))
              )
            )
          : [[{ content: 'No matching records in current scope.', colSpan: Math.max(1, colCount) }]],
      styles: {
        font: 'helvetica',
        fontSize: bodyFontSize,
        cellPadding: { top: padY, right: padX, bottom: padY, left: padX },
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
        fontSize: headFontSize,
        cellPadding: { top: padY + 0.4, right: padX, bottom: padY + 0.4, left: padX },
      },
      alternateRowStyles: {
        fillColor: PDF_COLORS.sageBg,
      },
      columnStyles: colStyles,
    });

    const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (lastTable?.finalY ?? y + 20) + 7;
  });

  drawExecutiveFooter(doc, safeDate);
  return doc;
}

export function downloadExecutiveReportPdf(params: ExecutiveReportPdfParams): string {
  const filename = buildExecutiveReportFilename(
    params.reportKey,
    params.todayIso,
    params.filenameSuffix
  );
  const doc = generateExecutiveReportPdf(params);
  doc.save(filename);
  return filename;
}

export function downloadDailySummaryPdf(params: {
  bundle: DailySummaryBundle;
  todayIso: string;
  scopeLabel: string;
  departmentScope: string;
}): string {
  const { bundle, todayIso, scopeLabel, departmentScope } = params;
  const c = bundle.companyTotals;

  return downloadExecutiveReportPdf({
    reportKey: 'daily-summary',
    title: 'Daily Work Summary Report',
    subtitle: 'Executive snapshot covering employee workload, department progress, company totals, and recent closures.',
    todayIso,
    filterSummary: `Period: ${scopeLabel} | Department: ${departmentScope}`,
    badgeText: `${c.total} TASKS`,
    kpis: [
      { label: 'Total Tasks', value: String(c.total), sub: `${c.dueInPeriod} due in period` },
      { label: 'Completed', value: String(c.completed), sub: `${c.verifiedApproved} verified`, tone: 'green' },
      { label: 'Early / On-Time', value: `${c.earlyCompleted} / ${c.onTimeCompleted}`, sub: `${c.lateCompleted} late`, tone: 'warning' },
      { label: 'Overdue', value: String(c.overdue), sub: `${c.closedIncomplete} closed inc.`, tone: c.overdue > 0 ? 'danger' : 'default' },
      { label: 'Open / Review', value: `${c.open} / ${c.underReview}`, sub: `${c.returned} returned` },
      { label: 'Not Checked', value: String(c.notChecked), sub: 'Completed pending review', tone: c.notChecked > 0 ? 'warning' : 'default' },
    ],
    sections: [
      {
        title: 'Employee Summary',
        headers: [
          'Code',
          'Employee',
          'Department',
          'Total',
          'Due',
          'Open',
          'Overdue',
          'Completed',
          'Verified',
          'Early',
          'Not Checked',
          'Closed Inc.',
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
        rightAlignCols: [3, 4, 5, 6, 7, 8, 9, 10, 11],
      },
      {
        title: 'Department Summary',
        headers: [
          'Department',
          'Head',
          'Staff',
          'Total',
          'Due',
          'Open',
          'Overdue',
          'Completed',
          'Verified',
          'Early',
          'Not Checked',
          'Closed Inc.',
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
        rightAlignCols: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      },
      {
        title: 'Recent Closures',
        headers: ['Task ID', 'Title', 'Department', 'Status', 'Closed By', 'Date', 'Time', 'Reason'],
        rows: bundle.recentClosures.map((item) => [
          item.taskId,
          item.title,
          item.departmentName,
          item.status,
          item.closedByName,
          item.closedDate,
          item.closedTime,
          item.reason || '-',
        ]),
      },
    ],
  });
}
