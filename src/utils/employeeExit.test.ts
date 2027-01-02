import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  applyEmployeeExitWorkflow,
  applyEmployeeReactivation,
  buildFormerEmployeeReportRows,
  canPermanentlyDeleteEmployee,
  getPendingTasksForEmployee,
  isEmployeeLoginAllowed,
} from './employeeExit';

test('Phase 28: employee exit blocks login, reassigns pending tasks, preserves history & reporting, prevents permanent delete, and allows reactivation', () => {
  const dataset = createDemoDataset(new Date('2027-01-02T09:00:00Z'));
  const target = dataset.employees.find((e) => e.role === 'employee' && e.active);
  const recipient = dataset.employees.find((e) => e.id !== target?.id && e.active);
  assert.ok(target && recipient);

  // Permanent deletion is always blocked
  assert.equal(canPermanentlyDeleteEmployee().allowed, false);

  // Unauthorized roles cannot exit or reactivate
  const unauth = applyEmployeeExitWorkflow(dataset, {
    employeeId: target.id,
    exitDate: '2027-01-02',
    reason: 'Resignation',
    actorId: recipient.id,
    actorName: recipient.name,
    actorRole: 'employee',
    timestamp: '2027-01-02 10:00',
  });
  assert.equal(unauth.ok, false);

  // Cannot deactivate self
  const selfExit = applyEmployeeExitWorkflow(dataset, {
    employeeId: 'emp-001',
    exitDate: '2027-01-02',
    reason: 'Test',
    actorId: 'emp-001',
    actorName: 'Director',
    actorRole: 'director',
    timestamp: '2027-01-02 10:00',
  });
  assert.equal(selfExit.ok, false);

  const pendingBefore = getPendingTasksForEmployee(dataset.tasks, target.id);
  const originalTaskCount = dataset.tasks.length;
  const originalDeptId = target.departmentId;
  const originalManagerId = target.managerId;

  // Execute exit workflow with task reassignment
  const exited = applyEmployeeExitWorkflow(dataset, {
    employeeId: target.id,
    exitDate: '2027-01-02',
    reason: 'Voluntary resignation',
    reassignToEmployeeId: recipient.id,
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    actorRole: 'super_admin',
    timestamp: '2027-01-02 10:30',
  });
  assert.equal(exited.ok, true);
  assert.equal(exited.reassignedCount, pendingBefore.length);
  assert.equal(exited.dataset.tasks.length, originalTaskCount); // zero deleted

  const exitedEmp = exited.dataset.employees.find((e) => e.id === target.id);
  assert.ok(exitedEmp);
  assert.equal(exitedEmp.active, false);
  assert.equal(exitedEmp.archived, true);
  assert.equal(exitedEmp.exitDate, '2027-01-02');
  assert.equal(exitedEmp.exitReason, 'Voluntary resignation');
  assert.equal(exitedEmp.departmentId, originalDeptId);
  assert.equal(exitedEmp.managerId, originalManagerId);
  assert.ok((exitedEmp.reportingHistory?.length ?? 0) >= 1);

  // Login blocked immediately
  const loginCheck = isEmployeeLoginAllowed(exitedEmp);
  assert.equal(loginCheck.allowed, false);
  assert.match(loginCheck.reason ?? '', /2027-01-02/);

  // Pending tasks reassigned cleanly
  assert.equal(getPendingTasksForEmployee(exited.dataset.tasks, target.id).length, 0);

  // Former employee report stays accurate
  const formerRows = buildFormerEmployeeReportRows(exited.dataset);
  const row = formerRows.find((r) => r.employeeId === target.id);
  assert.ok(row);
  assert.equal(row.exitDate, '2027-01-02');
  assert.equal(row.exitReason, 'Voluntary resignation');

  // Authorised reactivation restores login while preserving exit history
  const reactivated = applyEmployeeReactivation(exited.dataset, {
    employeeId: target.id,
    note: 'Rejoined team',
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    actorRole: 'super_admin',
    timestamp: '2027-02-01 09:00',
  });
  assert.equal(reactivated.ok, true);
  const restoredEmp = reactivated.dataset.employees.find((e) => e.id === target.id);
  assert.ok(restoredEmp);
  assert.equal(restoredEmp.active, true);
  assert.equal(restoredEmp.archived, false);
  assert.equal(restoredEmp.exitDate, '2027-01-02'); // historical exit preserved
  assert.equal(isEmployeeLoginAllowed(restoredEmp).allowed, true);
});
