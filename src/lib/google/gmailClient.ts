/**
 * DUSAD TASKPAD — Browser API Client for Phase 37 Gmail Integration
 *
 * Security invariants:
 *  - Never reads, accepts, or stores Google OAuth tokens or passwords in the browser.
 *  - Calls secured Express /api/google/gmail/* endpoints using the active session token.
 *  - Handles 503 missing-credentials and quota/auth errors honestly without fake emails.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import { auth } from '../firebase/config';
import type {
  DepartmentGmailPermissions,
  GmailAttachmentUpload,
  GmailFolderId,
  GmailMessageDetail,
  GmailMessageSummary,
  GmailPolicyConfig,
} from '../../utils/gmailIntegration';

export interface GmailStatusResponse {
  ok: boolean;
  accountEmail: string;
  backendReady: boolean;
  missingEnvKeys: string[];
  enabled: boolean;
  permissions: DepartmentGmailPermissions;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  policy?: GmailPolicyConfig;
  message?: string;
}

export interface GmailAuditLogItem {
  id: string;
  eventType: string;
  messageId?: string;
  success: boolean;
  summary: string;
  actorName: string;
  actorRole: string;
  departmentId?: string;
  createdAt: string;
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        return { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` };
      }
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

export async function fetchGmailStatus(): Promise<GmailStatusResponse | null> {
  const headers = await getAuthHeaders();
  if (!headers) return null;
  try {
    const res = await fetch('/api/google/gmail/status', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as GmailStatusResponse | null;
    if (!res.ok || !data?.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveGmailPolicy(patch: {
  enabled?: boolean;
  allowedRoles?: string[];
  departmentPermissions?: Record<string, Partial<DepartmentGmailPermissions>>;
}): Promise<{ ok: boolean; policy?: GmailPolicyConfig; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/gmail/policy', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      policy?: GmailPolicyConfig;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), policy: data.policy, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function fetchGmailMessages(params: {
  folder: GmailFolderId;
  query?: string;
  from?: string;
  subject?: string;
  dateAfter?: string;
  dateBefore?: string;
  pageToken?: string;
}): Promise<{
  ok: boolean;
  code?: string;
  message?: string;
  messages: GmailMessageSummary[];
  nextPageToken?: string | null;
  resultSizeEstimate?: number;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, messages: [], message: 'Sign in required.' };
  const qs = new URLSearchParams({ folder: params.folder });
  if (params.query) qs.set('q', params.query);
  if (params.from) qs.set('from', params.from);
  if (params.subject) qs.set('subject', params.subject);
  if (params.dateAfter) qs.set('after', params.dateAfter);
  if (params.dateBefore) qs.set('before', params.dateBefore);
  if (params.pageToken) qs.set('pageToken', params.pageToken);
  try {
    const res = await fetch(`/api/google/gmail/messages?${qs.toString()}`, {
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      message?: string;
      messages?: GmailMessageSummary[];
      nextPageToken?: string | null;
      resultSizeEstimate?: number;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        code: data.code,
        message: data.message ?? 'Could not load company emails.',
        messages: [],
      };
    }
    return {
      ok: true,
      messages: Array.isArray(data.messages) ? data.messages : [],
      nextPageToken: data.nextPageToken ?? null,
      resultSizeEstimate: data.resultSizeEstimate ?? 0,
    };
  } catch {
    return { ok: false, messages: [], message: 'Unable to reach the server.' };
  }
}

export async function fetchGmailThread(messageId: string): Promise<{
  ok: boolean;
  message?: GmailMessageDetail;
  thread?: GmailMessageDetail[];
  error?: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, error: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/gmail/messages/${encodeURIComponent(messageId)}`, {
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: GmailMessageDetail | string;
      thread?: GmailMessageDetail[];
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error:
          typeof data.error === 'string'
            ? data.error
            : typeof data.message === 'string'
              ? data.message
              : 'Could not load conversation.',
      };
    }
    return {
      ok: true,
      message: typeof data.message === 'object' ? data.message : undefined,
      thread: data.thread,
    };
  } catch {
    return { ok: false, error: 'Unable to load conversation.' };
  }
}

export async function downloadGmailAttachmentBlob(
  messageId: string,
  attachmentId: string,
  filename: string
): Promise<{ ok: boolean; error?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, error: 'Sign in required.' };
  try {
    const url = `/api/google/gmail/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}?filename=${encodeURIComponent(filename)}`;
    const res = await fetch(url, { headers: { Authorization: headers.Authorization } });
    if (!res.ok) return { ok: false, error: 'Could not download attachment.' };
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objUrl);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Download failed.' };
  }
}

export async function sendGmailApi(payload: {
  mode: 'compose' | 'reply' | 'forward';
  to: string;
  cc?: string;
  subject: string;
  bodyText: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  attachments?: GmailAttachmentUpload[];
}): Promise<{ ok: boolean; id?: string; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch('/api/google/gmail/send', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      id: data.id,
      message: data.message ?? (res.ok ? 'Email sent.' : 'Could not send email.'),
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function modifyGmailApi(
  messageId: string,
  action: 'mark_read' | 'mark_unread' | 'archive' | 'trash'
): Promise<{ ok: boolean; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/gmail/messages/${encodeURIComponent(messageId)}/modify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function recordEmailToTaskApi(
  messageId: string,
  subject: string
): Promise<{ ok: boolean; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/gmail/messages/${encodeURIComponent(messageId)}/to-task`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ subject }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function fetchGmailAuditLogs(): Promise<GmailAuditLogItem[]> {
  const headers = await getAuthHeaders();
  if (!headers) return [];
  try {
    const res = await fetch('/api/google/gmail/audit', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; logs?: GmailAuditLogItem[] };
    return res.ok && data.ok && Array.isArray(data.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export async function fetchGmailNotifications(): Promise<{
  ok: boolean;
  unreadCount: number;
  recent: Array<{ id: string; subject: string; from: string; date: string }>;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, unreadCount: 0, recent: [] };
  try {
    const res = await fetch('/api/google/gmail/notifications', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      unreadCount?: number;
      recent?: Array<{ id: string; subject: string; from: string; date: string }>;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      unreadCount: Number(data.unreadCount) || 0,
      recent: Array.isArray(data.recent) ? data.recent : [],
    };
  } catch {
    return { ok: false, unreadCount: 0, recent: [] };
  }
}
