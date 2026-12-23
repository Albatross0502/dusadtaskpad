import type {
  DemoDataset,
  RecurrenceFrequency,
  RecurringTemplateRecord,
  TaskCategory,
  TaskRecord,
  TaskStatus,
} from '../types/domain';
import { isValidIsoDate } from './dashboard';
import { generateNextTaskNumber } from './tasks';
import type { TaskWorkflowAction } from './taskWorkspace';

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

  const newTask: TaskRecord = {
    id: newTaskId,
    title: template.title,
    instructions: `Generated from recurring template ${template.id} (${template.frequency}). Complete deliverables and submit before ${template.nextOccurrence} at ${template.dueTime}.`,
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
