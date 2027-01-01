import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_COMPANY_AUTH_POLICY,
  INTERNAL_AUTH_EMAIL_DOMAIN,
  PRIMARY_ADMIN_LOGIN_ID,
  buildInternalAuthEmail,
  isAccountBlockedFromLogin,
  isAccountCurrentlyLocked,
  maskContactEmail,
  normalizeLoginId,
  sanitizeCompanyAuthPolicy,
  validateAdminPasswordResetInputs,
  validateCompanyLoginId,
  validateCompanyLoginInputs,
  validatePasswordPolicy,
} from './companyAuth';
import {
  getDefaultSystemSettings,
  sanitizeSystemSettings,
  validateSystemSettings,
} from './admin';
import { mapEmployeeToRow, mapRowToEmployee } from '../lib/supabase/mappers';
import {
  isMissingAuthPolicyColumnError,
  mapRowToSystemSettings,
  mapSystemSettingsToRow,
} from '../lib/supabase/workspace';
import type { EmployeeRecord } from '../types/domain';

test('normalizeLoginId trims and uppercases company login IDs', () => {
  assert.equal(normalizeLoginId('  dusad001 '), 'DUSAD001');
  assert.equal(normalizeLoginId('da_dir-01'), 'DA_DIR-01');
  assert.equal(normalizeLoginId(''), '');
});

test('validateCompanyLoginId enforces format and length rules', () => {
  assert.deepEqual(validateCompanyLoginId('dusad001'), {
    valid: true,
    normalized: 'DUSAD001',
  });
  assert.equal(validateCompanyLoginId('DA_EMP-009').valid, true);
  assert.equal(validateCompanyLoginId('').valid, false);
  assert.equal(validateCompanyLoginId('ab').valid, false);
  assert.equal(validateCompanyLoginId('A'.repeat(33)).valid, false);
  assert.equal(validateCompanyLoginId('user@gmail.com').valid, false);
  assert.equal(validateCompanyLoginId('DUSAD 001').valid, false);
});

test('validatePasswordPolicy enforces min length, max length, and non-blank checks', () => {
  assert.equal(validatePasswordPolicy('StrongPass1!').valid, true);
  assert.equal(validatePasswordPolicy('12345678').valid, true);
  assert.equal(validatePasswordPolicy('').valid, false);
  assert.equal(validatePasswordPolicy('        ').valid, false);
  assert.equal(validatePasswordPolicy('short7').valid, false);
  assert.equal(validatePasswordPolicy('x'.repeat(129)).valid, false);
});

test('validateCompanyLoginInputs validates sign-in fields cleanly', () => {
  const ok = validateCompanyLoginInputs(' dusad001 ', 'legacy1');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedLoginId, 'DUSAD001');
  assert.deepEqual(ok.errors, {});

  const bad = validateCompanyLoginInputs('a@b.com', '');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.loginId);
  assert.ok(bad.errors.password);
});

test('buildInternalAuthEmail produces deterministic non-routable internal alias', () => {
  assert.equal(
    buildInternalAuthEmail(' DUSAD001 '),
    `dusad001@${INTERNAL_AUTH_EMAIL_DOMAIN}`
  );
  assert.throws(() => buildInternalAuthEmail('bad email@gmail.com'));
});

test('isAccountBlockedFromLogin blocks archived, inactive, admin-locked, and temp-locked accounts', () => {
  const now = Date.parse('2027-01-01T10:00:00Z');
  assert.equal(isAccountBlockedFromLogin({ active: true }, now).blocked, false);

  assert.equal(
    isAccountBlockedFromLogin({ active: true, archived: true }, now).reason,
    'archived'
  );
  assert.equal(
    isAccountBlockedFromLogin({ active: false }, now).reason,
    'inactive'
  );
  assert.equal(
    isAccountBlockedFromLogin({ active: true, isLocked: true }, now).reason,
    'locked'
  );
  const tempLocked = isAccountBlockedFromLogin(
    { active: true, lockedUntil: '2027-01-01T10:12:00Z' },
    now
  );
  assert.equal(tempLocked.blocked, true);
  assert.equal(tempLocked.reason, 'temporarily_locked');
  assert.match(tempLocked.message ?? '', /12 minute/);

  // Expired temp lock permits sign-in
  assert.equal(
    isAccountBlockedFromLogin(
      { active: true, lockedUntil: '2027-01-01T09:59:59Z' },
      now
    ).blocked,
    false
  );

  assert.equal(isAccountCurrentlyLocked({ isLocked: false, lockedUntil: null }, now), false);
  assert.equal(isAccountCurrentlyLocked({ isLocked: true, lockedUntil: null }, now), true);
  assert.equal(
    isAccountCurrentlyLocked({ isLocked: false, lockedUntil: '2027-01-01T10:12:00Z' }, now),
    true
  );
  assert.equal(
    isAccountCurrentlyLocked({ isLocked: false, lockedUntil: '2027-01-01T09:59:59Z' }, now),
    false
  );
});

test('sanitizeCompanyAuthPolicy clamps out-of-range numeric settings', () => {
  assert.deepEqual(sanitizeCompanyAuthPolicy(null), DEFAULT_COMPANY_AUTH_POLICY);
  const clamped = sanitizeCompanyAuthPolicy({
    forgotPasswordEnabled: false,
    employeePasswordChangeEnabled: false,
    maxFailedLoginAttempts: 999,
    lockoutMinutes: 0,
  });
  assert.deepEqual(clamped, {
    forgotPasswordEnabled: false,
    employeePasswordChangeEnabled: false,
    maxFailedLoginAttempts: 20,
    lockoutMinutes: 1,
  });
});

test('maskContactEmail hides local email prefix when contact email is optional', () => {
  assert.equal(maskContactEmail(''), '');
  assert.equal(maskContactEmail(null), '');
  assert.equal(maskContactEmail('ravi.sharma@company.com'), 'ra***@company.com');
  assert.equal(maskContactEmail('a@company.com'), 'a***@company.com');
});

test('SystemSettings validation and sanitization handle company auth policy fields', () => {
  const defaults = getDefaultSystemSettings();
  assert.equal(defaults.forgotPasswordEnabled, true);
  assert.equal(defaults.employeePasswordChangeEnabled, true);
  assert.equal(defaults.maxFailedLoginAttempts, 5);
  assert.equal(defaults.lockoutMinutes, 15);

  const errors = validateSystemSettings({
    companyName: defaults.companyName,
    appTitle: defaults.appTitle,
    defaultTaskCategory: defaults.defaultTaskCategory,
    defaultTaskPriority: defaults.defaultTaskPriority,
    defaultTaskDueTime: defaults.defaultTaskDueTime,
    dueSoonWarningDays: defaults.dueSoonWarningDays,
    requireReturnReason: defaults.requireReturnReason,
    allowMultiLevelApproval: defaults.allowMultiLevelApproval,
    performanceScoring: defaults.performanceScoring,
    maxFailedLoginAttempts: 2,
    lockoutMinutes: 2000,
  });
  assert.ok(errors.maxFailedLoginAttempts);
  assert.ok(errors.lockoutMinutes);

  const sanitized = sanitizeSystemSettings({
    forgotPasswordEnabled: false,
    maxFailedLoginAttempts: 8,
    lockoutMinutes: 99999,
  });
  assert.equal(sanitized.forgotPasswordEnabled, false);
  assert.equal(sanitized.maxFailedLoginAttempts, 8);
  assert.equal(sanitized.lockoutMinutes, 15);

  const baseRow = mapSystemSettingsToRow(defaults);
  const restored = mapRowToSystemSettings(
    {
      ...baseRow,
      forgot_password_enabled: false,
      employee_password_change_enabled: false,
      max_failed_login_attempts: 7,
      lockout_minutes: 30,
    },
    defaults
  );
  assert.equal(restored.forgotPasswordEnabled, false);
  assert.equal(restored.employeePasswordChangeEnabled, false);
  assert.equal(restored.maxFailedLoginAttempts, 7);
  assert.equal(restored.lockoutMinutes, 30);

  const customRow = mapSystemSettingsToRow({
    ...defaults,
    forgotPasswordEnabled: false,
    employeePasswordChangeEnabled: false,
    maxFailedLoginAttempts: 99,
    lockoutMinutes: 0,
  });
  assert.equal(customRow.forgot_password_enabled, false);
  assert.equal(customRow.employee_password_change_enabled, false);
  assert.equal(customRow.max_failed_login_attempts, 20);
  assert.equal(customRow.lockout_minutes, 1);

  const boundaryErrors = validateSystemSettings({
    companyName: defaults.companyName,
    appTitle: defaults.appTitle,
    defaultTaskCategory: defaults.defaultTaskCategory,
    defaultTaskPriority: defaults.defaultTaskPriority,
    defaultTaskDueTime: defaults.defaultTaskDueTime,
    dueSoonWarningDays: defaults.dueSoonWarningDays,
    requireReturnReason: defaults.requireReturnReason,
    allowMultiLevelApproval: defaults.allowMultiLevelApproval,
    performanceScoring: defaults.performanceScoring,
    forgotPasswordEnabled: false,
    employeePasswordChangeEnabled: true,
    maxFailedLoginAttempts: 3,
    lockoutMinutes: 1440,
  });
  assert.equal(boundaryErrors.maxFailedLoginAttempts, undefined);
  assert.equal(boundaryErrors.lockoutMinutes, undefined);

  assert.equal(
    isMissingAuthPolicyColumnError({
      code: 'PGRST204',
      message: "Could not find the 'forgot_password_enabled' column of 'system_settings' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingAuthPolicyColumnError({
      code: '42703',
      message: 'column system_settings.lockout_minutes does not exist',
    }),
    true
  );
  assert.equal(
    isMissingAuthPolicyColumnError({
      code: '42501',
      message: 'new row violates row-level security policy for table "system_settings"',
    }),
    false
  );
  assert.equal(
    isMissingAuthPolicyColumnError({
      code: '42703',
      message: 'column system_settings.company_name does not exist',
    }),
    false
  );
});

test('Employee mappers preserve optional email and company auth fields safely', () => {
  const emp: EmployeeRecord = {
    id: 'emp-001',
    employeeCode: 'DA-001',
    loginId: 'dusad001',
    name: 'Test Staff',
    email: '',
    phone: '9999999999',
    departmentId: 'dept-ops',
    designation: 'Coordinator',
    role: 'employee',
    managerId: null,
    teamLeaderId: null,
    active: true,
    isLocked: true,
    mustChangePassword: true,
    failedLoginCount: 5,
  };

  const row = mapEmployeeToRow(emp);
  assert.equal(row.login_id, 'DUSAD001');
  assert.equal(row.email, '');
  // Server-managed lock/attempt fields must NOT be sent during generic org sync
  assert.equal('is_locked' in row, false);
  assert.equal('failed_login_count' in row, false);
  assert.equal('must_change_password' in row, false);

  const restored = mapRowToEmployee({
    ...row,
    email: null,
    is_locked: true,
    locked_reason: 'Repeated failed logins',
    must_change_password: true,
    failed_login_count: 5,
    last_login_at: '2027-01-01T08:00:00Z',
  });
  assert.equal(restored.loginId, 'DUSAD001');
  assert.equal(restored.email, '');
  assert.equal(restored.isLocked, true);
  assert.equal(restored.lockedReason, 'Repeated failed logins');
  assert.equal(restored.mustChangePassword, true);
  assert.equal(restored.failedLoginCount, 5);
  assert.equal(restored.lastLoginAt, '2027-01-01T08:00:00Z');
});

test('PRIMARY_ADMIN_LOGIN_ID is HARDIK05 and passes Login ID validation without requiring email', () => {
  assert.equal(PRIMARY_ADMIN_LOGIN_ID, 'HARDIK05');
  assert.deepEqual(validateCompanyLoginId(PRIMARY_ADMIN_LOGIN_ID.toLowerCase()), {
    valid: true,
    normalized: 'HARDIK05',
  });
  assert.equal(
    buildInternalAuthEmail(PRIMARY_ADMIN_LOGIN_ID),
    `hardik05@${INTERNAL_AUTH_EMAIL_DOMAIN}`
  );
});

test('validateAdminPasswordResetInputs enforces password policy and confirm match', () => {
  assert.equal(
    validateAdminPasswordResetInputs({
      newPassword: 'NewStrongPassword9!',
      confirmPassword: 'NewStrongPassword9!',
    }).valid,
    true
  );

  const mismatch = validateAdminPasswordResetInputs({
    newPassword: 'NewStrongPassword9!',
    confirmPassword: 'DifferentPassword9!',
  });
  assert.equal(mismatch.valid, false);
  assert.match(mismatch.error ?? '', /do not match/i);

  const missingConfirm = validateAdminPasswordResetInputs({
    newPassword: 'NewStrongPassword9!',
    confirmPassword: '',
  });
  assert.equal(missingConfirm.valid, false);
  assert.match(missingConfirm.error ?? '', /confirm/i);

  const tooShort = validateAdminPasswordResetInputs({
    newPassword: 'short',
    confirmPassword: 'short',
  });
  assert.equal(tooShort.valid, false);

  const blankSpaces = validateAdminPasswordResetInputs({
    newPassword: '        ',
    confirmPassword: '        ',
  });
  assert.equal(blankSpaces.valid, false);
});
