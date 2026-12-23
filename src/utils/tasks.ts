import type {
  AssignmentModel,
  DemoDataset,
  EmployeeRecord,
  RecurrenceFrequency,
  TaskAttachmentMeta,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UserRole,
} from '../types/domain';
import { isTaskOverdue, isValidIsoDate } from './dashboard';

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

export function validateTaskForm(input: TaskFormInput): TaskFormErrors {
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

/**
 * Creates one task (single / shared) or separate individual tasks per assignee
 * when assignmentModel === 'individual'. Keeps assignment semantics explicit.
 */
export function createTasksFromForm(
  input: TaskFormInput,
  creatorId: string,
  existingTasks: TaskRecord[]
): TaskRecord[] {
  const nextStart = generateNextTaskNumber(existingTasks);
  const cleanedAdditional = Array.from(
    new Set(input.additionalAssigneeIds.filter((id) => id && id !== input.assigneeId))
  );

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
  };

  if (input.assignmentModel === 'individual' && cleanedAdditional.length > 0) {
    const allTargets = [input.assigneeId, ...cleanedAdditional];
    return allTargets.map((targetId, index) => ({
      ...sharedBase,
      id: `TSK-${nextStart + index}`,
      assignmentModel: 'individual',
      assigneeId: targetId,
      additionalAssigneeIds: [],
    }));
  }

  return [
    {
      ...sharedBase,
      id: `TSK-${nextStart}`,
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
  };
}

export function getAuthorisedTasksForRole(
  tasks: TaskRecord[],
  role: UserRole,
  employee?: EmployeeRecord
): TaskRecord[] {
  if (role === 'director' || role === 'super_admin' || role === 'reviewer') {
    return tasks;
  }
  if (!employee) {
    return [];
  }
  if (role === 'department_manager') {
    return tasks.filter(
      (t) =>
        t.departmentId === employee.departmentId ||
        t.assigneeId === employee.id ||
        t.creatorId === employee.id
    );
  }
  if (role === 'team_leader') {
    return tasks.filter(
      (t) =>
        t.departmentId === employee.departmentId ||
        t.assigneeId === employee.id ||
        t.additionalAssigneeIds.includes(employee.id) ||
        t.creatorId === employee.id
    );
  }
  return tasks.filter(
    (t) =>
      t.assigneeId === employee.id ||
      t.additionalAssigneeIds.includes(employee.id) ||
      t.creatorId === employee.id
  );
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
      return authorised.filter((t) => t.status === 'Under Review' && !t.closedIncomplete);
    case 'tasks-returned':
      return authorised.filter((t) => t.status === 'Changes Requested' && !t.closedIncomplete);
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

export function normalizeDataset(raw: unknown): DemoDataset | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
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
  return {
    departments: parsed.departments,
    employees: parsed.employees,
    tasks: parsed.tasks,
    recurringTemplates: Array.isArray(parsed.recurringTemplates)
      ? parsed.recurringTemplates
      : [],
    comments: Array.isArray(parsed.comments) ? parsed.comments : [],
    activities: Array.isArray(parsed.activities) ? parsed.activities : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    linkedDocuments: Array.isArray(parsed.linkedDocuments)
      ? parsed.linkedDocuments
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
