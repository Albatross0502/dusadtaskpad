import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  appendAdminAuditEvent,
  countEnabledPermissions,
  getDefaultPermissionMatrix,
  getDefaultSystemSettings,
  getRoleAccountSummaries,
  isPermissionLocked,
  PERMISSION_DEFINITIONS,
  toggleMatrixPermission,
  validateSystemSettings,
} from './admin';

test('toggles simulated permissions and locks admin access for director and super_admin', () => {
  const initial = getDefaultPermissionMatrix();
  assert.equal(isPermissionLocked('director', 'manage_admin_settings'), true);
  assert.equal(isPermissionLocked('super_admin', 'manage_admin_settings'), true);
  assert.equal(isPermissionLocked('employee', 'manage_admin_settings'), false);

  const blocked = toggleMatrixPermission(initial, 'director', 'manage_admin_settings');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.matrix.director.manage_admin_settings, true);

  const allowed = toggleMatrixPermission(initial, 'employee', 'export_reports');
  assert.equal(allowed.ok, true);
  assert.equal(allowed.matrix.employee.export_reports, true);
  assert.equal(
    countEnabledPermissions(allowed.matrix, 'employee'),
    countEnabledPermissions(initial, 'employee') + 1
  );
});

test('validates system settings bounds cleanly', () => {
  const defaults = getDefaultSystemSettings();
  const validErrors = validateSystemSettings({
    companyName: defaults.companyName,
    appTitle: defaults.appTitle,
    defaultTaskCategory: defaults.defaultTaskCategory,
    defaultTaskPriority: defaults.defaultTaskPriority,
    defaultTaskDueTime: defaults.defaultTaskDueTime,
    dueSoonWarningDays: defaults.dueSoonWarningDays,
    requireReturnReason: defaults.requireReturnReason,
    allowMultiLevelApproval: defaults.allowMultiLevelApproval,
  });
  assert.deepEqual(validErrors, {});

  const badErrors = validateSystemSettings({
    companyName: '   ',
    appTitle: '',
    defaultTaskCategory: 'Daily',
    defaultTaskPriority: 'High',
    defaultTaskDueTime: '25:99',
    dueSoonWarningDays: 0,
    requireReturnReason: true,
    allowMultiLevelApproval: true,
  });
  assert.ok(badErrors.companyName);
  assert.ok(badErrors.appTitle);
  assert.ok(badErrors.defaultTaskDueTime);
  assert.ok(badErrors.dueSoonWarningDays);
});

test('summarizes all 6 roles accurately and appends admin audit log events', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const matrix = getDefaultPermissionMatrix();
  const summaries = getRoleAccountSummaries(dataset, matrix);

  assert.equal(summaries.length, 6);
  const totalEmployees = summaries.reduce((sum, r) => sum + r.employeeCount, 0);
  assert.equal(totalEmployees, dataset.employees.length);
  assert.equal(summaries[0].totalPermissions, PERMISSION_DEFINITIONS.length);
  assert.equal(summaries[0].enabledPermissions, PERMISSION_DEFINITIONS.length);

  const next = appendAdminAuditEvent(dataset, {
    action: 'Permission Matrix Updated',
    detail: 'Enabled Access & Export Reports for Employee.',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    departmentId: 'dept-dir',
    timestamp: '2026-12-21 11:00',
  });
  assert.equal(next.activities.length, dataset.activities.length + 1);
  assert.equal(next.activities[0].action, 'Permission Matrix Updated');
});
