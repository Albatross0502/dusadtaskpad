import type {
  ActivityLogRecord,
  DemoDataset,
  EmployeeRecord,
  NotificationRecord,
  TaskCommentRecord,
  TaskPriority,
  TaskRecord,
  UserRole,
} from '../types/domain';
import {
  createClosureEvent,
  extractTimeFromTimestamp,
  isClosedIncompleteTask,
} from './foundationSchema';
import { getAuthorisedTasksForRole } from './tasks';
import { isReviewerForTask } from './taskWorkspace';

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
  'Approved',
  'Approved & Verified',
  'Returned for Correction',
  'Closed But Incomplete',
  'Rejected / Marked Incomplete',
  'Task Reopened',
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
  employeeId?: string
): boolean {
  if (isClosedIncompleteTask(task)) {
    return false;
  }
  if (!isReviewerForTask(task, role, employeeId)) {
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
  filters: { query: string; action: string; departmentId: string }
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
  }
): { ok: boolean; error?: string; message?: string; dataset: DemoDataset } {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }
  if (!canRejectOrCloseIncomplete(existing, params.actorRole, params.actorId)) {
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
  const priorHistory = existing.closureHistory ?? [];
  const closureEvent = createClosureEvent({
    id: `CLS-${stampId}-${priorHistory.length + 1}`,
    closedById: params.actorId,
    closedByName: params.actorName,
    closedDate: params.todayIso,
    closedTime: closingTime,
    closureStatus: 'Closed But Incomplete',
    closureReason: cleanReason,
  });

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
  }
): { ok: boolean; error?: string; message?: string; dataset: DemoDataset } {
  const existing = dataset.tasks.find((t) => t.id === params.taskId);
  if (!existing) {
    return { ok: false, error: 'Task record not found.', dataset };
  }
  if (!isClosedIncompleteTask(existing)) {
    return { ok: false, error: 'This task is not marked Closed But Incomplete.', dataset };
  }
  if (!isReviewerForTask(existing, params.actorRole, params.actorId)) {
    return {
      ok: false,
      error: 'Only an authorised reviewer role can reopen an incomplete closed task.',
      dataset,
    };
  }

  const cleanNote = (params.note ?? '').trim();
  const stampId = Date.now();
  const updated: TaskRecord = {
    ...existing,
    status: 'In Progress',
    verifiedApproved: false,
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
