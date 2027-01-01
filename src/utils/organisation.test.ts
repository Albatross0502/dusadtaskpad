import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  applyAssignEmployeesToDepartment,
  applyDepartmentPermissionOverride,
  applyDepartmentSave,
  applyDepartmentToggleActive,
  applyEmployeeArchive,
  applyEmployeeRestore,
  applyEmployeeSave,
  applyEmployeeToggleActive,
  applyReportingUpdate,
  applySubDepartmentAdd,
  applySubDepartmentRename,
  applySubDepartmentToggleActive,
  buildHierarchyForest,
  canManageOrganisation,
  getActiveSubDepartmentNames,
  getAssignableEmployees,
  getDepartmentHistoricalRefCount,
  getDepartmentMetrics,
  getEmployeeWorkload,
  getHierarchyStats,
  getInvalidManagerIds,
  getSelectableDepartments,
  getSubDepartmentRecords,
  isEmployeeArchived,
  migrateDepartmentMaster,
  resolveDepartmentPermission,
  validateDepartmentForm,
  validateEmployeeForm,
  wouldCreateReportingCycle,
} from './organisation';
import { buildTaskFormInput, validateTaskForm } from './tasks';
import { mapEmployeeToRow, mapRowToEmployee } from '../lib/supabase/mappers';
import { EXACT_30_DEPARTMENTS } from '../constants/departmentsMaster';
import { getDefaultPermissionMatrix, toggleMatrixPermission } from './admin';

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

test('validateEmployeeForm allows blank optional contact emails without collisions', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const employeesWithBlankEmail = [
    ...ds.employees,
    {
      ...ds.employees[0],
      id: 'emp-blank-1',
      employeeCode: 'DUSAD-901',
      email: '',
    },
  ];

  const validBlank = validateEmployeeForm(
    {
      employeeCode: 'DUSAD-902',
      name: 'Field Staff Member',
      email: '   ',
      phone: '9800000902',
      departmentId: ds.departments[0].id,
      subDepartment: '',
      designation: 'Operator',
      role: 'employee',
      managerId: '',
      teamLeaderId: '',
      active: true,
    },
    employeesWithBlankEmail,
    ds.departments
  );
  assert.equal(validBlank.email, undefined);
  assert.equal(Object.keys(validBlank).length, 0);

  const duplicateNonEmpty = validateEmployeeForm(
    {
      employeeCode: 'DUSAD-903',
      name: 'Another Staff',
      email: ds.employees[0].email,
      phone: '9800000903',
      departmentId: ds.departments[0].id,
      subDepartment: '',
      designation: 'Operator',
      role: 'employee',
      managerId: '',
      teamLeaderId: '',
      active: true,
    },
    employeesWithBlankEmail,
    ds.departments
  );
  assert.ok(duplicateNonEmpty.email);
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
  // Add & Restrict Only preserves Audit / Dues instead of deleting it when omitted from input
  assert.deepEqual(acc.subDepartments, ['GST', 'TDS', 'MIS', 'Sales', 'Purchase', 'Audit / Dues', 'Banking']);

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

test('Phase 6: seeds all 30 master department names (Packaging fixed) plus 2 legacy demo departments', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const names = new Set(ds.departments.map((d) => d.name));
  assert.equal(EXACT_30_DEPARTMENTS.length, 30);
  for (const requiredName of EXACT_30_DEPARTMENTS) {
    assert.ok(names.has(requiredName), `Missing master department: ${requiredName}`);
  }
  assert.ok(names.has('Packaging'));
  assert.ok(!names.has('Packaing'));
  assert.ok(names.has('Saini Ware House'));
  assert.ok(names.has('HR&Admin'));
  assert.ok(names.has('Human Resources (HR)'));
  assert.ok(names.has('Director / Company Management'));
  assert.ok(names.has('Management'));
  assert.equal(ds.departments.length, 32);

  const selectable = getSelectableDepartments(ds.departments);
  assert.ok(!selectable.some((d) => d.isLegacyDemo));
  assert.equal(selectable.length, 30);
  const selectableForEdit = getSelectableDepartments(ds.departments, 'dept-dir');
  assert.ok(selectableForEdit.some((d) => d.id === 'dept-dir'));
});

test('Phase 6: sub-department add & restrict preserves historical references and never deletes', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const refsBefore = getDepartmentHistoricalRefCount(ds, 'dept-acc');
  assert.ok(refsBefore.tasks > 0);
  assert.ok(refsBefore.employees > 0);

  const added = applySubDepartmentAdd(
    ds,
    'dept-acc',
    'Treasury',
    'emp-002',
    'Neha Verma (Demo)',
    `${TODAY} 10:15`
  );
  assert.equal(added.ok, true);
  assert.equal(added.dataset.activities[0].action, 'Sub-Department Added');

  const duplicate = applySubDepartmentAdd(
    added.dataset,
    'dept-acc',
    'treasury',
    'emp-002',
    'Neha Verma (Demo)',
    `${TODAY} 10:16`
  );
  assert.equal(duplicate.ok, false);

  const restrictedSub = applySubDepartmentToggleActive(
    added.dataset,
    'dept-acc',
    added.subDepartment!.id,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:20`
  );
  assert.equal(restrictedSub.ok, true);
  assert.equal(restrictedSub.nextActive, false);
  const accAfter = restrictedSub.dataset.departments.find((d) => d.id === 'dept-acc')!;
  const allSubs = getSubDepartmentRecords(accAfter);
  assert.ok(allSubs.some((s) => s.name === 'Treasury' && !s.active && s.restrictedAt === `${TODAY} 10:20`));
  assert.ok(!getActiveSubDepartmentNames(accAfter).includes('Treasury'));

  // Saving department preserves restricted sub-department and does not wipe employees
  const savedAfter = applyDepartmentSave(
    restrictedSub.dataset,
    { name: 'ACCOUNTS', managerId: 'emp-003', subDepartments: ['GST'], active: true },
    'dept-acc',
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 10:25`
  );
  assert.equal(savedAfter.ok, true);
  const accPersisted = savedAfter.dataset.departments.find((d) => d.id === 'dept-acc')!;
  assert.ok(getSubDepartmentRecords(accPersisted).some((s) => s.name === 'Treasury' && !s.active));
  assert.equal(
    savedAfter.dataset.employees.find((e) => e.id === 'emp-003')?.subDepartment,
    'MIS'
  );

  // Restricting department preserves all task and employee references
  const restrictedDept = applyDepartmentToggleActive(
    savedAfter.dataset,
    'dept-acc',
    'emp-002',
    'Neha Verma (Demo)',
    `${TODAY} 10:30`
  );
  assert.equal(restrictedDept.ok, true);
  assert.equal(restrictedDept.nextActive, false);
  assert.equal(restrictedDept.dataset.activities[0].action, 'Department Restricted');
  const refsAfter = getDepartmentHistoricalRefCount(restrictedDept.dataset, 'dept-acc');
  assert.deepEqual(refsAfter, refsBefore);
});

test('Phase 6: migrateDepartmentMaster upgrades legacy 7-dept list and canManageOrganisation respects permissionMatrix', () => {
  const legacySeven = [
    { id: 'dept-dir', name: 'Director / Company Management', subDepartments: [], active: true, managerId: 'emp-001' },
    { id: 'dept-acc', name: 'Accounts', subDepartments: ['GST', 'TDS'], active: false, restrictedAt: '2026-12-01', managerId: 'emp-003' },
    { id: 'dept-adm', name: 'Admin', subDepartments: [], active: true, managerId: 'emp-002' },
    { id: 'dept-mgt', name: 'Management', subDepartments: [], active: true, managerId: 'emp-006' },
    { id: 'dept-prd', name: 'Production', subDepartments: [], active: true, managerId: 'emp-004' },
    { id: 'dept-qty', name: 'Quality', subDepartments: [], active: true, managerId: 'emp-005' },
    { id: 'dept-hr', name: 'HR', subDepartments: [], active: true, managerId: 'emp-010' },
    { id: 'dept-m22', name: 'Packaing', subDepartments: [], active: true, managerId: 'emp-001' },
  ];

  const migrated = migrateDepartmentMaster(legacySeven, 'emp-001');
  assert.equal(migrated.length, 32);
  const acc = migrated.find((d) => d.id === 'dept-acc')!;
  assert.equal(acc.name, 'ACCOUNTS');
  assert.equal(acc.active, false);
  assert.equal(acc.restrictedAt, '2026-12-01');
  assert.equal(acc.subDepartmentRecords?.length, 2);
  assert.equal(migrated.find((d) => d.id === 'dept-hr')?.name, 'Human Resources (HR)');
  assert.equal(migrated.find((d) => d.id === 'dept-m22')?.name, 'Packaging');
  assert.equal(migrated.find((d) => d.id === 'dept-dir')?.isLegacyDemo, true);

  const matrix = getDefaultPermissionMatrix();
  assert.equal(canManageOrganisation('department_manager', matrix), false);
  const granted = toggleMatrixPermission(matrix, 'department_manager', 'manage_organisation');
  assert.equal(granted.ok, true);
  assert.equal(canManageOrganisation('department_manager', granted.matrix), true);
});

test('Prod Phase 2: sub-department rename, employee assignment, and department permission overrides work safely', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const acc = ds.departments.find((d) => d.id === 'dept-acc')!;
  const gstSub = getSubDepartmentRecords(acc).find((s) => s.name === 'GST')!;
  assert.ok(gstSub);

  // Duplicate rename blocked
  const dup = applySubDepartmentRename(ds, acc.id, gstSub.id, 'TDS', 'emp-001', 'Director', `${TODAY} 10:00`);
  assert.equal(dup.ok, false);

  // Valid rename preserves links on tasks & employees
  const renamed = applySubDepartmentRename(
    ds,
    acc.id,
    gstSub.id,
    'GST & Indirect Tax',
    'emp-001',
    'Director',
    `${TODAY} 10:01`
  );
  assert.equal(renamed.ok, true);
  assert.equal(
    renamed.dataset.departments.find((d) => d.id === 'dept-acc')?.subDepartments.includes('GST & Indirect Tax'),
    true
  );
  assert.equal(
    renamed.dataset.activities[0].action,
    'Sub-Department Renamed'
  );

  // Assign employees into active department
  const assigned = applyAssignEmployeesToDepartment(
    renamed.dataset,
    'dept-acc',
    ['emp-004'],
    'GST & Indirect Tax',
    'emp-001',
    'Director',
    `${TODAY} 10:05`
  );
  assert.equal(assigned.ok, true);
  assert.equal(assigned.dataset.employees.find((e) => e.id === 'emp-004')?.departmentId, 'dept-acc');
  assert.equal(assigned.dataset.employees.find((e) => e.id === 'emp-004')?.subDepartment, 'GST & Indirect Tax');

  // Block assigning into restricted department
  const restricted = applyDepartmentToggleActive(assigned.dataset, 'dept-acc', 'emp-001', 'Director', `${TODAY} 10:10`);
  const blockedAssign = applyAssignEmployeesToDepartment(
    restricted.dataset,
    'dept-acc',
    ['emp-005'],
    undefined,
    'emp-001',
    'Director',
    `${TODAY} 10:11`
  );
  assert.equal(blockedAssign.ok, false);

  // Department-level permission override & fallback to global matrix
  const matrix = getDefaultPermissionMatrix();
  assert.equal(resolveDepartmentPermission(acc, matrix, 'employee', 'approve_tasks'), false);
  const overrideSet = applyDepartmentPermissionOverride(
    ds,
    'dept-acc',
    'employee',
    'approve_tasks',
    true,
    'emp-001',
    'Director',
    `${TODAY} 10:15`
  );
  assert.equal(overrideSet.ok, true);
  const accWithOverride = overrideSet.dataset.departments.find((d) => d.id === 'dept-acc');
  assert.equal(resolveDepartmentPermission(accWithOverride, matrix, 'employee', 'approve_tasks'), true);
  const overrideCleared = applyDepartmentPermissionOverride(
    overrideSet.dataset,
    'dept-acc',
    'employee',
    'approve_tasks',
    null,
    'emp-001',
    'Director',
    `${TODAY} 10:16`
  );
  assert.equal(
    resolveDepartmentPermission(
      overrideCleared.dataset.departments.find((d) => d.id === 'dept-acc'),
      matrix,
      'employee',
      'approve_tasks'
    ),
    false
  );
});

test('Prod Phase 3: employee archiving, restoration, assignment guards, and mapper round-trip preserve history', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const targetId = 'emp-008';
  const targetBefore = ds.employees.find((e) => e.id === targetId)!;
  assert.ok(targetBefore);
  assert.equal(isEmployeeArchived(targetBefore), false);

  const tasksBeforeCount = ds.tasks.length;
  const approvalsBeforeCount = ds.tasks.filter((t) => t.reviewerId === targetId || t.assigneeId === targetId).length;

  // Archive employee with reason
  const archived = applyEmployeeArchive(
    ds,
    targetId,
    'Left organisation (sample record)',
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 12:00`
  );
  assert.equal(archived.ok, true);
  const empArchived = archived.dataset.employees.find((e) => e.id === targetId)!;
  assert.equal(isEmployeeArchived(empArchived), true);
  assert.equal(empArchived.active, false);
  assert.equal(empArchived.archivedAt, `${TODAY} 12:00`);
  assert.equal(empArchived.archivedById, 'emp-001');
  assert.equal(empArchived.archivedByName, 'Rajesh Sharma (Demo)');
  assert.equal(empArchived.archiveReason, 'Left organisation (sample record)');
  assert.equal(archived.dataset.activities[0].action, 'Employee Archived');

  // Historical tasks & counts are untouched
  assert.equal(archived.dataset.tasks.length, tasksBeforeCount);
  assert.equal(
    archived.dataset.tasks.filter((t) => t.reviewerId === targetId || t.assigneeId === targetId).length,
    approvalsBeforeCount
  );

  // Double-archive blocked
  const doubleArchive = applyEmployeeArchive(
    archived.dataset,
    targetId,
    'Duplicate attempt',
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 12:01`
  );
  assert.equal(doubleArchive.ok, false);

  // Excluded from assignable employees
  assert.equal(
    getAssignableEmployees(archived.dataset.employees).some((e) => e.id === targetId),
    false
  );

  // Toggle active cannot bypass archive state
  const toggleBlocked = applyEmployeeToggleActive(
    archived.dataset,
    targetId,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 12:02`
  );
  assert.equal(toggleBlocked.ok, false);

  // Department reassignment blocked for archived employee
  const deptAssignBlocked = applyAssignEmployeesToDepartment(
    archived.dataset,
    'dept-acc',
    [targetId],
    undefined,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 12:03`
  );
  assert.equal(deptAssignBlocked.ok, false);

  // New task assignment (primary & additional) blocked by validateTaskForm
  const newTaskPrimary = buildTaskFormInput(ds.tasks[0]);
  newTaskPrimary.title = 'New Task For Archived User';
  newTaskPrimary.instructions = 'Should be blocked by validation';
  newTaskPrimary.departmentId = targetBefore.departmentId;
  newTaskPrimary.startDate = TODAY;
  newTaskPrimary.dueDate = TODAY;
  newTaskPrimary.assigneeId = targetId;
  newTaskPrimary.additionalAssigneeIds = [];
  newTaskPrimary.reviewerId = 'emp-001';
  const primaryErrors = validateTaskForm(newTaskPrimary, archived.dataset.employees, {
    isEditing: false,
  });
  assert.ok(primaryErrors.assigneeId);

  const newTaskExtra = {
    ...newTaskPrimary,
    assigneeId: 'emp-007',
    additionalAssigneeIds: [targetId],
  };
  const extraErrors = validateTaskForm(newTaskExtra, archived.dataset.employees, {
    isEditing: false,
  });
  assert.ok(extraErrors.assigneeId);

  // Editing an existing task where the archived employee was ALREADY assigned is permitted
  const historicalEditErrors = validateTaskForm(newTaskPrimary, archived.dataset.employees, {
    isEditing: true,
    existingAssigneeIds: [targetId],
  });
  assert.equal(historicalEditErrors.assigneeId, undefined);

  // Supabase row mapper round-trip preserves archive fields losslessly
  const row = mapEmployeeToRow(empArchived);
  assert.equal(row.archived, true);
  assert.equal(row.active, false);
  assert.equal(row.archived_at, `${TODAY} 12:00`);
  assert.equal(row.archived_by_id, 'emp-001');
  assert.equal(row.archive_reason, 'Left organisation (sample record)');
  const roundTripped = mapRowToEmployee(row);
  assert.equal(roundTripped.archived, true);
  assert.equal(roundTripped.active, false);
  assert.equal(roundTripped.archivedAt, `${TODAY} 12:00`);
  assert.equal(roundTripped.archivedById, 'emp-001');
  assert.equal(roundTripped.archiveReason, 'Left organisation (sample record)');

  // Restore archived employee
  const restored = applyEmployeeRestore(
    archived.dataset,
    targetId,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 13:00`
  );
  assert.equal(restored.ok, true);
  const empRestored = restored.dataset.employees.find((e) => e.id === targetId)!;
  assert.equal(isEmployeeArchived(empRestored), false);
  assert.equal(empRestored.active, true);
  assert.equal(empRestored.restoredAt, `${TODAY} 13:00`);
  assert.equal(empRestored.restoredByName, 'Rajesh Sharma (Demo)');
  assert.equal(restored.dataset.activities[0].action, 'Employee Restored');
  assert.ok(restored.dataset.activities[0].detail.includes('Left organisation (sample record)'));
  assert.equal(
    getAssignableEmployees(restored.dataset.employees).some((e) => e.id === targetId),
    true
  );

  // Double-restore blocked
  const doubleRestore = applyEmployeeRestore(
    restored.dataset,
    targetId,
    'emp-001',
    'Rajesh Sharma (Demo)',
    `${TODAY} 13:01`
  );
  assert.equal(doubleRestore.ok, false);
});

