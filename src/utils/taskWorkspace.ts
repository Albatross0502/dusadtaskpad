import type {
  ActivityLogRecord,
  DemoDataset,
  NotificationRecord,
  TaskAttachmentRecord,
  TaskCommentRecord,
  TaskRecord,
  UserRole,
} from '../types/domain';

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

export function isReviewerForTask(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string
): boolean {
  if (REVIEWER_ROLES.has(role)) {
    return true;
  }
  return Boolean(employeeId && task.reviewerId === employeeId);
}

export function isExecutorForTask(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string
): boolean {
  if (role === 'director' || role === 'super_admin' || role === 'department_manager') {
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

export function canPerformWorkflowAction(
  task: TaskRecord,
  action: TaskWorkflowAction,
  role: UserRole,
  employeeId?: string
): boolean {
  const canExecute = isExecutorForTask(task, role, employeeId);
  const canReview = isReviewerForTask(task, role, employeeId);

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
    case 'approve':
      return (
        canReview &&
        (task.status === 'Under Review' ||
          (task.status === 'Completed' && !task.verifiedApproved))
      );
    case 'return':
      return (
        canReview &&
        (task.status === 'Under Review' || task.status === 'Completed')
      );
    case 'close_incomplete':
      return (
        canReview &&
        !isClosedIncompleteTask(task) &&
        (task.status === 'Under Review' ||
          task.status === 'Changes Requested' ||
          (task.status === 'Completed' && !task.verifiedApproved))
      );
    case 'reopen':
      return canReview && (task.status === 'Completed' || isClosedIncompleteTask(task));
    default:
      return false;
  }
}

export function getAvailableWorkflowActions(
  task: TaskRecord,
  role: UserRole,
  employeeId?: string
): WorkflowActionMeta[] {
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
      action: 'approve',
      label: task.status === 'Completed' && !task.verifiedApproved ? 'Verify & Approve' : 'Approve & Complete',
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

  return all.filter((item) => canPerformWorkflowAction(task, item.action, role, employeeId));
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
  }
): WorkflowTransitionResult {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }

  if (!canPerformWorkflowAction(existing, params.action, params.actorRole, params.actorId)) {
    return {
      ok: false,
      error: 'Your simulated role cannot perform this workflow action right now.',
      dataset,
    };
  }

  const cleanNote = (params.note ?? '').trim();
  if (params.action === 'return' && !cleanNote) {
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

    case 'approve': {
      const priorHistory = existing.closureHistory ?? [];
      const closureEvent = createClosureEvent({
        id: `CLS-${stampId}-${priorHistory.length + 1}`,
        closedById: params.actorId,
        closedByName: params.actorName,
        closedDate: params.todayIso,
        closedTime: closingTime,
        closureStatus: 'Completed',
        closureReason: cleanNote || undefined,
      });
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
      };
      actionLabel = 'Approved & Verified';
      detail = `${existing.id} approved and marked verified by ${params.actorName}${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} approved and verified.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task approved';
      notifyMessage = `${existing.id} (${existing.title}) was approved by ${params.actorName}.`;
      break;
    }

    case 'return':
      updated = {
        ...existing,
        status: 'Changes Requested',
        verifiedApproved: false,
        returnReason: cleanNote,
        closedIncomplete: false,
        rejectedReason: undefined,
        rejectedAt: undefined,
        rejectedById: undefined,
      };
      actionLabel = 'Returned for Correction';
      detail = `${existing.id} returned for correction — ${cleanNote}`;
      message = `${existing.id} returned for correction with feedback.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task returned';
      notifyMessage = `${existing.id} was returned by ${params.actorName}: ${cleanNote}`;
      break;

    case 'close_incomplete': {
      const priorHistory = existing.closureHistory ?? [];
      const closureEvent = createClosureEvent({
        id: `CLS-${stampId}-${priorHistory.length + 1}`,
        closedById: params.actorId,
        closedByName: params.actorName,
        closedDate: params.todayIso,
        closedTime: closingTime,
        closureStatus: 'Closed But Incomplete',
        closureReason: cleanNote,
      });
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
      };
      actionLabel = 'Closed But Incomplete';
      detail = `${existing.id} closed as Closed But Incomplete by ${params.actorName} — ${cleanNote}`;
      message = `${existing.id} closed as Closed But Incomplete.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task closed incomplete';
      notifyMessage = `${existing.id} (${existing.title}) was closed as Closed But Incomplete by ${params.actorName}: ${cleanNote}`;
      break;
    }

    case 'reopen':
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
        closureHistory: existing.closureHistory ?? [],
      };
      actionLabel = 'Task Reopened';
      detail = `${existing.id} reopened to In Progress${cleanNote ? ` — ${cleanNote}` : '.'}`;
      message = `${existing.id} reopened and moved to In Progress.`;
      notifyUserId = existing.assigneeId;
      notifyCategory = 'Task reopened';
      notifyMessage = `${existing.id} (${existing.title}) was reopened by ${params.actorName}.`;
      break;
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

export function addTaskComment(
  dataset: DemoDataset,
  params: {
    taskId: string;
    authorId: string;
    authorName: string;
    body: string;
    timestamp: string;
  }
): { ok: boolean; error?: string; dataset: DemoDataset } {
  const cleanBody = params.body.trim();
  if (!cleanBody) {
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
  const recipientId =
    params.authorId === task.assigneeId ? task.reviewerId : task.assigneeId;

  const newComment: TaskCommentRecord = {
    id: `CMT-${stamp}`,
    taskId: task.id,
    authorId: params.authorId,
    authorName: params.authorName,
    body: cleanBody,
    createdAt: params.timestamp,
  };

  const newActivity: ActivityLogRecord = {
    id: `ACT-${stamp}`,
    taskId: task.id,
    actorId: params.authorId,
    actorName: params.authorName,
    departmentId: task.departmentId,
    action: 'Comment Added',
    detail: cleanBody.length > 90 ? `${cleanBody.slice(0, 90)}…` : cleanBody,
    timestamp: params.timestamp,
  };

  const nextNotifications: NotificationRecord[] =
    recipientId && recipientId !== params.authorId
      ? [
          {
            id: `NTF-${stamp}`,
            userId: recipientId,
            category: 'New comment',
            message: `${params.authorName} commented on ${task.id}.`,
            taskId: task.id,
            read: false,
            createdAt: params.timestamp,
          },
          ...dataset.notifications,
        ]
      : dataset.notifications;

  return {
    ok: true,
    dataset: {
      ...dataset,
      comments: [...dataset.comments, newComment],
      activities: [newActivity, ...dataset.activities],
      notifications: nextNotifications,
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
  state: 'done' | 'active' | 'returned' | 'upcoming';
}

export function getApprovalStages(task: TaskRecord): ApprovalStageItem[] {
  const chain =
    task.approvalChain && task.approvalChain.length > 0
      ? task.approvalChain
      : ['Department Manager'];

  return chain.map((label, index) => {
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
        state: index === 0 ? 'active' : 'upcoming',
      };
    }
    if (task.status === 'Changes Requested') {
      return {
        label,
        state: index === 0 ? 'returned' : 'upcoming',
      };
    }
    return { label, state: 'upcoming' };
  });
}
