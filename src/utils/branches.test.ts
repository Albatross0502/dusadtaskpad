import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import type { DepartmentRecord, EmployeeRecord, TaskRecord } from '../types/domain';
import {
  buildBranchSummaryReports,
  canAccessBranchData,
  canAdministerCrossBranch,
  DEFAULT_HQ_BRANCH,
  filterDepartmentsByBranch,
  filterEmployeesByBranch,
  filterTasksByBranch,
  resolveEntityBranchId,
  validateBranchRecord,
  validateOrgWideUniquenessAcrossBranches,
  type BranchRecord,
} from './branches';

test('Phase 32: multi-branch isolation, reporting, org-wide uniqueness, and 500-employee performance', () => {
  const dataset = createDemoDataset(new Date('2027-01-02T09:00:00Z'));

  // 1) Legacy records with omitted branchId resolve safely to HQ without redesign
  assert.equal(resolveEntityBranchId(undefined), DEFAULT_HQ_BRANCH.id);
  assert.equal(resolveEntityBranchId(''), DEFAULT_HQ_BRANCH.id);
  assert.equal(resolveEntityBranchId('br-jaipur-2'), 'br-jaipur-2');

  // 2) Add a future branch and validate uniqueness
  const branch2: BranchRecord = {
    id: 'br-jaipur-2',
    code: 'JPR2',
    name: 'Jaipur Processing Unit II',
    city: 'Jaipur',
    active: true,
    isPrimary: false,
    createdAt: '2027-01-02',
  };
  const branches: BranchRecord[] = [DEFAULT_HQ_BRANCH, branch2];
  assert.equal(
    validateBranchRecord({ code: 'HQ', name: 'Duplicate HQ', city: 'Jaipur' }, branches).valid,
    false
  );
  assert.equal(
    validateBranchRecord({ code: 'KOTA1', name: 'Kota Depot', city: 'Kota' }, branches).valid,
    true
  );

  // 3) Branch-specific department, employee, and task
  const b2Dept: DepartmentRecord = {
    ...dataset.departments[0],
    id: 'dept-jpr2-ops',
    name: 'Unit II Packaging',
    branchId: branch2.id,
  };
  const b2Emp: EmployeeRecord = {
    ...dataset.employees[0],
    id: 'emp-jpr2-001',
    employeeCode: 'JPR2-001',
    loginId: 'JPR2001',
    name: 'Rohan Meena (Unit II)',
    departmentId: b2Dept.id,
    branchId: branch2.id,
  };
  const b2TaskClosedInc: TaskRecord = {
    ...dataset.tasks[0],
    id: 'TSK-JPR2-001',
    title: 'Unit II line audit',
    departmentId: b2Dept.id,
    assigneeId: b2Emp.id,
    branchId: branch2.id,
    status: 'Closed But Incomplete',
    closedIncomplete: true,
  };
  const b2TaskOpen: TaskRecord = {
    ...dataset.tasks[1],
    id: 'TSK-JPR2-002',
    title: 'Unit II dispatch tally',
    departmentId: b2Dept.id,
    assigneeId: b2Emp.id,
    branchId: branch2.id,
    status: 'In Progress',
    closedIncomplete: false,
  };

  const allDepts = [...dataset.departments, b2Dept];
  const allEmps = [...dataset.employees, b2Emp];
  const allTasks = [...dataset.tasks, b2TaskClosedInc, b2TaskOpen];

  // 4) Strict branch isolation vs cross-branch admin rights
  assert.equal(canAdministerCrossBranch('super_admin'), true);
  assert.equal(canAdministerCrossBranch('director'), true);
  assert.equal(canAdministerCrossBranch('department_manager'), false);
  assert.equal(canAccessBranchData('employee', 'br-hq', 'br-jaipur-2'), false);
  assert.equal(canAccessBranchData('director', 'br-hq', 'br-jaipur-2'), true);

  assert.equal(
    filterDepartmentsByBranch(allDepts, 'department_manager', 'br-hq').some(
      (d) => d.id === b2Dept.id
    ),
    false
  );
  assert.equal(
    filterEmployeesByBranch(allEmps, 'department_manager', 'br-hq').some((e) => e.id === b2Emp.id),
    false
  );
  assert.equal(
    filterTasksByBranch(allTasks, 'employee', 'br-hq').some((t) => t.id === b2TaskOpen.id),
    false
  );
  assert.equal(
    filterTasksByBranch(allTasks, 'super_admin', 'br-hq', 'br-jaipur-2').length,
    2
  );

  // 5) Branch-level reporting separates Closed But Incomplete from Completed
  const reports = buildBranchSummaryReports(branches, allDepts, allEmps, allTasks);
  const jpr2Report = reports.find((r) => r.branchId === branch2.id);
  assert.ok(jpr2Report);
  assert.equal(jpr2Report.departmentCount, 1);
  assert.equal(jpr2Report.employeeCount, 1);
  assert.equal(jpr2Report.openTaskCount, 1);
  assert.equal(jpr2Report.closedIncompleteCount, 1);
  assert.equal(jpr2Report.completedTaskCount, 0);

  // 6) Org-wide uniqueness across branches catches cross-branch collisions
  const uniqueOk = validateOrgWideUniquenessAcrossBranches(allEmps, allTasks);
  assert.equal(uniqueOk.unique, true);

  const collidingEmp: EmployeeRecord = {
    ...b2Emp,
    id: 'emp-jpr2-002',
    employeeCode: dataset.employees[0].employeeCode, // duplicate across branches!
    loginId: 'UNIQUEJPR2002',
  };
  const uniqueFail = validateOrgWideUniquenessAcrossBranches([...allEmps, collidingEmp], allTasks);
  assert.equal(uniqueFail.unique, false);
  assert.equal(uniqueFail.duplicateEmployeeCodes.length, 1);

  // 7) 500-employee / 2,000-task multi-branch performance & isolation check
  const scaleEmps: EmployeeRecord[] = Array.from({ length: 500 }, (_, i) => ({
    ...b2Emp,
    id: `scale-emp-${i}`,
    employeeCode: `SC${String(i).padStart(4, '0')}`,
    loginId: `SCL${String(i).padStart(4, '0')}`,
    branchId: i % 2 === 0 ? 'br-hq' : 'br-jaipur-2',
  }));
  const scaleTasks: TaskRecord[] = Array.from({ length: 2000 }, (_, i) => ({
    ...b2TaskOpen,
    id: `SC-TSK-${String(i).padStart(5, '0')}`,
    branchId: i % 2 === 0 ? 'br-hq' : 'br-jaipur-2',
  }));

  const startMs = Date.now();
  const scaleReports = buildBranchSummaryReports(branches, allDepts, scaleEmps, scaleTasks);
  const scaleUnique = validateOrgWideUniquenessAcrossBranches(scaleEmps, scaleTasks);
  const hqTasksOnly = filterTasksByBranch(scaleTasks, 'department_manager', 'br-hq');
  const elapsedMs = Date.now() - startMs;

  assert.equal(scaleUnique.unique, true);
  assert.equal(hqTasksOnly.length, 1000);
  assert.equal(scaleReports.reduce((s, r) => s + r.employeeCount, 0), 500);
  assert.ok(elapsedMs < 500, `Expected <500ms, got ${elapsedMs}ms`);
});
