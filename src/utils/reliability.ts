/**
 * DUSAD TASKPAD — Phase 15 Settings, Preferences, Reliability & Security Readiness Helpers
 * Strictly frontend-only (LocalStorage + browser runtime signals).
 * No server-side authentication lockout, central error reporting, or background cron jobs exist.
 */

import type { DemoDataset, OperationsStateRecord, TaskRecord } from '../types/domain';
import { isClosedIncompleteTask } from './foundationSchema';
import { isTaskOverdue } from './dashboard';
import type { LocalStorageSnapshot } from './system';
import type { EscalationRuleRecord } from './notificationChannels';

export const USER_PREFS_STORAGE_KEY = 'dusad_taskpad_user_prefs_v1';
export const FAILED_LOGINS_STORAGE_KEY = 'dusad_taskpad_failed_logins_v1';
export const ERROR_LOG_STORAGE_KEY = 'dusad_taskpad_error_log_v1';

export type UiDensity = 'comfortable' | 'compact';
export type FontScale = 'normal' | 'large';
export type DateFormatPref = 'iso' | 'readable';

export interface UserPreferences {
  density: UiDensity;
  fontScale: FontScale;
  reducedMotion: boolean;
  highContrastFocus: boolean;
  sidebarDefaultCollapsed: boolean;
  showRecentAndPinnedOnDashboard: boolean;
  showDemoBadges: boolean;
  compactDashboardKpis: boolean;
  dateFormat: DateFormatPref;
  shortcutsEnabled: boolean;
  pinnedTaskIds: string[];
  recentTaskIds: string[];
}

export interface FailedLoginRecord {
  id: string;
  email: string;
  reason: string;
  timestamp: string;
}

export interface ClientErrorRecord {
  id: string;
  source: 'boundary' | 'window' | 'promise';
  message: string;
  detail?: string;
  timestamp: string;
}

export interface DuplicateIssue {
  id: string;
  entityType: 'task' | 'employee';
  reason: string;
  matchedValue: string;
  recordIds: string[];
}

export interface HealthCheckItem {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
}

export interface AutomationMonitorItem {
  id: string;
  type: 'recurring' | 'workflow_rule' | 'escalation';
  name: string;
  active: boolean;
  scheduleOrTrigger: string;
}

export interface MigrationCheckItem {
  id: string;
  label: string;
  status: 'ready' | 'attention';
  detail: string;
}

export interface KeyboardShortcutItem {
  id: string;
  keyLabel: string;
  descriptionKey: string;
  category: 'navigation' | 'actions' | 'help';
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcutItem[] = [
  { id: 'help', keyLabel: '?', descriptionKey: 'p15.shortcuts.descHelp', category: 'help' },
  { id: 'search', keyLabel: '/', descriptionKey: 'p15.shortcuts.descSearch', category: 'navigation' },
  { id: 'quickCreate', keyLabel: 'N', descriptionKey: 'p15.shortcuts.descQuickCreate', category: 'actions' },
  { id: 'opsHub', keyLabel: 'O', descriptionKey: 'p15.shortcuts.descOpsHub', category: 'actions' },
  { id: 'prefs', keyLabel: 'P', descriptionKey: 'p15.shortcuts.descPrefs', category: 'actions' },
  { id: 'home', keyLabel: 'H', descriptionKey: 'p15.shortcuts.descHome', category: 'navigation' },
  { id: 'tasks', keyLabel: 'T', descriptionKey: 'p15.shortcuts.descTasks', category: 'navigation' },
  { id: 'systemHelp', keyLabel: 'S', descriptionKey: 'p15.shortcuts.descSystemHelp', category: 'help' },
  { id: 'escape', keyLabel: 'Esc', descriptionKey: 'p15.shortcuts.descEscape', category: 'navigation' },
];

const MAX_RECENT_TASKS = 8;
const MAX_PINNED_TASKS = 20;
const MAX_LOG_ENTRIES = 30;

export function getDefaultUserPreferences(): UserPreferences {
  return {
    density: 'comfortable',
    fontScale: 'normal',
    reducedMotion: false,
    highContrastFocus: false,
    sidebarDefaultCollapsed: false,
    showRecentAndPinnedOnDashboard: true,
    showDemoBadges: true,
    compactDashboardKpis: false,
    dateFormat: 'iso',
    shortcutsEnabled: true,
    pinnedTaskIds: [],
    recentTaskIds: [],
  };
}

export function sanitizeUserPreferences(raw: unknown): UserPreferences {
  const defaults = getDefaultUserPreferences();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const pinnedTaskIds = Array.isArray(obj.pinnedTaskIds)
    ? Array.from(
        new Set(obj.pinnedTaskIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))
      ).slice(0, MAX_PINNED_TASKS)
    : defaults.pinnedTaskIds;
  const recentTaskIds = Array.isArray(obj.recentTaskIds)
    ? Array.from(
        new Set(obj.recentTaskIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))
      ).slice(0, MAX_RECENT_TASKS)
    : defaults.recentTaskIds;

  return {
    density: obj.density === 'compact' ? 'compact' : 'comfortable',
    fontScale: obj.fontScale === 'large' ? 'large' : 'normal',
    reducedMotion: typeof obj.reducedMotion === 'boolean' ? obj.reducedMotion : defaults.reducedMotion,
    highContrastFocus:
      typeof obj.highContrastFocus === 'boolean' ? obj.highContrastFocus : defaults.highContrastFocus,
    sidebarDefaultCollapsed:
      typeof obj.sidebarDefaultCollapsed === 'boolean'
        ? obj.sidebarDefaultCollapsed
        : defaults.sidebarDefaultCollapsed,
    showRecentAndPinnedOnDashboard:
      typeof obj.showRecentAndPinnedOnDashboard === 'boolean'
        ? obj.showRecentAndPinnedOnDashboard
        : defaults.showRecentAndPinnedOnDashboard,
    showDemoBadges:
      typeof obj.showDemoBadges === 'boolean' ? obj.showDemoBadges : defaults.showDemoBadges,
    compactDashboardKpis:
      typeof obj.compactDashboardKpis === 'boolean'
        ? obj.compactDashboardKpis
        : defaults.compactDashboardKpis,
    dateFormat: obj.dateFormat === 'readable' ? 'readable' : 'iso',
    shortcutsEnabled:
      typeof obj.shortcutsEnabled === 'boolean' ? obj.shortcutsEnabled : defaults.shortcutsEnabled,
    pinnedTaskIds,
    recentTaskIds,
  };
}

export function loadUserPreferences(): UserPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultUserPreferences();
  }
  try {
    const raw = window.localStorage.getItem(USER_PREFS_STORAGE_KEY);
    if (!raw) return getDefaultUserPreferences();
    return sanitizeUserPreferences(JSON.parse(raw));
  } catch {
    return getDefaultUserPreferences();
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

export function togglePinnedTask(prefs: UserPreferences, taskId: string): UserPreferences {
  const exists = prefs.pinnedTaskIds.includes(taskId);
  const pinnedTaskIds = exists
    ? prefs.pinnedTaskIds.filter((id) => id !== taskId)
    : [taskId, ...prefs.pinnedTaskIds].slice(0, MAX_PINNED_TASKS);
  return { ...prefs, pinnedTaskIds };
}

export function recordRecentlyViewedTask(prefs: UserPreferences, taskId: string): UserPreferences {
  const trimmed = taskId.trim();
  if (!trimmed) return prefs;
  const recentTaskIds = [trimmed, ...prefs.recentTaskIds.filter((id) => id !== trimmed)].slice(
    0,
    MAX_RECENT_TASKS
  );
  return { ...prefs, recentTaskIds };
}

export function formatDateWithPreference(
  isoDate: string,
  pref: DateFormatPref,
  locale: 'en' | 'hi' = 'en'
): string {
  if (!isoDate || pref === 'iso') return isoDate;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/* ---------------- Failed-Login Monitor (Frontend-Only) ---------------- */

export function loadFailedLogins(): FailedLoginRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(FAILED_LOGINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FailedLoginRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.email === 'string' &&
          typeof item.reason === 'string' &&
          typeof item.timestamp === 'string'
      )
      .slice(0, MAX_LOG_ENTRIES);
  } catch {
    return [];
  }
}

export function appendFailedLogin(
  email: string,
  reason: string,
  timestamp: string
): FailedLoginRecord[] {
  const entry: FailedLoginRecord = {
    id: `FL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: email.trim() || '(empty)',
    reason: reason.trim() || 'Authentication failed',
    timestamp,
  };
  const next = [entry, ...loadFailedLogins()].slice(0, MAX_LOG_ENTRIES);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(FAILED_LOGINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function clearFailedLogins(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(FAILED_LOGINS_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

/* ---------------- Runtime Error Log (Frontend-Only) ---------------- */

export function loadClientErrors(): ClientErrorRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(ERROR_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ClientErrorRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.message === 'string' &&
          typeof item.timestamp === 'string'
      )
      .slice(0, MAX_LOG_ENTRIES);
  } catch {
    return [];
  }
}

export function appendClientError(input: {
  source: ClientErrorRecord['source'];
  message: string;
  detail?: string;
  timestamp: string;
}): ClientErrorRecord[] {
  const entry: ClientErrorRecord = {
    id: `ERR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: input.source,
    message: input.message.trim().slice(0, 240) || 'Unknown client error',
    detail: input.detail ? input.detail.slice(0, 400) : undefined,
    timestamp: input.timestamp,
  };
  const next = [entry, ...loadClientErrors()].slice(0, MAX_LOG_ENTRIES);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function clearClientErrors(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(ERROR_LOG_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}

/* ---------------- Duplicate Detection ---------------- */

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function detectDuplicateRecords(dataset: DemoDataset): DuplicateIssue[] {
  const issues: DuplicateIssue[] = [];

  // Task duplicate detection: same normalized title + department
  const taskGroups = new Map<string, TaskRecord[]>();
  for (const task of dataset.tasks) {
    const key = `${normalizeKey(task.title)}::${task.departmentId}`;
    const list = taskGroups.get(key) ?? [];
    list.push(task);
    taskGroups.set(key, list);
  }
  for (const [key, list] of taskGroups.entries()) {
    if (list.length > 1) {
      issues.push({
        id: `dup-task-${list[0].id}`,
        entityType: 'task',
        reason: 'Matching task title within same department',
        matchedValue: list[0].title,
        recordIds: list.map((t) => t.id),
      });
    }
    void key;
  }

  // Employee duplicate detection: email or employeeCode
  const emailGroups = new Map<string, string[]>();
  const codeGroups = new Map<string, string[]>();
  for (const emp of dataset.employees) {
    const emailKey = normalizeKey(emp.email);
    if (emailKey) {
      emailGroups.set(emailKey, [...(emailGroups.get(emailKey) ?? []), emp.id]);
    }
    const codeKey = normalizeKey(emp.employeeCode);
    if (codeKey) {
      codeGroups.set(codeKey, [...(codeGroups.get(codeKey) ?? []), emp.id]);
    }
  }
  for (const [email, ids] of emailGroups.entries()) {
    if (ids.length > 1) {
      issues.push({
        id: `dup-emp-email-${ids[0]}`,
        entityType: 'employee',
        reason: 'Duplicate employee email address',
        matchedValue: email,
        recordIds: ids,
      });
    }
  }
  for (const [code, ids] of codeGroups.entries()) {
    if (ids.length > 1) {
      issues.push({
        id: `dup-emp-code-${ids[0]}`,
        entityType: 'employee',
        reason: 'Duplicate employee code',
        matchedValue: code.toUpperCase(),
        recordIds: ids,
      });
    }
  }

  return issues;
}

/* ---------------- Concurrent Edit Conflict Detector ---------------- */

export function detectTaskEditConflict(
  openedUpdatedAt: string | undefined,
  latestTask: TaskRecord | undefined
): { hasConflict: boolean; message: string | null } {
  if (!latestTask) {
    return {
      hasConflict: true,
      message: 'This task no longer exists in the active dataset (it may have been deleted in another tab).',
    };
  }
  if (!openedUpdatedAt || !latestTask.updatedAt) {
    return { hasConflict: false, message: null };
  }
  if (openedUpdatedAt !== latestTask.updatedAt) {
    return {
      hasConflict: true,
      message: `Task ${latestTask.id} was updated at ${latestTask.updatedAt} after you opened the editor (${openedUpdatedAt}).`,
    };
  }
  return { hasConflict: false, message: null };
}

/* ---------------- App Health Report ---------------- */

export function buildAppHealthReport(params: {
  dataset: DemoDataset;
  storageSnapshot: LocalStorageSnapshot;
  idbSupported: boolean;
  isOnline: boolean;
  enKeyCount: number;
  hiKeyCount: number;
  failedLoginsCount: number;
  errorLogCount: number;
  todayIso: string;
  language?: 'en' | 'hi';
}): HealthCheckItem[] {
  const {
    dataset,
    storageSnapshot,
    idbSupported,
    isOnline,
    enKeyCount,
    hiKeyCount,
    failedLoginsCount,
    errorLogCount,
    todayIso,
    language = 'en',
  } = params;
  const hi = language === 'hi';

  const deptIds = new Set(dataset.departments.map((d) => d.id));
  const empIds = new Set(dataset.employees.map((e) => e.id));
  const brokenRefs = dataset.tasks.filter(
    (t) => !deptIds.has(t.departmentId) || !empIds.has(t.assigneeId)
  ).length;
  const overdueCount = dataset.tasks.filter((t) => isTaskOverdue(t, todayIso)).length;

  return [
    {
      id: 'health-storage',
      label: hi ? 'LocalStorage क्षमता' : 'LocalStorage Capacity',
      status:
        !storageSnapshot.supported
          ? 'error'
          : storageSnapshot.usagePercent >= 80
            ? 'warn'
            : 'ok',
      detail: storageSnapshot.supported
        ? hi
          ? `ब्राउज़र की अनुमानित 5 MB जगह में से ${storageSnapshot.usagePercent}% इस्तेमाल हुआ है।`
          : `${storageSnapshot.usagePercent}% of estimated 5 MB browser quota used.`
        : hi
          ? 'LocalStorage उपलब्ध नहीं है या बंद है।'
          : 'LocalStorage is unavailable or blocked.',
    },
    {
      id: 'health-integrity',
      label: hi ? 'डेटा लिंक की जाँच' : 'Dataset Reference Integrity',
      status: brokenRefs > 0 ? 'warn' : 'ok',
      detail:
        brokenRefs > 0
          ? hi
            ? `${brokenRefs} काम में विभाग या कर्मचारी ID गायब है।`
            : `${brokenRefs} task(s) reference missing department or employee IDs.`
          : hi
            ? `सभी ${dataset.tasks.length} काम सही विभाग व कर्मचारी से जुड़े हैं (${overdueCount} अभी लेट हैं)।`
            : `All ${dataset.tasks.length} tasks map cleanly to valid departments and assignees (${overdueCount} currently overdue).`,
    },
    {
      id: 'health-idb',
      label: hi ? 'IndexedDB फ़ाइल स्टोरेज' : 'IndexedDB Attachment Store',
      status: idbSupported ? 'ok' : 'warn',
      detail: idbSupported
        ? hi
          ? '350 KB से बड़ी लोकल फ़ाइलों (5 MB तक) के लिए उपलब्ध।'
          : 'Available for local binary files > 350 KB (up to 5 MB).'
        : hi
          ? 'उपलब्ध नहीं — बड़ी फ़ाइलों का केवल नाम/विवरण सेव होगा।'
          : 'Unavailable — large file uploads fall back to metadata only.',
    },
    {
      id: 'health-network',
      label: hi ? 'इंटरनेट कनेक्शन' : 'Browser Connectivity',
      status: isOnline ? 'ok' : 'warn',
      detail: isOnline
        ? hi
          ? 'ऑनलाइन। यह ऐप अभी पूरी तरह लोकल चलता है, सर्वर सिंक नहीं है।'
          : 'Online. Workspace still runs fully locally with zero backend sync.'
        : hi
          ? 'ऑफ़लाइन। लोकल बदलाव व ड्राफ्ट इसी ब्राउज़र में सुरक्षित रहते हैं।'
          : 'Offline mode detected. Local edits and drafts remain saved in this browser.',
    },
    {
      id: 'health-i18n',
      label: hi ? 'अंग्रेज़ी-हिंदी शब्द मिलान' : 'Bilingual Dictionary Parity',
      status: enKeyCount === hiKeyCount && enKeyCount > 0 ? 'ok' : 'warn',
      detail: hi
        ? `अंग्रेज़ी: ${enKeyCount} · हिंदी: ${hiKeyCount} (${
            enKeyCount === hiKeyCount ? '100% बराबर' : 'अंतर मिला'
          })।`
        : `EN: ${enKeyCount} keys · HI: ${hiKeyCount} keys (${
            enKeyCount === hiKeyCount ? '100% parity' : 'mismatch detected'
          }).`,
    },
    {
      id: 'health-logins',
      label: hi ? 'गलत लॉगिन कोशिशें (लोकल)' : 'Failed Sign-In Attempts (Local)',
      status: failedLoginsCount >= 5 ? 'warn' : 'ok',
      detail: hi
        ? `लोकल लॉग में ${failedLoginsCount} गलत कोशिश दर्ज हैं। असली खाता लॉकआउट के लिए सर्वर चाहिए।`
        : `${failedLoginsCount} failed attempt(s) recorded locally. Real account lockout requires backend auth.`,
    },
    {
      id: 'health-errors',
      label: hi ? 'पकड़ी गई ब्राउज़र एरर' : 'Captured Client Runtime Errors',
      status: errorLogCount > 0 ? 'warn' : 'ok',
      detail:
        errorLogCount > 0
          ? hi
            ? `इस ब्राउज़र में ${errorLogCount} एरर दर्ज हुई हैं।`
            : `${errorLogCount} error(s) logged in this browser.`
          : hi
            ? 'इस ब्राउज़र लॉग में कोई एरर नहीं मिली।'
            : 'Zero runtime errors captured in this browser log.',
    },
  ];
}

/* ---------------- Automation Monitor (Simulation Only) ---------------- */

export function buildAutomationMonitorItems(
  dataset: DemoDataset,
  operationsState: OperationsStateRecord,
  escalationRules: EscalationRuleRecord[] = []
): AutomationMonitorItem[] {
  const items: AutomationMonitorItem[] = [];

  for (const tpl of dataset.recurringTemplates) {
    items.push({
      id: `auto-rec-${tpl.id}`,
      type: 'recurring',
      name: tpl.title,
      active: tpl.active,
      scheduleOrTrigger: `${tpl.frequency} · Next: ${tpl.nextOccurrence} ${tpl.dueTime}`,
    });
  }

  for (const rule of operationsState.workflowRules) {
    items.push({
      id: `auto-wf-${rule.id}`,
      type: 'workflow_rule',
      name: rule.name,
      active: rule.enabled,
      scheduleOrTrigger: `${rule.condition.replace(/_/g, ' ')} (${rule.thresholdDays}d) → ${rule.actionLabel}`,
    });
  }

  for (const esc of escalationRules) {
    items.push({
      id: `auto-esc-${esc.id}`,
      type: 'escalation',
      name: esc.name,
      active: esc.active,
      scheduleOrTrigger: `${esc.eventType} ≥ ${esc.triggerAfterHours}h → ${esc.targetRole}`,
    });
  }

  return items;
}

/* ---------------- Data Migration Readiness ---------------- */

export function buildMigrationReadinessReport(
  dataset: DemoDataset,
  language: 'en' | 'hi' = 'en'
): MigrationCheckItem[] {
  const hi = language === 'hi';
  const legacyClosedFlag = dataset.tasks.filter(
    (t) => t.closedIncomplete && t.status !== 'Closed But Incomplete'
  ).length;
  const closedWithoutHistory = dataset.tasks.filter(
    (t) =>
      (t.status === 'Completed' || isClosedIncompleteTask(t)) &&
      (!t.closureHistory || t.closureHistory.length === 0)
  ).length;
  const stringSubDepts = dataset.departments.reduce((count, dept) => {
    const rawSubs = dept.subDepartments as unknown as Array<string | { name: string }>;
    return count + (Array.isArray(rawSubs) ? rawSubs.filter((s) => typeof s === 'string').length : 0);
  }, 0);
  const missingUpdatedAt = dataset.tasks.filter((t) => !t.updatedAt).length;

  return [
    {
      id: 'mig-status',
      label: hi
        ? 'Closed But Incomplete स्थिति जाँच'
        : 'Closed But Incomplete Status Normalization',
      status: legacyClosedFlag === 0 ? 'ready' : 'attention',
      detail:
        legacyClosedFlag === 0
          ? hi
            ? 'सभी अधूरे बंद काम सही "Closed But Incomplete" स्थिति का इस्तेमाल करते हैं।'
            : 'All incomplete closures use the canonical "Closed But Incomplete" status.'
          : hi
            ? `${legacyClosedFlag} पुराने काम में अभी पुरानी स्थिति चिह्न है।`
            : `${legacyClosedFlag} legacy task(s) still carry the old flag without canonical status.`,
    },
    {
      id: 'mig-subdepts',
      label: hi
        ? 'सब-डिपार्टमेंट रिकॉर्ड फ़ॉर्मेट'
        : 'Department Sub-Department Object Schema',
      status: stringSubDepts === 0 ? 'ready' : 'attention',
      detail:
        stringSubDepts === 0
          ? hi
            ? `सभी ${dataset.departments.length} विभागों में सब-डिपार्टमेंट सुरक्षित ऑब्जेक्ट रूप में हैं।`
            : `All ${dataset.departments.length} departments use restrictable sub-department objects.`
          : hi
            ? `${stringSubDepts} पुराने टेक्स्ट सब-डिपार्टमेंट अभी बदले नहीं गए हैं।`
            : `${stringSubDepts} legacy string sub-department(s) remain unnormalized.`,
    },
    {
      id: 'mig-closure-history',
      label: hi
        ? 'बंद करने वाले की पहचान व इतिहास'
        : 'Closing Identity & Append-Only History',
      status: closedWithoutHistory === 0 ? 'ready' : 'attention',
      detail:
        closedWithoutHistory === 0
          ? hi
            ? 'सभी बंद कामों में पूरा closureHistory रिकॉर्ड मौजूद है।'
            : 'All closed tasks contain structured closureHistory entries.'
          : hi
            ? `${closedWithoutHistory} पुराने बंद काम साफ़ "Not Available" दिखाते हैं।`
            : `${closedWithoutHistory} legacy closed task(s) display "Not Available" fallback cleanly.`,
    },
    {
      id: 'mig-timestamps',
      label: hi
        ? 'एडिट बदलाव समय (updatedAt)'
        : 'Optimistic Conflict Timestamps (updatedAt)',
      status: missingUpdatedAt === 0 ? 'ready' : 'attention',
      detail:
        missingUpdatedAt === 0
          ? hi
            ? 'हर काम में टकराव जाँचने के लिए updatedAt समय मौजूद है।'
            : 'Every task carries an updatedAt timestamp for edit-conflict detection.'
          : hi
            ? `${missingUpdatedAt} पुराने डेमो कामों में अगले बदलाव तक updatedAt नहीं है।`
            : `${missingUpdatedAt} seeded/legacy task(s) omit updatedAt until next modification.`,
    },
  ];
}
