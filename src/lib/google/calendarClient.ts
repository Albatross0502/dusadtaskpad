/**
 * DUSAD TASKPAD — Browser API Client for Phase 38 Google Calendar Integration
 * Never stores or exposes Google OAuth tokens in the browser.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import { auth } from '../firebase/config';
import type {
  CalendarEventInput,
  CalendarEventRecord,
  CalendarFunctionKey,
  CalendarPolicyConfig,
} from '../../utils/calendarIntegration';

export interface CalendarStatusResponse {
  ok: boolean;
  accountEmail: string;
  timeZone: string;
  backendReady: boolean;
  missingEnvKeys: string[];
  enabled: boolean;
  permissions: Record<CalendarFunctionKey, boolean>;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  policy?: CalendarPolicyConfig;
}

export interface CalendarAuditLogItem {
  id: string;
  eventType: string;
  eventId?: string;
  success: boolean;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) return { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` };
    } catch {
      // fall through
    }
  }
  const companyToken = getInMemoryCompanyToken();
  if (companyToken) {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${companyToken}` };
  }
  return null;
}

export async function fetchCalendarStatus(): Promise<CalendarStatusResponse | null> {
  const headers = await getAuthHeaders();
  if (!headers) return null;
  try {
    const res = await fetch('/api/google/calendar/status', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as CalendarStatusResponse | null;
    return res.ok && data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function saveCalendarPolicy(
  patch: Partial<CalendarPolicyConfig>
): Promise<{ ok: boolean; policy?: CalendarPolicyConfig; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/calendar/policy', {
      method: 'POST',
      headers,
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      policy?: CalendarPolicyConfig;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), policy: data.policy, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function fetchCalendarAuditLogs(): Promise<CalendarAuditLogItem[]> {
  const headers = await getAuthHeaders();
  if (!headers) return [];
  try {
    const res = await fetch('/api/google/calendar/audit', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; logs?: CalendarAuditLogItem[] };
    return res.ok && data.ok && Array.isArray(data.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export async function fetchGoogleCalendarEvents(params?: {
  timeMin?: string;
  timeMax?: string;
  query?: string;
}): Promise<{ ok: boolean; events: CalendarEventRecord[]; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, events: [], message: 'Sign in required.' };
  const qs = new URLSearchParams();
  if (params?.timeMin) qs.set('timeMin', params.timeMin);
  if (params?.timeMax) qs.set('timeMax', params.timeMax);
  if (params?.query) qs.set('q', params.query);
  try {
    const res = await fetch(`/api/google/calendar/events?${qs.toString()}`, {
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      events?: CalendarEventRecord[];
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      events: Array.isArray(data.events) ? data.events : [],
      message: data.message,
    };
  } catch {
    return { ok: false, events: [], message: 'Unable to reach the server.' };
  }
}

export async function createCalendarEventApi(
  input: CalendarEventInput
): Promise<{ ok: boolean; event?: CalendarEventRecord; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch('/api/google/calendar/events', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      event?: CalendarEventRecord;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), event: data.event, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function updateCalendarEventApi(
  eventId: string,
  input: CalendarEventInput & { expectedEtag?: string | null; expectedUpdatedAt?: string | null }
): Promise<{ ok: boolean; conflict?: boolean; event?: CalendarEventRecord; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/calendar/events/${encodeURIComponent(eventId)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      event?: CalendarEventRecord;
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      conflict: res.status === 409 || data.code === 'conflict',
      event: data.event,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function cancelCalendarEventApi(
  eventId: string
): Promise<{ ok: boolean; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/calendar/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}
