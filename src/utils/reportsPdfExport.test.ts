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
