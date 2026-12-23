import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { buildDailySummaryBundle, summarizeTasksDaily } from './dailySummaries';

const TODAY = '2026-12-21';

test('summarizeTasksDaily tracks early, on-time, late, notChecked, overdue, and closedIncomplete accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const base = ds.tasks[0];

  const synthetic = [
    // Early & verified
    {
      ...base,
      id: 'S-1',
      status: 'Completed' as const,
      dueDate: '2026-12-25',
      completedAt: '2026-12-21',
      verifiedApproved: true,
      closedIncomplete: false,
    },
    // On time & not checked (unverified)
    {
      ...base,
      id: 'S-2',
      status: 'Completed' as const,
      dueDate: '2026-12-21',
      completedAt: '2026-12-21',
      verifiedApproved: false,
      closedIncomplete: false,
    },
    // Late & not checked
    {
      ...base,
      id: 'S-3',
      status: 'Completed' as const,
      dueDate: '2026-12-18',
      completedAt: '2026-12-20',
      verifiedApproved: false,
      closedIncomplete: false,
    },
    // Overdue open task
    {
      ...base,
      id: 'S-4',
      status: 'In Progress' as const,
      dueDate: '2026-12-19',
      completedAt: undefined,
      closedIncomplete: false,
    },
    // Closed but incomplete (excluded from overdue/open/completed)
    {
      ...base,
      id: 'S-5',
      status: 'On Hold' as const,
      dueDate: '2026-12-10',
      completedAt: undefined,
      closedIncomplete: true,
      closedDate: '2026-12-21',
    },
  ];

  const counts = summarizeTasksDaily(synthetic, TODAY, TODAY);
  assert.equal(counts.total, 5);
  assert.equal(counts.dueInPeriod, 1);
  assert.equal(counts.completed, 3);
  assert.equal(counts.verifiedApproved, 1);
  assert.equal(counts.notChecked, 2);
  assert.equal(counts.earlyCompleted, 1);
  assert.equal(counts.onTimeCompleted, 2); // early + exact due date
  assert.equal(counts.lateCompleted, 1);
  assert.equal(counts.open, 1);
  assert.equal(counts.inProgress, 1);
  assert.equal(counts.overdue, 1);
  assert.equal(counts.closedIncomplete, 1);
});

test('buildDailySummaryBundle builds employee, department, company views and honors custom dates & Not Available fallback', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const bundleAll = buildDailySummaryBundle(ds, ds.tasks, {
    targetDate: TODAY,
    todayIso: TODAY,
  });

  assert.equal(bundleAll.usingCustomDates, false);
  assert.equal(bundleAll.totalTasks, ds.tasks.length);
  assert.equal(bundleAll.companyTotals.total, ds.tasks.length);
  assert.equal(bundleAll.employees.length, ds.employees.length);
  assert.equal(bundleAll.departments.length, ds.departments.length);
  assert.ok(bundleAll.recentClosures.length > 0);
  // Legacy demo completed tasks lack closedByName -> Not Available fallback
  assert.ok(
    bundleAll.recentClosures.some(
      (c) => c.closedByName === 'Not Available' && c.isHistoricalUnknown
    )
  );

  // Focus date only filter
  const focusOnly = buildDailySummaryBundle(ds, ds.tasks, {
    targetDate: '2026-12-20',
    todayIso: TODAY,
    onlyActiveTasksOnDate: true,
  });
  assert.ok(focusOnly.totalTasks < ds.tasks.length);

  // Custom date range matching due OR closure date
  const customRange = buildDailySummaryBundle(ds, ds.tasks, {
    targetDate: TODAY,
    todayIso: TODAY,
    customDates: {
      ranges: [{ id: 'rng-1', start: '2026-12-20', end: '2026-12-22' }],
      dates: [],
    },
  });
  assert.equal(customRange.usingCustomDates, true);
  assert.ok(customRange.totalTasks > 0);
  assert.ok(customRange.totalTasks <= ds.tasks.length);

  // Department scoping
  const deptScoped = buildDailySummaryBundle(ds, ds.tasks, {
    targetDate: TODAY,
    todayIso: TODAY,
    departmentId: 'dept-acc',
  });
  assert.equal(deptScoped.departments.length, 1);
  assert.equal(deptScoped.departments[0].departmentId, 'dept-acc');
  assert.ok(deptScoped.employees.every((e) => e.departmentId === 'dept-acc'));
});
