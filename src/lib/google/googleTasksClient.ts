/**
 * DUSAD TASKPAD — Browser API Client for Phase 41 Google Tasks Integration
 * Never stores or exposes Google OAuth tokens in browser storage or client code.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import { auth } from '../firebase/config';
import type { TaskRecord } from '../../types/domain';
import type {
  GoogleTaskInput,
  GoogleTaskItem,
  GoogleTaskLinkRecord,
  GoogleTaskListSummary,
  GoogleTasksFunctionKey,
  GoogleTasksPolicyConfig,
  GoogleTasksStatusFilter,
} from '../../utils/googleTasksIntegration';

export interface GoogleTasksStatusResponse {
  ok: boolean;
  accountEmail?: string;
  backendReady: boolean;
  missingEnvKeys: string[];
  enabled: boolean;
  permissions: Record<GoogleTasksFunctionKey, boolean>;
  syncStatus: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
    failedSyncCount: number;
  };
  authorizedListIds: string[];
  defaultPublishListId: string;
  policy?: GoogleTasksPolicyConfig;
}

export interface GoogleTasksAuditLogItem {
  id: string;
  eventType: string;
  googleTaskId?: string;
  taskpadTaskId?: string;
  listId?: string;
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
      // fall through to in-memory company token
    }
  }
  const companyToken = getInMemoryCompanyToken();
  if (companyToken) {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${companyToken}` };
  }
  return null;
}

export async function fetchGoogleTasksStatus(): Promise<GoogleTasksStatusResponse | null> {
  const headers = await getAuthHeaders();
  if (!headers) return null;
  try {
    const res = await fetch('/api/google/tasks/status', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => null)) as GoogleTasksStatusResponse | null;
    return res.ok && data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function saveGoogleTasksPolicy(
  patch: Partial<GoogleTasksPolicyConfig>
): Promise<{ ok: boolean; policy?: GoogleTasksPolicyConfig; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/tasks/policy', {
      method: 'POST',
      headers,
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      policy?: GoogleTasksPolicyConfig;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), policy: data.policy, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function fetchGoogleTasksAuditLogs(): Promise<GoogleTasksAuditLogItem[]> {
  const headers = await getAuthHeaders();
  if (!headers) return [];
  try {
    const res = await fetch('/api/google/tasks/audit', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      logs?: GoogleTasksAuditLogItem[];
    };
    return res.ok && data.ok && Array.isArray(data.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export async function fetchGoogleTaskLinks(): Promise<GoogleTaskLinkRecord[]> {
  const headers = await getAuthHeaders();
  if (!headers) return [];
  try {
    const res = await fetch('/api/google/tasks/links', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      links?: GoogleTaskLinkRecord[];
    };
    return res.ok && data.ok && Array.isArray(data.links) ? data.links : [];
  } catch {
    return [];
  }
}

export async function fetchGoogleTaskLists(): Promise<{
  ok: boolean;
  lists: GoogleTaskListSummary[];
  message?: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, lists: [], message: 'Sign in required.' };
  try {
    const res = await fetch('/api/google/tasks/lists', { headers, cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      lists?: GoogleTaskListSummary[];
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      lists: Array.isArray(data.lists) ? data.lists : [],
      message: data.message,
    };
  } catch {
    return { ok: false, lists: [], message: 'Unable to reach the server.' };
  }
}

export async function fetchGoogleTaskItems(params: {
  listId: string;
  query?: string;
  statusFilter?: GoogleTasksStatusFilter;
}): Promise<{ ok: boolean; tasks: GoogleTaskItem[]; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, tasks: [], message: 'Sign in required.' };
  const qs = new URLSearchParams({ listId: params.listId });
  if (params.query) qs.set('q', params.query);
  if (params.statusFilter) qs.set('status', params.statusFilter);
  try {
    const res = await fetch(`/api/google/tasks/items?${qs.toString()}`, {
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      tasks?: GoogleTaskItem[];
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      message: data.message,
    };
  } catch {
    return { ok: false, tasks: [], message: 'Unable to reach the server.' };
  }
}

export async function createGoogleTaskApi(
  input: GoogleTaskInput
): Promise<{ ok: boolean; task?: GoogleTaskItem | null; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch('/api/google/tasks/items', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      task?: GoogleTaskItem | null;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), task: data.task, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function updateGoogleTaskApi(
  taskId: string,
  patch: {
    listId: string;
    title?: string;
    notes?: string;
    dueDate?: string | null;
    status?: 'needsAction' | 'completed';
  }
): Promise<{ ok: boolean; task?: GoogleTaskItem | null; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/tasks/items/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      task?: GoogleTaskItem | null;
      message?: string;
    };
    return { ok: Boolean(res.ok && data.ok), task: data.task, message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function publishTaskpadTaskToGoogleApi(
  listId: string,
  task: TaskRecord
): Promise<{
  ok: boolean;
  alreadyLinked?: boolean;
  link?: GoogleTaskLinkRecord;
  message?: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch('/api/google/tasks/publish', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        listId,
        task: {
          id: task.id,
          title: task.title,
          instructions: task.instructions,
          departmentId: task.departmentId,
          subDepartment: task.subDepartment,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
          status: task.status,
          priority: task.priority,
          creatorId: task.creatorId,
          assigneeId: task.assigneeId,
          verifiedApproved: task.verifiedApproved,
          closedIncomplete: task.closedIncomplete,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      alreadyLinked?: boolean;
      link?: GoogleTaskLinkRecord;
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      alreadyLinked: data.alreadyLinked,
      link: data.link,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function retryGoogleTaskLinkApi(
  taskpadTaskId: string
): Promise<{
  ok: boolean;
  alreadyLinked?: boolean;
  link?: GoogleTaskLinkRecord;
  message?: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Sign in required.' };
  try {
    const res = await fetch(`/api/google/tasks/links/${encodeURIComponent(taskpadTaskId)}/retry`, {
      method: 'POST',
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      alreadyLinked?: boolean;
      link?: GoogleTaskLinkRecord;
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      alreadyLinked: data.alreadyLinked,
      link: data.link,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}
