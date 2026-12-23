import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  applyDepartmentSave,
  applyEmployeeSave,
  applyEmployeeToggleActive,
  applyReportingUpdate,
  buildHierarchyForest,
  canManageOrganisation,
  getDepartmentMetrics,
  getEmployeeWorkload,
  getHierarchyStats,
  getInvalidManagerIds,
  validateDepartmentForm,
  validateEmployeeForm,
  wouldCreateReportingCycle,
} from './organisation';

const TODAY = '2026-12-20';

test('canManageOrganisation allows only director and super_admin', () => {
  assert.equal(canManageOrganisation('director'), true);
  assert.equal(canManageOrganisation('super_admin'), true);
  assert.equal(canManageOrganisation('department_manager'), false);
  assert.equal(canManageOrganisation('team_leader'), false);
  assert.equal(canManageOrganisation('employee'), false);
  assert.equal(canManageOrganisation('reviewer'), false);
});

test('validateEmployeeForm rejects missing fields, duplicate code/email, and reporting cycles', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const emptyErrors = validateEmployeeForm(
    {
      employeeCode: '',
      name: '',
      email: 'bad-email',
      phone: '12',
      departmentId: 'missing',
      subDepartment: '',
      designation: '',
      role: 'employee',
      managerId: '',
      teamLeaderId: '',
      active: true,
    },
    ds.employees,
    ds.departments
  );

  assert.ok(emptyErrors.employeeCode);
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.email);
  assert.ok(emptyErrors.phone);
  assert.ok(emptyErrors.departmentId);
  assert.ok(emptyErrors.designation);

  const dupErrors = validateEmployeeForm(
    {
      employeeCode: 'DEMO-003',
      name: 'Duplicate User',
      email: 'manager@dusad-demo.local',
      phone: '9800000999',
      departmentId: 'dept-acc',
      subDepartment: 'GST',
      designation: 'Analyst',
      role: 'employee',
      managerId: 'emp-007', // emp-007 reports to emp-003!
      teamLeaderId: 'emp-003',
      active: true,
    },
    ds.employees,
    ds.departments,
    'emp-003'
  );
  // Same code/email on self should NOT error
  assert.equal(dupErrors.employeeCode, undefined);
  assert.equal(dupErrors.email, undefined);
  // Cycle and self team leader MUST error
  assert.ok(dupErrors.managerId);
  assert.ok(dupErrors.teamLeaderId);
});

test('cycle detection blocks self and descendants and builds deterministic hierarchy', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const invalidForDirector = getInvalidManagerIds(ds.employees, 'emp-001');
  assert.equal(invalidForDirector.has('emp-001'), true);
  assert.equal(invalidForDirector.has('emp-003'), true);
  assert.equal(invalidForDirector.has('emp-007'), true);

  assert.equal(wouldCreateReportingCycle(ds.employees, 'emp-003', 'emp-007'), true);
  assert.equal(wouldCreateReportingCycle(ds.employees, 'emp-007', 'emp-006'), false);

  const forest = buildHierarchyForest(ds.employees);
  assert.equal(forest.length, 1);
  assert.equal(forest[0].employee.id, 'emp-001');

  const stats = getHierarchyStats(ds.employees);
  assert.equal(stats.totalEmployees, 10);
  assert.equal(stats.rootCount, 1);
  assert.equal(stats.orphanCount, 0);
  assert.ok(stats.maxDepth >= 3);
});

test('applyEmployeeSave, toggle active, and reporting update mutate cleanly with activity log', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const created = applyEmployeeSave(
    ds,
    {
      employeeCode: 'DEMO-011',
      name: 'Kiran Patel (Demo)',
      email: 'kiran@dusad-demo.local',
      phone: '9800000111',
      departmentId: 'dept-acc',
      subDepartment: 'TDS',
      designation: 'Accounts Officer (Sample)',
      role: 'employee',
      managerId: 'emp-003',
      teamLeaderId: '',
      active: true,
    },
    null,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:00`
  );
  assert.equal(created.ok, true);
  assert.equal(created.dataset.employees.length, 11);
  assert.equal(created.dataset.activities[0].action, 'Employee Added');

  const toggled = applyEmployeeToggleActive(
    created.dataset,
    created.savedId!,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:05`
  );
  assert.equal(toggled.ok, true);
  assert.equal(toggled.nextActive, false);

  const cycleAttempt = applyReportingUpdate(
    toggled.dataset,
    'emp-003',
    'emp-007',
    null,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:06`
  );
  assert.equal(cycleAttempt.ok, false);

  const validMove = applyReportingUpdate(
    toggled.dataset,
    'emp-007',
    'emp-006',
    null,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:07`
  );
  assert.equal(validMove.ok, true);
  assert.equal(
    validMove.dataset.employees.find((e) => e.id === 'emp-007')?.managerId,
    'emp-006'
  );
});

test('validateDepartmentForm, applyDepartmentSave, and metrics work accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const badDept = validateDepartmentForm(
    { name: 'Accounts', managerId: 'emp-003', subDepartments: ['GST', 'gst'], active: true },
    ds.departments,
    ds.employees
  );
  assert.ok(badDept.name);
  assert.ok(badDept.subDepartments);

  const updatedAccounts = applyDepartmentSave(
    ds,
    {
      name: 'Accounts',
      managerId: 'emp-003',
      subDepartments: ['GST', 'TDS', 'MIS', 'Sales', 'Purchase', 'Banking'],
      active: true,
    },
    'dept-acc',
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 11:00`
  );
  assert.equal(updatedAccounts.ok, true);
  const acc = updatedAccounts.dataset.departments.find((d) => d.id === 'dept-acc')!;
  assert.deepEqual(acc.subDepartments, ['GST', 'TDS', 'MIS', 'Sales', 'Purchase', 'Banking']);

  const metrics = getDepartmentMetrics(acc, updatedAccounts.dataset.employees, updatedAccounts.dataset.tasks, TODAY);
  assert.equal(metrics.totalEmployees, 3);
  assert.ok(metrics.openTasks > 0);

  const workload = getEmployeeWorkload(ds.tasks, 'emp-005', TODAY);
  assert.ok(workload.total >= 3);
  assert.equal(workload.completed, 1);
});

test('getEmployeeWorkload and getDepartmentMetrics exclude closedIncomplete and malformed due dates from overdue', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const acc = ds.departments.find((d) => d.id === 'dept-acc')!;
  const baseWorkload = getEmployeeWorkload(ds.tasks, 'emp-007', TODAY);
  const baseMetrics = getDepartmentMetrics(acc, ds.employees, ds.tasks, TODAY);

  const augmentedTasks = [
    ...ds.tasks,
    {
      ...ds.tasks[0],
      id: 'TSK-ORG-901',
      departmentId: 'dept-acc',
      assigneeId: 'emp-007',
      additionalAssigneeIds: [],
      status: 'On Hold' as const,
      closedIncomplete: true,
      dueDate: '2026-12-01',
    },
    {
      ...ds.tasks[0],
      id: 'TSK-ORG-902',
      departmentId: 'dept-acc',
      assigneeId: 'emp-007',
      additionalAssigneeIds: [],
      status: 'In Progress' as const,
      closedIncomplete: false,
      dueDate: 'invalid-date',
    },
  ];

  const nextWorkload = getEmployeeWorkload(augmentedTasks, 'emp-007', TODAY);
  const nextMetrics = getDepartmentMetrics(acc, ds.employees, augmentedTasks, TODAY);

  assert.equal(nextWorkload.overdue, baseWorkload.overdue);
  assert.equal(nextMetrics.overdueTasks, baseMetrics.overdueTasks);
  assert.equal(nextWorkload.open, baseWorkload.open + 2);
  assert.equal(nextMetrics.openTasks, baseMetrics.openTasks + 2);
});
