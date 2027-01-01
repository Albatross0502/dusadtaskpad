import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import { getDefaultPermissionMatrix } from './admin';
import {
  applyAssignEmployeesToDepartment,
  applyDepartmentToggleActive,
  applyEmployeeSave,
  applySubDepartmentToggleActive,
  canUserAccessDepartment,
  getEmployeeTransferImpact,
  getSubDepartmentRecords,
  type EmployeeFormInput,
} from './organisation';
import { canEditTask, getAuthorisedTasksForRole } from './tasks';
import {
  canPerformWorkflowAction,
  isExecutorForTask,
  isReviewerForTask,
} from './taskWorkspace';

const TODAY = '2026-06-15';
const TS = `${TODAY} 11:00`;

function makeEmployeeFormFromRecord(
  emp: ReturnType<typeof createDemoDataset>['employees'][number],
  overrides: Partial<EmployeeFormInput> = {}
): EmployeeFormInput {
  return {
    employeeCode: emp.employeeCode,
    name: emp.name,
    email: emp.email,
    phone: emp.phone,
    departmentId: emp.departmentId,
    subDepartment: emp.subDepartment ?? '',
    designation: emp.designation,
    role: emp.role,
    managerId: emp.managerId ?? '',
    teamLeaderId: emp.teamLeaderId ?? '',
    active: emp.active,
    ...overrides,
  };
}

test('canUserAccessDepartment enforces strict department scope for non-admins', () => {
  assert.equal(canUserAccessDepartment('super_admin', 'dept-hr', 'dept-acc'), true);
  assert.equal(canUserAccessDepartment('director', 'dept-hr', 'dept-acc'), true);

  assert.equal(canUserAccessDepartment('department_manager', 'dept-acc', 'dept-acc'), true);
  assert.equal(canUserAccessDepartment('department_manager', 'dept-acc', 'dept-hr'), false);

  assert.equal(canUserAccessDepartment('team_leader', 'dept-acc', 'dept-acc'), true);
  assert.equal(canUserAccessDepartment('team_leader', 'dept-acc', 'dept-hr'), false);

  assert.equal(canUserAccessDepartment('reviewer', 'dept-acc', 'dept-acc'), true);
  assert.equal(canUserAccessDepartment('reviewer', 'dept-acc', 'dept-hr'), false);

  assert.equal(canUserAccessDepartment('employee', 'dept-acc', 'dept-acc'), true);
  assert.equal(canUserAccessDepartment('employee', 'dept-acc', 'dept-hr'), false);
  assert.equal(canUserAccessDepartment('employee', undefined, 'dept-acc'), false);
});

test('getEmployeeTransferImpact accurately counts preserved tasks and direct reports', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const emp = ds.employees.find((e) => e.id === 'emp-004')!;
  assert.ok(emp);

  const impact = getEmployeeTransferImpact(ds, emp.id);
  const matchingTasks = ds.tasks.filter(
    (t) => t.assigneeId === emp.id || t.additionalAssigneeIds.includes(emp.id)
  );
  const expectedOpen = matchingTasks.filter((t) => t.status !== 'Completed').length;
  const expectedCompleted = matchingTasks.filter((t) => t.status === 'Completed').length;
  const expectedReports = ds.employees.filter((e) => e.managerId === emp.id).length;

  assert.equal(impact.totalTasks, matchingTasks.length);
  assert.equal(impact.openTasks, expectedOpen);
  assert.equal(impact.completedTasks, expectedCompleted);
  assert.equal(impact.directReports, expectedReports);
  assert.ok(impact.overdueTasks >= 0 && impact.overdueTasks <= impact.openTasks);
});

test('applyEmployeeSave records transfer history, emits notification, and preserves historical tasks', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const target = ds.employees.find((e) => e.id === 'emp-004')!;
  const originalDeptId = target.departmentId;
  const destDept = ds.departments.find((d) => d.active && d.id !== originalDeptId)!;
  assert.ok(destDept);

  const beforeTasksSnapshot = ds.tasks.map((t) => ({
    id: t.id,
    departmentId: t.departmentId,
    assigneeId: t.assigneeId,
    status: t.status,
  }));
  const expectedImpact = getEmployeeTransferImpact(ds, target.id);

  const saved = applyEmployeeSave(
    ds,
    makeEmployeeFormFromRecord(target, {
      departmentId: destDept.id,
      subDepartment: destDept.subDepartments[0] ?? '',
      transferReason: 'Quarterly rotation',
    }),
    target.id,
    'emp-001',
    'Director',
    TS
  );

  assert.equal(saved.ok, true);
  const updatedEmp = saved.dataset.employees.find((e) => e.id === target.id)!;
  assert.equal(updatedEmp.departmentId, destDept.id);
  assert.ok(updatedEmp.departmentTransferHistory && updatedEmp.departmentTransferHistory.length === 1);

  const entry = updatedEmp.departmentTransferHistory[0];
  assert.equal(entry.fromDepartmentId, originalDeptId);
  assert.equal(entry.toDepartmentId, destDept.id);
  assert.equal(entry.reason, 'Quarterly rotation');
  assert.equal(entry.transferredById, 'emp-001');
  assert.equal(entry.preservedTotalTasks, expectedImpact.totalTasks);
  assert.equal(entry.preservedOpenTasks, expectedImpact.openTasks);

  const activity = saved.dataset.activities[0];
  assert.equal(activity.action, 'Employee Transferred');
  assert.ok(activity.detail.includes('Quarterly rotation'));

  const notif = saved.dataset.notifications[0];
  assert.equal(notif.userId, target.id);
  assert.equal(notif.category, 'Department transfer');

  // Every historical task keeps its original department and assignee untouched
  const afterTasksSnapshot = saved.dataset.tasks.map((t) => ({
    id: t.id,
    departmentId: t.departmentId,
    assigneeId: t.assigneeId,
    status: t.status,
  }));
  assert.deepEqual(afterTasksSnapshot, beforeTasksSnapshot);
});

test('applyEmployeeSave blocks transfer into restricted department or sub-department but allows non-transfer edits', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const acc = ds.departments.find((d) => d.id === 'dept-acc')!;
  const gstSub = getSubDepartmentRecords(acc)[0];
  assert.ok(gstSub);

  // Restrict dept-acc and test blocking another employee transferring into it
  const deptRestricted = applyDepartmentToggleActive(ds, 'dept-acc', 'emp-001', 'Director', TS);
  assert.equal(deptRestricted.ok, true);

  const outsider = deptRestricted.dataset.employees.find((e) => e.departmentId !== 'dept-acc')!;
  const blockedDeptTransfer = applyEmployeeSave(
    deptRestricted.dataset,
    makeEmployeeFormFromRecord(outsider, { departmentId: 'dept-acc', subDepartment: '' }),
    outsider.id,
    'emp-001',
    'Director',
    TS
  );
  assert.equal(blockedDeptTransfer.ok, false);
  assert.match(blockedDeptTransfer.error ?? '', /restricted/i);

  // Non-transfer profile edit for employee already in historical restricted department is allowed
  const insider = deptRestricted.dataset.employees.find((e) => e.departmentId === 'dept-acc')!;
  assert.ok(insider);
  const nonTransferEdit = applyEmployeeSave(
    deptRestricted.dataset,
    makeEmployeeFormFromRecord(insider, { designation: 'Senior Accountant (Verified)' }),
    insider.id,
    'emp-001',
    'Director',
    TS
  );
  assert.equal(nonTransferEdit.ok, true);
  assert.equal(
    nonTransferEdit.dataset.employees.find((e) => e.id === insider.id)?.designation,
    'Senior Accountant (Verified)'
  );

  // Restrict a sub-department inside an active department and block transferring into it
  const subRestricted = applySubDepartmentToggleActive(
    ds,
    'dept-acc',
    gstSub.id,
    'emp-001',
    'Director',
    TS
  );
  assert.equal(subRestricted.ok, true);

  const otherEmp = subRestricted.dataset.employees.find(
    (e) => e.departmentId === 'dept-acc' && e.subDepartment !== gstSub.name
  ) ?? subRestricted.dataset.employees.find((e) => e.departmentId !== 'dept-acc')!;
  const blockedSubTransfer = applyEmployeeSave(
    subRestricted.dataset,
    makeEmployeeFormFromRecord(otherEmp, {
      departmentId: 'dept-acc',
      subDepartment: gstSub.name,
    }),
    otherEmp.id,
    'emp-001',
    'Director',
    TS
  );
  assert.equal(blockedSubTransfer.ok, false);
  assert.match(blockedSubTransfer.error ?? '', /sub-department is restricted/i);
});

test('applyAssignEmployeesToDepartment records transfer history, skips no-ops, and blocks restricted targets', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const targetDept = ds.departments.find((d) => d.id === 'dept-acc')!;
  const subName = targetDept.subDepartments[0];
  const outsider = ds.employees.find((e) => e.departmentId !== 'dept-acc' && !e.archived)!;

  // Bulk transfer with reason
  const moved = applyAssignEmployeesToDepartment(
    ds,
    targetDept.id,
    [outsider.id],
    subName,
    'emp-001',
    'Director',
    TS,
    'Audit support team'
  );
  assert.equal(moved.ok, true);
  assert.equal(moved.assignedCount, 1);

  const movedEmp = moved.dataset.employees.find((e) => e.id === outsider.id)!;
  assert.equal(movedEmp.departmentId, targetDept.id);
  assert.equal(movedEmp.subDepartment, subName);
  assert.equal(movedEmp.departmentTransferHistory?.length, 1);
  assert.equal(movedEmp.departmentTransferHistory?.[0].reason, 'Audit support team');
  assert.equal(moved.dataset.activities[0].action, 'Employee Transferred');

  // Re-assigning exact same department/sub-department is a no-op
  const noop = applyAssignEmployeesToDepartment(
    moved.dataset,
    targetDept.id,
    [outsider.id],
    subName,
    'emp-001',
    'Director',
    TS,
    'Duplicate move'
  );
  assert.equal(noop.ok, true);
  assert.equal(noop.assignedCount, 0);
  assert.equal(
    noop.dataset.employees.find((e) => e.id === outsider.id)?.departmentTransferHistory?.length,
    1
  );

  // Block restricted department & restricted sub-department
  const gstSub = getSubDepartmentRecords(targetDept)[0];
  const subRestricted = applySubDepartmentToggleActive(
    moved.dataset,
    targetDept.id,
    gstSub.id,
    'emp-001',
    'Director',
    TS
  );
  const blockedSub = applyAssignEmployeesToDepartment(
    subRestricted.dataset,
    targetDept.id,
    [outsider.id],
    gstSub.name,
    'emp-001',
    'Director',
    TS
  );
  assert.equal(blockedSub.ok, false);
});

test('getAuthorisedTasksForRole enforces department isolation for reviewers and transferred staff', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const otherDeptTask = ds.tasks.find(
    (t) =>
      t.departmentId === 'dept-hr' &&
      t.assigneeId !== 'emp-acc-rev' &&
      !t.additionalAssigneeIds.includes('emp-acc-rev') &&
      t.creatorId !== 'emp-acc-rev' &&
      t.reviewerId !== 'emp-acc-rev'
  );
  assert.ok(otherDeptTask, 'Expected an unrelated HR task in demo dataset');

  const accReviewer = {
    ...ds.employees[0],
    id: 'emp-acc-rev',
    departmentId: 'dept-acc',
    role: 'reviewer' as const,
  };
  const reviewerTasks = getAuthorisedTasksForRole(ds.tasks, 'reviewer', accReviewer);
  assert.equal(
    reviewerTasks.some((t) => t.id === otherDeptTask.id),
    false,
    'Reviewer must not see unrelated tasks from another department'
  );

  // Direct involvement (assignee/reviewer/creator) in old department remains visible after transfer
  const transferredManager = {
    ...ds.employees[0],
    id: 'emp-mgr-moved',
    departmentId: 'dept-hr',
    role: 'department_manager' as const,
  };
  const accTaskInvolved = {
    ...ds.tasks.find((t) => t.departmentId === 'dept-acc')!,
    id: 'TSK-OLD-DEPT-1',
    departmentId: 'dept-acc',
    assigneeId: 'emp-mgr-moved',
    additionalAssigneeIds: [],
    creatorId: 'emp-001',
    reviewerId: 'emp-001',
  };
  const accTaskUnrelated = {
    ...accTaskInvolved,
    id: 'TSK-OLD-DEPT-2',
    assigneeId: 'emp-002',
    creatorId: 'emp-001',
    reviewerId: 'emp-001',
  };
  const hrTask = {
    ...accTaskInvolved,
    id: 'TSK-NEW-DEPT-1',
    departmentId: 'dept-hr',
    assigneeId: 'emp-003',
  };

  const visible = getAuthorisedTasksForRole(
    [accTaskInvolved, accTaskUnrelated, hrTask],
    'department_manager',
    transferredManager
  );
  assert.deepEqual(
    visible.map((t) => t.id).sort(),
    ['TSK-NEW-DEPT-1', 'TSK-OLD-DEPT-1']
  );
});

test('canEditTask, isReviewerForTask, isExecutorForTask, and workflow actions enforce employeeDepartmentId', () => {
  const matrix = getDefaultPermissionMatrix();
  const baseTask = createDemoDataset(new Date(TODAY)).tasks.find(
    (t) => t.departmentId === 'dept-acc'
  )!;
  const task = {
    ...baseTask,
    departmentId: 'dept-acc',
    assigneeId: 'emp-exec',
    additionalAssigneeIds: [],
    creatorId: 'emp-creator',
    reviewerId: 'emp-rev',
    status: 'Under Review' as const,
    verifiedApproved: false,
  };

  // Same-dept manager can edit/review/execute; cross-dept manager cannot
  assert.equal(canEditTask(task, 'department_manager', matrix, 'emp-other-mgr', 'dept-acc'), true);
  assert.equal(canEditTask(task, 'department_manager', matrix, 'emp-other-mgr', 'dept-hr'), false);

  assert.equal(isReviewerForTask(task, 'department_manager', 'emp-other-mgr', matrix, 'dept-acc'), true);
  assert.equal(isReviewerForTask(task, 'department_manager', 'emp-other-mgr', matrix, 'dept-hr'), false);

  assert.equal(isExecutorForTask(task, 'department_manager', 'emp-other-mgr', 'dept-acc'), true);
  assert.equal(isExecutorForTask(task, 'department_manager', 'emp-other-mgr', 'dept-hr'), false);

  // Assigned reviewer from another department retains access to that specific task
  assert.equal(isReviewerForTask(task, 'reviewer', 'emp-rev', matrix, 'dept-hr'), true);

  // Workflow approve & close_incomplete respect department scoping
  assert.equal(
    canPerformWorkflowAction(task, 'approve', 'department_manager', 'emp-other-mgr', {
      permissionMatrix: matrix,
      employeeDepartmentId: 'dept-hr',
    }),
    false
  );
  assert.equal(
    canPerformWorkflowAction(task, 'approve', 'department_manager', 'emp-other-mgr', {
      permissionMatrix: matrix,
      employeeDepartmentId: 'dept-acc',
    }),
    true
  );
  assert.equal(
    canPerformWorkflowAction(task, 'close_incomplete', 'department_manager', 'emp-other-mgr', {
      permissionMatrix: matrix,
      employeeDepartmentId: 'dept-hr',
    }),
    false
  );
  assert.equal(
    canPerformWorkflowAction(task, 'close_incomplete', 'department_manager', 'emp-other-mgr', {
      permissionMatrix: matrix,
      employeeDepartmentId: 'dept-acc',
    }),
    true
  );

  // Director/Super Admin always keep cross-department authority
  assert.equal(canEditTask(task, 'director', matrix, 'emp-001', 'dept-hr'), true);
  assert.equal(isReviewerForTask(task, 'super_admin', 'emp-001', matrix, 'dept-hr'), true);
});
