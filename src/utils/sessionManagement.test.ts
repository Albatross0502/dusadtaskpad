import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDefaultSessionRegistry,
  isSessionValid,
  logoutAllDevices,
  registerActiveSession,
  requireAuthenticatedSession,
  terminateEmployeeSessions,
} from './sessionManagement';

test('Phase 29: session expiry, termination, logout-all-devices, and protected API guards enforce strictly', () => {
  const startMs = Date.parse('2027-01-02T09:00:00Z');
  let reg = getDefaultSessionRegistry();

  // Register admin + employee sessions
  const adminReg = registerActiveSession(reg, {
    sessionId: 'ses-admin-1',
    employeeId: 'emp-002',
    userId: 'demo-admin',
    employeeName: 'Neha Verma (Demo)',
    role: 'super_admin',
    deviceLabel: 'This Browser',
    nowMs: startMs,
  });
  reg = adminReg.registry;

  const empReg = registerActiveSession(reg, {
    sessionId: 'ses-emp-1',
    employeeId: 'emp-005',
    userId: 'demo-employee',
    employeeName: 'Suresh Yadav (Demo)',
    role: 'employee',
    deviceLabel: 'Desktop Browser',
    nowMs: startMs,
  });
  reg = empReg.registry;

  // Both valid initially
  assert.equal(requireAuthenticatedSession(empReg.session, reg, startMs + 60_000).ok, true);

  // Expiry enforced cleanly after 8 hours (480 min)
  const afterExpiryMs = startMs + 481 * 60_000;
  assert.equal(isSessionValid(empReg.session, reg, afterExpiryMs).valid, false);
  assert.equal(requireAuthenticatedSession(empReg.session, reg, afterExpiryMs).ok, false);

  // Unauthorized role blocked from terminating sessions
  const unauth = terminateEmployeeSessions(reg, {
    targetEmployeeId: 'emp-005',
    targetName: 'Suresh Yadav (Demo)',
    actorId: 'emp-007',
    actorName: 'Vikas Gupta (Demo)',
    actorRole: 'employee',
    nowIso: '2027-01-02 09:30',
  });
  assert.equal(unauth.ok, false);

  // Super Admin terminates employee sessions -> fails auth immediately
  const term = terminateEmployeeSessions(reg, {
    targetEmployeeId: 'emp-005',
    targetName: 'Suresh Yadav (Demo)',
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    actorRole: 'super_admin',
    reason: 'Suspected credential compromise',
    nowIso: '2027-01-02 09:35',
  });
  assert.equal(term.ok, true);
  assert.equal(term.terminatedCount, 1);
  assert.equal(term.event?.scope, 'employee');
  reg = term.registry;

  // Old session object fails protected API check immediately (epoch bumped)
  assert.equal(requireAuthenticatedSession(empReg.session, reg, startMs + 120_000).ok, false);
  // Admin session remains valid
  assert.equal(requireAuthenticatedSession(adminReg.session, reg, startMs + 120_000).ok, true);

  // Logout all devices (keeping nothing) revokes even remaining admin session
  const logoutAll = logoutAllDevices(reg, {
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    actorRole: 'super_admin',
    nowIso: '2027-01-02 09:40',
  });
  assert.equal(logoutAll.ok, true);
  assert.equal(logoutAll.terminatedCount, 1);
  assert.equal(logoutAll.registry.terminationEvents[0].scope, 'all_devices');
  assert.equal(
    requireAuthenticatedSession(adminReg.session, logoutAll.registry, startMs + 180_000).ok,
    false
  );
});
