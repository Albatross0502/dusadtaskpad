import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset.ts';
import {
  addCustomDateRange,
  addCustomIndividualDate,
  createEmptyCustomDateSelection,
} from './customDates.ts';
import { filterTasks } from './dashboard.ts';
import { normalizeDashboardFilters } from './dashboardFilters.ts';
import {
  filterAndSortApprovalTasks,
  getApprovalHistoryEntries,
} from './approvals.ts';
import { filterActivityLogs, getDefaultActivityFilters } from './activity.ts';
import { filterTasksByPerformanceWindow } from './performance.ts';
import {
  filterTasksForReport,
  getApprovalLogReportRows,
  getDefaultReportFilters,
} from './reports.ts';

const TODAY = '2026-12-23';

test('Phase 9: Custom Dates integrate cleanly with dashboard filters and filterTasks', () => {
  const ds = createDemoDataset(new Date(`${TODAY}T09:00:00Z`));
  let selection = createEmptyCustomDateSelection();
  selection = addCustomDateRange(selection, '2026-12-22', '2026-12-24', 'r1').selection;
  selection = addCustomIndividualDate(selection, '2026-12-30').selection;

  const normalized = normalizeDashboardFilters(
    {
      departmentId: 'all',
      employeeId: 'all',
      category: 'All',
      dateRange: 'custom',
      customDates: selection,
    },
    ds.departments,
    ds.employees
  );
  assert.equal(normalized.dateRange, 'custom');
  assert.equal(normalized.customDates?.ranges.length, 1);
  assert.deepEqual(normalized.customDates?.dates, ['2026-12-30']);

  const matched = filterTasks(ds.tasks, normalized, TODAY);
  assert.ok(matched.every((t) => (t.dueDate >= '2026-12-22' && t.dueDate <= '2026-12-24') || t.dueDate === '2026-12-30'));
});

test('Phase 9: Custom Dates filter approvals queue, approval history, and activity logs', () => {
  const ds = createDemoDataset(new Date(`${TODAY}T09:00:00Z`));
  const firstDue = ds.tasks[0].dueDate;
  const selTask = addCustomIndividualDate(createEmptyCustomDateSelection(), firstDue).selection;

  const approvalMatches = filterAndSortApprovalTasks(
    ds.tasks,
    {
      query: '',
      departmentId: 'all',
      priority: 'All',
      sortBy: 'due_asc',
      customDates: selTask,
    },
    ds.employees
  );
  assert.ok(approvalMatches.length > 0);
  assert.ok(approvalMatches.every((t) => t.dueDate === firstDue));

  const firstActDay = ds.activities[0].timestamp.slice(0, 10);
  const selAct = addCustomIndividualDate(createEmptyCustomDateSelection(), firstActDay).selection;

  const actMatches = filterActivityLogs(ds.activities, ds, {
    ...getDefaultActivityFilters(),
    customDates: selAct,
  });
  assert.ok(actMatches.length > 0);
  assert.ok(actMatches.every((a) => a.timestamp.slice(0, 10) === firstActDay));

  const histMatches = getApprovalHistoryEntries(ds.activities, {
    query: '',
    action: 'All',
    departmentId: 'all',
    customDates: selAct,
  });
  assert.ok(histMatches.every((a) => a.timestamp.slice(0, 10) === firstActDay));
});

test('Phase 9: Custom Dates filter performance window and report task/log helpers', () => {
  const ds = createDemoDataset(new Date(`${TODAY}T09:00:00Z`));
  const firstDue = ds.tasks[0].dueDate;
  const sel = addCustomDateRange(
    createEmptyCustomDateSelection(),
    firstDue,
    firstDue,
    'r-one'
  ).selection;

  const perfTasks = filterTasksByPerformanceWindow(ds.tasks, 'custom', TODAY, sel);
  assert.ok(perfTasks.length > 0);
  assert.ok(perfTasks.every((t) => t.dueDate === firstDue));

  const reportTasks = filterTasksForReport(ds.tasks, ds, {
    ...getDefaultReportFilters(),
    customDates: sel,
  });
  assert.deepEqual(
    reportTasks.map((t) => t.id).sort(),
    perfTasks.map((t) => t.id).sort()
  );

  const actDay = ds.activities[0].timestamp.slice(0, 10);
  const selAct = addCustomIndividualDate(createEmptyCustomDateSelection(), actDay).selection;
  const reportLogs = getApprovalLogReportRows(ds, {
    ...getDefaultReportFilters(),
    customDates: selAct,
  });
  assert.ok(reportLogs.every((a) => a.timestamp.slice(0, 10) === actDay));
});
