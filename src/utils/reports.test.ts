import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildApprovalHistoryCsv,
  buildOverdueCsv,
  buildPriorityDistributionData,
  buildPriorityStatusStackData,
  buildStatusDistributionData,
  buildTasksCsv,
  buildTasksCsvFilename,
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

test('buildTasksCsvFilename sanitizes titles, marks filtered exports, and falls back safely', () => {
  assert.equal(buildTasksCsvFilename('All Tasks', TODAY_ISO, false), 'dusad-all-tasks-2026-12-20.csv');
  assert.equal(
    buildTasksCsvFilename('Overdue / Returned Tasks!', TODAY_ISO, true),
    'dusad-overdue-returned-tasks-filtered-2026-12-20.csv'
  );
  assert.equal(buildTasksCsvFilename('सभी कार्य', TODAY_ISO, true), 'dusad-tasks-filtered-2026-12-20.csv');
  assert.equal(buildTasksCsvFilename('Daily Tasks', 'bad-date', false), 'dusad-daily-tasks-export.csv');
});

test('buildTasksCsv preserves filtered row order and escapes commas, quotes, and formulas', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const first = {
    ...dataset.tasks[1],
    id: 'TSK-202',
    title: '=SUM(A1:A2), "Quarterly" Check',
  };
  const second = {
    ...dataset.tasks[0],
    id: 'TSK-201',
    title: 'Hindi कार्य मिलान',
  };
  const csv = buildTasksCsv(dataset, [first, second]);
  const lines = csv.split(/\r?\n/);
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('TSK-202,'));
  assert.ok(lines[1].includes('"\'=SUM(A1:A2), ""Quarterly"" Check"'));
  assert.ok(lines[2].startsWith('TSK-201,Hindi कार्य मिलान,'));
});

test('builds accurate priority, status, and stacked priority-status chart distribution data', () => {
  assert.deepEqual(
    buildPriorityDistributionData([]).map((d) => d.count),
    [0, 0, 0]
  );
  assert.deepEqual(buildStatusDistributionData([]), []);
  assert.deepEqual(buildPriorityStatusStackData([]), []);

  const dataset = createDemoDataset(FIXED_TODAY);
  const sample = [
    { ...dataset.tasks[0], priority: 'High' as const, status: 'Completed' as const, closedIncomplete: false },
    { ...dataset.tasks[1], priority: 'Medium' as const, status: 'Completed' as const, closedIncomplete: false },
    { ...dataset.tasks[2], priority: 'High' as const, status: 'In Progress' as const, closedIncomplete: false },
    { ...dataset.tasks[3], priority: 'Low' as const, status: 'On Hold' as const, closedIncomplete: true },
  ];

  const byPriority = buildPriorityDistributionData(sample);
  assert.equal(byPriority.find((d) => d.key === 'High')?.count, 2);
  assert.equal(byPriority.find((d) => d.key === 'High')?.percent, 50);
  assert.equal(byPriority.find((d) => d.key === 'Medium')?.count, 1);
  assert.equal(byPriority.find((d) => d.key === 'Low')?.count, 1);

  const byStatus = buildStatusDistributionData(sample);
  assert.equal(byStatus.find((d) => d.key === 'Completed')?.count, 2);
  assert.equal(byStatus.find((d) => d.key === 'In Progress')?.count, 1);
  assert.equal(byStatus.find((d) => d.key === 'Closed But Incomplete')?.count, 1);
  assert.equal(byStatus.find((d) => d.key === 'On Hold'), undefined);

  const stacked = buildPriorityStatusStackData(sample);
  const completedRow = stacked.find((r) => r.status === 'Completed');
  assert.deepEqual(completedRow, { status: 'Completed', High: 1, Medium: 1, Low: 0, total: 2 });
  const closedIncRow = stacked.find((r) => r.status === 'Closed But Incomplete');
  assert.deepEqual(closedIncRow, { status: 'Closed But Incomplete', High: 0, Medium: 0, Low: 1, total: 1 });
  assert.equal(stacked.reduce((sum, r) => sum + r.total, 0), sample.length);
});

