import type {
  ActivityLogRecord,
  ApprovalStageHistoryEntry,
  DemoDataset,
  NotificationRecord,
  TaskAttachmentRecord,
  TaskCommentAttachmentRef,
  TaskCommentRecord,
  TaskRecord,
  UserRole,
} from '../types/domain';
import type { PermissionMatrix } from './admin';

import {
  createClosureEvent,
  extractTimeFromTimestamp,
  isClosedIncompleteTask,
} from './foundationSchema';

export type TaskWorkflowAction =
  | 'start'
  | 'resume'
  | 'hold'
  | 'submit'
  | 'advance_stage'
  | 'approve'
  | 'return'
  | 'close_incomplete'
  | 'reopen';

export interface WorkflowActionMeta {
  action: TaskWorkflowAction;
  label: string;
  requiresReason: boolean;
  notePlaceholder: string;
  tone: 'primary' | 'secondary' | 'danger' | 'approve';
}

export const MAX_INLINE_ATTACHMENT_BYTES = 350 * 1024; // 350 KB safe cap for LocalStorage preview

const REVIEWER_ROLES = new Set<UserRole>([
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'reviewer',
]);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function getTaskApprovalChain(task: TaskRecord): string[] {
  return task.approvalChain && task.approvalChain.length > 0
    ? task.approvalChain
    : ['Department Manager'];
}

export function getNormalizedApprovalStageIndex(task: TaskRecord): number {
  const chain = getTaskApprovalChain(task);
  const raw = task.currentApprovalStage ?? 0;
  if (!Number.isFinite(raw) || raw < 0) {
    return 0;
  }
  return Math.min(Math.floor(raw), chain.length - 1);
}

export function hasNextApprovalStage(task: TaskRecord): boolean {
  const chain = getTaskApprovalChain(task);
  if (chain.length <= 1) {
    return false;
  }
  return getNormalizedApprovalStageIndex(task) < chain.length - 1;
}

export function isReviewerForTask(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string,
  permissionMatrix?: PermissionMatrix,
  employeeDepartmentId?: string
): boolean {
  if (role === 'director' || role === 'super_admin') {
    return permissionMatrix ? Boolean(permissionMatrix[role]?.approve_tasks) : true;
  }
  const sameDept = !employeeDepartmentId || task.departmentId === employeeDepartmentId;
  const isAssignedReviewer = Boolean(employeeId && task.reviewerId === employeeId);
  if (permissionMatrix) {
    if (permissionMatrix[role]?.approve_tasks && (sameDept || isAssignedReviewer)) {
      return true;
    }
    return isAssignedReviewer && role !== 'employee';
  }
  if (REVIEWER_ROLES.has(role) && (sameDept || isAssignedReviewer)) {
    return true;
  }
  return isAssignedReviewer;
}

export function isExecutorForTask(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string,
  employeeDepartmentId?: string
): boolean {
  if (role === 'director' || role === 'super_admin') {
    return true;
  }
  const sameDept = !employeeDepartmentId || task.departmentId === employeeDepartmentId;
  if (role === 'department_manager' && sameDept) {
    return true;
  }
  if (!employeeId) {
    return false;
  }
  return (
    task.assigneeId === employeeId ||
    task.additionalAssigneeIds.includes(employeeId) ||
    task.creatorId === employeeId ||
    (role === 'team_leader' && task.reviewerId === employeeId)
  );
}

export interface WorkflowPermissionOptions {
  permissionMatrix?: PermissionMatrix;
  allowMultiLevelApproval?: boolean;
  employeeDepartmentId?: string;
}

export function canPerformWorkflowAction(
  task: TaskRecord,
  action: TaskWorkflowAction,
  role: UserRole,
  employeeId?: string,
  options?: WorkflowPermissionOptions
): boolean {
  const canExecute = isExecutorForTask(task, role, employeeId, options?.employeeDepartmentId);
  const canReview = isReviewerForTask(
    task,
    role,
    employeeId,
    options?.permissionMatrix,
    options?.employeeDepartmentId
  );
  const sameDeptOrAdmin =
    role === 'director' ||
    role === 'super_admin' ||
    !options?.employeeDepartmentId ||
    task.departmentId === options.employeeDepartmentId ||
    Boolean(employeeId && task.reviewerId === employeeId);
  const canCloseIncomplete = options?.permissionMatrix
    ? Boolean(options.permissionMatrix[role]?.reject_incomplete) && sameDeptOrAdmin
    : canReview;
  const allowMultiLevel = options?.allowMultiLevelApproval ?? true;

  switch (action) {
    case 'start':
      return canExecute && (task.status === 'Assigned' || task.status === 'Not Started');
    case 'resume':
      return canExecute && task.status === 'On Hold';
    case 'hold':
      return (
        canExecute &&
        (task.status === 'Assigned' ||
          task.status === 'Not Started' ||
          task.status === 'In Progress' ||
          task.status === 'Changes Requested')
      );
    case 'submit':
      return (
        canExecute &&
        (task.status === 'Assigned' ||
          task.status === 'Not Started' ||
          task.status === 'In Progress' ||
          task.status === 'Changes Requested')
      );
    case 'advance_stage':
      return (
        allowMultiLevel &&
        canReview &&
        task.status === 'Under Review' &&
        !isClosedIncompleteTask(task) &&
        hasNextApprovalStage(task)
      );
    case 'approve':
      return (
        canReview &&
        !isClosedIncompleteTask(task) &&
        (task.status === 'Under Review' ||
          (task.status === 'Completed' && !task.verifiedApproved))
      );
    case 'return':
      return (
        canReview &&
        !isClosedIncompleteTask(task) &&
        (task.status === 'Under Review' || task.status === 'Completed')
      );
    case 'close_incomplete':
      return (
        canCloseIncomplete &&
        !isClosedIncompleteTask(task) &&
        (task.status === 'Under Review' ||
          task.status === 'Changes Requested' ||
          (task.status === 'Completed' && !task.verifiedApproved))
      );
    case 'reopen':
      return (
        (canReview || (isClosedIncompleteTask(task) && canCloseIncomplete)) &&
        (task.status === 'Completed' || isClosedIncompleteTask(task))
      );
    default:
      return false;
  }
}

export function getAvailableWorkflowActions(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string,
  options?: WorkflowPermissionOptions
): WorkflowActionMeta[] {
  const chain = getTaskApprovalChain(task);
  const stageIdx = getNormalizedApprovalStageIndex(task);
  const nextStageLabel = chain[stageIdx + 1] ?? '';

  const all: WorkflowActionMeta[] = [
    {
      action: 'start',
      label: 'Start Task',
      requiresReason: false,
      notePlaceholder: 'Optional kickoff note...',
      tone: 'primary',
    },
    {
      action: 'resume',
      label: 'Resume Task',
      requiresReason: false,
      notePlaceholder: 'Optional note on resuming work...',
      tone: 'primary',
    },
    {
      action: 'submit',
      label: task.status === 'Changes Requested' ? 'Resubmit for Review' : 'Submit for Review',
      requiresReason: false,
      notePlaceholder: 'Summary of work completed or evidence attached...',
      tone: 'primary',
    },
    {
      action: 'hold',
      label: 'Put On Hold',
      requiresReason: false,
      notePlaceholder: 'Reason for holding this task (optional)...',
      tone: 'secondary',
    },
    {
      action: 'advance_stage',
      label: nextStageLabel ? `Approve Stage → ${nextStageLabel}` : 'Approve Stage',
      requiresReason: false,
      notePlaceholder: 'Optional stage review remarks...',
      tone: 'approve',
    },
    {
      action: 'approve',
      label:
        task.status === 'Completed' && !task.verifiedApproved
          ? 'Verify & Approve'
          : hasNextApprovalStage(task) && (options?.allowMultiLevelApproval ?? true)
            ? 'Final Approve & Complete'
            : 'Approve & Complete',
      requiresReason: false,
      notePlaceholder: 'Optional approval remarks...',
      tone: 'approve',
    },
    {
      action: 'return',
      label: 'Return for Correction',
      requiresReason: true,
      notePlaceholder: 'Explain what needs correction (English or Hindi)...',
      tone: 'danger',
    },
    {
      action: 'close_incomplete',
      label: 'Close But Incomplete',
      requiresReason: true,
      notePlaceholder: 'Mandatory reason for closing as Closed But Incomplete (English or Hindi)...',
      tone: 'danger',
    },
    {
      action: 'reopen',
      label: 'Reopen Task',
      requiresReason: false,
      notePlaceholder: isClosedIncompleteTask(task)
        ? 'Reason for reopening this incomplete task...'
        : 'Reason for reopening this completed task...',
      tone: 'secondary',
    },
  ];

  return all.filter((item) => canPerformWorkflowAction(task, item.action, role, employeeId, options));
}

export interface WorkflowTransitionResult {
  ok: boolean;
  error?: string;
  dataset: DemoDataset;
  message?: string;
}

export function applyTaskWorkflowTransition(
  dataset: DemoDataset,
  params: {
    taskId: string;
    action: TaskWorkflowAction;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    note?: string;
    todayIso: string;
    timestamp: string;
    permissionMatrix?: PermissionMatrix;
    allowMultiLevelApproval?: boolean;
    requireReturnReason?: boolean;
  }
): WorkflowTransitionResult {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }

  if (
    !canPerformWorkflowAction(existing, params.action, params.actorRole, params.actorId, {
      permissionMatrix: params.permissionMatrix,
      allowMultiLevelApproval: params.allowMultiLevelApproval,
    })
  ) {
    return {
      ok: false,
      error: 'Your simulated role cannot perform this workflow action right now.',
      dataset,
    };
  }

  const cleanNote = (params.note ?? '').trim();
  const requireReturn = params.requireReturnReason ?? true;
  if (params.action === 'return' && requireReturn && !cleanNote) {
    return {
      ok: false,
      error: 'A clear return reason is required when returning a task for correction.',
      dataset,
    };
  }
  if (params.action === 'close_incomplete' && !cleanNote) {
    return {
      ok: false,
      error: 'A clear reason is required when closing a task as Closed But Incomplete.',
      dataset,
    };
  }

  let updated: TaskRecord = { ...existing };
  let actionLabel = '';
  let detail = '';
  let message = '';
  let notifyUserId: string | null = null;
  let notifyCategory = 'Task updated';
  let notifyMessage = '';

  const stampId = Date.now();
  const closingTime = extractTimeFromTimestamp(params.timestamp);

  switch (params.action) {
    case 'start':
      updated = {
        ...existing,
        status: 'In Progress',
        progressPercent: existing.progressPercent > 0 ? existing.progressPercent : 10,
      };
      actionLabel = 'Task Started';
      detail = `${existing.id} moved to In Progress${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} is now In Progress.`;
      break;

    case 'resume':
      updated = {
        ...existing,
        status: 'In Progress',
        closedIncomplete: false,
        rejectedReason: undefined,
        rejectedAt: undefined,
        rejectedById: undefined,
      };
      actionLabel = 'Task Resumed';
      detail = `${existing.id} resumed from On Hold${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} resumed and moved to In Progress.`;
      break;

    case 'hold':
      updated = {
        ...existing,
        status: 'On Hold',
      };
      actionLabel = 'Placed On Hold';
      detail = `${existing.id} placed On Hold${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} placed On Hold.`;
      break;

    case 'submit':
      updated = {
        ...existing,
        status: 'Under Review',
        progressPercent: 100,
        submittedAt: params.todayIso,
        verifiedApproved: false,
        returnReason: undefined,
        closedIncomplete: false,
        rejectedReason: undefined,
        rejectedAt: undefined,
        rejectedById: undefined,
      };
      actionLabel = existing.status === 'Changes Requested' ? 'Resubmitted for Review' : 'Submitted for Review';
      detail = `${existing.id} submitted for review${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} submitted for review.`;
      notifyUserId = existing.reviewerId;
      notifyCategory = 'Task submitted';
      notifyMessage = `${existing.id} (${existing.title}) was submitted by ${params.actorName} for review.`;
      break;

    case 'advance_stage': {
      const chain = getTaskApprovalChain(existing);
      const currentIdx = getNormalizedApprovalStageIndex(existing);
      const nextIdx = Math.min(currentIdx + 1, chain.length - 1);
      const currentStageLabel = chain[currentIdx] ?? 'Reviewer';
      const nextStageLabel = chain[nextIdx] ?? 'Final Reviewer';
      const priorStageHistory = existing.approvalStageHistory ?? [];
      const stageEntry: ApprovalStageHistoryEntry = {
        id: `STG-${stampId}-${priorStageHistory.length + 1}`,
        stageIndex: currentIdx,
        stageLabel: currentStageLabel,
        decision: 'approved',
        actorId: params.actorId,
        actorName: params.actorName,
        decidedAt: params.timestamp,
        note: cleanNote || undefined,
      };
      updated = {
        ...existing,
        status: 'Under Review',
        verifiedApproved: false,
        currentApprovalStage: nextIdx,
        approvalStageHistory: [...priorStageHistory, stageEntry],
      };
      actionLabel = 'Approval Stage Advanced';
      detail = `${existing.id} approved stage "${currentStageLabel}" (${currentIdx + 1}/${chain.length}) and moved to "${nextStageLabel}"${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} moved to stage ${nextIdx + 1}/${chain.length} (${nextStageLabel}).`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Approval stage advanced';
      notifyMessage = `${existing.id} passed "${currentStageLabel}" review and is now awaiting "${nextStageLabel}".`;
      break;
    }

    case 'approve': {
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
        closureStatus: 'Completed',
        closureReason: cleanNote || undefined,
      });
      const stageEntry: ApprovalStageHistoryEntry = {
        id: `STG-${stampId}-${priorStageHistory.length + 1}`,
        stageIndex: chain.length - 1,
        stageLabel: chain[chain.length - 1] ?? chain[currentIdx] ?? 'Final Reviewer',
        decision: 'approved',
        actorId: params.actorId,
        actorName: params.actorName,
        decidedAt: params.timestamp,
        note: cleanNote || undefined,
      };
      updated = {
        ...existing,
        status: 'Completed',
        progressPercent: 100,
        completedAt: existing.completedAt ?? params.todayIso,
        verifiedApproved: true,
        returnReason: undefined,
        closedIncomplete: false,
        rejectedReason: undefined,
        rejectedAt: undefined,
        rejectedById: undefined,
        closedById: closureEvent.closedById,
        closedByName: closureEvent.closedByName,
        closedDate: closureEvent.closedDate,
        closedTime: closureEvent.closedTime,
        closureStatus: 'Completed',
        closureReason: closureEvent.closureReason,
        closureHistory: [...priorHistory, closureEvent],
        currentApprovalStage: chain.length - 1,
        approvalStageHistory: [...priorStageHistory, stageEntry],
      };
      actionLabel = 'Approved & Verified';
      detail = `${existing.id} approved and marked verified by ${params.actorName}${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} approved and verified.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task approved';
      notifyMessage = `${existing.id} (${existing.title}) was approved by ${params.actorName}.`;
      break;
    }

    case 'return': {
      const chain = getTaskApprovalChain(existing);
      const currentIdx = getNormalizedApprovalStageIndex(existing);
      const priorStageHistory = existing.approvalStageHistory ?? [];
      const stageEntry: ApprovalStageHistoryEntry = {
        id: `STG-${stampId}-${priorStageHistory.length + 1}`,
        stageIndex: currentIdx,
        stageLabel: chain[currentIdx] ?? 'Reviewer',
        decision: 'returned',
        actorId: params.actorId,
        actorName: params.actorName,
        decidedAt: params.timestamp,
        note: cleanNote || undefined,
      };
      updated = {
        ...existing,
        status: 'Changes Requested',
        verifiedApproved: false,
        returnReason: cleanNote || undefined,
        closedIncomplete: false,
        rejectedReason: undefined,
        rejectedAt: undefined,
        rejectedById: undefined,
        currentApprovalStage: currentIdx,
        approvalStageHistory: [...priorStageHistory, stageEntry],
      };
      actionLabel = 'Returned for Correction';
      detail = `${existing.id} returned for correction at "${stageEntry.stageLabel}"${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} returned for correction with feedback.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task returned';
      notifyMessage = `${existing.id} was returned by ${params.actorName}${cleanNote ? `: ${cleanNote}` : '.'}`;
      break;
    }

    case 'close_incomplete': {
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
        closureReason: cleanNote,
      });
      const stageEntry: ApprovalStageHistoryEntry = {
        id: `STG-${stampId}-${priorStageHistory.length + 1}`,
        stageIndex: currentIdx,
        stageLabel: chain[currentIdx] ?? 'Reviewer',
        decision: 'closed_incomplete',
        actorId: params.actorId,
        actorName: params.actorName,
        decidedAt: params.timestamp,
        note: cleanNote,
      };
      updated = {
        ...existing,
        status: 'Closed But Incomplete',
        verifiedApproved: false,
        closedIncomplete: true,
        rejectedReason: cleanNote,
        rejectedAt: params.todayIso,
        rejectedById: params.actorId,
        closedById: closureEvent.closedById,
        closedByName: closureEvent.closedByName,
        closedDate: closureEvent.closedDate,
        closedTime: closureEvent.closedTime,
        closureStatus: 'Closed But Incomplete',
        closureReason: cleanNote,
        closureHistory: [...priorHistory, closureEvent],
        currentApprovalStage: currentIdx,
        approvalStageHistory: [...priorStageHistory, stageEntry],
      };
      actionLabel = 'Closed But Incomplete';
      detail = `${existing.id} closed as Closed But Incomplete by ${params.actorName} — ${cleanNote}`;
      message = `${existing.id} closed as Closed But Incomplete.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task closed incomplete';
      notifyMessage = `${existing.id} (${existing.title}) was closed as Closed But Incomplete by ${params.actorName}: ${cleanNote}`;
      break;
    }

    case 'reopen': {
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
      updated = {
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
      actionLabel = 'Task Reopened';
      detail = `${existing.id} reopened to In Progress${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} reopened and moved to In Progress.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task reopened';
      notifyMessage = `${existing.id} (${existing.title}) was reopened by ${params.actorName}.`;
      break;
    }
  }
  const nextActivities: ActivityLogRecord[] = [
    {
      id: `ACT-${stampId}`,
      taskId: existing.id,
      actorId: params.actorId,
      actorName: params.actorName,
      departmentId: existing.departmentId,
      action: actionLabel,
      detail,
      timestamp: params.timestamp,
    },
    ...dataset.activities,
  ];

  const nextComments: TaskCommentRecord[] = cleanNote
    ? [
        ...dataset.comments,
        {
          id: `CMT-${stampId}`,
          taskId: existing.id,
          authorId: params.actorId,
          authorName: params.actorName,
          body: `[${actionLabel}] ${cleanNote}`,
          createdAt: params.timestamp,
        },
      ]
    : dataset.comments;

  const nextNotifications: NotificationRecord[] =
    notifyUserId && notifyUserId !== params.actorId
      ? [
          {
            id: `NTF-${stampId}`,
            userId: notifyUserId,
            category: notifyCategory,
            message: notifyMessage,
            taskId: existing.id,
            read: false,
            createdAt: params.timestamp,
          },
          ...dataset.notifications,
        ]
      : dataset.notifications;

  return {
    ok: true,
    message,
    dataset: {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === existing.id ? updated : t)),
      activities: nextActivities,
      comments: nextComments,
      notifications: nextNotifications,
    },
  };
}

export function applyTaskProgressUpdate(
  dataset: DemoDataset,
  params: {
    taskId: string;
    progressPercent: number;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): DemoDataset {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return dataset;
  }
  const clamped = Math.max(0, Math.min(100, Math.round(params.progressPercent)));
  const updated: TaskRecord = {
    ...existing,
    progressPercent: clamped,
    status:
      clamped > 0 && (existing.status === 'Assigned' || existing.status === 'Not Started')
        ? 'In Progress'
        : existing.status,
  };

  return {
    ...dataset,
    tasks: dataset.tasks.map((t) => (t.id === existing.id ? updated : t)),
    activities: [
      {
        id: `ACT-${Date.now()}`,
        taskId: existing.id,
        actorId: params.actorId,
        actorName: params.actorName,
        departmentId: existing.departmentId,
        action: 'Progress Updated',
        detail: `Updated completion progress from ${existing.progressPercent}% to ${clamped}%.`,
        timestamp: params.timestamp,
      },
      ...dataset.activities,
    ],
  };
}

export interface AddTaskCommentOptions {
  parentCommentId?: string | null;
  mentionedEmployeeIds?: string[];
  attachmentRefs?: TaskCommentAttachmentRef[];
}

export function addTaskComment(
  dataset: DemoDataset,
  params: {
    taskId: string;
    authorId: string;
    authorName: string;
    body: string;
    timestamp: string;
  } & AddTaskCommentOptions
): { ok: boolean; error?: string; dataset: DemoDataset; commentId?: string } {
  const cleanBody = params.body.trim();
  const hasAttachments = Boolean(params.attachmentRefs && params.attachmentRefs.length > 0);
  if (!cleanBody && !hasAttachments) {
    return {
      ok: false,
      error: 'Please enter a comment before posting.',
      dataset,
    };
  }
  const task = dataset.tasks.find((t) => t.id === params.taskId);
  if (!task) {
    return { ok: false, error: 'Task not found.', dataset };
  }

  const stamp = Date.now();
  const commentId = `CMT-${stamp}`;
  const validParent =
    params.parentCommentId &&
    dataset.comments.some(
      (c) => c.id === params.parentCommentId && c.taskId === task.id
    )
      ? params.parentCommentId
      : null;

  const validMentions = Array.from(
    new Set(
      (params.mentionedEmployeeIds ?? []).filter(
        (id) => id !== params.authorId && dataset.employees.some((e) => e.id === id)
      )
    )
  );

  const validRefs = (params.attachmentRefs ?? []).filter(
    (ref) => ref.attachmentId && ref.name
  );

  const recipientId =
    params.authorId === task.assigneeId ? task.reviewerId : task.assigneeId;

  const newComment: TaskCommentRecord = {
    id: commentId,
    taskId: task.id,
    authorId: params.authorId,
    authorName: params.authorName,
    body: cleanBody || '(Shared attachment)',
    createdAt: params.timestamp,
    ...(validParent ? { parentCommentId: validParent } : {}),
    ...(validMentions.length > 0 ? { mentionedEmployeeIds: validMentions } : {}),
    ...(validRefs.length > 0 ? { attachmentRefs: validRefs } : {}),
  };

  const snippetSource = cleanBody || validRefs.map((r) => r.name).join(', ');
  const summaryParts: string[] = [];
  if (validParent) {
    summaryParts.push('Reply');
  }
  if (validMentions.length > 0) {
    summaryParts.push(`${validMentions.length} @mention${validMentions.length === 1 ? '' : 's'}`);
  }
  if (validRefs.length > 0) {
    summaryParts.push(`${validRefs.length} file link${validRefs.length === 1 ? '' : 's'}`);
  }
  const suffix = summaryParts.length > 0 ? ` [${summaryParts.join(', ')}]` : '';

  const newActivity: ActivityLogRecord = {
    id: `ACT-${stamp}`,
    taskId: task.id,
    actorId: params.authorId,
    actorName: params.authorName,
    departmentId: task.departmentId,
    action: validParent ? 'Comment Reply Added' : 'Comment Added',
    detail:
      (snippetSource.length > 90
        ? `${snippetSource.slice(0, 90)}…`
        : snippetSource) + suffix,
    timestamp: params.timestamp,
  };

  const notifiedUsers = new Set<string>();
  const createdNotifications: NotificationRecord[] = [];
  let ntfSeq = 0;

  for (const mentionedId of validMentions) {
    if (mentionedId !== params.authorId && !notifiedUsers.has(mentionedId)) {
      notifiedUsers.add(mentionedId);
      ntfSeq += 1;
      createdNotifications.push({
        id: `NTF-${stamp}-M${ntfSeq}`,
        userId: mentionedId,
        category: 'New comment',
        message: `${params.authorName} mentioned you in ${task.id}.`,
        taskId: task.id,
        read: false,
        createdAt: params.timestamp,
      });
    }
  }

  if (
    recipientId &&
    recipientId !== params.authorId &&
    !notifiedUsers.has(recipientId)
  ) {
    notifiedUsers.add(recipientId);
    createdNotifications.push({
      id: `NTF-${stamp}`,
      userId: recipientId,
      category: 'New comment',
      message: `${params.authorName} ${validParent ? 'replied on' : 'commented on'} ${task.id}.`,
      taskId: task.id,
      read: false,
      createdAt: params.timestamp,
    });
  }

  return {
    ok: true,
    commentId,
    dataset: {
      ...dataset,
      comments: [...dataset.comments, newComment],
      activities: [newActivity, ...dataset.activities],
      notifications:
        createdNotifications.length > 0
          ? [...createdNotifications, ...dataset.notifications]
          : dataset.notifications,
    },
  };
}

export function getTaskAttachments(task: TaskRecord): TaskAttachmentRecord[] {
  const list = task.attachments ? [...task.attachments] : [];
  if (list.length === 0 && task.attachmentMeta) {
    list.push({
      id: `ATT-LEGACY-${task.id}`,
      name: task.attachmentMeta.name,
      sizeBytes: task.attachmentMeta.sizeBytes,
      mimeType: task.attachmentMeta.mimeType,
      uploadedById: task.creatorId,
      uploadedByName: 'Task Creation Reference',
      uploadedAt: task.startDate,
      previewNote: 'Metadata reference attached during task creation.',
    });
  }
  return list;
}

export function addTaskAttachment(
  dataset: DemoDataset,
  params: {
    taskId: string;
    attachment: TaskAttachmentRecord;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): DemoDataset {
  const task = dataset.tasks.find((t) => t.id === params.taskId);
  if (!task) {
    return dataset;
  }
  const existing = getTaskAttachments(task);
  const nextAttachments = [...existing, params.attachment];

  return {
    ...dataset,
    tasks: dataset.tasks.map((t) =>
      t.id === task.id
        ? {
            ...t,
            attachments: nextAttachments,
            attachmentMeta: {
              name: params.attachment.name,
              sizeBytes: params.attachment.sizeBytes,
              mimeType: params.attachment.mimeType,
            },
          }
        : t
    ),
    activities: [
      {
        id: `ACT-${Date.now()}`,
        taskId: task.id,
        actorId: params.actorId,
        actorName: params.actorName,
        departmentId: task.departmentId,
        action: 'Attachment Added',
        detail: `Added ${params.attachment.name} (${formatFileSize(params.attachment.sizeBytes)}).`,
        timestamp: params.timestamp,
      },
      ...dataset.activities,
    ],
  };
}

export function removeTaskAttachment(
  dataset: DemoDataset,
  params: {
    taskId: string;
    attachmentId: string;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): DemoDataset {
  const task = dataset.tasks.find((t) => t.id === params.taskId);
  if (!task) {
    return dataset;
  }
  const current = getTaskAttachments(task);
  const target = current.find((a) => a.id === params.attachmentId);
  if (!target) {
    return dataset;
  }
  const remaining = current.filter((a) => a.id !== params.attachmentId);
  const latest = remaining[remaining.length - 1];

  return {
    ...dataset,
    tasks: dataset.tasks.map((t) =>
      t.id === task.id
        ? {
            ...t,
            attachments: remaining,
            attachmentMeta: latest
              ? {
                  name: latest.name,
                  sizeBytes: latest.sizeBytes,
                  mimeType: latest.mimeType,
                }
              : null,
          }
        : t
    ),
    activities: [
      {
        id: `ACT-${Date.now()}`,
        taskId: task.id,
        actorId: params.actorId,
        actorName: params.actorName,
        departmentId: task.departmentId,
        action: 'Attachment Removed',
        detail: `Removed ${target.name}.`,
        timestamp: params.timestamp,
      },
      ...dataset.activities,
    ],
  };
}

export function getTaskComments(dataset: DemoDataset, taskId: string): TaskCommentRecord[] {
  return dataset.comments.filter((c) => c.taskId === taskId);
}

export function getTaskActivities(dataset: DemoDataset, taskId: string): ActivityLogRecord[] {
  return dataset.activities.filter((a) => a.taskId === taskId);
}

export interface ApprovalStageItem {
  label: string;
  state: 'done' | 'active' | 'returned' | 'closed_incomplete' | 'upcoming';
}

export function getApprovalStages(task: TaskRecord): ApprovalStageItem[] {
  const chain = getTaskApprovalChain(task);
  const currentIdx = getNormalizedApprovalStageIndex(task);

  return chain.map((label, index) => {
    if (isClosedIncompleteTask(task)) {
      if (index < currentIdx) {
        return { label, state: 'done' };
      }
      if (index === currentIdx) {
        return { label, state: 'closed_incomplete' };
      }
      return { label, state: 'upcoming' };
    }
    if (task.verifiedApproved) {
      return { label, state: 'done' };
    }
    if (task.status === 'Completed' && !task.verifiedApproved) {
      return {
        label,
        state: index === chain.length - 1 ? 'active' : 'done',
      };
    }
    if (task.status === 'Under Review') {
      return {
        label,
        state:
          index < currentIdx
            ? 'done'
            : index === currentIdx
              ? 'active'
              : 'upcoming',
      };
    }
    if (task.status === 'Changes Requested') {
      return {
        label,
        state:
          index < currentIdx
            ? 'done'
            : index === currentIdx
              ? 'returned'
              : 'upcoming',
      };
    }
    return { label, state: 'upcoming' };
  });
}
