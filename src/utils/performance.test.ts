import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildPerformanceCsv,
  computeCompanyPerformanceBreakdown,
  computeDepartmentPerformanceRows,
  computeEmployeePerformanceRows,
  computeEntityPerformance,
  computeWeightedPerformanceScore,
  filterTasksByPerformanceWindow,
  subtractDaysIso,
} from './performance';
import { getDefaultPerformanceScoring } from './admin';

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

test('computeWeightedPerformanceScore respects disabled flag, zero tasks, penalties, clamping, and grade bands', () => {
  const config = getDefaultPerformanceScoring();
  const baseMetrics = {
    total: 10,
    open: 2,
    completed: 8,
    verifiedApproved: 6,
    unverifiedCompleted: 2,
    notChecked: 2,
    earlyCompleted: 4,
    onTimeCompleted: 8,
    lateCompleted: 0,
    overdue: 1,
    underReview: 1,
    returned: 1,
    rejectedIncomplete: 0,
    completionRate: 80,
    verificationRate: 75,
    earlyRate: 50,
    onTimeRate: 100,
  };

  assert.equal(
    computeWeightedPerformanceScore(baseMetrics, { ...config, enabled: false }),
    null
  );
  assert.equal(
    computeWeightedPerformanceScore({ ...baseMetrics, total: 0 }, config),
    null
  );

  // Base: 80*0.4 + 100*0.35 + 75*0.15 + 50*0.1 = 32 + 35 + 11.25 + 5 = 83.25
  // Penalty: 1*5 + 1*3 = 8 => 75.25 -> rounds to 75 (Grade B)
  const scored = computeWeightedPerformanceScore(baseMetrics, config);
  assert.ok(scored);
  assert.equal(scored.baseScore, 83.3);
  assert.equal(scored.penalty, 8);
  assert.equal(scored.score, 75);
  assert.equal(scored.grade, 'B');

  // Grade A boundary
  const perfect = computeWeightedPerformanceScore(
    {
      ...baseMetrics,
      overdue: 0,
      returned: 0,
      completionRate: 100,
      onTimeRate: 100,
      verificationRate: 100,
      earlyRate: 100,
    },
    config
  );
  assert.equal(perfect?.score, 100);
  assert.equal(perfect?.grade, 'A');

  // Grade C and clamped Grade D
  const low = computeWeightedPerformanceScore(
    {
      ...baseMetrics,
      overdue: 2,
      returned: 0,
      completionRate: 60,
      onTimeRate: 60,
      verificationRate: 60,
      earlyRate: 60,
    },
    config
  );
  assert.equal(low?.score, 50);
  assert.equal(low?.grade, 'C');

  const clamped = computeWeightedPerformanceScore(
    {
      ...baseMetrics,
      overdue: 20,
      returned: 10,
      completionRate: 10,
      onTimeRate: 0,
      verificationRate: 0,
      earlyRate: 0,
    },
    config
  );
  assert.equal(clamped?.score, 0);
  assert.equal(clamped?.grade, 'D');
});

