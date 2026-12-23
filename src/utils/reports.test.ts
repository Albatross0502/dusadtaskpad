import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildApprovalHistoryCsv,
  buildOverdueCsv,
  buildTasksCsv,
  daysBetweenIso,
  filterTasksForReport,
  getApprovalLogReportRows,
  getApprovalQueueReportRows,
  getDefaultReportFilters,
  getOverdueReportRows,
} from './reports';

const FIXED_TODAY = new Date(2026, 11, 20);
const TODAY_ISO = '2026-12-20';

test('calculates exact integer days overdue cleanly', () => {
  assert.equal(daysBetweenIso('2026-12-18', '2026-12-20'), 2);
  assert.equal(daysBetweenIso('2026-12-20', '2026-12-20'), 0);
  assert.equal(daysBetweenIso('2026-12-25', '2026-12-20'), 0);
});

test('filters task reports by category, preset, department, and date window', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const base = getDefaultReportFilters();

  const monthlyAcc = filterTasksForReport(dataset.tasks, dataset, {
    ...base,
    departmentId: 'dept-acc',
    category: 'Monthly',
  });
  assert.equal(monthlyAcc.length, 2);

  const verifiedOnly = filterTasksForReport(dataset.tasks, dataset, {
    ...base,
    preset: 'completed_verified',
  });
  assert.equal(verifiedOnly.length, 4);
  assert.ok(verifiedOnly.every((t) => t.status === 'Completed' && t.verifiedApproved));

  const highOpen = filterTasksForReport(dataset.tasks, dataset, {
    ...base,
    preset: 'high_open',
  });
  assert.ok(highOpen.every((t) => t.priority === 'High' && t.status !== 'Completed'));
});

test('builds overdue report sorted by days overdue descending and exports CSV', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const overdueRows = getOverdueReportRows(
    dataset,
    dataset.tasks,
    TODAY_ISO,
    getDefaultReportFilters()
  );
  assert.equal(overdueRows.length, 3);
  assert.ok(overdueRows[0].daysOverdue >= overdueRows[1].daysOverdue);
  assert.equal(overdueRows[0].task.id, 'TSK-104');

  const csv = buildOverdueCsv(overdueRows);
  assert.ok(csv.includes('Days Overdue'));
  assert.ok(csv.includes('TSK-104'));

  const legacyCompleted = dataset.tasks.find((t) => t.status === 'Completed')!;
  const taskCsv = buildTasksCsv(dataset, [dataset.tasks[0], legacyCompleted]);
  assert.ok(taskCsv.includes('Verified Approved'));
  assert.ok(taskCsv.includes('Closed By,Closed Date,Closed Time,Closure Status,Closure Reason'));
  assert.ok(taskCsv.includes('Not Available'));
  assert.ok(taskCsv.includes('TSK-101'));
});

test('builds approval queue and history report rows and CSV cleanly', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const filters = getDefaultReportFilters();

  const queueRows = getApprovalQueueReportRows(dataset, dataset.tasks, filters);
  assert.ok(queueRows.some((r) => r.queueState === 'Pending Review'));
  assert.ok(queueRows.some((r) => r.queueState === 'Returned'));
  assert.ok(queueRows.some((r) => r.queueState === 'Unverified Completed'));
  assert.ok(queueRows.some((r) => r.queueState === 'Verified Approved'));

  const historyRows = getApprovalLogReportRows(dataset, filters);
  assert.ok(historyRows.length >= 4);
  const historyCsv = buildApprovalHistoryCsv(historyRows);
  assert.ok(historyCsv.includes('Timestamp,Task ID,Action,Actor,Detail'));
});

test('daysBetweenIso handles malformed dates and submitted preset excludes closedIncomplete', () => {
  assert.equal(daysBetweenIso('bad-date', TODAY_ISO), 0);
  assert.equal(daysBetweenIso('2026-02-31', TODAY_ISO), 0);

  const dataset = createDemoDataset(FIXED_TODAY);
  const modified = dataset.tasks.map((t) =>
    t.id === 'TSK-101' ? { ...t, status: 'Under Review' as const, closedIncomplete: true } : t
  );
  const submitted = filterTasksForReport(modified, dataset, {
    ...getDefaultReportFilters(),
    preset: 'submitted',
  });
  assert.equal(submitted.some((t) => t.id === 'TSK-101'), false);
});

