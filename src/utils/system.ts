/**
 * DUSAD TASKPAD — Phase F15 System Status, Manual Backup & Help Helpers
 * All operations run strictly inside the browser (LocalStorage + IndexedDB).
 * No automated server backups, cloud sync, or backend databases exist.
 */

import type { DemoDataset } from '../types/domain';
import {
  PERMISSION_MATRIX_KEY,
  PERMISSION_POLICY_KEY,
  SYSTEM_SETTINGS_KEY,
  sanitizePermissionMatrix,
  sanitizeSystemSettings,
  type PermissionMatrix,
  type SystemSettings,
} from './admin';
import { SESSION_STORAGE_KEY } from './auth';
import { CALENDAR_CONFIG_STORAGE_KEY } from './calendarConfig';
import {
  NOTIFICATION_PREFS_STORAGE_KEY,
  sanitizeNotificationPrefs,
  type NotificationPrefs,
} from './communication';
import { getLinkedDocumentsList, resolveAttachmentStorageKind } from './documents';
import { LANGUAGE_STORAGE_KEY } from './i18n';
import { NOTIFICATION_CHANNELS_STORAGE_KEY } from './notificationChannels';
import { OPERATIONS_STORAGE_KEY } from './operations';
import { getTaskTemplatesList } from './planning';
import {
  ESCALATION_RULES_STORAGE_KEY,
  SAVED_VIEWS_STORAGE_KEY,
  TASK_DRAFTS_STORAGE_KEY,
} from './productivity';
import {
  ERROR_LOG_STORAGE_KEY,
  FAILED_LOGINS_STORAGE_KEY,
  USER_PREFS_STORAGE_KEY,
} from './reliability';
import { getTaskAttachments } from './taskWorkspace';
import { DATASET_STORAGE_KEY, normalizeDataset } from './tasks';

export type SystemRouteId = 'system-data' | 'system-backup' | 'system-help';

export const SYSTEM_ROUTE_IDS = new Set<SystemRouteId>([
  'system-data',
  'system-backup',
  'system-help',
]);

export const LAST_BACKUP_STORAGE_KEY = 'dusad_taskpad_last_backup_v1';
export const ESTIMATED_LOCALSTORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // Conservative 5 MB estimate
export const BACKUP_FORMAT_ID = 'dusad-taskpad-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export interface StorageKeyStatus {
  key: string;
  label: string;
  description: string;
  present: boolean;
  bytes: number;
}

export interface LocalStorageSnapshot {
  supported: boolean;
  keys: StorageKeyStatus[];
  knownBytes: number;
  estimatedQuotaBytes: number;
  usagePercent: number;
}

export interface DatasetRecordSummary {
  tasks: number;
  employees: number;
  departments: number;
  recurringTemplates: number;
  taskTemplates: number;
  comments: number;
  attachmentsTotal: number;
  attachmentsLocal: number;
  attachmentsIndexedDb: number;
  attachmentsMetadata: number;
  linkedDocuments: number;
  activities: number;
  notifications: number;
}

export interface LastBackupMeta {
  lastExportAt: string | null;
  lastExportBy: string | null;
  lastExportFilename: string | null;
  lastRestoreAt: string | null;
  lastRestoreBy: string | null;
}

export interface SystemBackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  exportedBy: string;
  dataset: DemoDataset;
  permissionMatrix: PermissionMatrix;
  systemSettings: SystemSettings;
  notificationPrefs: NotificationPrefs;
}

export interface HelpGuideSection {
  id: string;
  category: 'Getting Started' | 'Tasks & Planning' | 'Workflows & Reviews' | 'Data & Security';
  title: string;
  summary: string;
  points: string[];
}

export interface HelpFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const KNOWN_STORAGE_KEYS: { key: string; label: string; description: string }[] = [
  {
    key: DATASET_STORAGE_KEY,
    label: 'Workspace Dataset',
    description:
      'Tasks, employees, departments, recurring templates, comments, linked docs, notifications, and audit history.',
  },
  {
    key: PERMISSION_MATRIX_KEY,
    label: 'Permission Matrix',
    description: 'Simulated 12×6 UI capability flags across the 6 demonstration roles.',
  },
  {
    key: PERMISSION_POLICY_KEY,
    label: 'Permission Policy Settings',
    description: 'Extended simulated access-control policy toggles configured under Administration.',
  },
  {
    key: SYSTEM_SETTINGS_KEY,
    label: 'System Settings',
    description: 'Company labels, task default category/priority/time, reminder days, and workflow toggles.',
  },
  {
    key: NOTIFICATION_PREFS_STORAGE_KEY,
    label: 'Notification Preferences',
    description: 'Per-event browser alert toggles configured in the Notifications Centre.',
  },
  {
    key: NOTIFICATION_CHANNELS_STORAGE_KEY,
    label: 'Notification Channels',
    description: 'Simulated email, SMS, and WhatsApp channel previews and test-log history.',
  },
  {
    key: ESCALATION_RULES_STORAGE_KEY,
    label: 'Escalation Rules',
    description: 'Local escalation rule thresholds used in Operations & SLA previews.',
  },
  {
    key: OPERATIONS_STORAGE_KEY,
    label: 'Operations Hub State',
    description: 'Local SLA config, announcements, policies, objectives, and workflow rule toggles.',
  },
  {
    key: CALENDAR_CONFIG_STORAGE_KEY,
    label: 'Calendar Configuration',
    description: 'Working days, holiday dates, and shift/cutoff display preferences.',
  },
  {
    key: TASK_DRAFTS_STORAGE_KEY,
    label: 'Saved Task Drafts',
    description: 'Unfinished task form drafts saved locally in your browser.',
  },
  {
    key: SAVED_VIEWS_STORAGE_KEY,
    label: 'Saved Filter Views',
    description: 'Custom filter presets saved from task workspace and report screens.',
  },
  {
    key: USER_PREFS_STORAGE_KEY,
    label: 'Personal Preferences',
    description: 'Density, accessibility, pinned tasks, and recently viewed task IDs.',
  },
  {
    key: LANGUAGE_STORAGE_KEY,
    label: 'Language Preference',
    description: 'Selected display language (English or Hindi) persisted across reloads.',
  },
  {
    key: SESSION_STORAGE_KEY,
    label: 'Demo Login Session',
    description: 'Remembered active role profile for this browser session (when Remember Me is enabled).',
  },
  {
    key: LAST_BACKUP_STORAGE_KEY,
    label: 'Manual Backup Record',
    description: 'Timestamps of the most recent local JSON export and restore actions on this device.',
  },
  {
    key: FAILED_LOGINS_STORAGE_KEY,
    label: 'Failed Sign-In Log',
    description: 'Recent invalid demonstration login attempts monitored in Reliability Center.',
  },
  {
    key: ERROR_LOG_STORAGE_KEY,
    label: 'Local Error Log',
    description: 'Recent caught browser errors recorded locally for troubleshooting.',
  },
];

export function estimateByteSize(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 2;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function measureLocalStorageKeys(
  storage?: Pick<Storage, 'getItem'> | null
): LocalStorageSnapshot {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!target) {
    return {
      supported: false,
      keys: KNOWN_STORAGE_KEYS.map((item) => ({ ...item, present: false, bytes: 0 })),
      knownBytes: 0,
      estimatedQuotaBytes: ESTIMATED_LOCALSTORAGE_QUOTA_BYTES,
      usagePercent: 0,
    };
  }

  let knownBytes = 0;
  const keys: StorageKeyStatus[] = KNOWN_STORAGE_KEYS.map((item) => {
    try {
      const raw = target.getItem(item.key);
      if (raw === null) {
        return { ...item, present: false, bytes: 0 };
      }
      const bytes = estimateByteSize(raw);
      knownBytes += bytes;
      return { ...item, present: true, bytes };
    } catch {
      return { ...item, present: false, bytes: 0 };
    }
  });

  const usagePercent = Math.min(
    100,
    Number(((knownBytes / ESTIMATED_LOCALSTORAGE_QUOTA_BYTES) * 100).toFixed(1))
  );

  return {
    supported: true,
    keys,
    knownBytes,
    estimatedQuotaBytes: ESTIMATED_LOCALSTORAGE_QUOTA_BYTES,
    usagePercent,
  };
}

export function summarizeDatasetCounts(dataset: DemoDataset): DatasetRecordSummary {
  let attachmentsTotal = 0;
  let attachmentsLocal = 0;
  let attachmentsIndexedDb = 0;
  let attachmentsMetadata = 0;

  for (const task of dataset.tasks) {
    const list = getTaskAttachments(task);
    attachmentsTotal += list.length;
    for (const att of list) {
      const kind = resolveAttachmentStorageKind(att);
      if (kind === 'indexeddb') {
        attachmentsIndexedDb += 1;
      } else if (kind === 'metadata') {
        attachmentsMetadata += 1;
      } else {
        attachmentsLocal += 1;
      }
    }
  }

  return {
    tasks: dataset.tasks.length,
    employees: dataset.employees.length,
    departments: dataset.departments.length,
    recurringTemplates: dataset.recurringTemplates.length,
    taskTemplates: getTaskTemplatesList(dataset).length,
    comments: dataset.comments.length,
    attachmentsTotal,
    attachmentsLocal,
    attachmentsIndexedDb,
    attachmentsMetadata,
    linkedDocuments: getLinkedDocumentsList(dataset).length,
    activities: dataset.activities.length,
    notifications: dataset.notifications.length,
  };
}

export function getDefaultLastBackupMeta(): LastBackupMeta {
  return {
    lastExportAt: null,
    lastExportBy: null,
    lastExportFilename: null,
    lastRestoreAt: null,
    lastRestoreBy: null,
  };
}

export function loadLastBackupMeta(): LastBackupMeta {
  const defaults = getDefaultLastBackupMeta();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    return {
      lastExportAt: typeof parsed.lastExportAt === 'string' ? parsed.lastExportAt : null,
      lastExportBy: typeof parsed.lastExportBy === 'string' ? parsed.lastExportBy : null,
      lastExportFilename:
        typeof parsed.lastExportFilename === 'string' ? parsed.lastExportFilename : null,
      lastRestoreAt: typeof parsed.lastRestoreAt === 'string' ? parsed.lastRestoreAt : null,
      lastRestoreBy: typeof parsed.lastRestoreBy === 'string' ? parsed.lastRestoreBy : null,
    };
  } catch {
    return defaults;
  }
}

export function saveLastBackupMeta(meta: LastBackupMeta): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(LAST_BACKUP_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota errors in demo mode
  }
}

export function buildSystemBackupPayload(input: {
  dataset: DemoDataset;
  permissionMatrix: PermissionMatrix;
  systemSettings: SystemSettings;
  notificationPrefs: NotificationPrefs;
  exportedAt: string;
  exportedBy: string;
}): SystemBackupPayload {
  return {
    format: BACKUP_FORMAT_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: input.exportedAt,
    exportedBy: input.exportedBy,
    dataset: input.dataset,
    permissionMatrix: input.permissionMatrix,
    systemSettings: input.systemSettings,
    notificationPrefs: input.notificationPrefs,
  };
}

export function serializeSystemBackup(payload: SystemBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function downloadJsonFile(filename: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseAndValidateBackupJson(
  raw: string
): { ok: true; payload: SystemBackupPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  const candidate = parsed as Partial<SystemBackupPayload>;
  if (candidate.format !== BACKUP_FORMAT_ID) {
    return {
      ok: false,
      error: 'Unrecognised file format. Please choose a DUSAD TASKPAD JSON backup.',
    };
  }
  if (candidate.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(candidate.schemaVersion ?? 'unknown')}).`,
    };
  }

  const normalisedDataset = normalizeDataset(candidate.dataset);
  if (!normalisedDataset) {
    return {
      ok: false,
      error: 'Backup dataset is missing required tasks, employees, or departments arrays.',
    };
  }

  return {
    ok: true,
    payload: {
      format: BACKUP_FORMAT_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt:
        typeof candidate.exportedAt === 'string' && candidate.exportedAt.trim()
          ? candidate.exportedAt
          : 'Unknown timestamp',
      exportedBy:
        typeof candidate.exportedBy === 'string' && candidate.exportedBy.trim()
          ? candidate.exportedBy
          : 'Unknown user',
      dataset: {
        ...normalisedDataset,
        taskTemplates: getTaskTemplatesList(normalisedDataset),
        linkedDocuments: normalisedDataset.linkedDocuments ?? [],
      },
      permissionMatrix: sanitizePermissionMatrix(candidate.permissionMatrix),
      systemSettings: sanitizeSystemSettings(candidate.systemSettings),
      notificationPrefs: sanitizeNotificationPrefs(candidate.notificationPrefs),
    },
  };
}

export function getHelpGuideSections(): HelpGuideSection[] {
  return [
    {
      id: 'getting-started',
      category: 'Getting Started',
      title: 'Role Switching & Demonstration Accounts',
      summary:
        'Explore company-wide, departmental, team, reviewer, and employee workspaces inside this single browser.',
      points: [
        'All 6 built-in demo accounts share the placeholder password demo123 strictly for frontend testing.',
        'Use the top-right user menu or Administration → Users to switch roles and preview scoped menus and filters.',
        'Changes persist only in this browser and never sync across devices or users.',
      ],
    },
    {
      id: 'category-vs-recurrence',
      category: 'Tasks & Planning',
      title: 'Task Category vs Recurrence Frequency',
      summary:
        'These two fields serve distinct purposes and are always configured separately.',
      points: [
        'Task Category (Daily, Weekly, Monthly, Other) classifies the operational bucket and dashboard grouping.',
        'Recurrence Frequency (None, Daily, Weekly, Monthly, Yearly) controls automated schedule generation inside Recurring Tasks.',
        'For example, a Monthly task can be one-time (Recurrence: None), while a Weekly review checklist can repeat Monthly.',
      ],
    },
    {
      id: 'approvals-workflow',
      category: 'Workflows & Reviews',
      title: 'Approvals, Returns & Incomplete Closures',
      summary:
        'Tasks move cleanly from creation through progress updates, submission, review, and closure.',
      points: [
        'Reviewers and managers can Approve, Return for Correction with mandatory remarks, or mark Closed But Incomplete.',
        'Closed But Incomplete items stay traceable in Approvals → Rejected / Closed But Incomplete and can be reopened if authorised.',
        'All workflow transitions append timestamps to the Task Workspace and Activity → Audit History.',
      ],
    },
    {
      id: 'communication-attachments',
      category: 'Workflows & Reviews',
      title: 'Bilingual Comments & Local File Storage',
      summary:
        'Collaborate inside task threads in English or Hindi and attach reference files within browser caps.',
      points: [
        'Task Discussion supports English and Hindi text threads, and Notification preferences let you filter 11 alert types.',
        'Files ≤ 350 KB are cached in LocalStorage; larger files up to 5 MB are stored in browser IndexedDB on this device.',
        'External Google Drive, OneDrive, or SharePoint links can be logged separately inside Documents → Linked Documents.',
      ],
    },
    {
      id: 'data-security-honesty',
      category: 'Data & Security',
      title: 'Frontend-Only Storage, Backups & Provisional Metrics',
      summary:
        'Understand the exact boundaries of this demonstration workspace before entering real business data.',
      points: [
        'There is no backend server, database, password hashing, email delivery, or automated cloud backup.',
        'Performance scores, SLA percentages, and completion indexes are clearly labelled Provisional.',
        'Use System → Backup Status to export manual JSON snapshots, and note that IndexedDB binary blobs are excluded from JSON exports.',
      ],
    },
    {
      id: 'shortcuts-prefs',
      category: 'Getting Started',
      title: 'Shortcuts, Preferences & Reliability Checks',
      summary:
        'Personalise your workspace experience and review honest local diagnostic signals.',
      points: [
        'Press ? anytime (outside text inputs) for keyboard shortcuts, / to focus search, N for Quick Task, O for Operations Hub, and P for Preferences & Accessibility.',
        'Pin key tasks inside Task Details to keep them above your dashboard alongside recently viewed items.',
        'Visit System → Data Status to inspect App Health, duplicate scan, failed sign-in log, simulated automations, error log, and schema migration readiness.',
      ],
    },
  ];
}

export function getHelpFaqItems(): HelpFaqItem[] {
  return [
    {
      id: 'faq-reset',
      question: 'Will clearing browser history erase my tasks and settings?',
      answer:
        'Yes. Because all data lives inside browser LocalStorage and IndexedDB, clearing site data or switching browsers removes your local changes. Export a manual JSON backup from System → Backup Status first if you want to keep a copy.',
    },
    {
      id: 'faq-indexeddb-backup',
      question: 'Does the JSON backup include large uploaded attachments?',
      answer:
        'Small files cached directly inside LocalStorage (≤ 350 KB) are included in the task JSON payload. Larger binary files stored inside IndexedDB (up to 5 MB each) are excluded from the JSON backup file to prevent oversized downloads; only their metadata remains.',
    },
    {
      id: 'faq-security',
      question: 'Are permission matrix checkboxes real security controls?',
      answer:
        'No. The Administration → Permissions matrix is a simulated UI planning tool stored in LocalStorage. Real role-based security requires server-side authentication and authorization.',
    },
    {
      id: 'faq-reports',
      question: 'How do I print or export task and activity reports?',
      answer:
        'Open Reports or Activity, apply your department, status, or date filters, and click Print or Export CSV. CSV exports include a UTF-8 BOM so English and Hindi text open cleanly in spreadsheet apps.',
    },
    {
      id: 'faq-start-over',
      question: 'How can I restore the original sample company dataset?',
      answer:
        'Visit System → Data Status and open the Reset Demonstration Data confirmation panel. You can choose whether to clear IndexedDB file blobs at the same time.',
    },
  ];
}

export interface BackupReminderStatus {
  status: 'never' | 'overdue' | 'recent';
  daysSinceBackup: number | null;
  shouldRemind: boolean;
}

/**
 * Evaluates whether to show a gentle manual JSON backup reminder based on
 * the last recorded export timestamp and a day threshold (default: 7 days).
 */
export function getBackupReminderStatus(
  lastBackupMeta: Pick<LastBackupMeta, 'lastExportAt'>,
  todayIso: string,
  thresholdDays = 7
): BackupReminderStatus {
  const raw = lastBackupMeta.lastExportAt?.trim() ?? '';
  if (!raw) {
    return { status: 'never', daysSinceBackup: null, shouldRemind: true };
  }
  const datePart = raw.slice(0, 10);
  const matchExport = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  const matchToday = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso.trim());
  if (!matchExport || !matchToday) {
    return { status: 'never', daysSinceBackup: null, shouldRemind: true };
  }
  const exportMs = Date.UTC(Number(matchExport[1]), Number(matchExport[2]) - 1, Number(matchExport[3]));
  const todayMs = Date.UTC(Number(matchToday[1]), Number(matchToday[2]) - 1, Number(matchToday[3]));
  const days = Math.max(0, Math.floor((todayMs - exportMs) / 86400000));
  const safeThreshold = Math.max(1, thresholdDays);
  if (days >= safeThreshold) {
    return { status: 'overdue', daysSinceBackup: days, shouldRemind: true };
  }
  return { status: 'recent', daysSinceBackup: days, shouldRemind: false };
}

