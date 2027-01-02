/**
 * DUSAD TASKPAD — Phase 38 Server-Side Google Calendar API v3 Service
 *
 * Security invariants:
 *  - Single central company Google account (hardikgautam.2002@gmail.com).
 *  - Default timezone: Asia/Kolkata (IST).
 *  - OAuth tokens read strictly from server env vars; short-lived access tokens
 *    cached strictly in RAM (never written to disk, logs, or API responses).
 *  - Never fakes live Google Calendar events when backend env vars are missing.
 *  - Strict server-side RBAC + department checks on every operation.
 *  - Optimistic concurrency conflict detection (ETag / updated timestamp) prevents
 *    silently overwriting remote edits.
 *  - Idempotent task-deadline sync prevents duplicate Google Calendar entries.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../types/domain';
import {
  COMPANY_DEFAULT_TIMEZONE,
  buildGoogleRecurrenceRule,
  canUseCalendarFunction,
  classifyCalendarApiError,
  createDefaultCalendarPolicy,
  getEffectiveCalendarPermissions,
  hasEventSyncConflict,
  parseRecurrenceFromRules,
  sanitizeMeetingUrl,
  validateCalendarEventInput,
  type CalendarEventInput,
  type CalendarEventRecord,
  type CalendarFunctionKey,
  type CalendarPolicyConfig,
} from '../utils/calendarIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL, redactSensitiveFields } from '../utils/googleArchitecture';
import type { VerifiedCaller } from './accountStore';
import { getBackendGoogleEnvStatus } from './googleIntegrationStore';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_CALENDAR_AUDIT_LOGS = 500;

export interface CalendarAuditLogEntry {
  id: string;
  eventType:
    | 'events_listed'
    | 'event_created'
    | 'event_updated'
    | 'event_cancelled'
    | 'task_deadline_synced'
    | 'sync_conflict'
    | 'policy_updated'
    | 'access_denied'
    | 'api_error';
  eventId?: string;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  departmentId?: string;
  createdAt: string;
}

interface CalendarStoreData {
  version: number;
  policy: CalendarPolicyConfig;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  auditLogs: CalendarAuditLogEntry[];
}

// In-memory short-lived access token cache (never written to disk or exposed to clients).
let cachedCalToken: { token: string; expiresAtMs: number } | null = null;

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'calendar-policy.json');
}

function createDefaultStore(): CalendarStoreData {
  return {
    version: 1,
    policy: createDefaultCalendarPolicy(),
    syncStatus: { lastSyncAt: null, lastFailureAt: null, lastError: null },
    auditLogs: [],
  };
}

function ensureStoreLoaded(): CalendarStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return createDefaultStore();
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CalendarStoreData>;
    const defaults = createDefaultStore();
    return {
      version: 1,
      policy: {
        ...defaults.policy,
        ...(parsed.policy ?? {}),
        defaultTimeZone: COMPANY_DEFAULT_TIMEZONE,
        allowedRoles: Array.isArray(parsed.policy?.allowedRoles)
          ? Array.from(new Set<UserRole>(['super_admin', ...parsed.policy.allowedRoles]))
          : defaults.policy.allowedRoles,
        allowedDepartmentIds: Array.isArray(parsed.policy?.allowedDepartmentIds)
          ? parsed.policy.allowedDepartmentIds
          : [],
      },
      syncStatus: { ...defaults.syncStatus, ...(parsed.syncStatus ?? {}) },
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(data: CalendarStoreData): void {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function appendAudit(
  store: CalendarStoreData,
  entry: Omit<CalendarAuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GCAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_CALENDAR_AUDIT_LOGS) {
    store.auditLogs.length = MAX_CALENDAR_AUDIT_LOGS;
  }
}

function authorizeCalendarCall(
  caller: VerifiedCaller,
  fn: CalendarFunctionKey,
  attemptedAction: string
): { ok: true; store: CalendarStoreData } | { ok: false; status: number; message: string } {
  const store = ensureStoreLoaded();
  const allowed = canUseCalendarFunction({
    role: caller.role,
    departmentId: caller.departmentId,
    policy: store.policy,
    fn,
  });
  if (!allowed) {
    appendAudit(store, {
      eventType: 'access_denied',
      success: false,
      summary: `Blocked unauthorized ${attemptedAction} by ${caller.role} (dept=${caller.departmentId ?? 'none'}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      message: 'Your role or department does not have permission for this Calendar action.',
    };
  }
  return { ok: true, store };
}

async function getCalendarAccessToken(): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const env = getBackendGoogleEnvStatus();
  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Google Calendar OAuth credentials are not configured on the server yet (${env.missingEnvKeys.join(', ')}).`,
    };
  }
  if (cachedCalToken && Date.now() < cachedCalToken.expiresAtMs) {
    return { ok: true, accessToken: cachedCalToken.token };
  }
  try {
    const body = new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '',
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? '',
      refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ?? '',
      grant_type: 'refresh_token',
    });
    const res = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
    if (!res.ok || !data.access_token) {
      cachedCalToken = null;
      return {
        ok: false,
        status: 401,
        code: 'auth_failed',
        message: 'Could not refresh central Google Calendar token. Super Admin should reconnect.',
      };
    }
    const expiresInSec = Number(data.expires_in) || 3500;
    cachedCalToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    };
    return { ok: true, accessToken: data.access_token };
  } catch {
    return { ok: false, status: 502, code: 'service_error', message: 'Unable to reach Google OAuth.' };
  }
}

async function calendarApiFetch<T>(
  endpointPath: string,
  init?: RequestInit
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; retryable: boolean }
> {
  const tokenRes = await getCalendarAccessToken();
  if (!tokenRes.ok) return { ...tokenRes, retryable: tokenRes.code === 'service_error' };
  try {
    const res = await fetch(`${CALENDAR_API_BASE}${endpointPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (res.status === 204) {
      return { ok: true, data: {} as T };
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const classified = classifyCalendarApiError(res.status, errText);
      if (res.status === 401) cachedCalToken = null;
      return {
        ok: false,
        status: res.status === 409 || res.status === 412 ? 409 : res.status === 404 ? 404 : res.status === 401 ? 401 : res.status === 429 ? 429 : res.status === 403 ? 403 : 502,
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'service_error',
      message: 'Google Calendar request failed temporarily. TASKPAD deadlines remain intact.',
      retryable: true,
    };
  }
}

interface RawGoogleCalendarEvent {
  id?: string;
  etag?: string;
  updated?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  attendees?: Array<{ email?: string }>;
  recurrence?: string[];
  organizer?: { email?: string; displayName?: string };
  extendedProperties?: { private?: { taskpadTaskId?: string; meetingLink?: string } };
}

function mapRawEvent(raw: RawGoogleCalendarEvent): CalendarEventRecord {
  const allDay = Boolean(raw.start?.date && !raw.start?.dateTime);
  const startIso = allDay
    ? String(raw.start?.date ?? '')
    : String(raw.start?.dateTime ?? '').slice(0, 16);
  const endIso = allDay
    ? String(raw.end?.date ?? startIso)
    : String(raw.end?.dateTime ?? startIso).slice(0, 16);
  const meetingLink =
    sanitizeMeetingUrl(raw.hangoutLink) ??
    sanitizeMeetingUrl(raw.extendedProperties?.private?.meetingLink) ??
    null;

  return {
    id: String(raw.id ?? ''),
    title: String(raw.summary ?? '(Untitled event)'),
    description: String(raw.description ?? ''),
    startIso,
    endIso,
    allDay,
    timeZone: raw.start?.timeZone || COMPANY_DEFAULT_TIMEZONE,
    location: String(raw.location ?? ''),
    meetingLink,
    attendees: (raw.attendees ?? []).map((a) => String(a.email ?? '')).filter(Boolean),
    recurrence: parseRecurrenceFromRules(raw.recurrence),
    organizer: raw.organizer?.displayName || raw.organizer?.email || CENTRAL_COMPANY_GOOGLE_EMAIL,
    source: 'google',
    linkedTaskId: raw.extendedProperties?.private?.taskpadTaskId ?? null,
    etag: raw.etag ?? null,
    updatedAt: raw.updated ?? null,
    status: raw.status === 'cancelled' ? 'cancelled' : 'confirmed',
  };
}

function buildGoogleEventBody(
  input: CalendarEventInput,
  valid: { meetingLink?: string | null; attendees?: string[] }
) {
  const tz = input.timeZone || COMPANY_DEFAULT_TIMEZONE;
  const recurrence = buildGoogleRecurrenceRule(input.recurrence ?? 'none');
  const start = input.allDay
    ? { date: input.date }
    : { dateTime: `${input.date}T${input.startTime}:00+05:30`, timeZone: tz };
  const end = input.allDay
    ? { date: input.date }
    : { dateTime: `${input.date}T${input.endTime}:00+05:30`, timeZone: tz };

  return {
    summary: input.title.trim(),
    description: String(input.description ?? '').trim(),
    location: String(input.location ?? '').trim(),
    start,
    end,
    ...(recurrence ? { recurrence } : {}),
    ...(valid.attendees && valid.attendees.length > 0
      ? { attendees: valid.attendees.map((email) => ({ email })) }
      : {}),
    extendedProperties: {
      private: {
        ...(input.linkedTaskId ? { taskpadTaskId: input.linkedTaskId.trim() } : {}),
        ...(valid.meetingLink ? { meetingLink: valid.meetingLink } : {}),
      },
    },
  };
}

export function getCalendarStatusSnapshot(caller: VerifiedCaller) {
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const isAdmin = caller.role === 'super_admin' || caller.role === 'director';
  return {
    ok: true,
    accountEmail: CENTRAL_COMPANY_GOOGLE_EMAIL,
    timeZone: COMPANY_DEFAULT_TIMEZONE,
    backendReady: env.oauthClientConfigured && env.refreshTokenConfigured,
    missingEnvKeys: isAdmin ? env.missingEnvKeys : [],
    enabled: store.policy.enabled,
    permissions: getEffectiveCalendarPermissions({
      role: caller.role,
      departmentId: caller.departmentId,
      policy: store.policy,
    }),
    syncStatus: store.syncStatus,
    ...(isAdmin ? { policy: store.policy } : {}),
  };
}

export function updateCalendarPolicy(
  patch: Partial<CalendarPolicyConfig>,
  caller: VerifiedCaller
) {
  if (caller.role !== 'super_admin') {
    return { ok: false, status: 403, message: 'Only Super Admin can change Calendar access policies.' };
  }
  const store = ensureStoreLoaded();
  const validRoles: readonly UserRole[] = [
    'super_admin',
    'director',
    'department_manager',
    'team_leader',
    'employee',
    'reviewer',
  ];
  if (typeof patch.enabled === 'boolean') store.policy.enabled = patch.enabled;
  if (typeof patch.allowManagersToSchedule === 'boolean') {
    store.policy.allowManagersToSchedule = patch.allowManagersToSchedule;
  }
  if (typeof patch.allowEmployeesToCreate === 'boolean') {
    store.policy.allowEmployeesToCreate = patch.allowEmployeesToCreate;
  }
  if (Array.isArray(patch.allowedRoles)) {
    store.policy.allowedRoles = Array.from(
      new Set<UserRole>(['super_admin', ...patch.allowedRoles.filter((r) => validRoles.includes(r))])
    );
  }
  if (Array.isArray(patch.allowedDepartmentIds)) {
    store.policy.allowedDepartmentIds = Array.from(
      new Set(patch.allowedDepartmentIds.map((d) => String(d ?? '').trim()).filter(Boolean))
    );
  }
  store.policy.defaultTimeZone = COMPANY_DEFAULT_TIMEZONE;

  appendAudit(store, {
    eventType: 'policy_updated',
    success: true,
    summary: `Updated Calendar policy: enabled=${store.policy.enabled}, mgrSchedule=${store.policy.allowManagersToSchedule}, roles=[${store.policy.allowedRoles.join(', ')}].`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, policy: store.policy };
}

export function listCalendarAuditLogs(caller: VerifiedCaller, limit = 100) {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false, status: 403, message: 'Restricted to Super Admin / Director.' };
  }
  const store = ensureStoreLoaded();
  return { ok: true, logs: store.auditLogs.slice(0, Math.max(1, Math.min(250, Math.floor(limit) || 100))) };
}

export async function listGoogleCalendarEvents(
  params: { timeMin?: string; timeMax?: string; query?: string },
  caller: VerifiedCaller
) {
  const auth = authorizeCalendarCall(caller, 'view', 'list calendar events');
  if (!auth.ok) return auth;

  const qs = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
    timeZone: COMPANY_DEFAULT_TIMEZONE,
  });
  if (params.timeMin) qs.set('timeMin', params.timeMin);
  if (params.timeMax) qs.set('timeMax', params.timeMax);
  if (params.query) qs.set('q', params.query.slice(0, 120));

  const res = await calendarApiFetch<{ items?: RawGoogleCalendarEvent[] }>(`/events?${qs.toString()}`);
  if (!res.ok) {
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = res.message;
    appendAudit(auth.store, {
      eventType: 'api_error',
      success: false,
      summary: res.message,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
      departmentId: caller.departmentId,
    });
    saveStore(auth.store);
    return { ok: false, status: res.status, code: res.code, message: res.message };
  }

  const events = (res.data.items ?? []).filter((e) => e.status !== 'cancelled').map(mapRawEvent);
  auth.store.syncStatus.lastSyncAt = new Date().toISOString();
  auth.store.syncStatus.lastError = null;
  appendAudit(auth.store, {
    eventType: 'events_listed',
    success: true,
    summary: `Synced ${events.length} company calendar event(s) (${COMPANY_DEFAULT_TIMEZONE}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true, events };
}

export async function createGoogleCalendarEvent(input: CalendarEventInput, caller: VerifiedCaller) {
  const auth = authorizeCalendarCall(caller, input.linkedTaskId ? 'linkTasks' : 'create', 'create event');
  if (!auth.ok) return auth;

  const valid = validateCalendarEventInput(input);
  if (!valid.ok) return { ok: false, status: 400, message: valid.error };

  const body = buildGoogleEventBody(input, valid);
  const res = await calendarApiFetch<RawGoogleCalendarEvent>('/events', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    auth.store.syncStatus.lastFailureAt = new Date().toISOString();
    auth.store.syncStatus.lastError = res.message;
    saveStore(auth.store);
    return { ok: false, status: res.status, code: res.code, message: res.message };
  }

  const created = mapRawEvent(res.data);
  appendAudit(auth.store, {
    eventType: input.linkedTaskId ? 'task_deadline_synced' : 'event_created',
    eventId: created.id,
    success: true,
    summary: `Created event "${created.title}" on ${created.startIso} (${COMPANY_DEFAULT_TIMEZONE}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true, event: created };
}

export async function updateGoogleCalendarEvent(
  eventId: string,
  payload: CalendarEventInput & { expectedEtag?: string | null; expectedUpdatedAt?: string | null },
  caller: VerifiedCaller
) {
  const safeId = String(eventId ?? '').trim();
  if (!/^[A-Za-z0-9_-]{3,200}$/.test(safeId)) {
    return { ok: false, status: 400, message: 'Invalid event ID.' };
  }
  const auth = authorizeCalendarCall(caller, 'edit', `edit event ${safeId}`);
  if (!auth.ok) return auth;

  const valid = validateCalendarEventInput(payload);
  if (!valid.ok) return { ok: false, status: 400, message: valid.error };

  // Optimistic concurrency conflict check before overwriting remote event
  if (payload.expectedEtag || payload.expectedUpdatedAt) {
    const current = await calendarApiFetch<RawGoogleCalendarEvent>(`/events/${encodeURIComponent(safeId)}`);
    if (!current.ok) {
      return { ok: false, status: current.status, code: current.code, message: current.message };
    }
    if (
      hasEventSyncConflict({
        expectedEtag: payload.expectedEtag,
        expectedUpdatedAt: payload.expectedUpdatedAt,
        remoteEtag: current.data.etag,
        remoteUpdatedAt: current.data.updated,
      })
    ) {
      appendAudit(auth.store, {
        eventType: 'sync_conflict',
        eventId: safeId,
        success: false,
        summary: `Conflict detected while editing event ${safeId}: remote version changed.`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
        departmentId: caller.departmentId,
      });
      saveStore(auth.store);
      return {
        ok: false,
        status: 409,
        code: 'conflict',
        message: 'This event was updated in Google Calendar since you opened it. Refresh and retry.',
      };
    }
  }

  const body = buildGoogleEventBody(payload, valid);
  const res = await calendarApiFetch<RawGoogleCalendarEvent>(`/events/${encodeURIComponent(safeId)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  if (!res.ok) return { ok: false, status: res.status, code: res.code, message: res.message };

  const updated = mapRawEvent(res.data);
  appendAudit(auth.store, {
    eventType: 'event_updated',
    eventId: updated.id,
    success: true,
    summary: `Updated event "${updated.title}" (${updated.startIso}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true, event: updated };
}

export async function cancelGoogleCalendarEvent(eventId: string, caller: VerifiedCaller) {
  const safeId = String(eventId ?? '').trim();
  if (!/^[A-Za-z0-9_-]{3,200}$/.test(safeId)) {
    return { ok: false, status: 400, message: 'Invalid event ID.' };
  }
  const auth = authorizeCalendarCall(caller, 'cancel', `cancel event ${safeId}`);
  if (!auth.ok) return auth;

  const res = await calendarApiFetch<Record<string, never>>(`/events/${encodeURIComponent(safeId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) return { ok: false, status: res.status, code: res.code, message: res.message };

  appendAudit(auth.store, {
    eventType: 'event_cancelled',
    eventId: safeId,
    success: true,
    summary: `Cancelled company calendar event ${safeId}.`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    departmentId: caller.departmentId,
  });
  saveStore(auth.store);
  return { ok: true };
}
