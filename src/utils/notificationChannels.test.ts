import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { NOTIFICATION_EVENT_TYPES } from './communication';
import {
  buildGmailPreviewPayload,
  canManageEscalations,
  dispatchNotificationAcrossChannels,
  getDefaultNotificationChannelState,
  isValidMobileFormat,
  renderWhatsAppTemplateBody,
  retryAllFailedDeliveries,
  retryDeliveryRecord,
  sanitizeNotificationChannelState,
} from './notificationChannels';

const FIXED_TODAY = new Date(2026, 11, 20);
const NOW = '2026-12-20 14:30';

test('Phase 11: initializes 17x3 channel matrix and recovers safely from malformed state', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const state = getDefaultNotificationChannelState(dataset.employees);
  assert.equal(Object.keys(state.eventChannels).length, NOTIFICATION_EVENT_TYPES.length);
  assert.equal(state.templates.length, 6);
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
