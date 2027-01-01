import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildAdminDepartmentLauncherRows,
  buildAdminSystemAlerts,
  buildDepartmentAccessAuditLog,
  computeAdminControlMetrics,
} from './adminDashboard';
import { classifyActivityCategory, classifyActivityOutcome, classifyAuditSeverity } from './activity';

test('computes admin control metrics including inactive employees and completed tasks', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  dataset.employees = dataset.employees.map((emp, idx) => {
    if (idx === 1) return { ...emp, active: false };
    if (idx === 2) return { ...emp, isLocked: true };
    if (idx === 3) return { ...emp, archived: true };
    return emp;
  });
  dataset.departments = dataset.departments.map((dept, idx) =>
    idx === 0 ? { ...dept, active: false } : dept
  );

  const metrics = computeAdminControlMetrics(dataset, '2026-12-21');
  assert.equal(metrics.totalEmployees, dataset.employees.length);
  assert.equal(metrics.activeEmployees + metrics.inactiveEmployees, metrics.totalEmployees);
  assert.equal(metrics.inactiveEmployees, 2);
  assert.equal(metrics.lockedEmployees, 1);
  assert.equal(metrics.totalDepartments, dataset.departments.length);
  assert.equal(metrics.restrictedDepartments, 1);
  assert.equal(metrics.activeDepartments + metrics.restrictedDepartments, metrics.totalDepartments);
  assert.equal(metrics.totalTasks, dataset.tasks.length);
  assert.ok(metrics.completedTasks >= 0);
  assert.ok(metrics.pendingTasks >= 0);
  assert.ok(metrics.overdueTasks >= 0);
});

test('builds honest system alerts without claiming unconfigured backends are connected', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const metrics = {
    ...computeAdminControlMetrics(dataset, '2026-12-21'),
    overdueTasks: 3,
    lockedEmployees: 2,
    inactiveEmployees: 1,
    restrictedDepartments: 1,
  };

  const alertsLocal = buildAdminSystemAlerts(metrics, {
    supabaseConfigured: false,
    localStorageAvailable: true,
    driveConnected: false,
  });
  const codesLocal = alertsLocal.map((a) => a.code);
  assert.ok(codesLocal.includes('overdue_tasks'));
  assert.ok(codesLocal.includes('locked_accounts'));
  assert.ok(codesLocal.includes('supabase_not_configured'));
  assert.ok(codesLocal.includes('drive_not_connected'));
  assert.ok(codesLocal.includes('inactive_employees'));
  assert.ok(codesLocal.includes('restricted_departments'));
  assert.equal(codesLocal.includes('storage_unavailable'), false);

  const alertsConnected = buildAdminSystemAlerts(
    { ...metrics, overdueTasks: 0, lockedEmployees: 0, inactiveEmployees: 0, restrictedDepartments: 0 },
    {
      supabaseConfigured: true,
      localStorageAvailable: true,
      driveConnected: true,
    }
  );
  assert.equal(alertsConnected.length, 0);

  const alertsBrokenStorage = buildAdminSystemAlerts(metrics, {
    supabaseConfigured: true,
    localStorageAvailable: false,
    driveConnected: true,
  });
  assert.equal(alertsBrokenStorage[0]?.code, 'storage_unavailable');
  assert.equal(alertsBrokenStorage[0]?.severity, 'danger');
});

test('builds direct department launcher rows with active staff and task counts', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const rows = buildAdminDepartmentLauncherRows(dataset, '2026-12-21');
  assert.equal(rows.length, dataset.departments.length);
  for (const row of rows) {
    assert.ok(row.departmentId.length > 0);
    assert.ok(row.departmentName.length > 0);
    assert.ok(row.staffCount >= 0);
    assert.ok(row.openTasks >= 0);
    assert.ok(row.overdueTasks >= 0);
  }
});

test('builds authorized department panel access audit log and classifies outcome accurately', () => {
  const log = buildDepartmentAccessAuditLog({
    id: 'ACT-TEST-1',
    actorId: 'emp-admin',
    actorName: 'System Admin',
    department: { id: 'dept-acc', name: 'Accounts' },
    timestamp: '2026-12-21 11:30',
    source: 'Admin Dashboard',
  });

  assert.equal(log.id, 'ACT-TEST-1');
  assert.equal(log.actorId, 'emp-admin');
  assert.equal(log.actorName, 'System Admin');
  assert.equal(log.departmentId, 'dept-acc');
  assert.equal(log.action, 'Admin opened department panel');
  assert.match(log.detail, /Accounts/);
  assert.match(log.detail, /Admin Dashboard/);
  assert.match(log.detail, /\[Succeeded\]/);
  assert.equal(classifyActivityCategory(log.action), 'Organisation');
  assert.equal(classifyAuditSeverity(log.action), 'Standard');
  assert.equal(classifyActivityOutcome(log), 'Succeeded');

  assert.equal(
    classifyActivityOutcome({ action: 'Rejected / Marked Incomplete', detail: 'Missing invoice copy.' }),
    'Succeeded'
  );
  assert.equal(
    classifyActivityOutcome({ action: 'Sync Failed', detail: 'Network timeout while saving.' }),
    'Failed'
  );
  assert.equal(
    classifyActivityOutcome({ action: 'Access Check', detail: 'Permission denied. [Failed]' }),
    'Failed'
  );
  assert.equal(
    classifyActivityOutcome({ action: 'Role Check', detail: 'No error found. [Succeeded]' }),
    'Succeeded'
  );
});
