import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { NOTIFICATION_EVENT_TYPES } from './communication';
import {
  buildGmailPreviewPayload,
  canEditNotificationTemplates,
  canManageDepartmentChannels,
  canManageEscalations,
  canSendCompanyAnnouncement,
  dispatchNotificationAcrossChannels,
  getDefaultNotificationChannelState,
  isValidMobileFormat,
  renderWhatsAppTemplateBody,
  retryAllFailedDeliveries,
  retryDeliveryRecord,
  sanitizeNotificationChannelState,
  updateTemplateBody,
} from './notificationChannels';

const FIXED_TODAY = new Date(2026, 11, 20);
const NOW = '2026-12-20 14:30';

test('Phase 11: initializes 17x3 channel matrix and recovers safely from malformed state', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const state = getDefaultNotificationChannelState(dataset.employees);
  assert.equal(Object.keys(state.eventChannels).length, NOTIFICATION_EVENT_TYPES.length);
  assert.equal(state.templates.length, 9);
  assert.ok(state.templates.some((tpl) => tpl.eventType === 'Company announcement'));
  assert.ok(state.escalationRules.length >= 3);

  const sanitized = sanitizeNotificationChannelState(
    {
      gmail: { simulatedHealth: 'invalid', enabled: false },
      whatsapp: { defaultLanguage: 'hi', optInRequired: false },
      consents: { 'emp-001': 'opted_out', 'emp-002': 'bogus' },
    },
    dataset.employees
  );
  assert.equal(sanitized.gmail.enabled, false);
  assert.equal(sanitized.gmail.simulatedHealth, 'demo_ready');
  assert.equal(sanitized.whatsapp.defaultLanguage, 'hi');
  assert.equal(sanitized.whatsapp.optInRequired, false);
  assert.equal(sanitized.consents['emp-001'], 'opted_out');
  assert.equal(sanitized.consents['emp-002'], 'opted_in');
});

test('Phase 11: builds branded Gmail preview with task metadata, manager CC, and Demo / Not Sent label', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const state = getDefaultNotificationChannelState(dataset.employees);
  const task = dataset.tasks.find((t) => t.id === 'TSK-101')!;
  const recipient = dataset.employees.find((e) => e.id === task.assigneeId)!;

  const preview = buildGmailPreviewPayload(dataset, state.gmail, {
    task,
    recipient,
    eventType: 'Task overdue',
  });
  assert.ok(preview.subject.includes('TSK-101'));
  assert.ok(preview.subject.includes('Demo / Not Sent'));
  assert.equal(preview.taskId, 'TSK-101');
  assert.equal(preview.priority, task.priority);
  assert.equal(preview.assignedDate, task.startDate);
  assert.ok(preview.secureLinkPlaceholder.includes('demo-not-sent'));
  assert.ok(preview.cc.length >= 1);
});

test('Phase 11: renders bilingual WhatsApp template variables and validates mobile numbers', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const state = getDefaultNotificationChannelState(dataset.employees);
  const tpl = state.templates[0];
  const en = renderWhatsAppTemplateBody(tpl, 'en', {
    recipientName: 'Kavita Joshi (Demo)',
    taskId: 'TSK-106',
    taskTitle: 'Batch seal check',
    dueDate: '2026-12-22 17:30',
  });
  const hi = renderWhatsAppTemplateBody(tpl, 'hi', {
    recipientName: 'Kavita Joshi (Demo)',
    taskId: 'TSK-106',
    taskTitle: 'Batch seal check',
    dueDate: '2026-12-22 17:30',
  });
  assert.ok(en.includes('Kavita Joshi') && !en.includes('Kavita Joshi (Demo)') && en.includes('TSK-106'));
  assert.ok(hi.includes('नमस्ते Kavita Joshi') && hi.includes('TSK-106'));
  assert.equal(isValidMobileFormat('+91-98000-00106'), true);
  assert.equal(isValidMobileFormat('12345'), false);
});

test('Phase 11: isolates Gmail failure from WhatsApp and WhatsApp failure/consent from Gmail', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const task = dataset.tasks[0];
  const optedInEmp = dataset.employees[0];
  const optedOutEmp = dataset.employees[7];

  // Gmail simulated outage MUST NOT block WhatsApp or In-App
  const gmailDownState = {
    ...getDefaultNotificationChannelState(dataset.employees),
    gmail: {
      ...getDefaultNotificationChannelState(dataset.employees).gmail,
      simulatedHealth: 'simulated_failure' as const,
    },
  };
  const gmailDownRes = dispatchNotificationAcrossChannels(gmailDownState, {
    eventType: 'Task overdue',
    recipient: optedInEmp,
    task,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.deepEqual(gmailDownRes.failedChannels, ['gmail']);
  assert.deepEqual(gmailDownRes.succeededChannels.sort(), ['in_app', 'whatsapp']);

  // WhatsApp simulated outage MUST NOT block Gmail or In-App
  const waDownState = {
    ...getDefaultNotificationChannelState(dataset.employees),
    whatsapp: {
      ...getDefaultNotificationChannelState(dataset.employees).whatsapp,
      simulatedHealth: 'simulated_failure' as const,
    },
  };
  const waDownRes = dispatchNotificationAcrossChannels(waDownState, {
    eventType: 'Task overdue',
    recipient: optedInEmp,
    task,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.deepEqual(waDownRes.failedChannels, ['whatsapp']);
  assert.deepEqual(waDownRes.succeededChannels.sort(), ['gmail', 'in_app']);

  // Opted-out recipient blocks WhatsApp only, Gmail and In-App succeed
  const consentRes = dispatchNotificationAcrossChannels(
    getDefaultNotificationChannelState(dataset.employees),
    {
      eventType: 'Task assigned',
      recipient: optedOutEmp,
      task,
      channels: ['in_app', 'gmail', 'whatsapp'],
      timestamp: NOW,
    }
  );
  assert.deepEqual(consentRes.blockedChannels, ['whatsapp']);
  assert.deepEqual(consentRes.succeededChannels.sort(), ['gmail', 'in_app']);
});

test('Phase 11: retries failed deliveries accurately and gates escalation management by role', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  let state = getDefaultNotificationChannelState(dataset.employees);
  // Seeded DLV-DEMO-102 is a failed Gmail delivery; with Gmail healthy, retry succeeds
  const retried = retryDeliveryRecord(state, 'DLV-DEMO-102', NOW);
  assert.equal(retried.updated?.status, 'demo_preview');
  assert.equal(retried.updated?.attemptCount, 2);

  // While Gmail is down, retry stays failed and increments attemptCount
  state = {
    ...state,
    gmail: { ...state.gmail, simulatedHealth: 'simulated_failure' },
  };
  const stillFailed = retryDeliveryRecord(state, 'DLV-DEMO-102', NOW);
  assert.equal(stillFailed.updated?.status, 'failed');
  assert.equal(stillFailed.updated?.attemptCount, 2);

  // Bulk retry handles failed/blocked entries
  const bulk = retryAllFailedDeliveries(
    getDefaultNotificationChannelState(dataset.employees),
    NOW,
    'gmail'
  );
  assert.equal(bulk.retriedCount, 1);

  assert.equal(canManageEscalations('director'), true);
  assert.equal(canManageEscalations('super_admin'), true);
  assert.equal(canManageEscalations('department_manager'), true);
  assert.equal(canManageEscalations('employee'), false);
});

test('Phase 13A: enforces duplicate prevention, department overrides, employee prefs, and bilingual template editing', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const task = dataset.tasks[0];
  const emp = dataset.employees[0];
  let state = getDefaultNotificationChannelState(dataset.employees);

  // First dispatch succeeds
  const first = dispatchNotificationAcrossChannels(state, {
    eventType: 'Task assigned',
    recipient: emp,
    task,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.deepEqual(first.succeededChannels.sort(), ['gmail', 'in_app', 'whatsapp']);
  assert.equal(first.skippedDuplicates.length, 0);

  // Second identical dispatch on the same day is blocked as duplicate
  const dup = dispatchNotificationAcrossChannels(first.nextState, {
    eventType: 'Task assigned',
    recipient: emp,
    task,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.equal(dup.succeededChannels.length, 0);
  assert.deepEqual(dup.skippedDuplicates.sort(), ['gmail', 'in_app', 'whatsapp']);
  assert.ok(dup.entries.every((e) => e.status === 'skipped_duplicate'));

  // Department override disables WhatsApp for that department only
  state = {
    ...state,
    departmentChannels: {
      [task.departmentId]: { in_app: true, gmail: true, whatsapp: false },
    },
  };
  const deptRes = dispatchNotificationAcrossChannels(state, {
    eventType: 'Task updated',
    recipient: emp,
    task,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.deepEqual(deptRes.succeededChannels.sort(), ['gmail', 'in_app']);
  assert.ok(
    deptRes.entries.some((e) => e.channel === 'whatsapp' && e.status === 'skipped_disabled')
  );

  // Employee preference disables Gmail for that employee
  state = {
    ...getDefaultNotificationChannelState(dataset.employees),
    employeeChannelPrefs: {
      [emp.id]: { in_app: true, gmail: false, whatsapp: true },
    },
  };
  const empRes = dispatchNotificationAcrossChannels(state, {
    eventType: 'Company announcement',
    recipient: emp,
    channels: ['in_app', 'gmail', 'whatsapp'],
    timestamp: NOW,
  });
  assert.deepEqual(empRes.succeededChannels.sort(), ['in_app', 'whatsapp']);
  assert.ok(
    empRes.entries.some((e) => e.channel === 'gmail' && e.status === 'skipped_disabled')
  );

  // Editable bilingual template validation & role guards
  const badEdit = updateTemplateBody(state, 'WA-TPL-01', { bodyEn: '   ', bodyHi: 'नमस्ते' });
  assert.equal(badEdit.ok, false);
  const goodEdit = updateTemplateBody(state, 'WA-TPL-01', {
    bodyEn: 'Updated EN {{1}} {{2}}',
    bodyHi: 'अपडेटेड हिंदी {{1}} {{2}}',
  });
  assert.equal(goodEdit.ok, true);
  assert.equal(goodEdit.nextState.templates[0].bodyEn, 'Updated EN {{1}} {{2}}');
  assert.equal(goodEdit.nextState.templates[0].bodyHi, 'अपडेटेड हिंदी {{1}} {{2}}');

  assert.equal(canEditNotificationTemplates('super_admin'), true);
  assert.equal(canEditNotificationTemplates('director'), true);
  assert.equal(canEditNotificationTemplates('employee'), false);
  assert.equal(canManageDepartmentChannels('department_manager'), true);
  assert.equal(canManageDepartmentChannels('employee'), false);
  assert.equal(canSendCompanyAnnouncement('super_admin'), true);
  assert.equal(canSendCompanyAnnouncement('reviewer'), false);
});

test('Phase 24: never inflates Delivered/Read counts from sent/preview and guards retries & channel toggles', async () => {
  const {
    canManageNotificationRetries,
    canToggleNotificationChannels,
    summarizeChannelDeliveryMetrics,
  } = await import('./notificationChannels');

  const sampleHistory = [
    {
      id: 'g1',
      channel: 'gmail' as const,
      eventType: 'Task assigned' as const,
      recipientId: 'emp-1',
      recipientName: 'A',
      recipientTarget: 'a@example.com',
      subjectOrTemplate: 's',
      status: 'sent_accepted' as const,
      attemptCount: 1,
      errorDetail: null,
      createdAt: NOW,
      lastAttemptAt: NOW,
    },
    {
      id: 'g2',
      channel: 'gmail' as const,
      eventType: 'Task overdue' as const,
      recipientId: 'emp-1',
      recipientName: 'A',
      recipientTarget: 'a@example.com',
      subjectOrTemplate: 's',
      status: 'failed' as const,
      attemptCount: 1,
      errorDetail: 'Timeout',
      createdAt: NOW,
      lastAttemptAt: NOW,
    },
    {
      id: 'w1',
      channel: 'whatsapp' as const,
      eventType: 'Task assigned' as const,
      recipientId: 'emp-2',
      recipientName: 'B',
      recipientTarget: '+919999999999',
      subjectOrTemplate: 'tpl',
      status: 'demo_preview' as const,
      attemptCount: 1,
      errorDetail: null,
      createdAt: NOW,
      lastAttemptAt: NOW,
    },
    {
      id: 'w2',
      channel: 'whatsapp' as const,
      eventType: 'Task approved' as const,
      recipientId: 'emp-2',
      recipientName: 'B',
      recipientTarget: '+919999999999',
      subjectOrTemplate: 'tpl',
      status: 'read_confirmed' as const,
      attemptCount: 1,
      errorDetail: null,
      createdAt: NOW,
      lastAttemptAt: NOW,
    },
  ];

  const metrics = summarizeChannelDeliveryMetrics(sampleHistory);
  assert.equal(metrics.gmail.sentOrPreview, 1);
  assert.equal(metrics.gmail.deliveredConfirmed, 0);
  assert.equal(metrics.gmail.failed, 1);
  assert.equal(metrics.whatsapp.sentOrPreview, 1);
  assert.equal(metrics.whatsapp.deliveredConfirmed, 1);
  assert.equal(metrics.whatsapp.readConfirmed, 1);

  assert.equal(canManageNotificationRetries('super_admin'), true);
  assert.equal(canManageNotificationRetries('director'), true);
  assert.equal(canManageNotificationRetries('department_manager'), true);
  assert.equal(canManageNotificationRetries('employee'), false);

  assert.equal(canToggleNotificationChannels('super_admin'), true);
  assert.equal(canToggleNotificationChannels('director'), true);
  assert.equal(canToggleNotificationChannels('department_manager'), false);
  assert.equal(canToggleNotificationChannels('employee'), false);
});

