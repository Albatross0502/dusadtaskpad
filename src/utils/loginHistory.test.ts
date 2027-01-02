import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildEmployeeLoginSummaries,
  buildLoginHistoryCsv,
  canViewLoginHistory,
  filterByRetentionWindow,
  filterLoginAuditEvents,
  filterLoginSummaries,
  getDefaultLoginHistoryFilters,
  LOGIN_HISTORY_RETENTION_DAYS,
  mergeLoginAuditEvents,
  summarizeLoginHistoryKpis,
} from './loginHistory';

test('Phase 22: restricts login history strictly to Director and Super Administrator', () => {
  assert.equal(canViewLoginHistory('director'), true);
  assert.equal(canViewLoginHistory('super_admin'), true);
  assert.equal(canViewLoginHistory('department_manager'), false);
  assert.equal(canViewLoginHistory('team_leader'), false);
  assert.equal(canViewLoginHistory('employee'), false);
  assert.equal(canViewLoginHistory('reviewer'), false);
});

test('Phase 22: builds login summaries, flags suspicious activity, and filters by employee/date/retention', () => {
  const ds = createDemoDataset(new Date('2027-01-02T09:00:00Z'));
  const nowMs = Date.parse('2027-01-02T09:00:00Z');
  const emps = ds.employees.slice(0, 3).map((e, i) => ({
    ...e,
    lastLoginAt: i === 0 ? '2027-01-02T08:30:00Z' : '2026-12-20T10:00:00Z',
    passwordChangedAt: i === 0 ? '2026-12-15T09:00:00Z' : undefined,
    failedLoginCount: i === 1 ? 4 : 0,
    isLocked: i === 1,
    mustChangePassword: i === 2,
  }));

  const localFails = [
    {
      id: 'fl-1',
      email: emps[1].email,
      reason: 'Wrong password',
      timestamp: '2027-01-01T14:00:00Z',
    },
    {
      id: 'fl-old',
      email: emps[0].email,
      reason: 'Expired attempt',
      timestamp: '2026-01-01T00:00:00Z',
    },
  ];

  const summaries = buildEmployeeLoginSummaries(emps, localFails, [], {
    nowMs,
    currentUserId: emps[0].id,
    currentDeviceLabel: 'Chrome on Windows',
  });

  // Suspicious accounts sorted first
  assert.equal(summaries[0].employeeId, emps[1].id);
  assert.equal(summaries[0].suspicious, true);
  assert.equal(summaries[0].accountStatus, 'Locked');
  assert.ok(summaries[0].suspiciousReasons.includes('Account locked'));
  assert.ok(summaries[0].failedLoginCount >= 4);

  const currentRow = summaries.find((r) => r.employeeId === emps[0].id)!;
  assert.equal(currentRow.activeSessionInfo, 'Active · Chrome on Windows');
  assert.equal(currentRow.passwordChangedAt, '2026-12-15T09:00:00Z');

  // Filters
  const onlySuspicious = filterLoginSummaries(summaries, {
    ...getDefaultLoginHistoryFilters(),
    suspiciousOnly: true,
  });
  assert.equal(onlySuspicious.length, 2);

  const byEmployee = filterLoginSummaries(summaries, {
    ...getDefaultLoginHistoryFilters(),
    employeeId: emps[0].id,
  });
  assert.equal(byEmployee.length, 1);

  const byDate = filterLoginSummaries(summaries, {
    ...getDefaultLoginHistoryFilters(),
    dateFrom: '2027-01-01',
    dateTo: '2027-01-02',
  });
  assert.equal(byDate.length, 2);

  // Retention window excludes 1-year-old event
  const retained = filterByRetentionWindow(localFails, LOGIN_HISTORY_RETENTION_DAYS, nowMs);
  assert.equal(retained.length, 1);
  assert.equal(retained[0].id, 'fl-1');

  const mergedEvents = mergeLoginAuditEvents([], localFails, LOGIN_HISTORY_RETENTION_DAYS, nowMs);
  assert.equal(mergedEvents.length, 1);
  assert.equal(mergedEvents[0].source, 'Local Browser Preview');

  const filteredEvents = filterLoginAuditEvents(mergedEvents, {
    ...getDefaultLoginHistoryFilters(),
    suspiciousOnly: true,
  });
  assert.equal(filteredEvents.length, 1);

  const kpis = summarizeLoginHistoryKpis(summaries, mergedEvents);
  assert.equal(kpis.totalAccounts, 3);
  assert.equal(kpis.suspiciousAccounts, 2);
});

test('Phase 22: exports formula-safe CSV with zero password fields', () => {
  const ds = createDemoDataset(new Date('2027-01-02T09:00:00Z'));
  const summaries = buildEmployeeLoginSummaries(
    [{ ...ds.employees[0], name: '=SUM(1,2)' }],
    [],
    []
  );
  const csv = buildLoginHistoryCsv(summaries);
  const [header, row] = csv.split('\r\n');
  assert.ok(!header.toLowerCase().includes('passwordhash'));
  assert.ok(header.includes('Password Changed Date'));
  assert.ok(row.includes("'=SUM(1,2)"));
});
