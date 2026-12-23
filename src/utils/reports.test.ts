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

test('supports not_checked, closed_incomplete, early_completed presets, Timeliness column, and customDates', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const augmented = dataset.tasks.map((t, idx) => {
    if (idx === 0) {
      return {
        ...t,
        status: 'Completed' as const,
        dueDate: '2026-12-26',
        completedAt: '2026-12-20',
        verifiedApproved: false,
        closedIncomplete: false,
      };
    }
    if (idx === 1) {
      return {
        ...t,
        status: 'On Hold' as const,
        dueDate: '2026-12-22',
        closedIncomplete: true,
        closedReason: 'Vendor postponed shipment',
      };
    }
    return t;
  });

  const base = getDefaultReportFilters();
  const notChecked = filterTasksForReport(augmented, dataset, { ...base, preset: 'not_checked' });
  assert.ok(notChecked.some((t) => t.id === augmented[0].id));
  assert.ok(notChecked.every((t) => t.status === 'Completed' && !t.verifiedApproved));

  const early = filterTasksForReport(augmented, dataset, { ...base, preset: 'early_completed' });
  assert.ok(early.some((t) => t.id === augmented[0].id));

  const closedInc = filterTasksForReport(augmented, dataset, { ...base, preset: 'closed_incomplete' });
  assert.equal(closedInc.length, 1);
  assert.equal(closedInc[0].id, augmented[1].id);

  const csv = buildTasksCsv(dataset, [augmented[0], augmented[1]]);
  assert.ok(csv.includes('Timeliness'));
  assert.ok(csv.includes('Not Checked'));
  assert.ok(csv.includes('Early'));
  assert.ok(csv.includes('Closed But Incomplete'));

  const customFiltered = filterTasksForReport(augmented, dataset, {
    ...base,
    customDates: {
      ranges: [],
      dates: ['2026-12-22', '2026-12-26'],
    },
  });
  assert.ok(customFiltered.every((t) => t.dueDate === '2026-12-22' || t.dueDate === '2026-12-26'));
  assert.ok(customFiltered.some((t) => t.id === augmented[0].id));
  assert.ok(customFiltered.some((t) => t.id === augmented[1].id));

  const queueRows = getApprovalQueueReportRows(dataset, augmented, base);
  assert.ok(queueRows.some((r) => r.queueState === 'Closed But Incomplete'));
});

