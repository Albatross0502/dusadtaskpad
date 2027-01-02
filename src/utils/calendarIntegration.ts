/**
 * DUSAD TASKPAD — Phase 38 Google Calendar Integration (Pure Logic & Security Helpers)
 *
 * Framework-agnostic types, timezone defaults (Asia/Kolkata), permission checks,
 * RRULE builder, meeting URL sanitization, conflict detection, reminder generation,
 * calendar grid math, and task-deadline overlay helpers.
 */

import type { TaskRecord, UserRole } from '../types/domain';
import { redactSensitiveFields } from './googleArchitecture';

export const COMPANY_DEFAULT_TIMEZONE = 'Asia/Kolkata';

export type CalendarViewMode = 'day' | 'week' | 'month';
export type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type CalendarFunctionKey = 'view' | 'create' | 'edit' | 'cancel' | 'linkTasks';

export interface CalendarPolicyConfig {
  enabled: boolean;
  defaultTimeZone: string;
  allowedRoles: UserRole[];
  allowedDepartmentIds: string[];
  allowManagersToSchedule: boolean;
  allowEmployeesToCreate: boolean;
}

export interface CalendarEventRecord {
  id: string;
  title: string;
  description: string;
  startIso: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD
  endIso: string;
  allDay: boolean;
  timeZone: string;
  location: string;
  meetingLink: string | null;
  attendees: string[];
  recurrence: CalendarRecurrence;
  organizer: string;
  source: 'google' | 'task';
  linkedTaskId: string | null;
  etag: string | null;
  updatedAt: string | null;
  status: 'confirmed' | 'cancelled';
}

export interface CalendarEventInput {
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  allDay?: boolean;
  timeZone?: string;
  location?: string;
  meetingLink?: string;
  attendees?: string;
  recurrence?: CalendarRecurrence;
  linkedTaskId?: string;
}

export function createDefaultCalendarPolicy(): CalendarPolicyConfig {
  return {
    enabled: false,
    defaultTimeZone: COMPANY_DEFAULT_TIMEZONE,
    allowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    allowedDepartmentIds: [],
    allowManagersToSchedule: true,
    allowEmployeesToCreate: false,
  };
}

export function canUseCalendarFunction(params: {
  role: UserRole;
  departmentId?: string;
  policy: CalendarPolicyConfig;
  fn: CalendarFunctionKey;
}): boolean {
  if (params.role === 'super_admin') return true;
  if (!params.policy.enabled) return false;
  if (!params.policy.allowedRoles.includes(params.role)) return false;
  if (params.policy.allowedDepartmentIds.length > 0 && params.role !== 'director') {
    if (!params.departmentId || !params.policy.allowedDepartmentIds.includes(params.departmentId)) {
      return false;
    }
  }
  if (params.fn === 'view') return true;
  if (params.role === 'director') return true;
  if (params.role === 'department_manager' || params.role === 'team_leader') {
    return params.policy.allowManagersToSchedule;
  }
  if (params.role === 'employee') {
    return params.policy.allowEmployeesToCreate && (params.fn === 'create' || params.fn === 'edit');
  }
  return false;
}

export function getEffectiveCalendarPermissions(params: {
  role: UserRole;
  departmentId?: string;
  policy: CalendarPolicyConfig;
}): Record<CalendarFunctionKey, boolean> {
  return {
    view: canUseCalendarFunction({ ...params, fn: 'view' }),
    create: canUseCalendarFunction({ ...params, fn: 'create' }),
    edit: canUseCalendarFunction({ ...params, fn: 'edit' }),
    cancel: canUseCalendarFunction({ ...params, fn: 'cancel' }),
    linkTasks: canUseCalendarFunction({ ...params, fn: 'linkTasks' }),
  };
}

/** Strictly allows HTTPS meeting URLs only; blocks javascript:, data:, and plain http:. */
export function sanitizeMeetingUrl(raw: string | undefined | null): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildGoogleRecurrenceRule(recurrence: CalendarRecurrence): string[] | undefined {
  switch (recurrence) {
    case 'daily':
      return ['RRULE:FREQ=DAILY'];
    case 'weekly':
      return ['RRULE:FREQ=WEEKLY'];
    case 'monthly':
      return ['RRULE:FREQ=MONTHLY'];
    default:
      return undefined;
  }
}

export function parseRecurrenceFromRules(rules?: readonly string[]): CalendarRecurrence {
  const joined = (rules ?? []).join(' ').toUpperCase();
  if (joined.includes('FREQ=DAILY')) return 'daily';
  if (joined.includes('FREQ=WEEKLY')) return 'weekly';
  if (joined.includes('FREQ=MONTHLY')) return 'monthly';
  return 'none';
}

export function validateCalendarEventInput(input: CalendarEventInput): {
  ok: boolean;
  error?: string;
  meetingLink?: string | null;
  attendees?: string[];
} {
  const title = String(input.title ?? '').trim();
  if (!title) return { ok: false, error: 'Event title is required.' };
  if (title.length > 160) return { ok: false, error: 'Event title must be 160 characters or fewer.' };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? ''))) {
    return { ok: false, error: 'Choose a valid event date.' };
  }

  if (!input.allDay) {
    if (!/^\d{2}:\d{2}$/.test(input.startTime) || !/^\d{2}:\d{2}$/.test(input.endTime)) {
      return { ok: false, error: 'Enter valid start and end times (HH:mm).' };
    }
    if (input.endTime <= input.startTime) {
      return { ok: false, error: 'End time must be after start time.' };
    }
  }

  let meetingLink: string | null = null;
  if (input.meetingLink && input.meetingLink.trim()) {
    meetingLink = sanitizeMeetingUrl(input.meetingLink);
    if (!meetingLink) {
      return { ok: false, error: 'Meeting link must be a valid https:// URL.' };
    }
  }

  const emailRegex = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const attendees = String(input.attendees ?? '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  if (attendees.some((email) => !emailRegex.test(email))) {
    return { ok: false, error: 'One or more attendee email addresses are invalid.' };
  }

  return { ok: true, meetingLink, attendees };
}

/** Detects optimistic concurrency conflicts when an event changed remotely in Google Calendar. */
export function hasEventSyncConflict(params: {
  expectedEtag?: string | null;
  expectedUpdatedAt?: string | null;
  remoteEtag?: string | null;
  remoteUpdatedAt?: string | null;
}): boolean {
  if (params.expectedEtag && params.remoteEtag && params.expectedEtag !== params.remoteEtag) {
    return true;
  }
  if (
    params.expectedUpdatedAt &&
    params.remoteUpdatedAt &&
    params.expectedUpdatedAt !== params.remoteUpdatedAt
  ) {
    return true;
  }
  return false;
}

export function classifyCalendarApiError(status: number, rawMessage: string): {
  code: 'auth_failed' | 'quota_exceeded' | 'conflict' | 'not_found' | 'bad_request' | 'service_error';
  message: string;
  retryable: boolean;
} {
  const safe = redactSensitiveFields(rawMessage);
  if (status === 401) {
    return {
      code: 'auth_failed',
      message: 'Central Google Calendar authorization expired. Super Admin should reconnect in Google Integration Center.',
      retryable: false,
    };
  }
  if (status === 409 || status === 412) {
    return {
      code: 'conflict',
      message: 'This event was modified in Google Calendar since you opened it. Refresh to see the latest version before saving.',
      retryable: false,
    };
  }
  if (status === 403 && /quota|rateLimit/i.test(safe)) {
    return {
      code: 'quota_exceeded',
      message: 'Google Calendar API quota limit reached temporarily. Please retry shortly.',
      retryable: true,
    };
  }
  if (status === 403) {
    return {
      code: 'auth_failed',
      message: 'Central Google account does not have Calendar permission scope enabled.',
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      code: 'quota_exceeded',
      message: 'Too many Calendar requests in a short window. Please wait a moment.',
      retryable: true,
    };
  }
  if (status === 404) {
    return {
      code: 'not_found',
      message: 'That calendar event no longer exists in Google Calendar.',
      retryable: false,
    };
  }
  if (status === 400) {
    return {
      code: 'bad_request',
      message: 'Google Calendar rejected the event format. Check date, time, and attendee emails.',
      retryable: false,
    };
  }
  return {
    code: 'service_error',
    message: 'Google Calendar is temporarily unavailable. TASKPAD deadlines remain intact.',
    retryable: true,
  };
}

/** Converts authorized TASKPAD tasks into read-only calendar deadline overlays. */
export function buildCalendarEventsFromTasks(tasks: readonly TaskRecord[]): CalendarEventRecord[] {
  return tasks
    .filter((t) => t.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) && t.status !== 'Completed')
    .map((task) => {
      const timePart = task.dueTime && /^\d{2}:\d{2}$/.test(task.dueTime) ? task.dueTime : '18:00';
      const freq = task.recurrenceFrequency;
      const recurrence: CalendarEventRecord['recurrence'] =
        freq === 'Daily'
          ? 'daily'
          : freq === 'Weekly'
            ? 'weekly'
            : freq === 'Monthly'
              ? 'monthly'
              : 'none';
      return {
        id: `task-${task.id}`,
        title: `Deadline: ${task.title}`,
        description: task.instructions || 'TASKPAD assigned task deadline.',
        startIso: `${task.dueDate}T${timePart}`,
        endIso: `${task.dueDate}T${timePart}`,
        allDay: false,
        timeZone: COMPANY_DEFAULT_TIMEZONE,
        location: task.subDepartment || task.departmentId || '',
        meetingLink: null,
        attendees: [],
        recurrence,
        organizer: task.creatorId || 'DUSAD TASKPAD',
        source: 'task' as const,
        linkedTaskId: task.id,
        etag: null,
        updatedAt: task.updatedAt ?? null,
        status: 'confirmed' as const,
      };
    });
}

export function extractDateKey(startIso: string): string {
  return String(startIso ?? '').slice(0, 10);
}

export function extractTimeLabel(event: CalendarEventRecord): string {
  if (event.allDay) return 'All day';
  const match = /T(\d{2}:\d{2})/.exec(event.startIso);
  return match ? `${match[1]} IST` : 'Scheduled';
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function buildWeekDates(anchorIso: string): string[] {
  const [y, m, d] = anchorIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  const startIso = addDaysIso(anchorIso, offsetToMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(startIso, i));
}

export function buildMonthGridDates(anchorIso: string): Array<{ iso: string; inMonth: boolean }> {
  const [y, m] = anchorIso.split('-').map(Number);
  const firstOfMonth = `${y}-${String(m).padStart(2, '0')}-01`;
  const firstDate = new Date(Date.UTC(y, m - 1, 1));
  const day = firstDate.getUTCDay();
  const leadDays = day === 0 ? 6 : day - 1;
  const gridStart = addDaysIso(firstOfMonth, -leadDays);
  const targetPrefix = `${y}-${String(m).padStart(2, '0')}`;
  return Array.from({ length: 35 }, (_, i) => {
    const iso = addDaysIso(gridStart, i);
    return { iso, inMonth: iso.startsWith(targetPrefix) };
  });
}

export function filterCalendarEvents(
  events: readonly CalendarEventRecord[],
  filters: {
    query?: string;
    dateFrom?: string;
    dateTo?: string;
    source?: 'all' | 'google' | 'task';
  }
): CalendarEventRecord[] {
  const q = String(filters.query ?? '').trim().toLowerCase();
  return events
    .filter((ev) => {
      if (filters.source && filters.source !== 'all' && ev.source !== filters.source) return false;
      const dateKey = extractDateKey(ev.startIso);
      if (filters.dateFrom && dateKey < filters.dateFrom) return false;
      if (filters.dateTo && dateKey > filters.dateTo) return false;
      if (q) {
        const hay = `${ev.title} ${ev.description} ${ev.location} ${ev.organizer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.startIso.localeCompare(b.startIso));
}

export function getUpcomingReminders(
  events: readonly CalendarEventRecord[],
  todayIso: string,
  daysAhead = 3
): CalendarEventRecord[] {
  const endIso = addDaysIso(todayIso, daysAhead);
  return events
    .filter((ev) => {
      const dateKey = extractDateKey(ev.startIso);
      return ev.status !== 'cancelled' && dateKey >= todayIso && dateKey <= endIso;
    })
    .sort((a, b) => a.startIso.localeCompare(b.startIso))
    .slice(0, 6);
}
