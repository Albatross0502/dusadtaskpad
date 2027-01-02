import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildAuditLogCsv,
  buildUserActivityCsv,
  buildUserActivitySummaries,
  classifyActivityCategory,
  classifyAuditSeverity,
  extractDateFromTimestamp,
  filterActivityLogs,
  getActivityKpis,
  getDefaultActivityFilters,
  getScopedActivitiesForRole,
} from './activity';

test('classifies activity categories and audit severities accurately', () => {
  assert.equal(classifyActivityCategory('Submitted for Review'), 'Approvals');
  assert.equal(classifyActivityCategory('Returned for Correction'), 'Approvals');
  assert.equal(classifyActivityCategory('Approved'), 'Approvals');
  assert.equal(classifyActivityCategory('Rejected / Marked Incomplete'), 'Approvals');
  assert.equal(classifyActivityCategory('Comment Added'), 'Collaboration');
  assert.equal(classifyActivityCategory('Attachment Added'), 'Collaboration');
  assert.equal(classifyActivityCategory('Document Link Updated'), 'Collaboration');
  assert.equal(classifyActivityCategory('Employee Added'), 'Organisation');
  assert.equal(classifyActivityCategory('Reporting Line Updated'), 'Organisation');
  assert.equal(classifyActivityCategory('Template Created'), 'Planning');
  assert.equal(classifyActivityCategory('Role Configuration Checked'), 'System');
  assert.equal(classifyActivityCategory('Task Created'), 'Tasks');

  assert.equal(classifyAuditSeverity('Task Deleted'), 'Sensitive');
  assert.equal(classifyAuditSeverity('Rejected / Marked Incomplete'), 'Sensitive');
  assert.equal(classifyAuditSeverity('Role Configuration Checked'), 'Sensitive');
  assert.equal(classifyAuditSeverity('Reporting Line Updated'), 'Sensitive');
  assert.equal(classifyAuditSeverity('Approved'), 'Standard');
  assert.equal(classifyAuditSeverity('Employee Updated'), 'Standard');
  assert.equal(classifyAuditSeverity('Progress Updated'), 'Info');

  assert.equal(extractDateFromTimestamp('2026-12-21 10:25'), '2026-12-21');
  assert.equal(extractDateFromTimestamp('invalid'), '');
});

test('filters activity logs by category, severity, role, date window, and search query', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));

  const all = filterActivityLogs(dataset.activities, dataset, getDefaultActivityFilters());
  assert.equal(all.length, dataset.activities.length);
  assert.ok(all[0].timestamp >= all[all.length - 1].timestamp);

  const sensitive = filterActivityLogs(dataset.activities, dataset, {
    ...getDefaultActivityFilters(),
    severity: 'Sensitive',
  });
  assert.equal(sensitive.length, 1);
  assert.equal(sensitive[0].action, 'Role Configuration Checked');

  const approvals = filterActivityLogs(dataset.activities, dataset, {
    ...getDefaultActivityFilters(),
    category: 'Approvals',
  });
  assert.equal(approvals.length, 5);

  const byReviewer = filterActivityLogs(dataset.activities, dataset, {
    ...getDefaultActivityFilters(),
    role: 'reviewer',
  });
  assert.ok(byReviewer.length >= 2);
  assert.ok(byReviewer.every((a) => a.actorId === 'emp-006'));

  const byDate = filterActivityLogs(dataset.activities, dataset, {
    ...getDefaultActivityFilters(),
    dateFrom: '2026-12-21',
    dateTo: '2026-12-21',
  });
  assert.equal(byDate.length, 3);

  const byQuery = filterActivityLogs(dataset.activities, dataset, {
    ...getDefaultActivityFilters(),
    query: 'hygiene',
  });
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].taskId, 'TSK-107');
});

test('scopes activities for department managers and summarizes per user', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const accScoped = getScopedActivitiesForRole(dataset, 'dept-acc');
  assert.ok(accScoped.length >= 1);
  assert.ok(accScoped.every((a) => a.departmentId === 'dept-acc' || a.actorId === 'emp-003'));

  const summaries = buildUserActivitySummaries(dataset, dataset.activities);
  assert.equal(summaries[0].actorId, 'emp-006');
  assert.equal(summaries[0].totalEvents, 2);
  assert.equal(summaries[0].approvalEvents, 2);

  const kpis = getActivityKpis(dataset.activities, dataset);
  assert.equal(kpis.totalEvents, 6);
  assert.equal(kpis.uniqueActors, 5);
  assert.equal(kpis.approvalEvents, 5);
  assert.equal(kpis.sensitiveEvents, 1);
});

test('generates escaped RFC-4180 CSVs for audit logs and user activity summaries', () => {
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const logs = filterActivityLogs(dataset.activities, dataset, getDefaultActivityFilters());
  const auditCsv = buildAuditLogCsv(dataset, logs);
  const auditLines = auditCsv.split('\r\n');
  assert.equal(auditLines.length, logs.length + 1);
  assert.ok(auditLines[0].startsWith('Event ID,Timestamp,Category,Severity,Action,Actor,Role,Department,Task ID,Detail'));

  const summaries = buildUserActivitySummaries(dataset, logs);
  const userCsv = buildUserActivityCsv(summaries);
  const userLines = userCsv.split('\r\n');
  assert.equal(userLines.length, summaries.length + 1);
  assert.ok(userLines[0].startsWith('Employee Code,User,Role,Department,Total Events'));
});

test('Phase 21: redacts secrets, creates immutable entries, classifies all admin events, and filters by source', async () => {
  const { createSafeActivityEntry, redactSensitiveAuditText, sanitizeAuditValue } = await import(
    './activity'
  );

  // Secret/password redaction in text and structured objects
  assert.equal(
    redactSensitiveAuditText('Reset completed password=MySecret123 token: abc999 api_key=xyz'),
    'Reset completed password=[REDACTED] token=[REDACTED] api_key=[REDACTED]'
  );
  assert.equal(
    sanitizeAuditValue({ role: 'employee', passwordHash: 'hash123', token: 'tok' }),
    '{"role":"employee","passwordHash":"[REDACTED]","token":"[REDACTED]"}'
  );

  // Expanded classification across Phase 21 admin events
  assert.equal(classifyActivityCategory('Password Reset Issued'), 'System');
  assert.equal(classifyAuditSeverity('Password Reset Issued'), 'Sensitive');
  assert.equal(classifyActivityCategory('Employee Deactivated'), 'Organisation');
  assert.equal(classifyAuditSeverity('Employee Deactivated'), 'Sensitive');
  assert.equal(classifyActivityCategory('Notification Config Updated'), 'Collaboration');
  assert.equal(classifyAuditSeverity('Notification Config Updated'), 'Sensitive');
  assert.equal(classifyAuditSeverity('Task Reassigned'), 'Standard');
  assert.equal(classifyActivityCategory('Gmail Sync Triggered'), 'Collaboration');

  // Immutable safe entry creation
  const entry = createSafeActivityEntry({
    id: 'ACT-901',
    actorId: 'emp-001',
    actorName: 'Hardik Gautam',
    actorEmployeeCode: 'EMP-001',
    departmentId: 'dept-admin',
    action: 'Password Reset Issued',
    detail: 'Issued reset link with token=secretToken42',
    timestamp: '2027-01-02 10:15',
    affectedRecordId: 'EMP-042',
    affectedRecordType: 'account',
    previousValue: { active: true, password: 'oldPassword' },
    updatedValue: { active: true, resetRequired: true },
    source: 'integration',
  });
  assert.equal(Object.isFrozen(entry), true);
  assert.equal(entry.source, 'integration');
  assert.equal(entry.affectedRecordId, 'EMP-042');
  assert.ok(!entry.detail.includes('secretToken42'));
  assert.ok(!entry.previousValue?.includes('oldPassword'));

  // Filtering by source and affectedRecordId search + CSV columns
  const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
  const combined = [...dataset.activities, entry];
  const integrationOnly = filterActivityLogs(combined, dataset, {
    ...getDefaultActivityFilters(),
    source: 'integration',
  });
  assert.equal(integrationOnly.length, 1);
  assert.equal(integrationOnly[0].id, 'ACT-901');

  const byAffected = filterActivityLogs(combined, dataset, {
    ...getDefaultActivityFilters(),
    query: 'EMP-042',
  });
  assert.equal(byAffected.length, 1);

  const csv = buildAuditLogCsv(dataset, integrationOnly);
  const lines = csv.split('\r\n');
  assert.ok(lines[0].endsWith('Employee ID,Affected Record ID,Source,Previous Value,Updated Value'));
  assert.ok(lines[1].includes('EMP-001'));
  assert.ok(lines[1].includes('EMP-042'));
  assert.ok(!csv.includes('secretToken42'));
  assert.ok(!csv.includes('oldPassword'));
});

