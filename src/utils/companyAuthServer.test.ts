import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkAdminActorAllowed,
  computeFailedAttemptUpdate,
  createSlidingWindowLimiter,
  isAllowedCorsOrigin,
  isValidRole,
  parseBearerToken,
  sanitizeAuditLimit,
  sanitizeEmployeeForAuthResponse,
  sanitizeReasonText,
  validateServerResetPasswordPayload,
} from '../server/companyAuthHelpers';

test('createSlidingWindowLimiter enforces window limits and recovers after expiry', () => {
  const limiter = createSlidingWindowLimiter({ maxRequests: 2, windowMs: 10_000 });
  const t0 = 1_000_000;
  assert.equal(limiter.check('10.0.0.1', t0).allowed, true);
  assert.equal(limiter.check('10.0.0.1', t0 + 1000).allowed, true);

  const blocked = limiter.check('10.0.0.1', t0 + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Separate key is independent
  assert.equal(limiter.check('10.0.0.2', t0 + 2000).allowed, true);

  // Allowed again once earliest entry leaves window
  assert.equal(limiter.check('10.0.0.1', t0 + 10_001).allowed, true);
});

test('parseBearerToken extracts valid tokens and rejects malformed headers', () => {
  assert.equal(parseBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(parseBearerToken('bearer   token123 '), 'token123');
  assert.equal(parseBearerToken('Basic abc123'), null);
  assert.equal(parseBearerToken('Bearer '), null);
  assert.equal(parseBearerToken('Bearer two tokens'), null);
  assert.equal(parseBearerToken(undefined), null);
});

test('isAllowedCorsOrigin strictly matches allowlist and rejects wildcards', () => {
  assert.equal(
    isAllowedCorsOrigin('https://app.dusad.com', 'https://app.dusad.com,https://admin.dusad.com'),
    'https://app.dusad.com'
  );
  assert.equal(
    isAllowedCorsOrigin('https://evil.example', 'https://app.dusad.com'),
    null
  );
  assert.equal(isAllowedCorsOrigin('https://evil.example', '*'), null);
  assert.equal(isAllowedCorsOrigin('', 'https://app.dusad.com'), null);
});

test('computeFailedAttemptUpdate increments attempts and triggers lockout on threshold', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  const first = computeFailedAttemptUpdate(0, 5, 15, now);
  assert.deepEqual(first, { failedLoginCount: 1, shouldLock: false, lockedUntil: null });

  const fourth = computeFailedAttemptUpdate(3, 5, 15, now);
  assert.equal(fourth.failedLoginCount, 4);
  assert.equal(fourth.shouldLock, false);

  const fifth = computeFailedAttemptUpdate(4, 5, 15, now);
  assert.equal(fifth.failedLoginCount, 5);
  assert.equal(fifth.shouldLock, true);
  assert.equal(fifth.lockedUntil, '2027-01-01T12:15:00.000Z');
});

test('sanitizeEmployeeForAuthResponse excludes internal auth email and auth_user_id', () => {
  const raw = {
    id: 'emp-01',
    employee_code: 'DA-001',
    login_id: 'DUSAD001',
    name: 'Asha Verma',
    email: null,
    phone: '9876543210',
    department_id: 'dept-hr',
    sub_department: null,
    designation: 'HR Lead',
    role: 'employee' as const,
    manager_id: null,
    team_leader_id: null,
    active: true,
    archived: false,
    is_locked: false,
    failed_login_count: 0,
    must_change_password: true,
    // Extra sensitive fields that must never leak if present
    auth_user_id: 'secret-uuid',
    internal_auth_email: 'dusad001@auth.dusad-taskpad.internal',
  };

  const sanitized = sanitizeEmployeeForAuthResponse(raw, 'Human Resources');
  assert.equal(sanitized.loginId, 'DUSAD001');
  assert.equal(sanitized.email, '');
  assert.equal(sanitized.departmentName, 'Human Resources');
  assert.equal(sanitized.mustChangePassword, true);
  assert.equal('auth_user_id' in sanitized, false);
  assert.equal('internal_auth_email' in sanitized, false);
});

test('isValidRole, sanitizeAuditLimit, and sanitizeReasonText behave safely', () => {
  assert.equal(isValidRole('director'), true);
  assert.equal(isValidRole('super_admin'), true);
  assert.equal(isValidRole('root'), false);
  assert.equal(isValidRole(null), false);

  assert.equal(sanitizeAuditLimit(undefined), 50);
  assert.equal(sanitizeAuditLimit('10'), 10);
  assert.equal(sanitizeAuditLimit('999'), 200);
  assert.equal(sanitizeAuditLimit('-5'), 1);

  assert.equal(sanitizeReasonText('  locked   account  '), 'locked account');
  assert.equal(sanitizeReasonText('   '), null);
  assert.equal(sanitizeReasonText('a'.repeat(300), 20)?.length, 20);
});

test('checkAdminActorAllowed enforces active, unlocked, role, and permission checks', () => {
  assert.equal(
    checkAdminActorAllowed({
      active: true,
      role: 'director',
      hasRequiredPermission: true,
    }).allowed,
    true
  );
  assert.equal(
    checkAdminActorAllowed({
      active: true,
      role: 'super_admin',
      hasRequiredPermission: true,
    }).allowed,
    true
  );
  assert.equal(
    checkAdminActorAllowed({
      active: true,
      role: 'department_manager',
      hasRequiredPermission: true,
    }).allowed,
    false
  );
  assert.equal(
    checkAdminActorAllowed({
      active: true,
      role: 'director',
      hasRequiredPermission: false,
    }).allowed,
    false
  );
  assert.equal(
    checkAdminActorAllowed({
      active: false,
      role: 'director',
      hasRequiredPermission: true,
    }).allowed,
    false
  );
  assert.equal(
    checkAdminActorAllowed({
      active: true,
      isLocked: true,
      role: 'director',
      hasRequiredPermission: true,
    }).allowed,
    false
  );
});

test('validateServerResetPasswordPayload validates fields, confirmPassword, and safe defaults', () => {
  const valid = validateServerResetPasswordPayload({
    employeeId: '  emp-101  ',
    newPassword: 'ValidResetPassword1!',
    confirmPassword: 'ValidResetPassword1!',
  });
  assert.deepEqual(valid, {
    ok: true,
    employeeId: 'emp-101',
    newPassword: 'ValidResetPassword1!',
    mustChangePassword: true,
    revokeSessions: true,
  });

  // Explicit false flags are respected
  const explicitFlags = validateServerResetPasswordPayload({
    employeeId: 'emp-101',
    newPassword: 'ValidResetPassword1!',
    mustChangePassword: false,
    revokeSessions: false,
  });
  assert.equal(explicitFlags.ok, true);
  assert.equal(explicitFlags.mustChangePassword, false);
  assert.equal(explicitFlags.revokeSessions, false);

  // Mismatched confirmPassword is rejected
  const mismatch = validateServerResetPasswordPayload({
    employeeId: 'emp-101',
    newPassword: 'ValidResetPassword1!',
    confirmPassword: 'WrongPassword1!',
  });
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error ?? '', /do not match/i);

  // Missing employee ID rejected
  assert.equal(
    validateServerResetPasswordPayload({
      employeeId: '   ',
      newPassword: 'ValidResetPassword1!',
    }).ok,
    false
  );

  // Short password rejected
  assert.equal(
    validateServerResetPasswordPayload({
      employeeId: 'emp-101',
      newPassword: 'short',
      confirmPassword: 'short',
    }).ok,
    false
  );

  // Non-object body safely rejected
  assert.equal(validateServerResetPasswordPayload(null).ok, false);
});
