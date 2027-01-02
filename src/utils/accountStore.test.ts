import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  authenticateCompanyLogin,
  authenticateRequest,
  changeOwnCompanyPassword,
  createCompanyAccount,
  generateNextEmployeeLoginId,
  getAuthPolicy,
  getOwnAccountProfile,
  hashPassword,
  isAdminCaller,
  listAuditLogs,
  listPublicAccounts,
  recordForgotPasswordRequest,
  resetEmployeePasswordByAdmin,
  revokeEmployeeSessionsByAdmin,
  revokeSessionToken,
  updateAccountAccessByAdmin,
  updateAccountStatusByAdmin,
  updateAuthPolicyByAdmin,
  verifyPassword,
  type VerifiedCaller,
} from '../server/accountStore';

let tempDir = '';
const superAdminCaller: VerifiedCaller = {
  kind: 'firebase_super_admin',
  actorId: 'demo-admin',
  actorName: 'Hardik Gautam',
  role: 'super_admin',
  email: 'hardikgautam.2002@gmail.com',
};
const directorCaller: VerifiedCaller = {
  kind: 'company_session',
  actorId: 'EMP-DIR',
  actorName: 'Director User',
  role: 'director',
};

describe('server/accountStore', () => {
  before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dusad-auth-test-'));
    process.env.DUSAD_DATA_DIR = tempDir;
  });

  after(() => {
    delete process.env.DUSAD_DATA_DIR;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('hashes passwords with unique salts and verifies accurately', () => {
    const h1 = hashPassword('Str0ng!Pass1');
    const h2 = hashPassword('Str0ng!Pass1');
    assert.ok(h1.startsWith('scrypt$'));
    assert.notEqual(h1, h2);
    assert.equal(verifyPassword('Str0ng!Pass1', h1), true);
    assert.equal(verifyPassword('Wrong!Pass1', h1), false);
    assert.equal(verifyPassword('Str0ng!Pass1', 'invalid-hash'), false);
  });

  it('creates accounts, blocks duplicate login IDs, and strips secrets', () => {
    const nextId = generateNextEmployeeLoginId();
    assert.match(nextId, /^DUSAD\d{3,}$/);

    const created = createCompanyAccount(
      {
        loginId: 'DUSAD101',
        initialPassword: 'Temp#Password1',
        name: 'Aarav Sharma',
        departmentId: 'DEPT-OPS',
        designation: 'Executive',
        role: 'employee',
      },
      superAdminCaller
    );
    assert.equal(created.ok, true);
    assert.ok(created.employee);
    assert.equal(created.employee.loginId, 'DUSAD101');
    assert.equal(created.employee.mustChangePassword, true);
    assert.equal('passwordHash' in created.employee, false);
    assert.equal('tokenVersion' in created.employee, false);

    const dup = createCompanyAccount(
      {
        loginId: 'dusad101',
        initialPassword: 'Temp#Password2',
        name: 'Duplicate User',
        departmentId: 'DEPT-OPS',
        role: 'employee',
      },
      superAdminCaller
    );
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 409);

    const listed = listPublicAccounts();
    assert.equal(listed.length, 1);
    assert.equal('passwordHash' in listed[0], false);
  });

  it('blocks non-super_admin from creating or escalating to super_admin', () => {
    const blocked = createCompanyAccount(
      {
        loginId: 'DUSAD102',
        initialPassword: 'Temp#Password1',
        name: 'Unauthorized Super',
        departmentId: 'DEPT-ADMIN',
        role: 'super_admin',
      },
      directorCaller
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.status, 403);

    const emp = listPublicAccounts()[0];
    const escalation = updateAccountAccessByAdmin(
      { employeeId: emp.id, role: 'super_admin' },
      directorCaller
    );
    assert.equal(escalation.ok, false);
    assert.equal(escalation.status, 403);
  });

  it('authenticates valid credentials, handles forced change, and requires current password afterward', async () => {
    const login = authenticateCompanyLogin('dusad101', 'Temp#Password1');
    assert.equal(login.ok, true);
    assert.ok(login.sessionToken?.startsWith('dts.'));
    assert.equal(login.mustChangePassword, true);

    const caller = await authenticateRequest(`Bearer ${login.sessionToken}`);
    assert.ok(caller);
    assert.equal(caller.role, 'employee');
    assert.equal(isAdminCaller(caller), false);

    // Forced first-login change works without currentPassword
    const forcedChange = changeOwnCompanyPassword({ newPassword: 'New#StrongPass2' }, caller);
    assert.equal(forcedChange.ok, true);
    assert.equal(forcedChange.mustChangePassword, false);

    // Voluntary change requires correct currentPassword
    const missingCurrent = changeOwnCompanyPassword({ newPassword: 'New#StrongPass3' }, caller);
    assert.equal(missingCurrent.ok, false);
    assert.equal(missingCurrent.status, 400);

    const validChange = changeOwnCompanyPassword(
      { currentPassword: 'New#StrongPass2', newPassword: 'New#StrongPass3' },
      caller
    );
    assert.equal(validChange.ok, true);
  });

  it('revokes old tokens immediately on admin reset, lock, deactivate, or manual revoke', async () => {
    const emp = listPublicAccounts()[0];
    const login = authenticateCompanyLogin('DUSAD101', 'New#StrongPass3');
    assert.equal(login.ok, true);
    assert.ok(login.sessionToken);

    const beforeReset = await authenticateRequest(`Bearer ${login.sessionToken}`);
    assert.ok(beforeReset);

    const reset = resetEmployeePasswordByAdmin(
      {
        employeeId: emp.id,
        newPassword: 'Reset#Password4',
        confirmPassword: 'Reset#Password4',
        mustChangePassword: true,
        revokeSessions: true,
      },
      superAdminCaller
    );
    assert.equal(reset.ok, true);
    assert.equal(reset.sessionsRevoked, true);

    const afterReset = await authenticateRequest(`Bearer ${login.sessionToken}`);
    assert.equal(afterReset, null);

    // New password works
    const relogin = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.equal(relogin.ok, true);
    assert.ok(relogin.sessionToken);

    // Locking revokes session and blocks login
    const locked = updateAccountStatusByAdmin(
      { employeeId: emp.id, action: 'lock', reason: 'Security review' },
      superAdminCaller
    );
    assert.equal(locked.ok, true);
    assert.equal(await authenticateRequest(`Bearer ${relogin.sessionToken}`), null);

    const blockedLogin = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.equal(blockedLogin.ok, false);
    assert.equal(blockedLogin.code, 'account_locked');

    // Unlock and test manual revoke + logout
    assert.equal(
      updateAccountStatusByAdmin({ employeeId: emp.id, action: 'unlock' }, superAdminCaller).ok,
      true
    );
    const freshLogin = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.ok(freshLogin.sessionToken);
    assert.equal(revokeEmployeeSessionsByAdmin(emp.id, superAdminCaller).ok, true);
    assert.equal(await authenticateRequest(`Bearer ${freshLogin.sessionToken}`), null);

    const logoutLogin = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.ok(logoutLogin.sessionToken);
    assert.equal(revokeSessionToken(logoutLogin.sessionToken), true);
    assert.equal(await authenticateRequest(`Bearer ${logoutLogin.sessionToken}`), null);
  });

  it('temporarily locks account after max failed attempts and logs audit events', () => {
    const emp = listPublicAccounts()[0];
    let lastCode = '';
    for (let i = 0; i < 6; i += 1) {
      const attempt = authenticateCompanyLogin('DUSAD101', 'Wrong#Attempt99');
      assert.equal(attempt.ok, false);
      lastCode = attempt.code ?? '';
    }
    assert.equal(lastCode, 'account_temp_locked');

    const logs = listAuditLogs(50, emp.id);
    assert.ok(logs.length >= 6);
    assert.ok(logs.some((l) => l.eventType === 'account_created'));
    assert.ok(logs.some((l) => l.eventType === 'password_reset_by_admin'));
    assert.ok(logs.some((l) => l.eventType === 'login_blocked'));
  });

  it('supports editing employee name/phone, exposes authRef & createdAt, and restricts profile lookup to self', async () => {
    const emp = listPublicAccounts()[0];
    assert.ok(emp.authRef.startsWith('dusad_auth:'));
    assert.ok(emp.createdAt);

    const updated = updateAccountAccessByAdmin(
      {
        employeeId: emp.id,
        name: 'Aarav K. Sharma',
        phone: '9876543210',
        designation: 'Senior Executive',
      },
      superAdminCaller
    );
    assert.equal(updated.ok, true);
    assert.equal(updated.employee?.name, 'Aarav K. Sharma');
    assert.equal(updated.employee?.phone, '9876543210');

    // Unlock and verify getOwnAccountProfile returns only caller's own sanitized record
    assert.equal(
      updateAccountStatusByAdmin({ employeeId: emp.id, action: 'unlock' }, superAdminCaller).ok,
      true
    );
    const login = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.equal(login.ok, true);
    const caller = await authenticateRequest(`Bearer ${login.sessionToken}`);
    assert.ok(caller);

    const ownProfile = getOwnAccountProfile(caller);
    assert.equal(ownProfile.ok, true);
    assert.equal(ownProfile.employee?.id, emp.id);
    assert.equal(ownProfile.employee?.name, 'Aarav K. Sharma');
    assert.equal('passwordHash' in (ownProfile.employee ?? {}), false);
  });

  it('persists and enforces admin auth policy for forgot-password, voluntary password change, and lockout threshold', async () => {
    const emp = listPublicAccounts()[0];
    const updated = updateAuthPolicyByAdmin(
      {
        forgotPasswordEnabled: false,
        employeePasswordChangeEnabled: false,
        maxFailedLoginAttempts: 3,
        lockoutMinutes: 10,
      },
      superAdminCaller
    );
    assert.equal(updated.ok, true);
    assert.equal(getAuthPolicy().forgotPasswordEnabled, false);
    assert.equal(getAuthPolicy().employeePasswordChangeEnabled, false);
    assert.equal(getAuthPolicy().maxFailedLoginAttempts, 3);
    assert.equal(getAuthPolicy().lockoutMinutes, 10);

    // Forgot-password request blocked when disabled
    const forgotBlocked = recordForgotPasswordRequest('DUSAD101', 'Need reset');
    assert.equal(forgotBlocked.ok, false);
    assert.equal(forgotBlocked.status, 403);

    // Forced first-login change is STILL allowed even when voluntary self-change is off
    const forcedLogin = authenticateCompanyLogin('DUSAD101', 'Reset#Password4');
    assert.equal(forcedLogin.ok, true);
    assert.equal(forcedLogin.mustChangePassword, true);
    const caller = await authenticateRequest(`Bearer ${forcedLogin.sessionToken}`);
    assert.ok(caller);
    const forcedOk = changeOwnCompanyPassword({ newPassword: 'Policy#Pass55' }, caller);
    assert.equal(forcedOk.ok, true);

    // Voluntary change after mustChangePassword=false is blocked by policy
    const voluntaryBlocked = changeOwnCompanyPassword(
      { currentPassword: 'Policy#Pass55', newPassword: 'Policy#Pass66' },
      caller
    );
    assert.equal(voluntaryBlocked.ok, false);
    assert.equal(voluntaryBlocked.status, 403);

    // Custom maxFailedLoginAttempts = 3 locks account on 4th check
    assert.equal(
      updateAccountStatusByAdmin({ employeeId: emp.id, action: 'unlock' }, superAdminCaller).ok,
      true
    );
    let lastCode = '';
    for (let i = 0; i < 4; i += 1) {
      const attempt = authenticateCompanyLogin('DUSAD101', 'Bad#Password');
      lastCode = attempt.code ?? '';
    }
    assert.equal(lastCode, 'account_temp_locked');

    // Bounds validation clamps out-of-range values
    const clamped = updateAuthPolicyByAdmin(
      { maxFailedLoginAttempts: 99, lockoutMinutes: 0 },
      superAdminCaller
    );
    assert.equal(clamped.policy.maxFailedLoginAttempts, 20);
    assert.equal(clamped.policy.lockoutMinutes, 1);
  });
});
