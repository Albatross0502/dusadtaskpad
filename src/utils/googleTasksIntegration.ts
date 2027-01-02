/**
 * DUSAD TASKPAD — Phase 41 Google Tasks Integration Pure Logic & Security Helpers
 *
 * Security & product invariants:
 *  - Google Tasks is an optional productivity add-on; TASKPAD remains the primary
 *    source of truth for tasks, approvals, assignments, and audit history.
 *  - Personal Google Task lists stay private unless explicitly authorized by Super Admin.
 *  - Deleting a Google Task NEVER deletes or modifies an official TASKPAD record.
 *  - Publishing an approved TASKPAD task is idempotent (duplicate-protected via link table
 *    and embedded `[TASKPAD:<id>]` marker).
 *  - Never stores or handles OAuth tokens, refresh tokens, or client secrets.
 */

import type { TaskRecord, UserRole } from '../types/domain';

export type GoogleTasksFunctionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'complete'
  | 'publish'
  | 'retry';

export type GoogleTaskSyncState =
  | 'synced'
  | 'pending_retry'
  | 'failed'
  | 'unlinked_remote_deleted';

export interface GoogleTaskListSummary {
  id: string;
  title: string;
  updated?: string;
  isDefaultPersonal?: boolean;
  authorized: boolean;
}

export interface GoogleTaskItem {
  id: string;
  listId: string;
  title: string;
  notes?: string;
  due?: string | null; // YYYY-MM-DD for UI display
  status: 'needsAction' | 'completed';
  completedAt?: string | null;
  updated?: string;
  deleted?: boolean;
  linkedTaskpadId?: string | null;
}

export interface GoogleTaskLinkRecord {
  taskpadTaskId: string;
  taskpadTitle: string;
  googleTaskListId: string;
  googleTaskId: string | null;
  syncStatus: GoogleTaskSyncState;
  lastSyncedAt: string;
  lastError?: string | null;
  retryCount: number;
  remoteCompleted?: boolean;
  updatedAt: string;
}

export interface GoogleTasksPolicyConfig {
  enabled: boolean;
  allowedRoles: UserRole[];
  allowedDepartmentIds: string[];
  authorizedListIds: string[];
  defaultPublishListId: string;
  managerCanPublish: boolean;
  employeeCanView: boolean;
  employeeCanComplete: boolean;
  /** Hard-defaulted to false so personal Google Task lists stay private. */
  allowPersonalListAccess: boolean;
}

export interface GoogleTaskInput {
  listId: string;
  title: string;
  notes?: string;
  dueDate?: string | null;
  status?: 'needsAction' | 'completed';
}

export type GoogleTasksStatusFilter = 'all' | 'pending' | 'completed';

const GOOGLE_ID_PATTERN = /^[A-Za-z0-9._~@:-]{1,128}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TASKPAD_MARKER_REGEX = /\[TASKPAD:([A-Za-z0-9_-]{1,64})\]/;

export function createDefaultGoogleTasksPolicy(): GoogleTasksPolicyConfig {
  return {
    enabled: true,
    allowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    allowedDepartmentIds: [],
    authorizedListIds: [],
    defaultPublishListId: '',
    managerCanPublish: true,
    employeeCanView: true,
    employeeCanComplete: false,
    allowPersonalListAccess: false,
  };
}

export function isValidGoogleTaskId(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    return false;
  }
  return GOOGLE_ID_PATTERN.test(trimmed);
}

export function sanitizeTaskTitle(value: string | null | undefined): string {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 200);
}

export function sanitizeTaskNotes(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 4000);
}

export function normalizeDueDateInput(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  const datePart = trimmed.slice(0, 10);
  if (!ISO_DATE_PATTERN.test(datePart)) return null;
  const parsed = new Date(`${datePart}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return datePart;
}

export function toGoogleTaskDueRfc3339(value: string | null | undefined): string | undefined {
  const datePart = normalizeDueDateInput(value);
  if (!datePart) return undefined;
  return `${datePart}T00:00:00.000Z`;
}

export function validateGoogleTaskInput(
  input: Partial<GoogleTaskInput>
): { ok: true; value: GoogleTaskInput } | { ok: false; message: string } {
  const listId = String(input.listId ?? '').trim();
  if (!isValidGoogleTaskId(listId)) {
    return { ok: false, message: 'Select a valid authorized Google Tasks list.' };
  }
  const title = sanitizeTaskTitle(input.title);
  if (!title) {
    return { ok: false, message: 'Task title is required.' };
  }
  const notes = sanitizeTaskNotes(input.notes);
  const rawDue = input.dueDate ? String(input.dueDate).trim() : '';
  const dueDate = rawDue ? normalizeDueDateInput(rawDue) : null;
  if (rawDue && !dueDate) {
    return { ok: false, message: 'Due date must be a valid YYYY-MM-DD date.' };
  }
  const status = input.status === 'completed' ? 'completed' : 'needsAction';
  return {
    ok: true,
    value: {
      listId,
      title,
      notes,
      dueDate,
      status,
    },
  };
}

export function extractTaskpadIdFromNotes(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const match = TASKPAD_MARKER_REGEX.exec(notes);
  return match ? match[1] : null;
}

export function canUseGoogleTasksFunction(params: {
  role: UserRole;
  departmentId?: string;
  policy: GoogleTasksPolicyConfig;
  fn: GoogleTasksFunctionKey;
}): boolean {
  const { role, departmentId, policy, fn } = params;
  if (role === 'super_admin') return true;
  if (!policy.enabled) return false;
  if (!policy.allowedRoles.includes(role)) return false;
  if (
    policy.allowedDepartmentIds.length > 0 &&
    (!departmentId || !policy.allowedDepartmentIds.includes(departmentId))
  ) {
    return false;
  }

  switch (fn) {
    case 'view':
      return role === 'employee' ? policy.employeeCanView : true;
    case 'create':
      return false; // Requirement 3: Only Super Admin creates Google Tasks directly.
    case 'edit':
      return role === 'director' || role === 'department_manager';
    case 'complete':
      if (role === 'employee') return policy.employeeCanComplete;
      return role === 'director' || role === 'department_manager' || role === 'team_leader';
    case 'publish':
      if (role === 'director') return true;
      return role === 'department_manager' && policy.managerCanPublish;
    case 'retry':
      return role === 'director';
    default:
      return false;
  }
}

export function getEffectiveGoogleTasksPermissions(params: {
  role: UserRole;
  departmentId?: string;
  policy: GoogleTasksPolicyConfig;
}): Record<GoogleTasksFunctionKey, boolean> {
  return {
    view: canUseGoogleTasksFunction({ ...params, fn: 'view' }),
    create: canUseGoogleTasksFunction({ ...params, fn: 'create' }),
    edit: canUseGoogleTasksFunction({ ...params, fn: 'edit' }),
    complete: canUseGoogleTasksFunction({ ...params, fn: 'complete' }),
    publish: canUseGoogleTasksFunction({ ...params, fn: 'publish' }),
    retry: canUseGoogleTasksFunction({ ...params, fn: 'retry' }),
  };
}

/**
 * Keeps personal Google Task lists private unless explicitly authorized by Super Admin.
 * Super Admin can see all lists in the management selector to decide which lists to authorize,
 * while non-admin roles strictly see only lists included in `policy.authorizedListIds`.
 */
export function isListAuthorizedForCaller(params: {
  listId: string;
  isDefaultPersonal?: boolean;
  role: UserRole;
  policy: GoogleTasksPolicyConfig;
}): boolean {
  const { listId, isDefaultPersonal, role, policy } = params;
  if (!isValidGoogleTaskId(listId)) return false;
  if (role === 'super_admin') {
    if (isDefaultPersonal && !policy.allowPersonalListAccess && !policy.authorizedListIds.includes(listId)) {
      return false;
    }
    return true;
  }
  if (isDefaultPersonal && !policy.allowPersonalListAccess) {
    return false;
  }
  return policy.authorizedListIds.includes(listId);
}

/**
 * Requirement 11 & 16: Only approved TASKPAD tasks can be published to Google Tasks;
 * approval history and official status remain inside TASKPAD.
 */
export function canPublishTaskToGoogle(
  task: Pick<TaskRecord, 'id' | 'verifiedApproved' | 'status' | 'closedIncomplete'>
): { ok: true } | { ok: false; reason: string } {
  if (!task || !task.id) {
    return { ok: false, reason: 'Invalid TASKPAD task record.' };
  }
  if (task.closedIncomplete) {
    return { ok: false, reason: 'Tasks closed as incomplete cannot be published to Google Tasks.' };
  }
  if (!task.verifiedApproved) {
    return {
      ok: false,
      reason: 'Only verified and approved TASKPAD tasks can be published to Google Tasks.',
    };
  }
  return { ok: true };
}

export function findExistingTaskLink(
  links: readonly GoogleTaskLinkRecord[],
  taskpadTaskId: string
): GoogleTaskLinkRecord | null {
  const cleanId = taskpadTaskId.trim();
  if (!cleanId) return null;
  return (
    links.find(
      (link) =>
        link.taskpadTaskId === cleanId &&
        link.syncStatus !== 'unlinked_remote_deleted'
    ) ?? null
  );
}

export function buildIdempotentPublishPayload(
  task: Pick<
    TaskRecord,
    'id' | 'title' | 'instructions' | 'departmentId' | 'subDepartment' | 'dueDate' | 'dueTime' | 'status' | 'priority' | 'creatorId' | 'assigneeId' | 'verifiedApproved'
  >
): { title: string; notes: string; due?: string; status: 'needsAction' | 'completed' } {
  const title = sanitizeTaskTitle(`[${task.id}] ${task.title}`);
  const deptLabel = task.subDepartment || task.departmentId || 'General';
  const lines = [
    `[TASKPAD:${task.id}]`,
    `Department: ${deptLabel}`,
    `Priority: ${task.priority}`,
    `TASKPAD Status: ${task.status} (${task.verifiedApproved ? 'Approved' : 'Pending Approval'})`,
    task.dueTime ? `Due Time (IST): ${task.dueTime}` : '',
    task.instructions ? `\n${sanitizeTaskNotes(task.instructions)}` : '',
    '\nOfficial approvals and audit history remain in DUSAD TASKPAD. Deleting this Google Task will not delete the TASKPAD record.',
  ].filter(Boolean);

  return {
    title,
    notes: sanitizeTaskNotes(lines.join('\n')),
    due: toGoogleTaskDueRfc3339(task.dueDate),
    status: task.status === 'Completed' ? 'completed' : 'needsAction',
  };
}

/**
 * Requirement 14 & 15: Safe synchronization rules for completion and remote deletion.
 * Deleting a Google Task NEVER deletes an official TASKPAD record.
 */
export function computeSafeCompletionAction(params: {
  existingLink: GoogleTaskLinkRecord;
  remoteDeleted?: boolean;
  remoteStatus?: 'needsAction' | 'completed';
}): {
  deleteTaskpadRecord: false;
  nextSyncStatus: GoogleTaskSyncState;
  remoteCompleted: boolean;
  note: string;
} {
  if (params.remoteDeleted) {
    return {
      deleteTaskpadRecord: false,
      nextSyncStatus: 'unlinked_remote_deleted',
      remoteCompleted: Boolean(params.existingLink.remoteCompleted),
      note: 'Google Task was removed remotely. Official TASKPAD record is preserved safely.',
    };
  }
  const completed = params.remoteStatus === 'completed';
  return {
    deleteTaskpadRecord: false,
    nextSyncStatus: 'synced',
    remoteCompleted: completed,
    note: completed
      ? 'Google Task marked completed; TASKPAD approval history remains unchanged.'
      : 'Google Task is active (pending).',
  };
}

export function filterGoogleTasks(
  items: readonly GoogleTaskItem[],
  options: { query?: string; statusFilter?: GoogleTasksStatusFilter }
): GoogleTaskItem[] {
  const q = String(options.query ?? '').trim().toLowerCase();
  const statusFilter = options.statusFilter ?? 'all';
  return items.filter((item) => {
    if (item.deleted) return false;
    if (statusFilter === 'pending' && item.status !== 'needsAction') return false;
    if (statusFilter === 'completed' && item.status !== 'completed') return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      (item.notes ?? '').toLowerCase().includes(q) ||
      (item.linkedTaskpadId ?? '').toLowerCase().includes(q)
    );
  });
}

export function classifyGoogleTasksApiError(
  httpStatus: number,
  rawMessage = ''
): { code: string; message: string; retryable: boolean } {
  const lower = rawMessage.toLowerCase();
  if (httpStatus === 401) {
    return {
      code: 'auth_failed',
      message: 'Google Tasks authorization expired. Super Admin should reconnect.',
      retryable: false,
    };
  }
  if (httpStatus === 403) {
    if (lower.includes('quota') || lower.includes('ratelimit')) {
      return {
        code: 'quota_exceeded',
        message: 'Google Tasks API rate limit reached. Try again shortly.',
        retryable: true,
      };
    }
    return {
      code: 'forbidden',
      message: 'Central Google account does not have Google Tasks API permission enabled.',
      retryable: false,
    };
  }
  if (httpStatus === 404) {
    return {
      code: 'not_found',
      message: 'The Google Task or list no longer exists. Official TASKPAD records are preserved.',
      retryable: false,
    };
  }
  if (httpStatus === 409) {
    return {
      code: 'conflict',
      message: 'Task sync conflict detected. Refresh and try again.',
      retryable: false,
    };
  }
  if (httpStatus === 429) {
    return {
      code: 'rate_limited',
      message: 'Too many Google Tasks requests. Retry safely in a moment.',
      retryable: true,
    };
  }
  if (httpStatus === 503 || httpStatus >= 500) {
    return {
      code: 'service_unavailable',
      message: 'Google Tasks service is temporarily unavailable. Safe retry is queued.',
      retryable: true,
    };
  }
  return {
    code: 'api_error',
    message: 'Unable to complete the Google Tasks request.',
    retryable: false,
  };
}
