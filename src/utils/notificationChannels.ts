/**
 * Phase 11 — Notification Channels (Gmail & WhatsApp Business — Demo / Not Sent)
 * Pure frontend state helpers, independent channel failure isolation, delivery
 * history with retries, approved template rendering, consent checks, and
 * escalation rule management stored safely in browser LocalStorage.
 *
 * IMPORTANT: No external emails, SMS, or WhatsApp messages are ever sent.
 */

import type {
  DemoDataset,
  EmployeeRecord,
  LanguageCode,
  NotificationChannel,
  TaskRecord,
  UserRole,
} from '../types/domain';
import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from './communication';

export const NOTIFICATION_CHANNELS_STORAGE_KEY = 'dusad_taskpad_notification_channels_v1';

export type ChannelHealthState = 'demo_ready' | 'simulated_failure';

export type WhatsAppConsentStatus = 'opted_in' | 'pending' | 'opted_out';

export type DeliveryStatus =
  | 'pending'
  | 'sent_accepted'
  | 'delivered_confirmed'
  | 'read_confirmed'
  | 'delivered_local'
  | 'demo_preview'
  | 'failed'
  | 'blocked_consent'
  | 'skipped_disabled'
  | 'skipped_duplicate';

export interface GmailChannelConfig {
  enabled: boolean;
  senderDisplayName: string;
  senderAddressPlaceholder: string;
  replyToPlaceholder: string;
  includeManagerAlerts: boolean;
  includeSecureTaskLink: boolean;
  simulatedHealth: ChannelHealthState;
  lastError: string | null;
}

export interface WhatsAppChannelConfig {
  enabled: boolean;
  businessDisplayName: string;
  phoneNumberIdPlaceholder: string;
  defaultLanguage: LanguageCode;
  optInRequired: boolean;
  simulatedHealth: ChannelHealthState;
  lastError: string | null;
}

export interface WhatsAppTemplateRecord {
  id: string;
  name: string;
  category: 'UTILITY' | 'AUTHENTICATION';
  eventType: NotificationEventType;
  status: 'approved_demo' | 'paused';
  bodyEn: string;
  bodyHi: string;
}

export interface NotificationDeliveryRecord {
  id: string;
  channel: NotificationChannel;
  eventType: NotificationEventType;
  taskId?: string;
  recipientId: string;
  recipientName: string;
  recipientTarget: string; // email or phone
  subjectOrTemplate: string;
  status: DeliveryStatus;
  attemptCount: number;
  errorDetail: string | null;
  dedupeKey?: string;
  createdAt: string;
  lastAttemptAt: string;
}

export type EscalationTargetRole =
  | 'reviewer'
  | 'team_leader'
  | 'department_manager'
  | 'director';

export interface EscalationRuleRecord {
  id: string;
  name: string;
  eventType: NotificationEventType;
  triggerAfterHours: number;
  targetRole: EscalationTargetRole;
  channels: NotificationChannel[];
  active: boolean;
}

export type ChannelBooleanMap = Record<NotificationChannel, boolean>;

export type EventChannelMatrix = Record<NotificationEventType, ChannelBooleanMap>;

export interface NotificationChannelState {
  gmail: GmailChannelConfig;
  whatsapp: WhatsAppChannelConfig;
  inAppSimulatedHealth: ChannelHealthState;
  eventChannels: EventChannelMatrix;
  departmentChannels: Record<string, ChannelBooleanMap>;
  employeeChannelPrefs: Record<string, ChannelBooleanMap>;
  templates: WhatsAppTemplateRecord[];
  consents: Record<string, WhatsAppConsentStatus>;
  deliveryHistory: NotificationDeliveryRecord[];
  escalationRules: EscalationRuleRecord[];
}

export interface GmailPreviewPayload {
  from: string;
  replyTo: string;
  to: string;
  cc: string[];
  subject: string;
  taskId: string;
  taskTitle: string;
  departmentName: string;
  priority: string;
  assignedDate: string;
  deadline: string;
  secureLinkPlaceholder: string;
  managerAlertNote: string | null;
  eventType: NotificationEventType;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplateRecord[] = [
  {
    id: 'WA-TPL-01',
    name: 'task_assigned_v1',
    category: 'UTILITY',
    eventType: 'Task assigned',
    status: 'approved_demo',
    bodyEn: 'Hello {{1}}, task {{2}} ({{3}}) has been assigned to you. Due: {{4}}. Please review in DUSAD TASKPAD (Demo).',
    bodyHi: 'नमस्ते {{1}}, कार्य {{2}} ({{3}}) आपको सौंपा गया है। अंतिम तिथि: {{4}}। कृपया DUSAD TASKPAD (डेमो) में देखें।',
  },
  {
    id: 'WA-TPL-02',
    name: 'task_reassigned_v1',
    category: 'UTILITY',
    eventType: 'Task reassigned',
    status: 'approved_demo',
    bodyEn: 'Hello {{1}}, ownership for task {{2}} ({{3}}) has been updated. Due: {{4}}.',
    bodyHi: 'नमस्ते {{1}}, कार्य {{2}} ({{3}}) का स्वामित्व अपडेट किया गया है। अंतिम तिथि: {{4}}।',
  },
  {
    id: 'WA-TPL-03',
    name: 'deadline_reminder_v1',
    category: 'UTILITY',
    eventType: 'Deadline approaching',
    status: 'approved_demo',
    bodyEn: 'Reminder for {{1}}: task {{2}} ({{3}}) is due on {{4}}. Please share progress.',
    bodyHi: 'अनुस्मारक {{1}}: कार्य {{2}} ({{3}}) की अंतिम तिथि {{4}} है। कृपया प्रगति साझा करें।',
  },
  {
    id: 'WA-TPL-04',
    name: 'task_overdue_v1',
    category: 'UTILITY',
    eventType: 'Task overdue',
    status: 'approved_demo',
    bodyEn: 'Action needed {{1}}: task {{2}} ({{3}}) passed its deadline ({{4}}). Update status urgently.',
    bodyHi: 'तुरंत ध्यान दें {{1}}: कार्य {{2}} ({{3}}) की अंतिम तिथि ({{4}}) निकल चुकी है। कृपया स्थिति अपडेट करें।',
  },
  {
    id: 'WA-TPL-05',
    name: 'approval_request_v1',
    category: 'UTILITY',
    eventType: 'Approval pending',
    status: 'approved_demo',
    bodyEn: 'Hello {{1}}, task {{2}} ({{3}}) is submitted and awaiting your review. Target: {{4}}.',
    bodyHi: 'नमस्ते {{1}}, कार्य {{2}} ({{3}}) समीक्षा के लिए प्रस्तुत है। लक्ष्य तिथि: {{4}}।',
  },
  {
    id: 'WA-TPL-06',
    name: 'task_cancelled_v1',
    category: 'UTILITY',
    eventType: 'Task cancelled',
    status: 'approved_demo',
    bodyEn: 'Notice for {{1}}: task {{2}} ({{3}}) has been cancelled. Original due: {{4}}.',
    bodyHi: 'सूचना {{1}}: कार्य {{2}} ({{3}}) रद्द कर दिया गया है। पूर्व अंतिम तिथि: {{4}}।',
  },
  {
    id: 'WA-TPL-07',
    name: 'task_approved_v1',
    category: 'UTILITY',
    eventType: 'Task approved',
    status: 'approved_demo',
    bodyEn: 'Good work {{1}}: task {{2}} ({{3}}) has been verified and approved. Ref date: {{4}}.',
    bodyHi: 'अच्छा काम {{1}}: कार्य {{2}} ({{3}}) सत्यापित और स्वीकृत हो गया है। संदर्भ तिथि: {{4}}।',
  },
  {
    id: 'WA-TPL-08',
    name: 'task_closed_incomplete_v1',
    category: 'UTILITY',
    eventType: 'Task rejected',
    status: 'approved_demo',
    bodyEn: 'Notice for {{1}}: task {{2}} ({{3}}) was marked CLOSED BUT INCOMPLETE. Date: {{4}}.',
    bodyHi: 'सूचना {{1}}: कार्य {{2}} ({{3}}) को CLOSED BUT INCOMPLETE के रूप में बंद किया गया है। तिथि: {{4}}।',
  },
  {
    id: 'WA-TPL-09',
    name: 'company_announcement_v1',
    category: 'UTILITY',
    eventType: 'Company announcement',
    status: 'approved_demo',
    bodyEn: 'DUSAD Announcement for {{1}}: {{3}} (Ref: {{2}}, Date: {{4}}). Please check DUSAD TASKPAD.',
    bodyHi: 'DUSAD सूचना {{1}} के लिए: {{3}} (संदर्भ: {{2}}, तिथि: {{4}})। कृपया DUSAD TASKPAD देखें।',
  },
];

export function buildDefaultEventChannelMatrix(): EventChannelMatrix {
  const matrix = {} as EventChannelMatrix;
  for (const meta of NOTIFICATION_EVENT_TYPES) {
    const isUrgent =
      meta.type === 'Task overdue' ||
      meta.type === 'Due today' ||
      meta.type === 'Task returned' ||
      meta.type === 'Task rejected' ||
      meta.type === 'Task cancelled' ||
      meta.type === 'Approval pending';
    matrix[meta.type] = {
      in_app: true,
      gmail: true,
      whatsapp:
        isUrgent ||
        meta.type === 'Task assigned' ||
        meta.type === 'Task reassigned' ||
        meta.type === 'Company announcement',
    };
  }
  return matrix;
}

export function buildDefaultConsents(employees: EmployeeRecord[] = []): Record<string, WhatsAppConsentStatus> {
  const consents: Record<string, WhatsAppConsentStatus> = {};
  employees.forEach((emp, idx) => {
    // Seed realistic mixed consent states so demo reviewers can test opted-in, pending, and opted-out
    if (idx === 4) {
      consents[emp.id] = 'pending';
    } else if (idx === 7) {
      consents[emp.id] = 'opted_out';
    } else {
      consents[emp.id] = 'opted_in';
    }
  });
  return consents;
}

export function getDefaultEscalationRules(): EscalationRuleRecord[] {
  return [
    {
      id: 'ESC-01',
      name: 'Overdue Task — Manager Alert',
      eventType: 'Task overdue',
      triggerAfterHours: 24,
      targetRole: 'department_manager',
      channels: ['in_app', 'gmail', 'whatsapp'],
      active: true,
    },
    {
      id: 'ESC-02',
      name: 'Critical Overdue — Director Escalation',
      eventType: 'Task overdue',
      triggerAfterHours: 48,
      targetRole: 'director',
      channels: ['in_app', 'gmail'],
      active: true,
    },
    {
      id: 'ESC-03',
      name: 'Pending Approval Reminder',
      eventType: 'Approval pending',
      triggerAfterHours: 12,
      targetRole: 'reviewer',
      channels: ['in_app', 'whatsapp'],
      active: true,
    },
  ];
}

export function getDefaultDeliveryHistory(): NotificationDeliveryRecord[] {
  return [
    {
      id: 'DLV-DEMO-101',
      channel: 'in_app',
      eventType: 'Task overdue',
      taskId: 'TSK-106',
      recipientId: 'emp-005',
      recipientName: 'Suresh Yadav (Demo)',
      recipientTarget: 'In-App Inbox',
      subjectOrTemplate: 'Overdue Alert',
      status: 'delivered_local',
      attemptCount: 1,
      errorDetail: null,
      createdAt: '2026-12-22 18:00',
      lastAttemptAt: '2026-12-22 18:00',
    },
    {
      id: 'DLV-DEMO-102',
      channel: 'gmail',
      eventType: 'Task overdue',
      taskId: 'TSK-106',
      recipientId: 'emp-006',
      recipientName: 'Kavita Joshi (Demo)',
      recipientTarget: 'kavita.joshi@dusad-demo.example',
      subjectOrTemplate: '[DUSAD TASKPAD] TSK-106 Overdue (Demo / Not Sent)',
      status: 'failed',
      attemptCount: 1,
      errorDetail: 'SMTP_DEMO_TIMEOUT — Simulated Gmail gateway timeout. WhatsApp and In-App unaffected.',
      createdAt: '2026-12-22 18:00',
      lastAttemptAt: '2026-12-22 18:00',
    },
    {
      id: 'DLV-DEMO-103',
      channel: 'whatsapp',
      eventType: 'Task overdue',
      taskId: 'TSK-106',
      recipientId: 'emp-006',
      recipientName: 'Kavita Joshi (Demo)',
      recipientTarget: '+91-98000-00106',
      subjectOrTemplate: 'task_overdue_v1',
      status: 'demo_preview',
      attemptCount: 1,
      errorDetail: null,
      createdAt: '2026-12-22 18:00',
      lastAttemptAt: '2026-12-22 18:00',
    },
    {
      id: 'DLV-DEMO-104',
      channel: 'whatsapp',
      eventType: 'Task assigned',
      taskId: 'TSK-103',
      recipientId: 'emp-008',
      recipientName: 'Pooja Mehta (Demo)',
      recipientTarget: '+91-98000-00108',
      subjectOrTemplate: 'task_assigned_v1',
      status: 'blocked_consent',
      attemptCount: 1,
      errorDetail: 'CONSENT_REQUIRED — Recipient WhatsApp consent is Opted Out.',
      createdAt: '2026-12-22 14:20',
      lastAttemptAt: '2026-12-22 14:20',
    },
  ];
}

export function getDefaultNotificationChannelState(
  employees: EmployeeRecord[] = []
): NotificationChannelState {
  return {
    gmail: {
      enabled: true,
      senderDisplayName: 'DUSAD TASKPAD Alerts (Demo)',
      senderAddressPlaceholder: 'alerts@dusad-demo.example',
      replyToPlaceholder: 'workdesk@dusad-demo.example',
      includeManagerAlerts: true,
      includeSecureTaskLink: true,
      simulatedHealth: 'demo_ready',
      lastError: null,
    },
    whatsapp: {
      enabled: true,
      businessDisplayName: 'DUSAD AGROFOOD (Demo WABA)',
      phoneNumberIdPlaceholder: 'WABA-PHONE-DEMO-001',
      defaultLanguage: 'en',
      optInRequired: true,
      simulatedHealth: 'demo_ready',
      lastError: null,
    },
    inAppSimulatedHealth: 'demo_ready',
    eventChannels: buildDefaultEventChannelMatrix(),
    departmentChannels: {},
    employeeChannelPrefs: {},
    templates: DEFAULT_WHATSAPP_TEMPLATES.map((tpl) => ({ ...tpl })),
    consents: buildDefaultConsents(employees),
    deliveryHistory: getDefaultDeliveryHistory(),
    escalationRules: getDefaultEscalationRules(),
  };
}

export function sanitizeNotificationChannelState(
  raw: unknown,
  employees: EmployeeRecord[] = []
): NotificationChannelState {
  const defaults = getDefaultNotificationChannelState(employees);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;

  if (obj.gmail && typeof obj.gmail === 'object') {
    const g = obj.gmail as Record<string, unknown>;
    defaults.gmail = {
      enabled: typeof g.enabled === 'boolean' ? g.enabled : defaults.gmail.enabled,
      senderDisplayName:
        typeof g.senderDisplayName === 'string' && g.senderDisplayName.trim()
          ? g.senderDisplayName
          : defaults.gmail.senderDisplayName,
      senderAddressPlaceholder:
        typeof g.senderAddressPlaceholder === 'string' && g.senderAddressPlaceholder.trim()
          ? g.senderAddressPlaceholder
          : defaults.gmail.senderAddressPlaceholder,
      replyToPlaceholder:
        typeof g.replyToPlaceholder === 'string' && g.replyToPlaceholder.trim()
          ? g.replyToPlaceholder
          : defaults.gmail.replyToPlaceholder,
      includeManagerAlerts:
        typeof g.includeManagerAlerts === 'boolean'
          ? g.includeManagerAlerts
          : defaults.gmail.includeManagerAlerts,
      includeSecureTaskLink:
        typeof g.includeSecureTaskLink === 'boolean'
          ? g.includeSecureTaskLink
          : defaults.gmail.includeSecureTaskLink,
      simulatedHealth:
        g.simulatedHealth === 'simulated_failure' ? 'simulated_failure' : 'demo_ready',
      lastError: typeof g.lastError === 'string' ? g.lastError : null,
    };
  }

  if (obj.whatsapp && typeof obj.whatsapp === 'object') {
    const w = obj.whatsapp as Record<string, unknown>;
    defaults.whatsapp = {
      enabled: typeof w.enabled === 'boolean' ? w.enabled : defaults.whatsapp.enabled,
      businessDisplayName:
        typeof w.businessDisplayName === 'string' && w.businessDisplayName.trim()
          ? w.businessDisplayName
          : defaults.whatsapp.businessDisplayName,
      phoneNumberIdPlaceholder:
        typeof w.phoneNumberIdPlaceholder === 'string' && w.phoneNumberIdPlaceholder.trim()
          ? w.phoneNumberIdPlaceholder
          : defaults.whatsapp.phoneNumberIdPlaceholder,
      defaultLanguage: w.defaultLanguage === 'hi' ? 'hi' : 'en',
      optInRequired:
        typeof w.optInRequired === 'boolean' ? w.optInRequired : defaults.whatsapp.optInRequired,
      simulatedHealth:
        w.simulatedHealth === 'simulated_failure' ? 'simulated_failure' : 'demo_ready',
      lastError: typeof w.lastError === 'string' ? w.lastError : null,
    };
  }

  if (obj.eventChannels && typeof obj.eventChannels === 'object') {
    const rawMatrix = obj.eventChannels as Record<string, unknown>;
    for (const meta of NOTIFICATION_EVENT_TYPES) {
      const entry = rawMatrix[meta.type];
      if (entry && typeof entry === 'object') {
        const ch = entry as Record<string, unknown>;
        defaults.eventChannels[meta.type] = {
          in_app: typeof ch.in_app === 'boolean' ? ch.in_app : defaults.eventChannels[meta.type].in_app,
          gmail: typeof ch.gmail === 'boolean' ? ch.gmail : defaults.eventChannels[meta.type].gmail,
          whatsapp:
            typeof ch.whatsapp === 'boolean'
              ? ch.whatsapp
              : defaults.eventChannels[meta.type].whatsapp,
        };
      }
    }
  }

  if (obj.departmentChannels && typeof obj.departmentChannels === 'object' && !Array.isArray(obj.departmentChannels)) {
    const nextDept: Record<string, ChannelBooleanMap> = {};
    for (const [deptId, val] of Object.entries(obj.departmentChannels as Record<string, unknown>)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const ch = val as Record<string, unknown>;
        nextDept[deptId] = {
          in_app: typeof ch.in_app === 'boolean' ? ch.in_app : true,
          gmail: typeof ch.gmail === 'boolean' ? ch.gmail : true,
          whatsapp: typeof ch.whatsapp === 'boolean' ? ch.whatsapp : true,
        };
      }
    }
    defaults.departmentChannels = nextDept;
  }

  if (obj.employeeChannelPrefs && typeof obj.employeeChannelPrefs === 'object' && !Array.isArray(obj.employeeChannelPrefs)) {
    const nextEmp: Record<string, ChannelBooleanMap> = {};
    for (const [empId, val] of Object.entries(obj.employeeChannelPrefs as Record<string, unknown>)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const ch = val as Record<string, unknown>;
        nextEmp[empId] = {
          in_app: typeof ch.in_app === 'boolean' ? ch.in_app : true,
          gmail: typeof ch.gmail === 'boolean' ? ch.gmail : true,
          whatsapp: typeof ch.whatsapp === 'boolean' ? ch.whatsapp : true,
        };
      }
    }
    defaults.employeeChannelPrefs = nextEmp;
  }

  if (Array.isArray(obj.templates) && obj.templates.length > 0) {
    const existingIds = new Set<string>();
    const loaded = obj.templates
      .filter((t): t is WhatsAppTemplateRecord => Boolean(t && typeof t === 'object' && 'id' in t))
      .map((t) => {
        existingIds.add(t.id);
        return {
          ...t,
          status: (t.status === 'paused' ? 'paused' : 'approved_demo') as 'approved_demo' | 'paused',
        };
      });
    // Backfill newly introduced Phase 13A default templates without overwriting saved edits
    for (const def of DEFAULT_WHATSAPP_TEMPLATES) {
      if (!existingIds.has(def.id)) {
        loaded.push({ ...def });
      }
    }
    defaults.templates = loaded;
  }

  if (obj.consents && typeof obj.consents === 'object' && !Array.isArray(obj.consents)) {
    const nextConsents: Record<string, WhatsAppConsentStatus> = { ...defaults.consents };
    for (const [key, val] of Object.entries(obj.consents as Record<string, unknown>)) {
      if (val === 'opted_in' || val === 'pending' || val === 'opted_out') {
        nextConsents[key] = val;
      }
    }
    defaults.consents = nextConsents;
  }

  if (Array.isArray(obj.deliveryHistory)) {
    defaults.deliveryHistory = obj.deliveryHistory.filter(
      (d): d is NotificationDeliveryRecord => Boolean(d && typeof d === 'object' && 'id' in d)
    );
  }

  if (Array.isArray(obj.escalationRules)) {
    defaults.escalationRules = obj.escalationRules.filter(
      (r): r is EscalationRuleRecord => Boolean(r && typeof r === 'object' && 'id' in r)
    );
  }

  return defaults;
}

export function loadNotificationChannelState(
  employees: EmployeeRecord[] = []
): NotificationChannelState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultNotificationChannelState(employees);
  }
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_CHANNELS_STORAGE_KEY);
    if (!raw) {
      return getDefaultNotificationChannelState(employees);
    }
    return sanitizeNotificationChannelState(JSON.parse(raw), employees);
  } catch {
    return getDefaultNotificationChannelState(employees);
  }
}

export function saveNotificationChannelState(state: NotificationChannelState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(NOTIFICATION_CHANNELS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore demo storage quota issues
  }
}

export function isValidMobileFormat(phone: string): boolean {
  const digits = phone.replace(/[^0-9]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function renderWhatsAppTemplateBody(
  template: WhatsAppTemplateRecord,
  language: LanguageCode,
  vars: { recipientName: string; taskId: string; taskTitle: string; dueDate: string }
): string {
  const raw = language === 'hi' ? template.bodyHi : template.bodyEn;
  const cleanName = vars.recipientName.replace(/\s*\(Demo\)\s*/i, '');
  return raw
    .replace(/\{\{1\}\}/g, cleanName)
    .replace(/\{\{2\}\}/g, vars.taskId)
    .replace(/\{\{3\}\}/g, vars.taskTitle)
    .replace(/\{\{4\}\}/g, vars.dueDate);
}

export function buildGmailPreviewPayload(
  dataset: DemoDataset,
  config: GmailChannelConfig,
  params: {
    task: TaskRecord;
    recipient: EmployeeRecord;
    eventType: NotificationEventType;
  }
): GmailPreviewPayload {
  const { task, recipient, eventType } = params;
  const dept = dataset.departments.find((d) => d.id === task.departmentId);
  const deptName = dept?.name ?? task.departmentId;
  const manager = dept ? dataset.employees.find((e) => e.id === dept.managerId) : undefined;
  const ccList: string[] = [];

  if (config.includeManagerAlerts && manager && manager.id !== recipient.id) {
    ccList.push(manager.email);
  }

  return {
    from: `${config.senderDisplayName} <${config.senderAddressPlaceholder}>`,
    replyTo: config.replyToPlaceholder,
    to: `${recipient.name} <${recipient.email}>`,
    cc: ccList,
    subject: `[DUSAD TASKPAD] ${eventType}: ${task.id} — ${task.title} (Demo / Not Sent)`,
    taskId: task.id,
    taskTitle: task.title,
    departmentName: deptName,
    priority: task.priority,
    assignedDate: task.startDate,
    deadline: `${task.dueDate} ${task.dueTime}`,
    secureLinkPlaceholder: config.includeSecureTaskLink
      ? `https://app.dusad-demo.example/tasks/${encodeURIComponent(task.id)}?token=demo-not-sent`
      : 'Disabled in Gmail settings',
    managerAlertNote:
      config.includeManagerAlerts && manager
        ? `Manager Alert CC rule active for ${manager.name} (${deptName}).`
        : null,
    eventType,
  };
}

export interface DispatchParams {
  eventType: NotificationEventType;
  recipient: EmployeeRecord;
  task?: TaskRecord;
  subjectOrTemplate?: string;
  channels: NotificationChannel[];
  timestamp: string;
  dedupeKey?: string;
  allowDuplicate?: boolean;
}

export interface DispatchResult {
  nextState: NotificationChannelState;
  entries: NotificationDeliveryRecord[];
  succeededChannels: NotificationChannel[];
  failedChannels: NotificationChannel[];
  blockedChannels: NotificationChannel[];
  skippedDuplicates: NotificationChannel[];
}

export function buildDeliveryDedupeKey(params: {
  channel: NotificationChannel;
  eventType: NotificationEventType;
  recipientId: string;
  taskId?: string;
  timestamp: string;
  customKey?: string;
}): string {
  const day = params.timestamp.slice(0, 10) || 'today';
  const scope = params.customKey?.trim() || params.taskId || 'general';
  return `${params.channel}|${params.eventType}|${scope}|${params.recipientId}|${day}`;
}

/**
 * Simulates notification delivery across channels with STRICT FAILURE ISOLATION:
 * A simulated failure or consent block on Gmail NEVER prevents WhatsApp or In-App
 * from completing, and a WhatsApp failure NEVER blocks Gmail or In-App.
 */
export function dispatchNotificationAcrossChannels(
  state: NotificationChannelState,
  params: DispatchParams
): DispatchResult {
  const stamp = Date.now();
  const entries: NotificationDeliveryRecord[] = [];
  const succeededChannels: NotificationChannel[] = [];
  const failedChannels: NotificationChannel[] = [];
  const blockedChannels: NotificationChannel[] = [];
  const skippedDuplicates: NotificationChannel[] = [];
  let nextGmailError = state.gmail.lastError;
  let nextWaError = state.whatsapp.lastError;

  const uniqueChannels = Array.from(new Set(params.channels));
  const deptId = params.task?.departmentId ?? params.recipient.departmentId;
  const deptRule = deptId ? state.departmentChannels[deptId] : undefined;
  const empPref = state.employeeChannelPrefs[params.recipient.id];

  uniqueChannels.forEach((channel, idx) => {
    const id = `DLV-${stamp}-${idx + 1}`;
    const eventEnabled = state.eventChannels[params.eventType]?.[channel] ?? true;
    const deptEnabled = deptRule?.[channel] ?? true;
    const empEnabled = empPref?.[channel] ?? true;
    const dedupeKey = buildDeliveryDedupeKey({
      channel,
      eventType: params.eventType,
      recipientId: params.recipient.id,
      taskId: params.task?.id,
      timestamp: params.timestamp,
      customKey: params.dedupeKey,
    });

    // Duplicate prevention: skip if an identical delivery already succeeded/logged today
    if (!params.allowDuplicate) {
      const existingDup = state.deliveryHistory.some(
        (d) =>
          d.dedupeKey === dedupeKey &&
          (d.status === 'delivered_local' || d.status === 'demo_preview')
      );
      if (existingDup) {
        skippedDuplicates.push(channel);
        entries.push({
          id,
          channel,
          eventType: params.eventType,
          taskId: params.task?.id,
          recipientId: params.recipient.id,
          recipientName: params.recipient.name,
          recipientTarget:
            channel === 'in_app'
              ? 'In-App Inbox'
              : channel === 'gmail'
                ? params.recipient.email
                : params.recipient.phone || 'Missing mobile',
          subjectOrTemplate: params.subjectOrTemplate ?? params.eventType,
          status: 'skipped_duplicate',
          attemptCount: 1,
          errorDetail: 'Duplicate prevented — matching notification already logged for today.',
          dedupeKey,
          createdAt: params.timestamp,
          lastAttemptAt: params.timestamp,
        });
        return;
      }
    }

    const disabledReason = !eventEnabled
      ? `${channel.replace('_', '-')} disabled for this event in Channel Preferences.`
      : !deptEnabled
        ? `${channel.replace('_', '-')} disabled for department "${deptId}".`
        : !empEnabled
          ? `${channel.replace('_', '-')} opted out in employee notification preferences.`
          : null;

    if (channel === 'in_app') {
      const allowed = eventEnabled && deptEnabled && empEnabled;
      const entry: NotificationDeliveryRecord = {
        id,
        channel: 'in_app',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: 'In-App Inbox',
        subjectOrTemplate: params.subjectOrTemplate ?? params.eventType,
        status: allowed ? 'delivered_local' : 'skipped_disabled',
        attemptCount: 1,
        errorDetail: allowed ? null : disabledReason,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      };
      entries.push(entry);
      if (entry.status === 'delivered_local') {
        succeededChannels.push('in_app');
      }
      return;
    }

    if (channel === 'gmail') {
      if (!state.gmail.enabled || disabledReason) {
        entries.push({
          id,
          channel: 'gmail',
          eventType: params.eventType,
          taskId: params.task?.id,
          recipientId: params.recipient.id,
          recipientName: params.recipient.name,
          recipientTarget: params.recipient.email,
          subjectOrTemplate:
            params.subjectOrTemplate ??
            `[DUSAD TASKPAD] ${params.eventType}${params.task ? `: ${params.task.id}` : ''} (Demo / Not Sent)`,
          status: 'skipped_disabled',
          attemptCount: 1,
          errorDetail: !state.gmail.enabled
            ? 'Gmail channel is paused awaiting account switch.'
            : disabledReason,
          dedupeKey,
          createdAt: params.timestamp,
          lastAttemptAt: params.timestamp,
        });
        return;
      }
      if (state.gmail.simulatedHealth === 'simulated_failure') {
        const err =
          'SMTP_DEMO_TIMEOUT — Simulated Gmail outage (Demo / Not Sent). Other channels continued unaffected.';
        nextGmailError = err;
        failedChannels.push('gmail');
        entries.push({
          id,
          channel: 'gmail',
          eventType: params.eventType,
          taskId: params.task?.id,
          recipientId: params.recipient.id,
          recipientName: params.recipient.name,
          recipientTarget: params.recipient.email,
          subjectOrTemplate:
            params.subjectOrTemplate ??
            `[DUSAD TASKPAD] ${params.eventType}${params.task ? `: ${params.task.id}` : ''} (Demo / Not Sent)`,
          status: 'failed',
          attemptCount: 1,
          errorDetail: err,
          dedupeKey,
          createdAt: params.timestamp,
          lastAttemptAt: params.timestamp,
        });
        return;
      }
      nextGmailError = null;
      succeededChannels.push('gmail');
      entries.push({
        id,
        channel: 'gmail',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: params.recipient.email,
        subjectOrTemplate:
          params.subjectOrTemplate ??
          `[DUSAD TASKPAD] ${params.eventType}${params.task ? `: ${params.task.id}` : ''} (Demo / Not Sent)`,
        status: 'demo_preview',
        attemptCount: 1,
        errorDetail: null,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      });
      return;
    }

    // WhatsApp Business channel (strictly isolated)
    const templateLabel =
      params.subjectOrTemplate ??
      state.templates.find((tpl) => tpl.eventType === params.eventType)?.name ??
      'task_assigned_v1';

    if (!state.whatsapp.enabled || disabledReason) {
      entries.push({
        id,
        channel: 'whatsapp',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: params.recipient.phone || 'Missing mobile',
        subjectOrTemplate: templateLabel,
        status: 'skipped_disabled',
        attemptCount: 1,
        errorDetail: !state.whatsapp.enabled
          ? 'WhatsApp channel is paused in settings.'
          : disabledReason,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      });
      return;
    }

    if (!isValidMobileFormat(params.recipient.phone)) {
      const err = 'INVALID_PHONE — Missing or invalid mobile number format.';
      blockedChannels.push('whatsapp');
      entries.push({
        id,
        channel: 'whatsapp',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: params.recipient.phone || 'Missing mobile',
        subjectOrTemplate: templateLabel,
        status: 'blocked_consent',
        attemptCount: 1,
        errorDetail: err,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      });
      return;
    }

    const consent = state.consents[params.recipient.id] ?? 'pending';
    if (state.whatsapp.optInRequired && consent !== 'opted_in') {
      const err = `CONSENT_REQUIRED — Recipient WhatsApp consent status is "${consent.replace('_', ' ')}".`;
      blockedChannels.push('whatsapp');
      entries.push({
        id,
        channel: 'whatsapp',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: params.recipient.phone,
        subjectOrTemplate: templateLabel,
        status: 'blocked_consent',
        attemptCount: 1,
        errorDetail: err,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      });
      return;
    }

    if (state.whatsapp.simulatedHealth === 'simulated_failure') {
      const err =
        'WABA_DEMO_RATE_LIMIT — Simulated WhatsApp outage (Demo / Not Sent). Gmail and In-App continued unaffected.';
      nextWaError = err;
      failedChannels.push('whatsapp');
      entries.push({
        id,
        channel: 'whatsapp',
        eventType: params.eventType,
        taskId: params.task?.id,
        recipientId: params.recipient.id,
        recipientName: params.recipient.name,
        recipientTarget: params.recipient.phone,
        subjectOrTemplate: templateLabel,
        status: 'failed',
        attemptCount: 1,
        errorDetail: err,
        dedupeKey,
        createdAt: params.timestamp,
        lastAttemptAt: params.timestamp,
      });
      return;
    }

    nextWaError = null;
    succeededChannels.push('whatsapp');
    entries.push({
      id,
      channel: 'whatsapp',
      eventType: params.eventType,
      taskId: params.task?.id,
      recipientId: params.recipient.id,
      recipientName: params.recipient.name,
      recipientTarget: params.recipient.phone,
      subjectOrTemplate: templateLabel,
      status: 'demo_preview',
      attemptCount: 1,
      errorDetail: null,
      dedupeKey,
      createdAt: params.timestamp,
      lastAttemptAt: params.timestamp,
    });
  });

  const nextState: NotificationChannelState = {
    ...state,
    gmail: { ...state.gmail, lastError: nextGmailError },
    whatsapp: { ...state.whatsapp, lastError: nextWaError },
    deliveryHistory: [...entries, ...state.deliveryHistory].slice(0, 120),
  };

  return {
    nextState,
    entries,
    succeededChannels,
    failedChannels,
    blockedChannels,
    skippedDuplicates,
  };
}

export function retryDeliveryRecord(
  state: NotificationChannelState,
  deliveryId: string,
  timestamp: string
): { nextState: NotificationChannelState; updated: NotificationDeliveryRecord | null } {
  const target = state.deliveryHistory.find((d) => d.id === deliveryId);
  if (!target) {
    return { nextState: state, updated: null };
  }

  let status: DeliveryStatus = target.status;
  let errorDetail: string | null = null;

  if (target.channel === 'gmail') {
    if (state.gmail.simulatedHealth === 'simulated_failure') {
      status = 'failed';
      errorDetail = 'Retry failed — Gmail simulated outage is still active.';
    } else {
      status = 'demo_preview';
      errorDetail = null;
    }
  } else if (target.channel === 'whatsapp') {
    const consent = state.consents[target.recipientId] ?? 'pending';
    if (state.whatsapp.optInRequired && consent !== 'opted_in') {
      status = 'blocked_consent';
      errorDetail = `Retry blocked — Recipient WhatsApp consent is "${consent.replace('_', ' ')}".`;
    } else if (state.whatsapp.simulatedHealth === 'simulated_failure') {
      status = 'failed';
      errorDetail = 'Retry failed — WhatsApp simulated outage is still active.';
    } else {
      status = 'demo_preview';
      errorDetail = null;
    }
  } else {
    status = 'delivered_local';
    errorDetail = null;
  }

  const updated: NotificationDeliveryRecord = {
    ...target,
    status,
    attemptCount: target.attemptCount + 1,
    errorDetail,
    lastAttemptAt: timestamp,
  };

  const nextState: NotificationChannelState = {
    ...state,
    gmail:
      target.channel === 'gmail'
        ? { ...state.gmail, lastError: errorDetail }
        : state.gmail,
    whatsapp:
      target.channel === 'whatsapp'
        ? { ...state.whatsapp, lastError: errorDetail }
        : state.whatsapp,
    deliveryHistory: state.deliveryHistory.map((d) => (d.id === deliveryId ? updated : d)),
  };

  return { nextState, updated };
}

export function retryAllFailedDeliveries(
  state: NotificationChannelState,
  timestamp: string,
  channelFilter?: NotificationChannel
): { nextState: NotificationChannelState; retriedCount: number } {
  const candidates = state.deliveryHistory.filter(
    (d) =>
      (d.status === 'failed' || d.status === 'blocked_consent') &&
      (!channelFilter || d.channel === channelFilter)
  );
  if (candidates.length === 0) {
    return { nextState: state, retriedCount: 0 };
  }
  let current = state;
  for (const item of candidates) {
    current = retryDeliveryRecord(current, item.id, timestamp).nextState;
  }
  return { nextState: current, retriedCount: candidates.length };
}

export function canManageEscalations(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin' || role === 'department_manager';
}

export function canManageNotificationRetries(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin' || role === 'department_manager';
}

export function canToggleNotificationChannels(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export interface ChannelDeliveryBreakdown {
  pending: number;
  sentOrPreview: number;
  deliveredConfirmed: number;
  readConfirmed: number;
  failed: number;
  blockedConsent: number;
  skippedDuplicate: number;
  skippedDisabled: number;
}

/**
 * Summarizes Gmail and WhatsApp delivery outcomes honestly:
 *  - `deliveredConfirmed` only counts provider-confirmed `delivered_confirmed` / `read_confirmed`.
 *  - `sent_accepted` and `demo_preview` are NEVER counted as delivered or read.
 */
export function summarizeChannelDeliveryMetrics(
  history: NotificationDeliveryRecord[]
): Record<'gmail' | 'whatsapp', ChannelDeliveryBreakdown> {
  const empty = (): ChannelDeliveryBreakdown => ({
    pending: 0,
    sentOrPreview: 0,
    deliveredConfirmed: 0,
    readConfirmed: 0,
    failed: 0,
    blockedConsent: 0,
    skippedDuplicate: 0,
    skippedDisabled: 0,
  });

  const result: Record<'gmail' | 'whatsapp', ChannelDeliveryBreakdown> = {
    gmail: empty(),
    whatsapp: empty(),
  };

  for (const item of history) {
    if (item.channel !== 'gmail' && item.channel !== 'whatsapp') continue;
    const bucket = result[item.channel];
    switch (item.status) {
      case 'pending':
        bucket.pending += 1;
        break;
      case 'sent_accepted':
      case 'demo_preview':
        bucket.sentOrPreview += 1;
        break;
      case 'delivered_confirmed':
        bucket.deliveredConfirmed += 1;
        break;
      case 'read_confirmed':
        bucket.deliveredConfirmed += 1;
        bucket.readConfirmed += 1;
        break;
      case 'failed':
        bucket.failed += 1;
        break;
      case 'blocked_consent':
        bucket.blockedConsent += 1;
        break;
      case 'skipped_duplicate':
        bucket.skippedDuplicate += 1;
        break;
      case 'skipped_disabled':
        bucket.skippedDisabled += 1;
        break;
      default:
        break;
    }
  }

  return result;
}

export function canEditNotificationTemplates(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function canManageDepartmentChannels(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin' || role === 'department_manager';
}

export function canSendCompanyAnnouncement(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin' || role === 'department_manager';
}

export function updateTemplateBody(
  state: NotificationChannelState,
  templateId: string,
  patch: { bodyEn: string; bodyHi: string }
): { ok: boolean; error?: string; nextState: NotificationChannelState } {
  const en = patch.bodyEn.trim();
  const hi = patch.bodyHi.trim();
  if (!en || !hi) {
    return { ok: false, error: 'Both English and Hindi template texts are required.', nextState: state };
  }
  if (en.length > 1024 || hi.length > 1024) {
    return { ok: false, error: 'Template text cannot exceed 1024 characters.', nextState: state };
  }
  const found = state.templates.some((tpl) => tpl.id === templateId);
  if (!found) {
    return { ok: false, error: 'Template not found.', nextState: state };
  }
  return {
    ok: true,
    nextState: {
      ...state,
      templates: state.templates.map((tpl) =>
        tpl.id === templateId ? { ...tpl, bodyEn: en, bodyHi: hi } : tpl
      ),
    },
  };
}
