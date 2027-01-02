import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  appendAdminAuditEvent,
  countEnabledPermissions,
  diffSystemSettings,
  formatDateWithSystemSetting,
  formatNowInTimeZone,
  getDefaultPerformanceScoring,
  getDefaultPermissionMatrix,
  getDefaultPermissionPolicy,
  getDefaultSystemSettings,
  getRoleAccountSummaries,
  hasRolePermission,
  hasSecretLikeValue,
  isPermissionLocked,
  PERMISSION_DEFINITIONS,
  PERMISSION_SCOPE_OPTIONS,
  sanitizePermissionPolicy,
  sanitizeSystemSettings,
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
    performanceScoring: defaults.performanceScoring,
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
    performanceScoring: defaults.performanceScoring,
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

test('Phase 6: permission scopes cover all 6 levels and sanitizePermissionPolicy guards malformed values', () => {
  assert.equal(PERMISSION_SCOPE_OPTIONS.length, 6);
  const defaults = getDefaultPermissionPolicy();
  assert.equal(defaults.roleScopes.director, 'company');
  assert.equal(defaults.roleScopes.department_manager, 'department');
  assert.equal(defaults.roleScopes.team_leader, 'team');
  assert.equal(defaults.roleScopes.employee, 'assigned_task');

  const sanitized = sanitizePermissionPolicy({
    roleScopes: {
      director: 'invalid_scope',
      department_manager: 'sub_department',
      employee: 'employee',
    },
    allowCrossDepartmentAssignment: false,
    receivingManagerMonitorsCrossDept: 'not-a-bool',
    delegationEnabled: true,
    delegationNote: 'Proxy active for audit week',
  });
  assert.equal(sanitized.roleScopes.director, 'company');
  assert.equal(sanitized.roleScopes.department_manager, 'sub_department');
  assert.equal(sanitized.roleScopes.employee, 'employee');
  assert.equal(sanitized.allowCrossDepartmentAssignment, false);
  assert.equal(sanitized.receivingManagerMonitorsCrossDept, true);
  assert.equal(sanitized.delegationEnabled, true);
  assert.equal(sanitized.delegationNote, 'Proxy active for audit week');

  const matrix = getDefaultPermissionMatrix();
  assert.equal(hasRolePermission('director', 'manage_organisation', matrix), true);
  assert.equal(hasRolePermission('employee', 'manage_organisation', matrix), false);
});

test('validates and sanitizes configurable performance scoring weights and penalties', () => {
  const defaults = getDefaultPerformanceScoring();
  assert.equal(defaults.enabled, true);
  assert.equal(
    defaults.completionWeight +
      defaults.onTimeWeight +
      defaults.verificationWeight +
      defaults.earlyWeight,
    100
  );

  const base = getDefaultSystemSettings();
  assert.deepEqual(
    validateSystemSettings({
      ...base,
      performanceScoring: {
        enabled: true,
        completionWeight: 50,
        onTimeWeight: 30,
        verificationWeight: 10,
        earlyWeight: 10,
        overduePenalty: 4,
        reworkPenalty: 2,
      },
    }),
    {}
  );

  const badSum = validateSystemSettings({
    ...base,
    performanceScoring: {
      ...defaults,
      completionWeight: 60,
    },
  });
  assert.match(badSum.scoringWeights ?? '', /100%/);

  const badPenalty = validateSystemSettings({
    ...base,
    performanceScoring: {
      ...defaults,
      overduePenalty: 30,
    },
  });
  assert.ok(badPenalty.scoringPenalties);

  const badRange = validateSystemSettings({
    ...base,
    performanceScoring: {
      ...defaults,
      earlyWeight: -5,
    },
  });
  assert.ok(badRange.scoringWeights);

  // sanitizeSystemSettings falls back to default weights when sum != 100 or missing
  const missing = sanitizeSystemSettings({ companyName: 'Dusad' });
  assert.deepEqual(missing.performanceScoring, defaults);

  const validSaved = sanitizeSystemSettings({
    performanceScoring: {
      enabled: false,
      completionWeight: 50,
      onTimeWeight: 25,
      verificationWeight: 15,
      earlyWeight: 10,
      overduePenalty: 6,
      reworkPenalty: 1,
    },
  });
  assert.equal(validSaved.performanceScoring?.enabled, false);
  assert.equal(validSaved.performanceScoring?.completionWeight, 50);
  assert.equal(validSaved.performanceScoring?.overduePenalty, 6);

  const invalidSumSaved = sanitizeSystemSettings({
    performanceScoring: {
      enabled: true,
      completionWeight: 50,
      onTimeWeight: 50,
      verificationWeight: 20,
      earlyWeight: 10,
      overduePenalty: 99,
      reworkPenalty: 2,
    },
  });
  assert.equal(invalidSumSaved.performanceScoring?.completionWeight, defaults.completionWeight);
  assert.equal(invalidSumSaved.performanceScoring?.overduePenalty, defaults.overduePenalty);
  assert.equal(invalidSumSaved.performanceScoring?.reworkPenalty, 2);
});

test('Phase 27: central system settings default to Asia/Kolkata, enforce retention & secret guards, format dates, and diff changes', () => {
  const defaults = getDefaultSystemSettings();
  assert.equal(defaults.timeZone, 'Asia/Kolkata');
  assert.equal(defaults.dateFormat, 'DD/MM/YYYY');
  assert.equal(defaults.backupRetentionDays, 90);
  assert.equal(defaults.auditRetentionDays, 365);

  assert.equal(formatDateWithSystemSetting('2027-01-02', 'DD/MM/YYYY'), '02/01/2027');
  assert.equal(formatDateWithSystemSetting('2027-01-02', 'YYYY-MM-DD'), '2027-01-02');
  assert.equal(formatDateWithSystemSetting('2027-01-02', 'DD MMM YYYY'), '02 Jan 2027');
  assert.match(formatNowInTimeZone('Asia/Kolkata', new Date('2027-01-02T09:00:00Z')), /\(Asia\/Kolkata\)$/);

  assert.equal(hasSecretLikeValue('AIzaSyFakeKeyValueForTestingOnly12345'), true);
  assert.equal(hasSecretLikeValue('Head Office · Jaipur Plant'), false);

  const badErrors = validateSystemSettings({
    ...defaults,
    companyDetails: 'sk-1234567890abcdef123456',
    backupRetentionDays: 3,
    auditRetentionDays: 30,
  });
  assert.ok(badErrors.companyDetails);
  assert.ok(badErrors.backupRetentionDays);
  assert.ok(badErrors.auditRetentionDays);

  const sanitized = sanitizeSystemSettings({
    companyDetails: 'sk-1234567890abcdef123456',
    dateFormat: 'INVALID_FMT',
    timeZone: 'Mars/Phobos',
    backupRetentionDays: 2,
    auditRetentionDays: 5,
  });
  assert.equal(sanitized.companyDetails, defaults.companyDetails);
  assert.equal(sanitized.dateFormat, 'DD/MM/YYYY');
  assert.equal(sanitized.timeZone, 'Asia/Kolkata');
  assert.equal(sanitized.backupRetentionDays, 90);
  assert.equal(sanitized.auditRetentionDays, 365);

  const updated = {
    ...defaults,
    dateFormat: 'DD MMM YYYY' as const,
    timeZone: 'UTC' as const,
    backupRetentionDays: 180,
  };
  const changes = diffSystemSettings(defaults, updated);
  assert.deepEqual(
    changes.map((c) => c.field),
    ['Date Format', 'Time Zone', 'Backup Retention (Days)']
  );
});


