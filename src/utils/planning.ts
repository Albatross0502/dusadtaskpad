import type {
  DemoDataset,
  RecurrenceFrequency,
  RecurringTemplateRecord,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskTemplateRecord,
  UserRole,
} from '../types/domain';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { generateNextTaskNumber, type TaskFormInput } from './tasks';
import {
  canPerformWorkflowAction,
  type TaskWorkflowAction,
  type WorkflowPermissionOptions,
} from './taskWorkspace';

export const TASK_BOARD_COLUMNS: TaskStatus[] = [
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
];

export interface RecurringTemplateInput {
  title: string;
  description?: string;
  departmentId: string;
  subDepartment: string;
  assigneeId: string;
  category: TaskCategory;
  frequency: RecurrenceFrequency;
  nextOccurrence: string;
  dueTime: string;
  active: boolean;
}

export interface RecurringTemplateErrors {
  title?: string;
  departmentId?: string;
  assigneeId?: string;
  nextOccurrence?: string;
  dueTime?: string;
}

export function validateRecurringTemplateForm(
  input: RecurringTemplateInput
): RecurringTemplateErrors {
  const errors: RecurringTemplateErrors = {};
  const title = input.title.trim();
  if (!title) {
    errors.title = 'Template title is required.';
  } else if (title.length < 4) {
    errors.title = 'Template title must be at least 4 characters.';
  }
  if (!input.departmentId) {
    errors.departmentId = 'Select a department.';
  }
  if (!input.assigneeId) {
    errors.assigneeId = 'Select an assignee.';
  }
  if (!input.nextOccurrence) {
    errors.nextOccurrence = 'Next occurrence date is required.';
  } else if (!isValidIsoDate(input.nextOccurrence)) {
    errors.nextOccurrence = 'Enter a valid date (YYYY-MM-DD).';
  }
  if (!input.dueTime) {
    errors.dueTime = 'Due time is required.';
  } else if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.dueTime)) {
    errors.dueTime = 'Enter a valid time (HH:MM).';
  }
  return errors;
}

function parseIsoParts(isoDate: string): [number, number, number] {
  const [y, m, d] = isoDate.split('-').map(Number);
  return [y, m - 1, d];
}

function formatIsoParts(year: number, monthIndex: number, day: number): string {
  const dt = new Date(year, monthIndex, day);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Advances an ISO date (YYYY-MM-DD) by the template recurrence frequency
 * with month-end clamping so Jan 31 + Monthly yields Feb 28/29 instead of Mar 3.
 */
export function advanceOccurrenceDate(
  isoDate: string,
  frequency: RecurrenceFrequency
): string {
  if (!isValidIsoDate(isoDate)) {
    return isoDate;
  }
  const [year, monthIndex, day] = parseIsoParts(isoDate);

  if (frequency === 'Daily') {
    return formatIsoParts(year, monthIndex, day + 1);
  }
  if (frequency === 'Weekly') {
    return formatIsoParts(year, monthIndex, day + 7);
  }
  if (frequency === 'Monthly') {
    const targetMonth = monthIndex + 1;
    const daysInTarget = new Date(year, targetMonth + 1, 0).getDate();
    return formatIsoParts(year, targetMonth, Math.min(day, daysInTarget));
  }
  // Yearly
  const targetYear = year + 1;
  const daysInTarget = new Date(targetYear, monthIndex + 1, 0).getDate();
  return formatIsoParts(targetYear, monthIndex, Math.min(day, daysInTarget));
}

export function generateNextTemplateId(existing: RecurringTemplateRecord[]): string {
  let maxNum = 0;
  for (const tpl of existing) {
    const match = /^REC-(\d+)$/.exec(tpl.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `REC-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateTaskFromTemplate(
  dataset: DemoDataset,
  params: {
    templateId: string;
    actorId: string;
    actorName: string;
    todayIso: string;
    timestamp: string;
  }
): {
  ok: boolean;
  error?: string;
  dataset: DemoDataset;
  createdTaskId?: string;
} {
  const template = dataset.recurringTemplates.find((r) => r.id === params.templateId);
  if (!template) {
    return { ok: false, error: 'Recurring template not found.', dataset };
  }
  if (!template.active) {
    return {
      ok: false,
      error: `${template.id} is paused. Resume the template before generating a task.`,
      dataset,
    };
  }
  if (!isValidIsoDate(template.nextOccurrence)) {
    return {
      ok: false,
      error: `${template.id} has an invalid next occurrence date. Edit the template before generating a task.`,
      dataset,
    };
  }

  const duplicate = dataset.tasks.find(
    (t) =>
      t.recurringTemplateId === template.id &&
      t.dueDate === template.nextOccurrence
  );
  if (duplicate) {
    return {
      ok: false,
      error: `Duplicate prevented: ${duplicate.id} already exists for ${template.title} due ${template.nextOccurrence}.`,
      dataset,
    };
  }

  const nextTaskNum = generateNextTaskNumber(dataset.tasks);
  const newTaskId = `TSK-${nextTaskNum}`;
  const assignee = dataset.employees.find((e) => e.id === template.assigneeId);
  const reviewerId = assignee?.managerId ?? params.actorId;

  const customNote = template.description?.trim();
  const newTask: TaskRecord = {
    id: newTaskId,
    title: template.title,
    instructions: customNote
      ? `${customNote}\n\nGenerated from recurring template ${template.id} (${template.frequency}).`
      : `Generated from recurring template ${template.id} (${template.frequency}). Complete deliverables and submit before ${template.nextOccurrence} at ${template.dueTime}.`,
    departmentId: template.departmentId,
    subDepartment: template.subDepartment,
    category: template.category,
    taskType: 'Compliance',
    priority: 'Medium',
    status: 'Assigned',
    assignmentModel: 'single',
    creatorId: params.actorId,
    assigneeId: template.assigneeId,
    additionalAssigneeIds: [],
    reviewerId,
    approvalChain: ['Department Manager'],
    recurrenceFrequency: template.frequency,
    requiredEvidence: 'File / Report Upload',
    startDate: params.todayIso <= template.nextOccurrence ? params.todayIso : template.nextOccurrence,
    dueDate: template.nextOccurrence,
    dueTime: template.dueTime,
    verifiedApproved: false,
    progressPercent: 0,
    recurringTemplateId: template.id,
  };

  const nextDue = advanceOccurrenceDate(template.nextOccurrence, template.frequency);
  const stamp = Date.now();

  return {
    ok: true,
    createdTaskId: newTaskId,
    dataset: {
      ...dataset,
      tasks: [newTask, ...dataset.tasks],
      recurringTemplates: dataset.recurringTemplates.map((r) =>
        r.id === template.id ? { ...r, nextOccurrence: nextDue } : r
      ),
      activities: [
        {
          id: `ACT-${stamp}`,
          taskId: newTaskId,
          actorId: params.actorId,
          actorName: params.actorName,
          departmentId: template.departmentId,
          action: 'Recurring Task Generated',
          detail: `Generated ${newTaskId} from ${template.id} (due ${template.nextOccurrence}). Next occurrence advanced to ${nextDue}.`,
          timestamp: params.timestamp,
        },
        ...dataset.activities,
      ],
      notifications:
        template.assigneeId !== params.actorId
          ? [
              {
                id: `NTF-${stamp}`,
                userId: template.assigneeId,
                category: 'Task assigned',
                message: `New recurring task ${newTaskId}: ${template.title} (due ${template.nextOccurrence}).`,
                taskId: newTaskId,
                read: false,
                createdAt: params.timestamp,
              },
              ...dataset.notifications,
            ]
          : dataset.notifications,
    },
  };
}

export interface CalendarCell {
  isoDate: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

/**
 * Returns a Monday-first calendar grid (35 or 42 cells) for the supplied year and 0-indexed month.
 */
export function buildCalendarMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(year, monthIndex, 1 - startOffset + i);
    const isoDate = formatIsoParts(dt.getFullYear(), dt.getMonth(), dt.getDate());
    cells.push({
      isoDate,
      dayOfMonth: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}

export interface CalendarDaySchedule {
  tasks: TaskRecord[];
  recurring: RecurringTemplateRecord[];
}

export function getScheduleForDate(
  tasks: TaskRecord[],
  templates: RecurringTemplateRecord[],
  isoDate: string
): CalendarDaySchedule {
  return {
    tasks: tasks.filter((t) => t.dueDate === isoDate),
    recurring: templates.filter((r) => r.active && r.nextOccurrence === isoDate),
  };
}

/**
 * Maps a requested Status Board column change to a validated TaskWorkflowAction.
 * Returns null if the jump is disallowed by the workflow lifecycle rules.
 */
export function getBoardTransitionAction(
  fromStatus: TaskStatus,
  toStatus: TaskStatus
): TaskWorkflowAction | null {
  if (fromStatus === toStatus) {
    return null;
  }

  if (toStatus === 'In Progress') {
    if (fromStatus === 'Assigned' || fromStatus === 'Not Started') {
      return 'start';
    }
    if (fromStatus === 'On Hold') {
      return 'resume';
    }
    if (fromStatus === 'Completed' || fromStatus === 'Closed But Incomplete') {
      return 'reopen';
    }
  }

  if (toStatus === 'On Hold') {
    if (
      fromStatus === 'Assigned' ||
      fromStatus === 'Not Started' ||
      fromStatus === 'In Progress' ||
      fromStatus === 'Changes Requested'
    ) {
      return 'hold';
    }
  }

  if (toStatus === 'Under Review') {
    if (
      fromStatus === 'Assigned' ||
      fromStatus === 'Not Started' ||
      fromStatus === 'In Progress' ||
      fromStatus === 'Changes Requested'
    ) {
      return 'submit';
    }
  }

  if (toStatus === 'Changes Requested') {
    if (fromStatus === 'Under Review' || fromStatus === 'Completed') {
      return 'return';
    }
  }

  if (toStatus === 'Closed But Incomplete') {
    if (fromStatus === 'Under Review' || fromStatus === 'Changes Requested') {
      return 'close_incomplete';
    }
  }

  if (toStatus === 'Completed') {
    if (fromStatus === 'Under Review') {
      return 'approve';
    }
  }

  return null;
}

export function getValidBoardDestinations(fromStatus: TaskStatus): TaskStatus[] {
  return TASK_BOARD_COLUMNS.filter(
    (col) => col !== fromStatus && getBoardTransitionAction(fromStatus, col) !== null
  );
}

export function requiresBoardTransitionReason(action: TaskWorkflowAction): boolean {
  return action === 'return' || action === 'close_incomplete';
}

export type BoardDropOutcome =
  | { allowed: true; action: TaskWorkflowAction; requiresReason: boolean }
  | { allowed: false; reason: 'same_column' | 'invalid_transition' | 'permission_denied' };

/**
 * Evaluates whether dragging a task card onto a Status Board column is allowed
 * under workflow lifecycle rules and role/matrix permissions.
 */
export function evaluateBoardDrop(params: {
  task: TaskRecord;
  targetStatus: TaskStatus;
  role: UserRole;
  actorId?: string;
  options?: WorkflowPermissionOptions;
}): BoardDropOutcome {
  if (params.task.status === params.targetStatus) {
    return { allowed: false, reason: 'same_column' };
  }
  const action = getBoardTransitionAction(params.task.status, params.targetStatus);
  if (!action) {
    return { allowed: false, reason: 'invalid_transition' };
  }
  if (!canPerformWorkflowAction(params.task, action, params.role, params.actorId, params.options)) {
    return { allowed: false, reason: 'permission_denied' };
  }
  return {
    allowed: true,
    action,
    requiresReason: requiresBoardTransitionReason(action),
  };
}

/**
 * Computes horizontal auto-scroll delta (px) when a pointer drags near the left
 * or right edge of the scrollable Status Board container.
 */
export function computeBoardAutoScrollDelta(params: {
  pointerX: number;
  containerLeft: number;
  containerRight: number;
  edgeThreshold?: number;
  maxSpeed?: number;
}): number {
  const edgeThreshold = Math.max(1, params.edgeThreshold ?? 72);
  const maxSpeed = Math.max(1, params.maxSpeed ?? 22);
  const distLeft = params.pointerX - params.containerLeft;
  const distRight = params.containerRight - params.pointerX;

  if (distLeft >= 0 && distLeft < edgeThreshold) {
    const ratio = (edgeThreshold - distLeft) / edgeThreshold;
    return -Math.ceil(ratio * maxSpeed);
  }
  if (distRight >= 0 && distRight < edgeThreshold) {
    const ratio = (edgeThreshold - distRight) / edgeThreshold;
    return Math.ceil(ratio * maxSpeed);
  }
  return 0;
}

export type BoardSwimlaneMode = 'none' | 'department' | 'priority';

export interface BoardSwimlane {
  key: string;
  label: string;
  tasks: TaskRecord[];
  overdueCount: number;
  departmentId?: string;
  priority?: TaskPriority;
}

export const BOARD_SWIMLANE_STORAGE_KEY = 'dusad_board_swimlane_mode';

const PRIORITY_LANE_ORDER: TaskPriority[] = ['High', 'Medium', 'Low'];

export function parseBoardSwimlaneMode(raw: string | null | undefined): BoardSwimlaneMode {
  if (raw === 'department' || raw === 'priority') {
    return raw;
  }
  return 'none';
}

/**
 * Groups filtered status-board tasks into horizontal swimlanes by department
 * or priority while preserving department display order and High -> Medium -> Low
 * priority ordering.
 */
export function buildBoardSwimlanes(params: {
  tasks: TaskRecord[];
  mode: BoardSwimlaneMode;
  departments: Array<{ id: string; name: string }>;
  todayIso: string;
  priorityLabel?: (priority: TaskPriority) => string;
  unassignedLabel?: string;
}): BoardSwimlane[] {
  const { tasks, mode, departments, todayIso, priorityLabel, unassignedLabel = 'Other / Unassigned' } = params;

  const countOverdue = (items: TaskRecord[]) =>
    items.reduce((total, task) => total + (isTaskOverdue(task, todayIso) ? 1 : 0), 0);

  if (mode === 'none') {
    return [
      {
        key: 'all',
        label: '',
        tasks,
        overdueCount: countOverdue(tasks),
      },
    ];
  }

  if (mode === 'priority') {
    const buckets = new Map<TaskPriority, TaskRecord[]>();
    for (const p of PRIORITY_LANE_ORDER) {
      buckets.set(p, []);
    }
    for (const task of tasks) {
      const list = buckets.get(task.priority) ?? buckets.get('Medium')!;
      list.push(task);
    }
    return PRIORITY_LANE_ORDER.map((priority) => {
      const laneTasks = buckets.get(priority) ?? [];
      return {
        key: `priority-${priority}`,
        label: priorityLabel ? priorityLabel(priority) : priority,
        tasks: laneTasks,
        overdueCount: countOverdue(laneTasks),
        priority,
      };
    }).filter((lane) => lane.tasks.length > 0);
  }

  // mode === 'department'
  const deptOrder = new Map<string, number>();
  const deptNames = new Map<string, string>();
  departments.forEach((dept, index) => {
    deptOrder.set(dept.id, index);
    deptNames.set(dept.id, dept.name);
  });

  const buckets = new Map<string, TaskRecord[]>();
  const unknownTasks: TaskRecord[] = [];
  for (const task of tasks) {
    if (task.departmentId && deptNames.has(task.departmentId)) {
      const list = buckets.get(task.departmentId);
      if (list) {
        list.push(task);
      } else {
        buckets.set(task.departmentId, [task]);
      }
    } else {
      unknownTasks.push(task);
    }
  }

  const orderedLanes: BoardSwimlane[] = Array.from(buckets.entries())
    .sort(([aId], [bId]) => (deptOrder.get(aId) ?? 0) - (deptOrder.get(bId) ?? 0))
    .map(([deptId, laneTasks]) => ({
      key: `dept-${deptId}`,
      label: deptNames.get(deptId) ?? deptId,
      tasks: laneTasks,
      overdueCount: countOverdue(laneTasks),
      departmentId: deptId,
    }));

  if (unknownTasks.length > 0) {
    orderedLanes.push({
      key: 'dept-unassigned',
      label: unassignedLabel,
      tasks: unknownTasks,
      overdueCount: countOverdue(unknownTasks),
    });
  }

  return orderedLanes;
}

export type ProgressRingTone = 'complete' | 'danger' | 'review' | 'active' | 'hold' | 'neutral';

export interface TaskProgressRingState {
  percent: number;
  tone: ProgressRingTone;
  size: number;
  strokeWidth: number;
  center: number;
  radius: number;
  circumference: number;
  dashOffset: number;
}

/**
 * Clamps task progress, maps status/risk conditions to a semantic visual tone,
 * and computes SVG stroke geometry for the Status Board circular progress ring.
 */
export function computeTaskProgressRing(params: {
  progressPercent: number;
  status: TaskStatus;
  overdue: boolean;
  closedIncomplete: boolean;
  size?: number;
  strokeWidth?: number;
}): TaskProgressRingState {
  const size = Math.max(16, params.size ?? 38);
  const strokeWidth = Math.max(1.5, Math.min(size / 3, params.strokeWidth ?? 3.5));
  const rawPercent = Number.isFinite(params.progressPercent) ? params.progressPercent : 0;
  const normalized =
    params.status === 'Completed' && !params.closedIncomplete ? 100 : rawPercent;
  const percent = Math.max(0, Math.min(100, Math.round(normalized)));

  let tone: ProgressRingTone = 'neutral';
  if (params.closedIncomplete || params.overdue || params.status === 'Changes Requested') {
    tone = 'danger';
  } else if (params.status === 'Completed') {
    tone = 'complete';
  } else if (params.status === 'Under Review') {
    tone = 'review';
  } else if (params.status === 'In Progress') {
    tone = 'active';
  } else if (params.status === 'On Hold') {
    tone = 'hold';
  }

  const center = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - percent / 100);

  return {
    percent,
    tone,
    size,
    strokeWidth,
    center,
    radius,
    circumference,
    dashOffset,
  };
}

/**
 * Compares previous task statuses with the latest task list and returns a map
 * of task IDs whose Status Board column changed.
 */
export function diffMovedTaskIds(
  prevStatusMap: ReadonlyMap<string, TaskStatus>,
  tasks: readonly Pick<TaskRecord, 'id' | 'status'>[]
): Record<string, TaskStatus> {
  const moved: Record<string, TaskStatus> = {};
  for (const task of tasks) {
    const previous = prevStatusMap.get(task.id);
    if (previous !== undefined && previous !== task.status) {
      moved[task.id] = task.status;
    }
  }
  return moved;
}

/**
 * Determines horizontal slide direction when switching mobile Status Board tabs.
 */
export function getMobileTabSlideDirection(
  fromStatus: TaskStatus,
  toStatus: TaskStatus
): 'forward' | 'backward' | 'none' {
  const fromIdx = TASK_BOARD_COLUMNS.indexOf(fromStatus);
  const toIdx = TASK_BOARD_COLUMNS.indexOf(toStatus);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
    return 'none';
  }
  return toIdx > fromIdx ? 'forward' : 'backward';
}

/* -------------------------------------------------------------------------- */
/* Phase 7 — Schedule Previews & Reusable Task Template Library (B-05)        */
/* -------------------------------------------------------------------------- */

export interface OccurrencePreviewItem {
  index: number;
  isoDate: string;
  alreadyExists: boolean;
  existingTaskId?: string;
}

/**
 * Projects the next `count` occurrence dates starting at `startIso` using
 * month-end and leap-year clamping, flagging dates where a task already exists
 * for the given recurring template.
 */
export function previewNextOccurrences(
  startIso: string,
  frequency: RecurrenceFrequency,
  count = 5,
  existingTasks: TaskRecord[] = [],
  templateId?: string
): OccurrencePreviewItem[] {
  if (!isValidIsoDate(startIso) || count <= 0) {
    return [];
  }
  const safeCount = Math.min(Math.max(Math.floor(count), 1), 12);
  const items: OccurrencePreviewItem[] = [];
  let cursor = startIso;

  for (let i = 0; i < safeCount; i++) {
    const match = templateId
      ? existingTasks.find(
          (t) => t.recurringTemplateId === templateId && t.dueDate === cursor
        )
      : undefined;
    items.push({
      index: i + 1,
      isoDate: cursor,
      alreadyExists: Boolean(match),
      existingTaskId: match?.id,
    });
    cursor = advanceOccurrenceDate(cursor, frequency);
  }
  return items;
}

export function getGeneratedTasksForTemplate(
  tasks: TaskRecord[],
  templateId: string
): TaskRecord[] {
  return tasks
    .filter((t) => t.recurringTemplateId === templateId)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

export function addDaysIso(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate)) {
    return isoDate;
  }
  const [year, monthIndex, day] = parseIsoParts(isoDate);
  const safeDays = Number.isFinite(days) ? Math.trunc(days) : 0;
  return formatIsoParts(year, monthIndex, day + safeDays);
}

export interface TaskTemplateInput {
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment: string;
  category: TaskCategory;
  taskType: string;
  priority: TaskPriority;
  defaultAssigneeId: string;
  defaultReviewerId: string;
  defaultDueTime: string;
  defaultOffsetDays: number;
  approvalChain: string[];
  requiredEvidence: string;
  checklistNote: string;
  active: boolean;
}

export interface TaskTemplateErrors {
  title?: string;
  instructions?: string;
  departmentId?: string;
  defaultAssigneeId?: string;
  defaultReviewerId?: string;
  defaultDueTime?: string;
  defaultOffsetDays?: string;
}

export function validateTaskTemplateForm(input: TaskTemplateInput): TaskTemplateErrors {
  const errors: TaskTemplateErrors = {};
  const title = input.title.trim();
  if (!title) {
    errors.title = 'Template title is required.';
  } else if (title.length < 4) {
    errors.title = 'Template title must be at least 4 characters.';
  } else if (title.length > 120) {
    errors.title = 'Template title must not exceed 120 characters.';
  }
  if (!input.instructions.trim()) {
    errors.instructions = 'Default instructions are required.';
  }
  if (!input.departmentId) {
    errors.departmentId = 'Select a department.';
  }
  if (!input.defaultAssigneeId) {
    errors.defaultAssigneeId = 'Select a default assignee.';
  }
  if (!input.defaultReviewerId) {
    errors.defaultReviewerId = 'Select a default reviewer.';
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.defaultDueTime)) {
    errors.defaultDueTime = 'Enter a valid time (HH:MM).';
  }
  if (
    !Number.isFinite(input.defaultOffsetDays) ||
    input.defaultOffsetDays < 0 ||
    input.defaultOffsetDays > 365
  ) {
    errors.defaultOffsetDays = 'Offset days must be between 0 and 365.';
  }
  return errors;
}

export function generateNextTaskTemplateId(existing: TaskTemplateRecord[]): string {
  let maxNum = 0;
  for (const tpl of existing) {
    const match = /^TPL-(\d+)$/.exec(tpl.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `TPL-${String(maxNum + 1).padStart(3, '0')}`;
}

export function createDefaultTaskTemplates(updatedAt = '2026-12-21 09:00'): TaskTemplateRecord[] {
  return [
    {
      id: 'TPL-001',
      title: 'Supplier Invoice 3-Way Match Verification',
      instructions:
        'Cross-check Purchase Order (PO), Goods Receipt Note (GRN), and vendor tax invoice before approving payout batch.',
      departmentId: 'dept-acc',
      subDepartment: 'Purchase',
      category: 'Other',
      taskType: 'Audit',
      priority: 'High',
      defaultAssigneeId: 'emp-008',
      defaultReviewerId: 'emp-003',
      defaultDueTime: '17:00',
      defaultOffsetDays: 2,
      approvalChain: ['Department Manager'],
      requiredEvidence: 'File / Report Upload',
      checklistNote: '1. Verify PO rate vs invoice  2. Match GRN qty  3. Check GSTIN & HSN code',
      active: true,
      usageCount: 2,
      createdById: 'emp-003',
      updatedAt,
    },
    {
      id: 'TPL-002',
      title: 'Packaging Line Sanitation & Hygiene Sign-Off',
      instructions:
        'Inspect packaging floor cleanliness, SS contact surfaces, and cold-room temperature sheet before batch start.',
      departmentId: 'dept-qty',
      category: 'Daily',
      taskType: 'Compliance',
      priority: 'Medium',
      defaultAssigneeId: 'emp-005',
      defaultReviewerId: 'emp-006',
      defaultDueTime: '14:00',
      defaultOffsetDays: 0,
      approvalChain: ['Team Leader', 'Authorised Reviewer'],
      requiredEvidence: 'Checklist Confirmation',
      checklistNote: '1. Floor & drain clean  2. Operator PPE check  3. Temp log signed',
      active: true,
      usageCount: 1,
      createdById: 'emp-006',
      updatedAt,
    },
    {
      id: 'TPL-003',
      title: 'New Machine Preventive Maintenance Request',
      instructions:
        'Record machine downtime symptom, spare parts needed, safety lockout confirmation, and post-repair trial check.',
      departmentId: 'dept-prd',
      category: 'Other',
      taskType: 'Maintenance',
      priority: 'High',
      defaultAssigneeId: 'emp-009',
      defaultReviewerId: 'emp-004',
      defaultDueTime: '18:00',
      defaultOffsetDays: 1,
      approvalChain: ['Team Leader', 'Department Manager'],
      requiredEvidence: 'Photo Evidence',
      checklistNote: '1. Power lockout verified  2. Spare part issued  3. 15-min trial run OK',
      active: true,
      usageCount: 0,
      createdById: 'emp-004',
      updatedAt,
    },
    {
      id: 'TPL-004',
      title: 'Overdue Distributor Payment Follow-Up Note',
      instructions:
        'Contact assigned overdue distributor, confirm ledger balance, capture promised payment date, and escalate disputes.',
      departmentId: 'dept-acc',
      subDepartment: 'Audit / Dues',
      category: 'Weekly',
      taskType: 'Follow-up',
      priority: 'Medium',
      defaultAssigneeId: 'emp-007',
      defaultReviewerId: 'emp-003',
      defaultDueTime: '16:30',
      defaultOffsetDays: 3,
      approvalChain: ['Department Manager'],
      requiredEvidence: 'Written Summary',
      checklistNote: '1. Share statement copy  2. Log commitment date  3. Flag disputed bills',
      active: true,
      usageCount: 0,
      createdById: 'emp-003',
      updatedAt,
    },
  ];
}

export function getTaskTemplatesList(dataset: DemoDataset): TaskTemplateRecord[] {
  return Array.isArray(dataset.taskTemplates)
    ? dataset.taskTemplates
    : createDefaultTaskTemplates();
}

export function buildTaskFormInputFromTemplate(
  template: TaskTemplateRecord,
  options: {
    todayIso: string;
    overrideAssigneeId?: string;
    overrideReviewerId?: string;
    overrideDueDate?: string;
    overrideDueTime?: string;
  }
): TaskFormInput {
  const dueDate =
    options.overrideDueDate && isValidIsoDate(options.overrideDueDate)
      ? options.overrideDueDate
      : addDaysIso(options.todayIso, template.defaultOffsetDays);

  return {
    title: template.title,
    instructions: template.instructions,
    departmentId: template.departmentId,
    subDepartment: template.subDepartment ?? '',
    category: template.category,
    taskType: template.taskType,
    priority: template.priority,
    startDate: options.todayIso <= dueDate ? options.todayIso : dueDate,
    dueDate,
    dueTime: options.overrideDueTime || template.defaultDueTime,
    assignmentModel: 'single',
    assigneeId: options.overrideAssigneeId || template.defaultAssigneeId,
    additionalAssigneeIds: [],
    reviewerId: options.overrideReviewerId || template.defaultReviewerId,
    approvalChain: template.approvalChain.length > 0 ? [...template.approvalChain] : ['Department Manager'],
    recurrenceFrequency: 'None',
    requiredEvidence: template.requiredEvidence || 'Written Summary',
    attachmentMeta: null,
    notes: template.checklistNote ? `Checklist: ${template.checklistNote}` : '',
  };
}

export function generateTaskFromReusableTemplate(
  dataset: DemoDataset,
  params: {
    templateId: string;
    actorId: string;
    actorName: string;
    todayIso: string;
    timestamp: string;
    overrideAssigneeId?: string;
    overrideReviewerId?: string;
    overrideDueDate?: string;
    overrideDueTime?: string;
    allowDuplicateSameDay?: boolean;
  }
): {
  ok: boolean;
  error?: string;
  dataset: DemoDataset;
  createdTaskId?: string;
} {
  const currentList = getTaskTemplatesList(dataset);
  const template = currentList.find((t) => t.id === params.templateId);
  if (!template) {
    return { ok: false, error: 'Task template not found.', dataset };
  }
  if (!template.active) {
    return {
      ok: false,
      error: `${template.id} is paused. Resume the template before creating a task.`,
      dataset,
    };
  }

  const targetDept = dataset.departments.find((d) => d.id === template.departmentId);
  if (targetDept && !targetDept.active) {
    return {
      ok: false,
      error: `Department "${targetDept.name}" is restricted and cannot receive new tasks. Update the template department first.`,
      dataset,
    };
  }

  const formInput = buildTaskFormInputFromTemplate(template, {
    todayIso: params.todayIso,
    overrideAssigneeId: params.overrideAssigneeId,
    overrideReviewerId: params.overrideReviewerId,
    overrideDueDate: params.overrideDueDate,
    overrideDueTime: params.overrideDueTime,
  });

  if (!isValidIsoDate(formInput.dueDate)) {
    return { ok: false, error: 'Enter a valid due date (YYYY-MM-DD).', dataset };
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(formInput.dueTime)) {
    return { ok: false, error: 'Enter a valid due time (HH:MM).', dataset };
  }

  if (!params.allowDuplicateSameDay) {
    const duplicate = dataset.tasks.find(
      (t) =>
        t.sourceTemplateId === template.id &&
        t.dueDate === formInput.dueDate &&
        t.assigneeId === formInput.assigneeId &&
        t.status !== 'Completed' &&
        t.status !== 'Closed But Incomplete'
    );
    if (duplicate) {
      return {
        ok: false,
        error: `Duplicate prevented: ${duplicate.id} was already created from ${template.id} for this assignee due ${formInput.dueDate}.`,
        dataset,
      };
    }
  }

  const nextTaskNum = generateNextTaskNumber(dataset.tasks);
  const newTaskId = `TSK-${nextTaskNum}`;

  const newTask: TaskRecord = {
    id: newTaskId,
    title: formInput.title,
    instructions: formInput.instructions,
    departmentId: formInput.departmentId,
    subDepartment: formInput.subDepartment || undefined,
    category: formInput.category,
    taskType: formInput.taskType,
    priority: formInput.priority,
    status: 'Assigned',
    assignmentModel: 'single',
    creatorId: params.actorId,
    assigneeId: formInput.assigneeId,
    additionalAssigneeIds: [],
    reviewerId: formInput.reviewerId,
    approvalChain: formInput.approvalChain,
    recurrenceFrequency: 'None',
    requiredEvidence: formInput.requiredEvidence,
    attachmentMeta: null,
    attachments: [],
    notes: formInput.notes || undefined,
    startDate: formInput.startDate,
    dueDate: formInput.dueDate,
    dueTime: formInput.dueTime,
    verifiedApproved: false,
    progressPercent: 0,
    closureHistory: [],
    editHistory: [],
    sourceTemplateId: template.id,
  };

  const stamp = Date.now();
  return {
    ok: true,
    createdTaskId: newTaskId,
    dataset: {
      ...dataset,
      tasks: [newTask, ...dataset.tasks],
      taskTemplates: currentList.map((t) =>
        t.id === template.id ? { ...t, usageCount: t.usageCount + 1 } : t
      ),
      activities: [
        {
          id: `ACT-${stamp}`,
          taskId: newTaskId,
          actorId: params.actorId,
          actorName: params.actorName,
          departmentId: template.departmentId,
          action: 'Task Created from Template',
          detail: `Created ${newTaskId} from reusable template ${template.id}: ${template.title} (due ${formInput.dueDate} ${formInput.dueTime}).`,
          timestamp: params.timestamp,
        },
        ...dataset.activities,
      ],
      notifications:
        formInput.assigneeId !== params.actorId
          ? [
              {
                id: `NTF-${stamp}`,
                userId: formInput.assigneeId,
                category: 'Task assigned',
                message: `New task ${newTaskId} created from template ${template.id}: ${template.title} (due ${formInput.dueDate}).`,
                taskId: newTaskId,
                read: false,
                createdAt: params.timestamp,
              },
              ...dataset.notifications,
            ]
          : dataset.notifications,
    },
  };
}

const BOARD_COLUMN_ORDER = new Map<TaskStatus, number>(
  TASK_BOARD_COLUMNS.map((status, index) => [status, index])
);

const BOARD_PRIORITY_ORDER: Record<TaskPriority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

/**
 * Returns a new array of tasks ordered to match the Status Board view:
 * swimlane order first (when grouped by department or priority), then
 * board column order, due date, and task ID.
 */
export function orderTasksForBoardExport(
  tasks: TaskRecord[],
  options: {
    swimlaneMode: BoardSwimlaneMode;
    departments?: Array<{ id: string }>;
  }
): TaskRecord[] {
  const deptOrder = new Map<string, number>();
  if (options.departments) {
    options.departments.forEach((dept, index) => {
      deptOrder.set(dept.id, index);
    });
  }
  const unknownDeptRank = deptOrder.size;

  return tasks.slice().sort((a, b) => {
    if (options.swimlaneMode === 'department') {
      const da = deptOrder.get(a.departmentId) ?? unknownDeptRank;
      const db = deptOrder.get(b.departmentId) ?? unknownDeptRank;
      if (da !== db) return da - db;
    } else if (options.swimlaneMode === 'priority') {
      const pa = BOARD_PRIORITY_ORDER[a.priority] ?? 99;
      const pb = BOARD_PRIORITY_ORDER[b.priority] ?? 99;
      if (pa !== pb) return pa - pb;
    }
    const ca = BOARD_COLUMN_ORDER.get(a.status) ?? 99;
    const cb = BOARD_COLUMN_ORDER.get(b.status) ?? 99;
    if (ca !== cb) return ca - cb;
    return a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id);
  });
}

