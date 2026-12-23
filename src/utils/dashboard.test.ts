import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  addDaysIso,
  computeDepartmentSummaries,
  computeEmployeeSummaries,
  computeTaskSummary,
  filterTasks,
  isTaskDueToday,
  isTaskOverdue,
  isTaskUpcoming,
  isValidIsoDate,
  toIsoDate,
} from './dashboard';
import type { TaskRecord } from '../types/domain';

const REF_DATE = new Date(2026, 11, 21); // 2026-12-21
const TODAY = toIsoDate(REF_DATE);

test('demoDataset anchors tasks deterministically around reference date', () => {
  const ds = createDemoDataset(REF_DATE);
  assert.equal(ds.departments.length, 32);
  assert.equal(ds.tasks.length, 20);
  assert.ok(ds.tasks.some((t) => isTaskOverdue(t, TODAY)));
  assert.ok(ds.tasks.some((t) => isTaskDueToday(t, TODAY)));
});

test('computeTaskSummary distinguishes completed vs verified/approved tasks', () => {
  const ds = createDemoDataset(REF_DATE);
  const summary = computeTaskSummary(ds.tasks, TODAY);
  assert.equal(summary.total, 20);
  assert.equal(summary.open + summary.completed, summary.total);
  assert.ok(summary.completed > summary.verifiedCompleted, 'TSK-113 is completed but not verified');
  assert.ok(summary.awaitingApproval >= 3);
  assert.ok(summary.returned >= 1);
});

test('filterTasks narrows by department, employee, category, and dateRange', () => {
  const ds = createDemoDataset(REF_DATE);

  const accountsOnly = filterTasks(
    ds.tasks,
    { departmentId: 'dept-acc', employeeId: 'all', category: 'All', dateRange: 'all' },
    TODAY
  );
  assert.ok(accountsOnly.length >= 5);
  assert.ok(accountsOnly.every((t) => t.departmentId === 'dept-acc'));

  const dailyOnly = filterTasks(
    ds.tasks,
    { departmentId: 'all', employeeId: 'all', category: 'Daily', dateRange: 'all' },
    TODAY
  );
  assert.ok(dailyOnly.every((t) => t.category === 'Daily'));

  const overdueOnly = filterTasks(
    ds.tasks,
    { departmentId: 'all', employeeId: 'all', category: 'All', dateRange: 'overdue' },
    TODAY
  );
  assert.ok(overdueOnly.length >= 2);
  assert.ok(overdueOnly.every((t) => isTaskOverdue(t, TODAY)));
});

test('computeDepartmentSummaries returns exact totals summing to task count', () => {
  const ds = createDemoDataset(REF_DATE);
  const deptRows = computeDepartmentSummaries(ds.departments, ds.tasks, TODAY);
  const summed = deptRows.reduce((acc, row) => acc + row.total, 0);
  assert.equal(summed, ds.tasks.length);
});

test('computeEmployeeSummaries includes shared additional assignees accurately', () => {
  const ds = createDemoDataset(REF_DATE);
  const empRows = computeEmployeeSummaries(ds.employees, ds.departments, ds.tasks, TODAY);
  const tlRow = empRows.find((r) => r.employeeId === 'emp-004');
  assert.ok(tlRow);
  assert.ok((tlRow?.total ?? 0) >= 2);
});

test('filterTasks excludes Completed and closedIncomplete tasks from today and next_7_days', () => {
  const ds = createDemoDataset(REF_DATE);
  const baseTask: TaskRecord = ds.tasks[0];

  const completedToday: TaskRecord = {
    ...baseTask,
    id: 'TSK-CMP-TODAY',
    status: 'Completed',
    dueDate: TODAY,
    closedIncomplete: false,
  };
  const completedUpcoming: TaskRecord = {
    ...baseTask,
    id: 'TSK-CMP-UP',
    status: 'Completed',
    dueDate: addDaysIso(TODAY, 3),
    closedIncomplete: false,
  };
  const closedOverdue: TaskRecord = {
    ...baseTask,
    id: 'TSK-CL-OVERDUE',
    status: 'On Hold',
    dueDate: addDaysIso(TODAY, -2),
    closedIncomplete: true,
  };
  const closedToday: TaskRecord = {
    ...baseTask,
    id: 'TSK-CL-TODAY',
    status: 'On Hold',
    dueDate: TODAY,
    closedIncomplete: true,
  };
  const openDay7: TaskRecord = {
    ...baseTask,
    id: 'TSK-OPEN-D7',
    status: 'In Progress',
    dueDate: addDaysIso(TODAY, 7),
    closedIncomplete: false,
  };
  const openDay8: TaskRecord = {
    ...baseTask,
    id: 'TSK-OPEN-D8',
    status: 'In Progress',
    dueDate: addDaysIso(TODAY, 8),
    closedIncomplete: false,
  };

  const sample = [completedToday, completedUpcoming, closedOverdue, closedToday, openDay7, openDay8];

  assert.deepEqual(
    filterTasks(
      sample,
      { departmentId: 'all', employeeId: 'all', category: 'All', dateRange: 'today' },
      TODAY
    ).map((t) => t.id),
    []
  );

  assert.deepEqual(
    filterTasks(
      sample,
      { departmentId: 'all', employeeId: 'all', category: 'All', dateRange: 'next_7_days' },
      TODAY
    ).map((t) => t.id),
    ['TSK-OPEN-D7']
  );

  assert.deepEqual(
    filterTasks(
      sample,
      { departmentId: 'all', employeeId: 'all', category: 'All', dateRange: 'overdue' },
      TODAY
    ).map((t) => t.id),
    []
  );
});

test('date helpers validate ISO dates and handle boundaries and invalid inputs safely', () => {
  assert.equal(isValidIsoDate('2026-12-21'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true); // leap year
  assert.equal(isValidIsoDate('2026-02-29'), false); // non-leap year
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('21-12-2026'), false);
  assert.equal(isValidIsoDate(''), false);

  assert.equal(addDaysIso('2026-12-30', 3), '2027-01-02');
  assert.equal(addDaysIso('not-a-date', 7), '');

  const ds = createDemoDataset(REF_DATE);
  const badDateTask: TaskRecord = { ...ds.tasks[0], id: 'TSK-BAD', status: 'In Progress', dueDate: '' };
  assert.equal(isTaskOverdue(badDateTask, TODAY), false);
  assert.equal(isTaskDueToday(badDateTask, TODAY), false);
  assert.equal(isTaskUpcoming(badDateTask, TODAY, 7), false);
  assert.equal(isTaskOverdue(ds.tasks[0], 'invalid'), false);
});

test('computeTaskSummary returns zeroed metrics for empty task collections', () => {
  const empty = computeTaskSummary([], TODAY);
  assert.deepEqual(empty, {
    total: 0,
    open: 0,
    notStarted: 0,
    inProgress: 0,
    awaitingApproval: 0,
    returned: 0,
    onHold: 0,
    closedIncomplete: 0,
    completed: 0,
    verifiedCompleted: 0,
    overdue: 0,
    dueToday: 0,
    completionRate: 0,
    verificationRate: 0,
  });
});

test('computeTaskSummary separates closedIncomplete from On Hold and never counts it as Completed', () => {
  const ds = createDemoDataset(REF_DATE);
  const base = ds.tasks[0];
  const sample: TaskRecord[] = [
    { ...base, id: 'T1', status: 'On Hold', closedIncomplete: false },
    { ...base, id: 'T2', status: 'On Hold', closedIncomplete: true },
    { ...base, id: 'T3', status: 'Completed', closedIncomplete: false, verifiedApproved: true },
  ];
  const s = computeTaskSummary(sample, TODAY);
  assert.equal(s.total, 3);
  assert.equal(s.onHold, 1);
  assert.equal(s.closedIncomplete, 1);
  assert.equal(s.completed, 1);
  assert.equal(s.verifiedCompleted, 1);
  assert.equal(s.notStarted + s.inProgress + s.awaitingApproval + s.returned + s.onHold + s.closedIncomplete + s.completed, s.total);
});
