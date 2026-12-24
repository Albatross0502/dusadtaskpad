import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildPerformanceCsv,
  computeCompanyPerformanceBreakdown,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
  computeEntityPerformance,
  filterTasksByPerformanceWindow,
  subtractDaysIso,
} from './performance';

const TODAY = '2026-12-21';

test('computeEntityPerformance calculates completion, verification, on-time, and overdue rates accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const metrics = computeEntityPerformance(ds.tasks, TODAY);

  assert.equal(metrics.total, 20);
  assert.equal(metrics.completed, 5);
  assert.equal(metrics.verifiedApproved, 4);
  assert.equal(metrics.unverifiedCompleted, 1);
  assert.equal(metrics.notChecked, 1);
  assert.equal(metrics.onTimeCompleted, 5);
  assert.equal(metrics.lateCompleted, 0);
  assert.equal(metrics.overdue, 3);
  assert.equal(metrics.returned, 1);
  assert.equal(metrics.completionRate, 25);
  assert.equal(metrics.verificationRate, 80);
  assert.equal(metrics.onTimeRate, 100);
  assert.equal(metrics.earlyRate, Math.round((metrics.earlyCompleted / metrics.completed) * 100));
});

test('computeEmployeePerformanceRows handles shared assignees, filtering, and sorting', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const accRows = computeEmployeePerformanceRows(ds, TODAY, {
    dateWindow: 'all',
    departmentId: 'dept-acc',
    sortBy: 'assigned_desc',
  });
  assert.equal(accRows.length, 3);
  assert.ok(accRows.every((r) => r.departmentId === 'dept-acc'));

  // Priya Nair (emp-004) has TSK-109 assigned + TSK-110 shared additional assignee
  const allRows = computeEmployeePerformanceRows(ds, TODAY, { dateWindow: 'all' });
  const priya = allRows.find((r) => r.employeeId === 'emp-004')!;
  assert.equal(priya.metrics.total, 2);
  assert.equal(priya.metrics.completed, 1);
});

test('department rows, company breakdown, and date windowing sum consistently', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const deptRows = computeDepartmentPerformanceRows(ds, TODAY, { dateWindow: 'all' });
  assert.equal(deptRows.length, 32);
  const totalDeptTasks = deptRows.reduce((sum, r) => sum + r.metrics.total, 0);
  assert.equal(totalDeptTasks, ds.tasks.length);

  const company = computeCompanyPerformanceBreakdown(ds, TODAY, 'all');
  const statusSum = company.statusDistribution.reduce((s, x) => s + x.count, 0);
  const prioritySum = company.priorityDistribution.reduce((s, x) => s + x.count, 0);
  assert.equal(statusSum, 20);
  assert.equal(prioritySum, 20);
  assert.ok(company.attentionEmployees.length >= 2);

  const monthFiltered = filterTasksByPerformanceWindow(ds.tasks, 'this_month', TODAY);
  assert.ok(monthFiltered.length > 0 && monthFiltered.length <= ds.tasks.length);
});

test('buildPerformanceCsv escapes commas, quotes, and newlines properly', () => {
  const csv = buildPerformanceCsv(
    ['Employee', 'Department', 'Completed'],
    [['Rajesh, "Demo"', 'Accounts', 4]]
  );
  assert.equal(csv, 'Employee,Department,Completed\r\n"Rajesh, ""Demo""",Accounts,4');
});

test('computeEntityPerformance and subtractDaysIso guard malformed dates and count early completions', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const synthetic = [
    { ...ds.tasks[0], id: 'T-BAD-DUE', status: 'In Progress' as const, dueDate: '2026-02-31', closedIncomplete: false },
    { ...ds.tasks[1], id: 'T-BAD-DONE', status: 'Completed' as const, completedAt: 'invalid', dueDate: '2026-12-20', verifiedApproved: false, closedIncomplete: false },
    { ...ds.tasks[2], id: 'T-EARLY', status: 'Completed' as const, completedAt: '2026-12-18', dueDate: '2026-12-25', verifiedApproved: true, closedIncomplete: false },
    { ...ds.tasks[3], id: 'T-CLOSED', status: 'On Hold' as const, dueDate: '2026-12-01', closedIncomplete: true },
  ];
  const metrics = computeEntityPerformance(synthetic, TODAY);
  assert.equal(metrics.overdue, 0);
  assert.equal(metrics.rejectedIncomplete, 1);
  assert.equal(metrics.earlyCompleted, 1);
  assert.equal(metrics.earlyRate, 100);
  assert.equal(metrics.notChecked, 1);
  assert.equal(metrics.onTimeRate, 100);
  assert.equal(subtractDaysIso('bad-date', 30), 'bad-date');
});

test('buildPerformanceCsv neutralizes formula-leading strings while keeping numbers numeric', () => {
  const csv = buildPerformanceCsv(
    ['Formula', 'Plus', 'MinusText', 'At', 'SignedNumber'],
    [['=SUM(A1:A2)', '+cmd|calc', '-1+1', '@mention', -5]]
  );
  assert.equal(
    csv,
    "Formula,Plus,MinusText,At,SignedNumber\r\n'=SUM(A1:A2),'+cmd|calc,'-1+1,'@mention,-5"
  );
});
