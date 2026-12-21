import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  computeDepartmentSummaries,
  computeEmployeeSummaries,
  computeTaskSummary,
  filterTasks,
  isTaskDueToday,
  isTaskOverdue,
  toIsoDate,
} from './dashboard';

const REF_DATE = new Date(2026, 11, 21); // 2026-12-21
const TODAY = toIsoDate(REF_DATE);

test('demoDataset anchors tasks deterministically around reference date', () => {
  const ds = createDemoDataset(REF_DATE);
  assert.equal(ds.departments.length, 7);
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
