import type {
  ActivityLogRecord,
  AssignmentModel,
  DemoDataset,
  EmployeeRecord,
  NotificationRecord,
  RecurrenceFrequency,
  TaskAttachmentMeta,
  TaskCategory,
  TaskChecklistDraftItem,
  TaskChecklistHistoryEvent,
  TaskFieldChange,
  TaskFieldChangeEvent,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskSubtaskRecord,
  UserRole,
} from '../types/domain';
import type { PermissionMatrix } from './admin';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask, migrateLegacyTaskClosure } from './foundationSchema';
import { migrateDepartmentMaster } from './organisation';

export const DATASET_STORAGE_KEY = 'dusad_taskpad_dataset_v1';

export interface TaskFormInput {
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment: string;
  category: TaskCategory;
  taskType: string;
  priority: TaskPriority;
  startDate: string;
  dueDate: string;
  dueTime: string;
  assignmentModel: AssignmentModel;
  assigneeId: string;
  additionalAssigneeIds: string[];
  reviewerId: string;
  approvalChain: string[];
  recurrenceFrequency: 'None' | RecurrenceFrequency;
  requiredEvidence: string;
  attachmentMeta: TaskAttachmentMeta | null;
  notes: string;
  dependsOnTaskIds?: string[];
  checklistItems?: TaskChecklistDraftItem[];
}

export interface TaskFormErrors {
  title?: string;
  instructions?: string;
  departmentId?: string;
  startDate?: string;
  dueDate?: string;
  dueTime?: string;
  assigneeId?: string;
  reviewerId?: string;
}

export type TaskSortField = 'dueDate' | 'title' | 'priority' | 'status';
export type SortDirection = 'asc' | 'desc';

export const TASK_TYPE_OPTIONS = [
  'Operational',
  'Compliance',
  'Audit',
  'Reporting',
  'Maintenance',
  'Follow-up',
];

export const EVIDENCE_OPTIONS = [
  'File / Report Upload',
  'Written Summary',
  'Checklist Confirmation',
  'Photo Evidence',
  'None Required',
];

export const APPROVAL_CHAIN_OPTIONS = [
  'Team Leader',
  'Department Manager',
  'Authorised Reviewer',
  'Director',
];

export function validateTaskForm(
  input: TaskFormInput,
  employees?: EmployeeRecord[],
  options?: { isEditing?: boolean; existingAssigneeIds?: string[] }
): TaskFormErrors {
  const errors: TaskFormErrors = {};
  const title = input.title.trim();

  if (!title) {
    errors.title = 'Task title is required.';
  } else if (title.length < 5) {
    errors.title = 'Task title must be at least 5 characters.';
  } else if (title.length > 120) {
    errors.title = 'Task title must not exceed 120 characters.';
  }

  if (!input.instructions.trim()) {
    errors.instructions = 'Detailed task instructions are required.';
  }

  if (!input.departmentId) {
    errors.departmentId = 'Select a department.';
  }

  if (!input.startDate) {
    errors.startDate = 'Start date is required.';
  } else if (!isValidIsoDate(input.startDate)) {
    errors.startDate = 'Enter a valid start date.';
  }

  if (!input.dueDate) {
    errors.dueDate = 'Deadline date is required.';
  } else if (!isValidIsoDate(input.dueDate)) {
    errors.dueDate = 'Enter a valid deadline date.';
  } else if (
    isValidIsoDate(input.startDate) &&
    input.dueDate < input.startDate
  ) {
    errors.dueDate = 'Deadline date cannot be earlier than the start date.';
  }

  if (!input.dueTime) {
    errors.dueTime = 'Exact deadline time is required.';
  }

  if (!input.assigneeId) {
    errors.assigneeId = 'Select a primary assignee.';
  } else if (employees && employees.length > 0) {
    const existingSet = new Set(options?.existingAssigneeIds ?? []);
    const primary = employees.find((e) => e.id === input.assigneeId);
    if (primary?.archived && !(options?.isEditing && existingSet.has(primary.id))) {
      errors.assigneeId = `${primary.name} is archived and cannot receive new task assignments. Restore the employee first.`;
    }
    const archivedExtra = input.additionalAssigneeIds
      .map((id) => employees.find((e) => e.id === id))
      .find((e) => e?.archived && !(options?.isEditing && existingSet.has(e.id)));
    if (archivedExtra && !errors.assigneeId) {
      errors.assigneeId = `${archivedExtra.name} is archived and cannot receive new task assignments. Restore the employee first.`;
    }
  }

  if (!input.reviewerId) {
    errors.reviewerId = 'Select a reviewer.';
  }

  return errors;
}

export function generateNextTaskNumber(existingTasks: TaskRecord[]): number {
  let maxNum = 100;
  for (const task of existingTasks) {
    const match = /^TSK-(\d+)$/.exec(task.id);
    if (match) {
      const parsed = Number(match[1]);
      if (parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum + 1;
}

export const DEFAULT_MULTI_ASSIGNEE_MODEL: AssignmentModel = 'shared';

/**
 * Creates one task (single / shared) or separate individual tasks per assignee
 * when assignmentModel === 'individual'. Multi-assignee defaults to 'shared'
 * responsibility while keeping both 'shared' and 'individual' explicitly available.
 */
export function createTasksFromForm(
  input: TaskFormInput,
  creatorId: string,
  existingTasks: TaskRecord[],
  options?: { actorName?: string; createdAt?: string }
): TaskRecord[] {
  const nextStart = generateNextTaskNumber(existingTasks);
  const cleanedAdditional = Array.from(
    new Set(input.additionalAssigneeIds.filter((id) => id && id !== input.assigneeId))
  );
  const cleanChecklistDrafts = (input.checklistItems ?? [])
    .map((item) => ({
      title: item.title.trim(),
      description: item.description?.trim() || undefined,
    }))
    .filter((item) => item.title.length > 0);

  const buildChecklistForTask = (
    taskId: string
  ): { subtasks?: TaskSubtaskRecord[]; checklistHistory?: TaskChecklistHistoryEvent[] } => {
    if (cleanChecklistDrafts.length === 0) return {};
    const stamp = options?.createdAt ?? new Date().toISOString().slice(0, 16).replace('T', ' ');
    const actorName = options?.actorName ?? 'Task Creator';
    const subtasks: TaskSubtaskRecord[] = cleanChecklistDrafts.map((item, idx) => ({
      id: `sub-${taskId}-${idx + 1}-${Date.now()}`,
      title: item.title,
      description: item.description,
      completed: false,
      createdAt: stamp,
      createdById: creatorId,
      createdByName: actorName,
    }));
    const checklistHistory: TaskChecklistHistoryEvent[] = subtasks.map((sub, idx) => ({
      id: `CHK-${taskId}-${idx + 1}-${Date.now()}`,
      itemId: sub.id,
      itemTitle: sub.title,
      action: 'created',
      detail: sub.description ? `Created with task: ${sub.description}` : 'Created with task',
      actorId: creatorId,
      actorName,
      timestamp: stamp,
    }));
    return { subtasks, checklistHistory };
  };

  const sharedBase = {
    title: input.title.trim(),
    instructions: input.instructions.trim(),
    departmentId: input.departmentId,
    subDepartment: input.subDepartment.trim() || undefined,
    category: input.category,
    taskType: input.taskType,
    priority: input.priority,
    status: 'Assigned' as TaskStatus,
    creatorId,
    reviewerId: input.reviewerId,
    approvalChain: input.approvalChain,
    recurrenceFrequency: input.recurrenceFrequency,
    requiredEvidence: input.requiredEvidence,
    attachmentMeta: input.attachmentMeta,
    notes: input.notes.trim() || undefined,
    startDate: input.startDate,
    dueDate: input.dueDate,
    dueTime: input.dueTime,
    verifiedApproved: false,
    progressPercent: 0,
    dependsOnTaskIds: input.dependsOnTaskIds && input.dependsOnTaskIds.length > 0
      ? Array.from(new Set(input.dependsOnTaskIds))
      : undefined,
  };

  if (input.assignmentModel === 'individual' && cleanedAdditional.length > 0) {
    const allTargets = [input.assigneeId, ...cleanedAdditional];
    return allTargets.map((targetId, index) => {
      const taskId = `TSK-${nextStart + index}`;
      return {
        ...sharedBase,
        ...buildChecklistForTask(taskId),
        id: taskId,
        assignmentModel: 'individual',
        assigneeId: targetId,
        additionalAssigneeIds: [],
      };
    });
  }

  const taskId = `TSK-${nextStart}`;
  return [
    {
      ...sharedBase,
      ...buildChecklistForTask(taskId),
      id: taskId,
      assignmentModel:
        input.assignmentModel === 'shared' && cleanedAdditional.length > 0
          ? 'shared'
          : 'single',
      assigneeId: input.assigneeId,
      additionalAssigneeIds:
        input.assignmentModel === 'shared' ? cleanedAdditional : [],
    },
  ];
}

export function applyTaskUpdate(
  existing: TaskRecord,
  input: TaskFormInput
): TaskRecord {
  const cleanedAdditional = Array.from(
    new Set(input.additionalAssigneeIds.filter((id) => id && id !== input.assigneeId))
  );
  return {
    ...existing,
    title: input.title.trim(),
    instructions: input.instructions.trim(),
    departmentId: input.departmentId,
    subDepartment: input.subDepartment.trim() || undefined,
    category: input.category,
    taskType: input.taskType,
    priority: input.priority,
    assignmentModel:
      input.assignmentModel === 'shared' && cleanedAdditional.length > 0
        ? 'shared'
        : input.assignmentModel === 'individual'
          ? 'individual'
          : 'single',
    assigneeId: input.assigneeId,
    additionalAssigneeIds:
      input.assignmentModel === 'shared' ? cleanedAdditional : [],
    reviewerId: input.reviewerId,
    approvalChain: input.approvalChain,
    recurrenceFrequency: input.recurrenceFrequency,
    requiredEvidence: input.requiredEvidence,
    attachmentMeta: input.attachmentMeta,
    notes: input.notes.trim() || undefined,
    startDate: input.startDate,
    dueDate: input.dueDate,
    dueTime: input.dueTime,
    dependsOnTaskIds:
      input.dependsOnTaskIds !== undefined
        ? Array.from(new Set(input.dependsOnTaskIds.filter((id) => id !== existing.id)))
        : existing.dependsOnTaskIds,
    // Keep existing completion flags, timestamps, actor metadata & history untouched
    subtasks: existing.subtasks,
    checklistHistory: existing.checklistHistory,
  };
}

export const CRITICAL_EDIT_FIELDS = new Set<string>([
  'departmentId',
  'assigneeId',
  'additionalAssigneeIds',
  'assignmentModel',
  'reviewerId',
  'dueDate',
  'dueTime',
  'approvalChain',
]);

export function canEditTask(
  task: TaskRecord,
  role: UserRole,
  permissionMatrix: PermissionMatrix,
  employeeId?: string,
  employeeDepartmentId?: string
): boolean {
  const matrixAllowsAny = Boolean(permissionMatrix[role]?.edit_any_task);
  if (role === 'director' || role === 'super_admin') {
    return matrixAllowsAny;
  }
  const sameDept = !employeeDepartmentId || task.departmentId === employeeDepartmentId;
  const isCreator = Boolean(employeeId && task.creatorId === employeeId);
  const isVerifiedClosed = task.status === 'Completed' && task.verifiedApproved;
  if (role === 'reviewer') {
    return (matrixAllowsAny && sameDept) || (isCreator && !isVerifiedClosed);
  }
  if (role === 'department_manager' || role === 'team_leader') {
    return (matrixAllowsAny && sameDept) || (isCreator && !isVerifiedClosed);
  }
  return (matrixAllowsAny && sameDept) || (isCreator && !isVerifiedClosed);
}

export function buildTaskFormInput(task: TaskRecord): TaskFormInput {
  return {
    title: task.title,
    instructions: task.instructions,
    departmentId: task.departmentId,
    subDepartment: task.subDepartment ?? '',
    category: task.category,
    taskType: task.taskType ?? 'Operational',
    priority: task.priority,
    startDate: task.startDate,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    assignmentModel: task.assignmentModel,
    assigneeId: task.assigneeId,
    additionalAssigneeIds: [...task.additionalAssigneeIds],
    reviewerId: task.reviewerId,
    approvalChain: [...(task.approvalChain ?? ['Department Manager'])],
    recurrenceFrequency: task.recurrenceFrequency ?? 'None',
    requiredEvidence: task.requiredEvidence ?? 'Written Summary',
    attachmentMeta: task.attachmentMeta ? { ...task.attachmentMeta } : null,
    notes: task.notes ?? '',
    dependsOnTaskIds: task.dependsOnTaskIds ? [...task.dependsOnTaskIds] : [],
    checklistItems: (task.subtasks ?? []).map((sub) => ({
      id: sub.id,
      title: sub.title,
      description: sub.description,
    })),
  };
}

function sameStringList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((item, idx) => item === sortedB[idx]);
}

function sameAttachmentMeta(
  a: TaskAttachmentMeta | null,
  b: TaskAttachmentMeta | null
): boolean {
  if (!a && !b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.name === b.name && a.sizeBytes === b.sizeBytes && a.mimeType === b.mimeType;
}

function sameChecklistDrafts(
  a: TaskChecklistDraftItem[],
  b: TaskChecklistDraftItem[]
): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (item, idx) =>
      item.id === b[idx].id &&
      item.title.trim() === b[idx].title.trim() &&
      (item.description ?? '').trim() === (b[idx].description ?? '').trim()
  );
}

export function isTaskFormDirty(
  initial: TaskFormInput,
  current: TaskFormInput
): boolean {
  return (
    initial.title.trim() !== current.title.trim() ||
    initial.instructions.trim() !== current.instructions.trim() ||
    initial.departmentId !== current.departmentId ||
    initial.subDepartment.trim() !== current.subDepartment.trim() ||
    initial.category !== current.category ||
    initial.taskType !== current.taskType ||
    initial.priority !== current.priority ||
    initial.startDate !== current.startDate ||
    initial.dueDate !== current.dueDate ||
    initial.dueTime !== current.dueTime ||
    initial.assignmentModel !== current.assignmentModel ||
    initial.assigneeId !== current.assigneeId ||
    !sameStringList(initial.additionalAssigneeIds, current.additionalAssigneeIds) ||
    initial.reviewerId !== current.reviewerId ||
    !sameStringList(initial.approvalChain, current.approvalChain) ||
    initial.recurrenceFrequency !== current.recurrenceFrequency ||
    initial.requiredEvidence !== current.requiredEvidence ||
    !sameAttachmentMeta(initial.attachmentMeta, current.attachmentMeta) ||
    initial.notes.trim() !== current.notes.trim() ||
    !sameStringList(initial.dependsOnTaskIds ?? [], current.dependsOnTaskIds ?? []) ||
    !sameChecklistDrafts(initial.checklistItems ?? [], current.checklistItems ?? [])
  );
}

function formatDisplay(val: string | undefined | null): string {
  const clean = (val ?? '').trim();
  return clean.length > 0 ? clean : '—';
}

export function computeTaskFieldChanges(
  existing: TaskRecord,
  input: TaskFormInput,
  dataset: Pick<DemoDataset, 'departments' | 'employees'>
): TaskFieldChange[] {
  const deptName = (id: string) =>
    dataset.departments.find((d) => d.id === id)?.name ?? (id || '—');
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? (id || '—');
  const empList = (ids: string[]) =>
    ids.length > 0
      ? [...ids].sort().map((id) => empName(id)).join(', ')
      : '—';

  const normalizedModel: AssignmentModel =
    input.assignmentModel === 'shared' &&
    input.additionalAssigneeIds.filter((id) => id && id !== input.assigneeId).length > 0
      ? 'shared'
      : input.assignmentModel === 'individual'
        ? 'individual'
        : 'single';
  const normalizedAdditional =
    normalizedModel === 'shared'
      ? Array.from(new Set(input.additionalAssigneeIds.filter((id) => id && id !== input.assigneeId)))
      : [];

  const changes: TaskFieldChange[] = [];
  const check = (
    field: string,
    label: string,
    oldVal: string | undefined,
    newVal: string | undefined
  ) => {
    const o = formatDisplay(oldVal);
    const n = formatDisplay(newVal);
    if (o !== n) {
      changes.push({ field, label, oldValue: o, newValue: n });
    }
  };

  check('title', 'Title', existing.title, input.title.trim());
  check('instructions', 'Instructions', existing.instructions, input.instructions.trim());
  check('departmentId', 'Department', deptName(existing.departmentId), deptName(input.departmentId));
  check('subDepartment', 'Sub-Department', existing.subDepartment, input.subDepartment.trim());
  check('category', 'Category', existing.category, input.category);
  check('taskType', 'Task Type', existing.taskType ?? 'Operational', input.taskType);
  check('priority', 'Priority', existing.priority, input.priority);
  check('startDate', 'Start Date', existing.startDate, input.startDate);
  check('dueDate', 'Deadline Date', existing.dueDate, input.dueDate);
  check('dueTime', 'Deadline Time', existing.dueTime, input.dueTime);
  check('assignmentModel', 'Assignment Model', existing.assignmentModel, normalizedModel);
  check('assigneeId', 'Primary Assignee', empName(existing.assigneeId), empName(input.assigneeId));
  check(
    'additionalAssigneeIds',
    'Additional Assignees',
    empList(existing.additionalAssigneeIds),
    empList(normalizedAdditional)
  );
  check('reviewerId', 'Primary Reviewer', empName(existing.reviewerId), empName(input.reviewerId));
  check(
    'approvalChain',
    'Approval Sequence',
    (existing.approvalChain ?? ['Department Manager']).join(' → '),
    input.approvalChain.join(' → ')
  );
  check(
    'recurrenceFrequency',
    'Recurrence',
    existing.recurrenceFrequency ?? 'None',
    input.recurrenceFrequency
  );
  check(
    'requiredEvidence',
    'Required Evidence',
    existing.requiredEvidence ?? 'Written Summary',
    input.requiredEvidence
  );
  check(
    'attachmentMeta',
    'Attachment Reference',
    existing.attachmentMeta?.name ?? '',
    input.attachmentMeta?.name ?? ''
  );
  check('notes', 'Notes', existing.notes, input.notes.trim());
  check(
    'dependsOnTaskIds',
    'Dependencies',
    (existing.dependsOnTaskIds ?? []).slice().sort().join(', '),
    (input.dependsOnTaskIds ?? []).slice().sort().join(', ')
  );

  return changes;
}

export function hasCriticalTaskChanges(changes: TaskFieldChange[]): boolean {
  return changes.some((c) => CRITICAL_EDIT_FIELDS.has(c.field));
}

export interface AuditedTaskUpdateResult {
  dataset: DemoDataset;
  updatedTask: TaskRecord;
  changes: TaskFieldChange[];
  event: TaskFieldChangeEvent | null;
  notificationCount: number;
}

export function applyAuditedTaskUpdate(
  dataset: DemoDataset,
  params: {
    existing: TaskRecord;
    input: TaskFormInput;
    editorId: string;
    editorName: string;
    timestamp: string;
    reason?: string;
  }
): AuditedTaskUpdateResult {
  const { existing, input, editorId, editorName, timestamp } = params;
  const cleanReason = (params.reason ?? '').trim();
  const changes = computeTaskFieldChanges(existing, input, dataset);

  if (changes.length === 0) {
    return {
      dataset,
      updatedTask: existing,
      changes: [],
      event: null,
      notificationCount: 0,
    };
  }

  const stampId = Date.now();
  const event: TaskFieldChangeEvent = {
    id: `EDT-${stampId}`,
    editorId,
    editorName,
    changedAt: timestamp,
    reason: cleanReason || undefined,
    changes,
  };

  const baseUpdated = applyTaskUpdate(existing, input);
  // Strictly preserve existing uploaded attachments & workflow/closure history
  const updatedTask: TaskRecord = {
    ...baseUpdated,
    attachments: existing.attachments,
    editHistory: [event, ...(existing.editHistory ?? [])],
  };

  const summaryList = changes.map((c) => `${c.label}: ${c.oldValue} → ${c.newValue}`).join('; ');
  const detailText = `Edited ${existing.id} (${changes.length} ${
    changes.length === 1 ? 'field' : 'fields'
  }): ${summaryList}${cleanReason ? ` · Reason: ${cleanReason}` : ''}`;

  const activity: ActivityLogRecord = {
    id: `ACT-${stampId}`,
    taskId: existing.id,
    actorId: editorId,
    actorName: editorName,
    departmentId: updatedTask.departmentId,
    action: 'Task Edited',
    detail: detailText,
    timestamp,
  };

  // Notify affected assignees and reviewer (skipping the editor themselves)
  const recipientIds = new Set<string>();
  recipientIds.add(updatedTask.assigneeId);
  updatedTask.additionalAssigneeIds.forEach((id) => recipientIds.add(id));
  recipientIds.add(updatedTask.reviewerId);
  if (existing.assigneeId !== updatedTask.assigneeId) {
    recipientIds.add(existing.assigneeId);
  }
  if (existing.reviewerId !== updatedTask.reviewerId) {
    recipientIds.add(existing.reviewerId);
  }
  recipientIds.delete(editorId);

  const changedLabels = changes.map((c) => c.label).join(', ');
  const newNotifications: NotificationRecord[] = Array.from(recipientIds).map((userId, idx) => {
    let message = `${editorName} updated ${existing.id} (${changedLabels}).`;
    let category = 'Task edited';
    if (existing.assigneeId !== updatedTask.assigneeId && userId === existing.assigneeId) {
      category = 'Task reassigned';
      message = `${existing.id} was reassigned away from you by ${editorName}.`;
    } else if (existing.assigneeId !== updatedTask.assigneeId && userId === updatedTask.assigneeId) {
      category = 'Task reassigned';
      message = `${existing.id} (${updatedTask.title}) was assigned to you by ${editorName}.`;
    } else if (
      changes.some((c) => c.field === 'dueDate' || c.field === 'dueTime')
    ) {
      category = 'Deadline changed';
      message = `${existing.id} deadline updated to ${updatedTask.dueDate} ${updatedTask.dueTime} by ${editorName}.`;
    }
    return {
      id: `NTF-${stampId}-${idx}`,
      userId,
      category,
      message,
      taskId: existing.id,
      read: false,
      createdAt: timestamp,
    };
  });

  return {
    dataset: {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === existing.id ? updatedTask : t)),
      activities: [activity, ...dataset.activities],
      notifications: [...newNotifications, ...dataset.notifications],
    },
    updatedTask,
    changes,
    event,
    notificationCount: newNotifications.length,
  };
}

export function duplicateTaskRecord(
  dataset: DemoDataset,
  params: {
    sourceTask: TaskRecord;
    actorId: string;
    actorName: string;
    timestamp: string;
  }
): { dataset: DemoDataset; duplicatedTask: TaskRecord } {
  const { sourceTask, actorId, actorName, timestamp } = params;
  const nextNum = generateNextTaskNumber(dataset.tasks);
  const newId = `TSK-${nextNum}`;
  const cleanTitle = sourceTask.title.endsWith('(Copy)')
    ? sourceTask.title
    : `${sourceTask.title} (Copy)`;

  const duplicatedTask: TaskRecord = {
    id: newId,
    title: cleanTitle,
    instructions: sourceTask.instructions,
    departmentId: sourceTask.departmentId,
    subDepartment: sourceTask.subDepartment,
    category: sourceTask.category,
    taskType: sourceTask.taskType,
    priority: sourceTask.priority,
    status: 'Assigned',
    assignmentModel: sourceTask.assignmentModel,
    creatorId: actorId,
    assigneeId: sourceTask.assigneeId,
    additionalAssigneeIds: [...sourceTask.additionalAssigneeIds],
    reviewerId: sourceTask.reviewerId,
    approvalChain: sourceTask.approvalChain ? [...sourceTask.approvalChain] : undefined,
    recurrenceFrequency: sourceTask.recurrenceFrequency,
    requiredEvidence: sourceTask.requiredEvidence,
    attachmentMeta: null,
    attachments: [],
    notes: sourceTask.notes,
    startDate: sourceTask.startDate,
    dueDate: sourceTask.dueDate,
    dueTime: sourceTask.dueTime,
    verifiedApproved: false,
    progressPercent: 0,
    closureHistory: [],
    editHistory: [],
  };

  const stampId = Date.now();
  const activity: ActivityLogRecord = {
    id: `ACT-${stampId}`,
    taskId: newId,
    actorId,
    actorName,
    departmentId: duplicatedTask.departmentId,
    action: 'Task Duplicated',
    detail: `Duplicated ${sourceTask.id} into new task ${newId}: ${duplicatedTask.title} (clean history, no prior comments or attachments copied).`,
    timestamp,
  };

  const notifications: NotificationRecord[] =
    duplicatedTask.assigneeId && duplicatedTask.assigneeId !== actorId
      ? [
          {
            id: `NTF-${stampId}`,
            userId: duplicatedTask.assigneeId,
            category: 'Task assigned',
            message: `${actorName} assigned duplicated task ${newId} (${duplicatedTask.title}) to you.`,
            taskId: newId,
            read: false,
            createdAt: timestamp,
          },
          ...dataset.notifications,
        ]
      : dataset.notifications;

  return {
    dataset: {
      ...dataset,
      tasks: [duplicatedTask, ...dataset.tasks],
      activities: [activity, ...dataset.activities],
      notifications,
    },
    duplicatedTask,
  };
}

export function getAuthorisedTasksForRole(
  tasks: TaskRecord[],
  role: UserRole,
  employee?: EmployeeRecord
): TaskRecord[] {
  if (role === 'director' || role === 'super_admin') {
    return tasks;
  }
  if (!employee) {
    return [];
  }
  const isDirectlyInvolved = (t: TaskRecord) =>
    t.assigneeId === employee.id ||
    t.additionalAssigneeIds.includes(employee.id) ||
    t.creatorId === employee.id ||
    t.reviewerId === employee.id;

  if (
    role === 'department_manager' ||
    role === 'team_leader' ||
    role === 'reviewer'
  ) {
    return tasks.filter(
      (t) => t.departmentId === employee.departmentId || isDirectlyInvolved(t)
    );
  }
  return tasks.filter(isDirectlyInvolved);
}

export function getTasksForRoute(
  tasks: TaskRecord[],
  routeId: string,
  role: UserRole,
  todayIso: string,
  employee?: EmployeeRecord
): TaskRecord[] {
  const authorised = getAuthorisedTasksForRole(tasks, role, employee);
  const empId = employee?.id;

  switch (routeId) {
    case 'tasks-my':
      return empId
        ? tasks.filter(
            (t) => t.assigneeId === empId || t.additionalAssigneeIds.includes(empId)
          )
        : authorised;
    case 'tasks-assigned-by-me':
      return empId ? tasks.filter((t) => t.creatorId === empId) : authorised;
    case 'tasks-submitted':
      return authorised.filter((t) => t.status === 'Under Review' && !isClosedIncompleteTask(t));
    case 'tasks-returned':
      return authorised.filter((t) => t.status === 'Changes Requested' && !isClosedIncompleteTask(t));
    case 'tasks-completed':
      return authorised.filter((t) => t.status === 'Completed');
    case 'tasks-overdue':
      return authorised.filter((t) => isTaskOverdue(t, todayIso));
    case 'cat-daily':
      return authorised.filter((t) => t.category === 'Daily');
    case 'cat-weekly':
      return authorised.filter((t) => t.category === 'Weekly');
    case 'cat-monthly':
      return authorised.filter((t) => t.category === 'Monthly');
    case 'cat-other':
      return authorised.filter((t) => t.category === 'Other');
    case 'tasks-all':
    default:
      return authorised;
  }
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

export function sortTasks(
  tasks: TaskRecord[],
  field: TaskSortField,
  direction: SortDirection
): TaskRecord[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...tasks].sort((a, b) => {
    if (field === 'dueDate') {
      const cmp = `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`);
      return cmp * factor;
    }
    if (field === 'priority') {
      return (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * factor;
    }
    if (field === 'status') {
      return a.status.localeCompare(b.status) * factor;
    }
    return a.title.localeCompare(b.title) * factor;
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function normalizeDataset(raw: unknown): DemoDataset | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const parsed = raw as Partial<DemoDataset>;
  if (
    !Array.isArray(parsed.tasks) ||
    !Array.isArray(parsed.departments) ||
    !Array.isArray(parsed.employees)
  ) {
    return null;
  }
  const validDepartments = parsed.departments.filter(isPlainRecord) as unknown as DemoDataset['departments'];
  const validEmployees = parsed.employees.filter(isPlainRecord) as unknown as DemoDataset['employees'];
  const validTasks = parsed.tasks.filter(isPlainRecord) as unknown as DemoDataset['tasks'];
  return {
    departments: migrateDepartmentMaster(
      validDepartments,
      validEmployees[0]?.id ?? 'emp-001'
    ),
    employees: validEmployees,
    tasks: validTasks.map((task) => migrateLegacyTaskClosure(task)),
    recurringTemplates: Array.isArray(parsed.recurringTemplates)
      ? (parsed.recurringTemplates.filter(isPlainRecord) as unknown as DemoDataset['recurringTemplates'])
      : [],
    taskTemplates: Array.isArray(parsed.taskTemplates)
      ? (parsed.taskTemplates.filter(isPlainRecord) as unknown as DemoDataset['taskTemplates'])
      : undefined,
    comments: Array.isArray(parsed.comments)
      ? (parsed.comments.filter(isPlainRecord) as unknown as DemoDataset['comments'])
      : [],
    activities: Array.isArray(parsed.activities)
      ? (parsed.activities.filter(isPlainRecord) as unknown as DemoDataset['activities'])
      : [],
    notifications: Array.isArray(parsed.notifications)
      ? (parsed.notifications.filter(isPlainRecord) as unknown as DemoDataset['notifications'])
      : [],
    linkedDocuments: Array.isArray(parsed.linkedDocuments)
      ? (parsed.linkedDocuments.filter(isPlainRecord) as unknown as DemoDataset['linkedDocuments'])
      : undefined,
    importAuditHistory: Array.isArray(parsed.importAuditHistory)
      ? (parsed.importAuditHistory.filter(isPlainRecord) as unknown as DemoDataset['importAuditHistory'])
      : undefined,
  };
}

export function loadDatasetFromStorage(): DemoDataset | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(DATASET_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return normalizeDataset(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveDatasetToStorage(dataset: DemoDataset): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      ok: false,
      error: 'Browser LocalStorage is unavailable in this environment.',
    };
  }
  try {
    window.localStorage.setItem(DATASET_STORAGE_KEY, JSON.stringify(dataset));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to persist changes to browser LocalStorage (quota exceeded or restricted).',
    };
  }
}
