import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMaintenanceUpdate,
  canBypassMaintenanceMode,
  canToggleMaintenanceMode,
  getBackgroundJobWarning,
  getDefaultMaintenanceState,
  isMaintenanceBlockingRole,
  sanitizeMaintenanceState,
} from './maintenance';

test('Phase 26: restricts Maintenance Mode toggle and bypass strictly to Director & Super Admin', () => {
  assert.equal(canToggleMaintenanceMode('director'), true);
  assert.equal(canToggleMaintenanceMode('super_admin'), true);
  assert.equal(canToggleMaintenanceMode('department_manager'), false);
  assert.equal(canToggleMaintenanceMode('team_leader'), false);
  assert.equal(canToggleMaintenanceMode('employee'), false);
  assert.equal(canToggleMaintenanceMode('reviewer'), false);

  assert.equal(canBypassMaintenanceMode('director'), true);
  assert.equal(canBypassMaintenanceMode('super_admin'), true);
  assert.equal(canBypassMaintenanceMode('employee'), false);
  assert.equal(canBypassMaintenanceMode('department_manager'), false);
});

test('Phase 26: tracks start/end times, actor attribution, blocking, and safe background-job warnings', () => {
  const initial = getDefaultMaintenanceState();
  assert.equal(isMaintenanceBlockingRole(initial, 'employee'), false);
  assert.equal(getBackgroundJobWarning(0), null);
  assert.match(getBackgroundJobWarning(3) ?? '', /3 background sync item/i);

  const enabled = applyMaintenanceUpdate(
    initial,
    { enabled: true, message: 'Database upgrade tonight', endsAt: '2027-01-02 22:00 IST' },
    { id: 'emp-001', name: 'Hardik Gautam' },
    '2027-01-02 20:00'
  );
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.startedAt, '2027-01-02 20:00');
  assert.equal(enabled.endsAt, '2027-01-02 22:00 IST');
  assert.equal(enabled.updatedBy, 'Hardik Gautam');

  assert.equal(isMaintenanceBlockingRole(enabled, 'employee'), true);
  assert.equal(isMaintenanceBlockingRole(enabled, 'department_manager'), true);
  assert.equal(isMaintenanceBlockingRole(enabled, 'super_admin'), false);
  assert.equal(isMaintenanceBlockingRole(enabled, 'director'), false);

  const disabled = applyMaintenanceUpdate(
    enabled,
    { enabled: false, message: enabled.message },
    { id: 'emp-001', name: 'Hardik Gautam' },
    '2027-01-02 21:30'
  );
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.startedAt, null);
  assert.equal(disabled.endsAt, null);
  assert.equal(isMaintenanceBlockingRole(disabled, 'employee'), false);

  // Sanitization rejects bad payloads safely
  const safe = sanitizeMaintenanceState(['not-an-object']);
  assert.equal(safe.enabled, false);
  assert.ok(safe.message.length > 0);
});
