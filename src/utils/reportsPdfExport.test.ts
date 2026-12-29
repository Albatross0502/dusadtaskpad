import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExecutiveReportFilename,
  generateExecutiveReportPdf,
} from './reportsPdfExport.ts';

test('buildExecutiveReportFilename sanitizes key, suffix, and date', () => {
  assert.equal(
    buildExecutiveReportFilename('Employee Report', '2026-12-27', 'filtered'),
    'dusad-employee-report-filtered-2026-12-27.pdf'
  );
  assert.equal(
    buildExecutiveReportFilename('Daily Summary', 'invalid-date'),
    'dusad-daily-summary-export.pdf'
  );
});

test('generateExecutiveReportPdf builds a valid multi-section PDF document', () => {
  const doc = generateExecutiveReportPdf({
    reportKey: 'department-report',
    title: 'Department Performance Report',
    subtitle: 'Executive summary across departments',
    todayIso: '2026-12-27',
    filterSummary: 'All Departments',
    badgeText: '2 DEPTS',
    kpis: [
      { label: 'Total Tasks', value: '24' },
      { label: 'Completed', value: '18', tone: 'green' },
      { label: 'Overdue', value: '2', tone: 'danger' },
    ],
    sections: [
      {
        title: 'Department Breakdown',
        headers: ['Department', 'Total', 'Completed', 'Overdue'],
        rows: [
          ['Accounts', 12, 9, 1],
          ['Sales', 12, 9, 1],
        ],
        rightAlignCols: [1, 2, 3],
      },
      {
        title: 'Empty Follow-up Section',
        headers: ['Note'],
        rows: [],
      },
    ],
  });

  const out = doc.output('arraybuffer');
  assert.ok(out.byteLength > 1000, 'PDF output should be non-trivial');
  assert.equal(doc.getNumberOfPages() >= 1, true);
});

test('generateExecutiveReportPdf handles wide 15-column performance tables cleanly', () => {
  const headers = [
    'Employee',
    'Code',
    'Department',
    'Role',
    'Assigned',
    'Completed',
    'On Time',
    'Late',
    'Overdue',
    'In Progress',
    'Pending',
    'Rework',
    'Avg Days',
    'Rate %',
    'Score',
  ];
  const doc = generateExecutiveReportPdf({
    reportKey: 'company-performance',
    title: 'Company Performance Report',
    subtitle: 'Full executive metrics across all teams',
    todayIso: '2026-12-29',
    filterSummary: 'Period: This Quarter · All Departments',
    badgeText: '15 COLS',
    kpis: [
      { label: 'Total Tasks', value: '128' },
      { label: 'Completion Rate', value: '84%', tone: 'green' },
      { label: 'Overdue', value: '6', tone: 'danger' },
      { label: 'Avg Score', value: '88.5', tone: 'default' },
    ],
    sections: [
      {
        title: 'Employee Breakdown',
        headers,
        rows: [
          ['Aarav Sharma', 'EMP-001', 'Accounts', 'Manager', 22, 19, 17, 2, 1, 2, 0, 1, '1.8', '86%', '90'],
          ['Priya Verma', 'EMP-002', 'Packaging', 'Employee', 18, 16, 15, 1, 0, 2, 0, 0, '1.4', '89%', '94'],
        ],
        rightAlignCols: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      },
      {
        title: 'Empty Wide Section',
        headers,
        rows: [],
      },
    ],
  });

  const out = new Uint8Array(doc.output('arraybuffer'));
  const header = new TextDecoder().decode(out.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(out.byteLength > 2000, 'Wide PDF output should be non-trivial');
  assert.equal(doc.getNumberOfPages() >= 1, true);
});

