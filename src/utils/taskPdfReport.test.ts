import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildActiveFilterLabels,
  buildTasksPdfFilename,
  buildTasksPdfReportData,
  computeTaskPdfSummaryStats,
  generateTasksSummaryPdf,
  sanitizePdfText,
  type TaskPdfFilterContext,
} from './taskPdfReport';

const FIXED_TODAY = new Date(2026, 11, 20);
const TODAY_ISO = '2026-12-20';

const EMPTY_FILTERS: TaskPdfFilterContext = {
  searchQuery: '',
  departmentId: 'all',
  category: 'All',
  priority: 'All',
  status: 'All',
  blockedOnly: false,
};

test('sanitizePdfText normalizes smart punctuation and avoids garbled non-WinAnsi glyphs', () => {
  assert.equal(sanitizePdfText('Line 1 — check\n“ok” ₹500'), 'Line 1 — check "ok" INR 500');
  assert.equal(sanitizePdfText('  spaced\t\ttext  '), 'spaced text');
  assert.equal(sanitizePdfText(null), '');
});

test('buildTasksPdfFilename sanitizes view titles, marks filtered reports, and falls back safely', () => {
  assert.equal(
    buildTasksPdfFilename('All Authorised Tasks', TODAY_ISO, false),
    'dusad-all-authorised-tasks-summary-2026-12-20.pdf'
  );
  assert.equal(
    buildTasksPdfFilename('Overdue / Returned!', TODAY_ISO, true),
    'dusad-overdue-returned-summary-filtered-2026-12-20.pdf'
  );
  assert.equal(
    buildTasksPdfFilename('सभी कार्य', TODAY_ISO, true),
    'dusad-tasks-summary-filtered-2026-12-20.pdf'
  );
  assert.equal(
    buildTasksPdfFilename('Daily Tasks', 'invalid-date', false),
    'dusad-daily-tasks-summary-report.pdf'
  );
});

test('buildActiveFilterLabels describes active search, dropdown, blocked, and custom date filters', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  assert.deepEqual(buildActiveFilterLabels(EMPTY_FILTERS, dataset), []);

  const labels = buildActiveFilterLabels(
    {
      searchQuery: 'GSTR',
      departmentId: 'dept-acc',
      category: 'Monthly',
      priority: 'High',
      status: 'Under Review',
      blockedOnly: true,
      customDates: { ranges: [], dates: ['2026-12-25'] },
    },
    dataset
  );
  assert.ok(labels.some((l) => l.includes('Search: "GSTR"')));
  assert.ok(labels.some((l) => l.includes('Department: ACCOUNTS')));
  assert.ok(labels.some((l) => l.includes('Category: Monthly')));
  assert.ok(labels.some((l) => l.includes('Priority: High')));
  assert.ok(labels.some((l) => l.includes('Status: Under Review')));
  assert.ok(labels.some((l) => l.includes('Blocked Only: Yes')));
  assert.ok(labels.some((l) => l.startsWith('Dates:')));
});

test('computeTaskPdfSummaryStats calculates KPI totals, overdue exclusions, and breakdowns accurately', () => {
  const emptyStats = computeTaskPdfSummaryStats([], TODAY_ISO);
  assert.equal(emptyStats.total, 0);
  assert.equal(emptyStats.avgProgressPercent, 0);
  assert.equal(emptyStats.overdue, 0);

  const dataset = createDemoDataset(FIXED_TODAY);
  const sample = [
    {
      ...dataset.tasks[0],
      priority: 'High' as const,
      status: 'In Progress' as const,
      dueDate: '2026-12-18',
      progressPercent: 50,
      closedIncomplete: false,
    },
    {
      ...dataset.tasks[1],
      priority: 'Medium' as const,
      status: 'Completed' as const,
      dueDate: '2026-12-15',
      progressPercent: 100,
      verifiedApproved: true,
      closedIncomplete: false,
    },
    {
      ...dataset.tasks[2],
      priority: 'High' as const,
      status: 'Under Review' as const,
      dueDate: '2026-12-25',
      progressPercent: 100,
      closedIncomplete: false,
    },
    {
      ...dataset.tasks[3],
      priority: 'Low' as const,
      status: 'Closed But Incomplete' as const,
      dueDate: '2026-12-10',
      progressPercent: 30,
      closedIncomplete: true,
    },
  ];

  const stats = computeTaskPdfSummaryStats(sample, TODAY_ISO);
  assert.equal(stats.total, 4);
  assert.equal(stats.open, 2);
  assert.equal(stats.inProgress, 1);
  assert.equal(stats.underReview, 1);
  assert.equal(stats.completed, 1);
  assert.equal(stats.verified, 1);
  assert.equal(stats.closedIncomplete, 1);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.highPriority, 2);
  assert.equal(stats.avgProgressPercent, 70);
  assert.equal(stats.priorityBreakdown.find((p) => p.label === 'High')?.count, 2);
  assert.equal(stats.statusBreakdown.reduce((acc, s) => acc + s.count, 0), 4);
});

test('buildTasksPdfReportData preserves row order and generateTasksSummaryPdf emits valid multi-page PDF bytes', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const filteredSubset = [dataset.tasks[2], dataset.tasks[0]];

  const reportData = buildTasksPdfReportData({
    title: 'All Authorised Tasks',
    subtitle: 'Filtered snapshot',
    tasks: filteredSubset,
    dataset,
    todayIso: TODAY_ISO,
    filters: { ...EMPTY_FILTERS, priority: 'High' },
    isFiltered: true,
  });

  assert.equal(reportData.rows.length, 2);
  assert.equal(reportData.rows[0].id, dataset.tasks[2].id);
  assert.equal(reportData.rows[1].id, dataset.tasks[0].id);
  assert.equal(reportData.filename, 'dusad-all-authorised-tasks-summary-filtered-2026-12-20.pdf');

  // Verify PDF generation for small subset
  const smallDoc = generateTasksSummaryPdf({
    title: 'All Authorised Tasks',
    subtitle: 'Filtered snapshot',
    tasks: filteredSubset,
    dataset,
    todayIso: TODAY_ISO,
    filters: { ...EMPTY_FILTERS, priority: 'High' },
    isFiltered: true,
  });
  const smallBytes = new Uint8Array(smallDoc.output('arraybuffer'));
  const smallHeader = new TextDecoder().decode(smallBytes.slice(0, 5));
  assert.equal(smallHeader, '%PDF-');
  assert.ok(smallBytes.byteLength > 2000);
  assert.equal(smallDoc.getNumberOfPages(), 1);

  // Verify multi-page pagination with 36 tasks
  const manyTasks = Array.from({ length: 36 }, (_, idx) => ({
    ...dataset.tasks[idx % dataset.tasks.length],
    id: `TSK-${500 + idx}`,
    title: `Printable summary task item #${idx + 1} for pagination verification`,
  }));
  const multiDoc = generateTasksSummaryPdf({
    title: 'All Authorised Tasks',
    subtitle: 'Multi-page verification',
    tasks: manyTasks,
    dataset,
    todayIso: TODAY_ISO,
    filters: EMPTY_FILTERS,
    isFiltered: false,
  });
  assert.ok(multiDoc.getNumberOfPages() >= 2);
});
