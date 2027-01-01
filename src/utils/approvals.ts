import type {
  ActivityLogRecord,
  ApprovalStageHistoryEntry,
  CustomDateSelection,
  DemoDataset,
  EmployeeRecord,
  NotificationRecord,
  TaskCommentRecord,
  TaskPriority,
  TaskRecord,
  UserRole,
} from '../types/domain';
import type { PermissionMatrix } from './admin';
import { matchesCustomDateSelection } from './customDates';
import {
  createClosureEvent,
  extractTimeFromTimestamp,
  isClosedIncompleteTask,
} from './foundationSchema';
import {
  canCompleteTaskWithSubtasks,
  getDependencyState,
} from './productivity';
import { getAuthorisedTasksForRole } from './tasks';
import {
  applyTaskWorkflowTransition,
  canPerformWorkflowAction,
  getNormalizedApprovalStageIndex,
  getTaskApprovalChain,
  isReviewerForTask,
} from './taskWorkspace';

export type ApprovalRouteId =
  | 'approvals-my-reviews'
  | 'approvals-pending'
  | 'approvals-returned'
  | 'approvals-approved'
  | 'approvals-rejected'
  | 'approvals-history';

export type ApprovalSortKey = 'due_asc' | 'due_desc' | 'priority_desc' | 'submitted_desc';

export interface ApprovalQueueFilters {
  query: string;
  departmentId: string;
  priority: 'All' | TaskPriority;
  sortBy: ApprovalSortKey;
  customDates?: CustomDateSelection;
}

export interface ApprovalCounts {
  myReviews: number;
  pending: number;
  returned: number;
  approved: number;
  rejected: number;
  history: number;
}

export const APPROVAL_ACTION_LABELS = new Set<string>([
  'Submitted for Review',
  'Resubmitted for Review',
  'Approval Stage Advanced',
  'Approved',
  'Approved & Verified',
  'Returned for Correction',
  'Closed But Incomplete',
  'Rejected / Marked Incomplete',
  'Task Reopened',
]);

const DECISION_ACTION_LABELS = new Set<string>([
  'Approval Stage Advanced',
  'Approved',
  'Approved & Verified',
  'Returned for Correction',
  'Closed But Incomplete',
  'Rejected / Marked Incomplete',
]);

const SUBMISSION_ACTION_LABELS = new Set<string>([
  'Submitted for Review',
  'Resubmitted for Review',
]);

const PRIORITY_RANK: Record<TaskPriority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

export function isAwaitingApproval(task: TaskRecord): boolean {
  if (isClosedIncompleteTask(task)) {
    return false;
  }
  return task.status === 'Under Review' || (task.status === 'Completed' && !task.verifiedApproved);
}

export function isRejectedIncomplete(task: TaskRecord): boolean {
  return isClosedIncompleteTask(task);
}

export function canRejectOrCloseIncomplete(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string,
  permissionMatrix?: PermissionMatrix
): boolean {
  if (isClosedIncompleteTask(task)) {
    return false;
  }
  const allowed = permissionMatrix
    ? Boolean(permissionMatrix[role]?.reject_incomplete)
    : isReviewerForTask(task, role, employeeId);
  if (!allowed) {
    return false;
  }
  return (
    task.status === 'Under Review' ||
    task.status === 'Changes Requested' ||
    (task.status === 'Completed' && !task.verifiedApproved)
  );
}

export function getApprovalTasksForRoute(
  tasks: TaskRecord[],
  routeId: Exclude<ApprovalRouteId, 'approvals-history'>,
  role: UserRole,
  actorId: string,
  activeEmployee?: EmployeeRecord
): TaskRecord[] {
  const authorised = getAuthorisedTasksForRole(tasks, role, activeEmployee);

  switch (routeId) {
    case 'approvals-my-reviews':
      return tasks.filter(
        (task) => task.reviewerId === actorId && isAwaitingApproval(task)
      );
    case 'approvals-pending':
      return authorised.filter(isAwaitingApproval);
    case 'approvals-returned':
      return authorised.filter(
        (task) => task.status === 'Changes Requested' && !isClosedIncompleteTask(task)
      );
    case 'approvals-approved':
      return authorised.filter((task) => task.status === 'Completed' && task.verifiedApproved);
    case 'approvals-rejected':
      return authorised.filter(isRejectedIncomplete);
  }
}

export function getApprovalCounts(
  tasks: TaskRecord[],
  activities: ActivityLogRecord[],
  role: UserRole,
  actorId: string,
  activeEmployee?: EmployeeRecord
): ApprovalCounts {
  return {
    myReviews: getApprovalTasksForRoute(tasks, 'approvals-my-reviews', role, actorId, activeEmployee).length,
    pending: getApprovalTasksForRoute(tasks, 'approvals-pending', role, actorId, activeEmployee).length,
    returned: getApprovalTasksForRoute(tasks, 'approvals-returned', role, actorId, activeEmployee).length,
    approved: getApprovalTasksForRoute(tasks, 'approvals-approved', role, actorId, activeEmployee).length,
    rejected: getApprovalTasksForRoute(tasks, 'approvals-rejected', role, actorId, activeEmployee).length,
    history: getApprovalHistoryEntries(activities, {
      query: '',
      action: 'All',
      departmentId: 'all',
    }).length,
  };
}

export function filterAndSortApprovalTasks(
  tasks: TaskRecord[],
  filters: ApprovalQueueFilters,
  employees: EmployeeRecord[]
): TaskRecord[] {
  const empById = new Map(employees.map((e) => [e.id, e.name.toLowerCase()]));
  const needle = filters.query.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (filters.departmentId !== 'all' && task.departmentId !== filters.departmentId) {
      return false;
    }
    if (filters.priority !== 'All' && task.priority !== filters.priority) {
      return false;
    }
    if (!matchesCustomDateSelection(task.dueDate, filters.customDates)) {
      return false;
    }
    if (needle) {
      const assigneeName = empById.get(task.assigneeId) ?? '';
      const reviewerName = empById.get(task.reviewerId) ?? '';
      const hay = `${task.id} ${task.title} ${task.subDepartment ?? ''} ${assigneeName} ${reviewerName} ${task.returnReason ?? ''} ${task.rejectedReason ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) {
        return false;
      }
    }
    return true;
  });

  return filtered.sort((a, b) => {
    switch (filters.sortBy) {
      case 'due_asc':
        return `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`);
      case 'due_desc':
        return `${b.dueDate} ${b.dueTime}`.localeCompare(`${a.dueDate} ${a.dueTime}`);
      case 'priority_desc':
        return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.dueDate.localeCompare(b.dueDate);
      case 'submitted_desc':
        return (b.submittedAt ?? b.dueDate).localeCompare(a.submittedAt ?? a.dueDate);
    }
  });
}

export function getApprovalHistoryEntries(
  activities: ActivityLogRecord[],
  filters: {
    query: string;
    action: string;
    departmentId: string;
    customDates?: CustomDateSelection;
  }
): ActivityLogRecord[] {
  const needle = filters.query.trim().toLowerCase();
  return activities.filter((entry) => {
    if (!APPROVAL_ACTION_LABELS.has(entry.action)) {
      return false;
    }
    if (filters.action !== 'All' && entry.action !== filters.action) {
      return false;
    }
    if (filters.departmentId !== 'all' && entry.departmentId !== filters.departmentId) {
      return false;
    }
    if (!matchesCustomDateSelection(entry.timestamp, filters.customDates)) {
      return false;
    }
    if (needle) {
      const hay = `${entry.taskId ?? ''} ${entry.action} ${entry.detail} ${entry.actorName}`.toLowerCase();
      if (!hay.includes(needle)) {
        return false;
      }
    }
    return true;
  });
}

export function applyRejectIncompleteTransition(
  dataset: DemoDataset,
  params: {
    taskId: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    reason: string;
    todayIso: string;
    timestamp: string;
    permissionMatrix?: PermissionMatrix;
  }
): { ok: boolean; error?: string; message?: string; dataset: DemoDataset } {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }
  if (
    !canRejectOrCloseIncomplete(
      existing,
      params.actorRole,
      params.actorId,
      params.permissionMatrix
    )
  ) {
    return {
      ok: false,
      error: 'Your simulated role cannot reject or close this task as incomplete.',
      dataset,
    };
  }
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    return {
      ok: false,
      error: 'A clear reason is required when marking a task Closed But Incomplete.',
      dataset,
    };
  }

  const stampId = Date.now();
  const closingTime = extractTimeFromTimestamp(params.timestamp);
  const chain = getTaskApprovalChain(existing);
  const currentIdx = getNormalizedApprovalStageIndex(existing);
  const priorHistory = existing.closureHistory ?? [];
  const priorStageHistory = existing.approvalStageHistory ?? [];
  const closureEvent = createClosureEvent({
    id: `CLS-${stampId}-${priorHistory.length + 1}`,
    closedById: params.actorId,
    closedByName: params.actorName,
    closedDate: params.todayIso,
    closedTime: closingTime,
    closureStatus: 'Closed But Incomplete',
    closureReason: cleanReason,
  });
  const stageEntry: ApprovalStageHistoryEntry = {
    id: `STG-${stampId}-${priorStageHistory.length + 1}`,
    stageIndex: currentIdx,
    stageLabel: chain[currentIdx] ?? 'Reviewer',
    decision: 'closed_incomplete',
    actorId: params.actorId,
    actorName: params.actorName,
    decidedAt: params.timestamp,
    note: cleanReason,
  };

  const updated: TaskRecord = {
    ...existing,
    status: 'Closed But Incomplete',
    verifiedApproved: false,
    closedIncomplete: true,
    rejectedReason: cleanReason,
    rejectedAt: params.todayIso,
    rejectedById: params.actorId,
    closedById: closureEvent.closedById,
    closedByName: closureEvent.closedByName,
    closedDate: closureEvent.closedDate,
    closedTime: closureEvent.closedTime,
    closureStatus: 'Closed But Incomplete',
    closureReason: cleanReason,
    closureHistory: [...priorHistory, closureEvent],
    currentApprovalStage: currentIdx,
    approvalStageHistory: [...priorStageHistory, stageEntry],
  };

  const nextActivities: ActivityLogRecord[] = [
    {
      id: `ACT-${stampId}`,
      taskId: existing.id,
      actorId: params.actorId,
      actorName: params.actorName,
      departmentId: existing.departmentId,
      action: 'Closed But Incomplete',
      detail: `${existing.id} closed as Closed But Incomplete by ${params.actorName} — ${cleanReason}`,
      timestamp: params.timestamp,
    },
    ...dataset.activities,
  ];

  const nextComments: TaskCommentRecord[] = [
    ...dataset.comments,
    {
      id: `CMT-${stampId}`,
      taskId: existing.id,
      authorId: params.actorId,
      authorName: params.actorName,
      body: `[Closed But Incomplete] ${cleanReason}`,
      createdAt: params.timestamp,
    },
  ];

  const nextNotifications: NotificationRecord[] =
    existing.assigneeId && existing.assigneeId !== params.actorId
      ? [
          {
            id: `NTF-${stampId}`,
            userId: existing.assigneeId,
            category: 'Task closed incomplete',
            message: `${existing.id} was marked Closed But Incomplete by ${params.actorName}: ${cleanReason}`,
            taskId: existing.id,
            read: false,
            createdAt: params.timestamp,
          },
          ...dataset.notifications,
        ]
      : dataset.notifications;

  return {
    ok: true,
    message: `${existing.id} marked Closed But Incomplete.`,
    dataset: {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === existing.id ? updated : t)),
      activities: nextActivities,
      comments: nextComments,
      notifications: nextNotifications,
    },
  };
}

export function applyReopenRejectedTransition(
  dataset: DemoDataset,
  params: {
    taskId: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    note?: string;
    timestamp: string;
    permissionMatrix?: PermissionMatrix;
  }
): { ok: boolean; error?: string; message?: string; dataset: DemoDataset } {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }
  if (!isClosedIncompleteTask(existing)) {
    return { ok: false, error: 'This task is not marked Closed But Incomplete.', dataset };
  }
  const canReopen = params.permissionMatrix
    ? Boolean(
        params.permissionMatrix[params.actorRole]?.approve_tasks ||
          params.permissionMatrix[params.actorRole]?.reject_incomplete
      )
    : isReviewerForTask(existing, params.actorRole, params.actorId);
  if (!canReopen) {
    return {
      ok: false,
      error: 'Only an authorised reviewer role can reopen an incomplete closed task.',
      dataset,
    };
  }

  const cleanNote = (params.note ?? '').trim();
  const stampId = Date.now();
  const chain = getTaskApprovalChain(existing);
  const currentIdx = getNormalizedApprovalStageIndex(existing);
  const priorStageHistory = existing.approvalStageHistory ?? [];
  const stageEntry: ApprovalStageHistoryEntry = {
    id: `STG-${stampId}-${priorStageHistory.length + 1}`,
    stageIndex: currentIdx,
    stageLabel: chain[currentIdx] ?? 'Reviewer',
    decision: 'reopened',
    actorId: params.actorId,
    actorName: params.actorName,
    decidedAt: params.timestamp,
    note: cleanNote || undefined,
  };
  const updated: TaskRecord = {
    ...existing,
    status: 'In Progress',
    verifiedApproved: false,
    completedAt: undefined,
    closedIncomplete: false,
    rejectedReason: undefined,
    rejectedAt: undefined,
    rejectedById: undefined,
    closedById: undefined,
    closedByName: undefined,
    closedDate: undefined,
    closedTime: undefined,
    closureStatus: undefined,
    closureReason: undefined,
    archived: false,
    archivedAt: undefined,
    archivedByName: undefined,
    archiveReason: undefined,
    closureHistory: existing.closureHistory ?? [],
    currentApprovalStage: 0,
    approvalStageHistory: [...priorStageHistory, stageEntry],
  };

  return {
    ok: true,
    message: `${existing.id} reopened and moved back to In Progress.`,
    dataset: {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === existing.id ? updated : t)),
      activities: [
        {
          id: `ACT-${stampId}`,
          taskId: existing.id,
          actorId: params.actorId,
          actorName: params.actorName,
          departmentId: existing.departmentId,
          action: 'Task Reopened',
          detail: `${existing.id} reopened from Closed But Incomplete${cleanNote ? ` — ${cleanNote}` : '.'}`,
          timestamp: params.timestamp,
        },
        ...dataset.activities,
      ],
      notifications:
        existing.assigneeId && existing.assigneeId !== params.actorId
          ? [
              {
                id: `NTF-${stampId}`,
                userId: existing.assigneeId,
                category: 'Task reopened',
                message: `${existing.id} was reopened by ${params.actorName}.`,
                taskId: existing.id,
                read: false,
                createdAt: params.timestamp,
              },
              ...dataset.notifications,
            ]
          : dataset.notifications,
    },
  };
}

/* Phase 8 — Multi-Stage Summary, Pending Aging & Reviewer Response-Time Metrics */

export interface StageProgressSummary {
  current: number; // 1-based active stage
  total: number;
  isMultiStage: boolean;
  activeLabel: string;
  chain: string[];
}

export function getStageProgressSummary(task: TaskRecord): StageProgressSummary {
  const chain = getTaskApprovalChain(task);
  const idx = getNormalizedApprovalStageIndex(task);
  return {
    current: task.verifiedApproved ? chain.length : idx + 1,
    total: chain.length,
    isMultiStage: chain.length > 1,
    activeLabel: chain[idx] ?? chain[0],
    chain,
  };
}

export function parseApprovalTimestampMs(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const clean = raw.trim();
  const fullMatch = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(clean);
  if (fullMatch) {
    const [, y, m, d, hh, mm] = fullMatch;
    return Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm));
  }
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return Date.UTC(Number(y), Number(m) - 1, Number(d), 9, 0);
  }
  return null;
}

export function formatTurnaroundHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours < 0) {
    return 'Not Available';
  }
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))}m`;
  }
  if (hours < 48) {
    return `${hours.toFixed(1)}h`;
  }
  return `${(hours / 24).toFixed(1)}d`;
}

export interface PendingWaitInfo {
  daysWaiting: number;
  bucket: 'today' | 'normal' | 'aging' | 'unknown';
}

export function getPendingWaitInfo(task: TaskRecord, todayIso: string): PendingWaitInfo {
  if (!task.submittedAt) {
    return { daysWaiting: 0, bucket: 'unknown' };
  }
  const subMs = parseApprovalTimestampMs(task.submittedAt);
  const todayMs = parseApprovalTimestampMs(todayIso);
  if (subMs === null || todayMs === null) {
    return { daysWaiting: 0, bucket: 'unknown' };
  }
  const diffDays = Math.max(0, Math.round((todayMs - subMs) / (1000 * 60 * 60 * 24)));
  if (diffDays === 0) {
    return { daysWaiting: 0, bucket: 'today' };
  }
  if (diffDays >= 3) {
    return { daysWaiting: diffDays, bucket: 'aging' };
  }
  return { daysWaiting: diffDays, bucket: 'normal' };
}

export interface ReviewerMetricRow {
  reviewerId: string;
  reviewerName: string;
  pendingCount: number;
  overduePendingCount: number;
  decisionsCount: number;
  measuredDecisionsCount: number;
  avgResponseHours: number | null;
}

export interface ReviewerMetricsSummary {
  overallAvgHours: number | null;
  measuredDecisions: number;
  totalDecisions: number;
  totalPending: number;
  overduePending: number;
  closedIncompleteCount: number;
  rows: ReviewerMetricRow[];
}

export function computeReviewerMetrics(
  dataset: DemoDataset,
  todayIso: string
): ReviewerMetricsSummary {
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  const taskById = new Map(dataset.tasks.map((t) => [t.id, t]));

  // Sort activities chronologically ascending so submissions precede decisions
  const sortedActivities = [...dataset.activities].sort((a, b) => {
    const am = parseApprovalTimestampMs(a.timestamp) ?? 0;
    const bm = parseApprovalTimestampMs(b.timestamp) ?? 0;
    return am - bm;
  });

  const lastSubmissionByTask = new Map<string, number>();
  const durationsByReviewer = new Map<string, number[]>();
  const decisionCountByReviewer = new Map<string, number>();
  const allDurations: number[] = [];
  let totalDecisions = 0;

  for (const entry of sortedActivities) {
    if (!entry.taskId) {
      continue;
    }
    const ts = parseApprovalTimestampMs(entry.timestamp);
    if (SUBMISSION_ACTION_LABELS.has(entry.action) && ts !== null) {
      lastSubmissionByTask.set(entry.taskId, ts);
      continue;
    }
    if (!DECISION_ACTION_LABELS.has(entry.action)) {
      continue;
    }

    totalDecisions += 1;
    decisionCountByReviewer.set(
      entry.actorId,
      (decisionCountByReviewer.get(entry.actorId) ?? 0) + 1
    );

    const task = taskById.get(entry.taskId);
    const subTs =
      lastSubmissionByTask.get(entry.taskId) ??
      parseApprovalTimestampMs(task?.submittedAt);

    if (ts !== null && subTs !== null && ts >= subTs) {
      const hours = (ts - subTs) / (1000 * 60 * 60);
      allDurations.push(hours);
      const list = durationsByReviewer.get(entry.actorId) ?? [];
      list.push(hours);
      durationsByReviewer.set(entry.actorId, list);
    }
  }

  const pendingByReviewer = new Map<string, number>();
  const overduePendingByReviewer = new Map<string, number>();
  let totalPending = 0;
  let overduePending = 0;
  let closedIncompleteCount = 0;

  for (const task of dataset.tasks) {
    if (isClosedIncompleteTask(task)) {
      closedIncompleteCount += 1;
      continue;
    }
    if (isAwaitingApproval(task)) {
      totalPending += 1;
      pendingByReviewer.set(
        task.reviewerId,
        (pendingByReviewer.get(task.reviewerId) ?? 0) + 1
      );
      if (task.dueDate < todayIso) {
        overduePending += 1;
        overduePendingByReviewer.set(
          task.reviewerId,
          (overduePendingByReviewer.get(task.reviewerId) ?? 0) + 1
        );
      }
    }
  }

  const reviewerIds = new Set<string>([
    ...pendingByReviewer.keys(),
    ...decisionCountByReviewer.keys(),
  ]);

  const rows: ReviewerMetricRow[] = Array.from(reviewerIds)
    .map((reviewerId) => {
      const durations = durationsByReviewer.get(reviewerId) ?? [];
      const avg =
        durations.length > 0
          ? durations.reduce((sum, h) => sum + h, 0) / durations.length
          : null;
      return {
        reviewerId,
        reviewerName: empById.get(reviewerId)?.name ?? 'Reviewer',
        pendingCount: pendingByReviewer.get(reviewerId) ?? 0,
        overduePendingCount: overduePendingByReviewer.get(reviewerId) ?? 0,
        decisionsCount: decisionCountByReviewer.get(reviewerId) ?? 0,
        measuredDecisionsCount: durations.length,
        avgResponseHours: avg,
      };
    })
    .sort((a, b) => b.pendingCount - a.pendingCount || b.decisionsCount - a.decisionsCount);

  const overallAvgHours =
    allDurations.length > 0
      ? allDurations.reduce((sum, h) => sum + h, 0) / allDurations.length
      : null;

  return {
    overallAvgHours,
    measuredDecisions: allDurations.length,
    totalDecisions,
    totalPending,
    overduePending,
    closedIncompleteCount,
    rows,
  };
}

export type BulkApprovalAction = 'approve' | 'return';

export interface BulkEligibilityResult {
  eligible: boolean;
  reason?: 'closed_incomplete' | 'permission_denied' | 'open_subtasks' | 'blocked_dependency';
  detail?: string;
}

export function getTaskBulkEligibility(
  task: TaskRecord,
  allTasks: TaskRecord[],
  action: BulkApprovalAction,
  role: UserRole,
  actorId: string,
  options?: { permissionMatrix?: PermissionMatrix; allowMultiLevelApproval?: boolean }
): BulkEligibilityResult {
  if (isClosedIncompleteTask(task)) {
    return {
      eligible: false,
      reason: 'closed_incomplete',
      detail: `${task.id} is already Closed But Incomplete.`,
    };
  }
  const canAct = canPerformWorkflowAction(task, action, role, actorId, options);
  if (!canAct) {
    return {
      eligible: false,
      reason: 'permission_denied',
      detail: `${task.id} cannot be ${action === 'approve' ? 'approved' : 'returned'} from "${task.status}" by your role.`,
    };
  }
  if (action === 'approve') {
    const subCheck = canCompleteTaskWithSubtasks(task);
    if (!subCheck.allowed) {
      return {
        eligible: false,
        reason: 'open_subtasks',
        detail: `${task.id} has ${subCheck.remaining} open checklist item(s).`,
      };
    }
    const depCheck = getDependencyState(task, allTasks);
    if (depCheck.isBlocked) {
      return {
        eligible: false,
        reason: 'blocked_dependency',
        detail: `${task.id} is blocked by ${depCheck.blockingTasks.map((b) => b.id).join(', ')}.`,
      };
    }
  }
  return { eligible: true };
}

export interface BulkApprovalDecisionResult {
  ok: boolean;
  error?: string;
  dataset: DemoDataset;
  succeededIds: string[];
  skipped: Array<{ taskId: string; reason: string }>;
}

/**
 * Applies a bulk Approve or Return decision across selected approval queue tasks.
 * Skips ineligible tasks cleanly while preserving atomic state updates for eligible items.
 */
export function applyBulkApprovalDecision(
  dataset: DemoDataset,
  params: {
    taskIds: string[];
    action: BulkApprovalAction;
    note: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    todayIso: string;
    timestamp: string;
    permissionMatrix?: PermissionMatrix;
    allowMultiLevelApproval?: boolean;
    requireReturnReason?: boolean;
  }
): BulkApprovalDecisionResult {
  const uniqueIds = Array.from(new Set(params.taskIds));
  if (uniqueIds.length === 0) {
    return {
      ok: false,
      error: 'Select at least one task first.',
      dataset,
      succeededIds: [],
      skipped: [],
    };
  }

  const cleanNote = params.note.trim();
  const requireReturnReason = params.requireReturnReason ?? true;
  if (params.action === 'return' && requireReturnReason && !cleanNote) {
    return {
      ok: false,
      error: 'A clear return reason is required before returning selected tasks.',
      dataset,
      succeededIds: [],
      skipped: [],
    };
  }

  let current = dataset;
  const succeededIds: string[] = [];
  const skipped: Array<{ taskId: string; reason: string }> = [];

  for (const taskId of uniqueIds) {
    const task = current.tasks.find((t) => t.id === taskId);
    if (!task) {
      skipped.push({ taskId, reason: 'Task record not found.' });
      continue;
    }
    const eligibility = getTaskBulkEligibility(
      task,
      current.tasks,
      params.action,
      params.actorRole,
      params.actorId,
      {
        permissionMatrix: params.permissionMatrix,
        allowMultiLevelApproval: params.allowMultiLevelApproval,
      }
    );
    if (!eligibility.eligible) {
      skipped.push({ taskId, reason: eligibility.detail ?? 'Not eligible for this bulk action.' });
      continue;
    }
    const res = applyTaskWorkflowTransition(current, {
      taskId,
      action: params.action,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      note: cleanNote,
      todayIso: params.todayIso,
      timestamp: params.timestamp,
      permissionMatrix: params.permissionMatrix,
      allowMultiLevelApproval: params.allowMultiLevelApproval,
      requireReturnReason,
    });
    if (!res.ok) {
      skipped.push({ taskId, reason: res.error ?? 'Transition failed.' });
      continue;
    }
    current = res.dataset;
    succeededIds.push(taskId);
  }

  if (succeededIds.length === 0) {
    return {
      ok: false,
      error: skipped[0]?.reason ?? 'None of the selected tasks were eligible.',
      dataset,
      succeededIds,
      skipped,
    };
  }

  return {
    ok: true,
    dataset: current,
    succeededIds,
    skipped,
  };
}

