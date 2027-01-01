/**
 * Phase 13 — Advanced Productivity Pure Engine
 * Covers:
 * - B-02 / B-17: Draft autosave & offline/conflict detection
 * - B-04: Bulk task actions with editHistory & subtask/blocker guards
 * - B-06: Task dependencies, cycle detection & Blocked status
 * - B-07: Employee workload balancing & capacity calculation
 * - B-08: Saved filters / views
 * - B-09: Global entity search (tasks, employees, departments, screens)
 * - B-10: Subtasks / checklists with parent completion validation
 * - B-11: Handover & absence reassignment
 * - B-12: Deadline extension requests & manager decisions
 * - B-15: Configurable escalation rules & live evaluation
 */
import type {
  ActivityLogRecord,
  DemoDataset,
  DepartmentRecord,
  EmployeeRecord,
  EscalationRuleRecord,
  NavGroupConfig,
  NavSubItemConfig,
  NotificationRecord,
  SavedTaskViewRecord,
  TaskChecklistHistoryAction,
  TaskChecklistHistoryEvent,
  TaskDraftRecord,
  TaskExtensionRequest,
  TaskHandoverRecord,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskSubtaskRecord,
  UserRole,
} from '../types/domain';
import type { PermissionMatrix } from './admin';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask } from './foundationSchema';
import { searchNavigation } from './navigation';

export const TASK_DRAFTS_STORAGE_KEY = 'dusad_taskpad_task_drafts_v1';
export const SAVED_VIEWS_STORAGE_KEY = 'dusad_taskpad_saved_views_v1';
export const ESCALATION_RULES_STORAGE_KEY = 'dusad_taskpad_escalation_rules_v1';
export const DEFAULT_EMPLOYEE_CAPACITY = 5;

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------------- B-02 & B-17: Draft Autosave & Conflict Detection ---------------- */

export function loadTaskDrafts(): TaskDraftRecord[] {
  const list = readJsonStorage<TaskDraftRecord[]>(TASK_DRAFTS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveTaskDraft(draft: TaskDraftRecord): TaskDraftRecord[] {
  const current = loadTaskDrafts();
  const next = [draft, ...current.filter((d) => d.id !== draft.id)].slice(0, 20);
  writeJsonStorage(TASK_DRAFTS_STORAGE_KEY, next);
  return next;
}

export function deleteTaskDraft(draftId: string): TaskDraftRecord[] {
  const next = loadTaskDrafts().filter((d) => d.id !== draftId);
  writeJsonStorage(TASK_DRAFTS_STORAGE_KEY, next);
  return next;
}

export function getLatestDraftForUser(
  drafts: TaskDraftRecord[],
  userId: string,
  mode: 'create' | 'edit',
  editingTaskId?: string
): TaskDraftRecord | null {
  const matches = drafts
    .filter(
      (d) =>
        d.ownerUserId === userId &&
        d.mode === mode &&
        (mode === 'create' || d.editingTaskId === editingTaskId)
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return matches[0] ?? null;
}

export function hasEditConflict(
  baseTaskUpdatedAt: string | undefined,
  currentTaskUpdatedAt: string | undefined
): boolean {
  if (!baseTaskUpdatedAt || !currentTaskUpdatedAt) {
    return false;
  }
  return currentTaskUpdatedAt !== baseTaskUpdatedAt;
}

/* ---------------- B-08: Saved Filters / Views ---------------- */

export function loadSavedTaskViews(): SavedTaskViewRecord[] {
  const list = readJsonStorage<SavedTaskViewRecord[]>(SAVED_VIEWS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveTaskView(view: SavedTaskViewRecord): SavedTaskViewRecord[] {
  const current = loadSavedTaskViews();
  const next = [view, ...current.filter((v) => v.id !== view.id)].slice(0, 25);
  writeJsonStorage(SAVED_VIEWS_STORAGE_KEY, next);
  return next;
}

export function deleteTaskView(viewId: string): SavedTaskViewRecord[] {
  const next = loadSavedTaskViews().filter((v) => v.id !== viewId);
  writeJsonStorage(SAVED_VIEWS_STORAGE_KEY, next);
  return next;
}

/* ---------------- B-06: Dependencies & Blocked Status ---------------- */

export function isTaskResolvedForDependency(task: TaskRecord): boolean {
  return task.status === 'Completed' || isClosedIncompleteTask(task);
}

export function getDependencyState(
  task: TaskRecord,
  allTasks: TaskRecord[]
): {
  isBlocked: boolean;
  blockingTasks: TaskRecord[];
  resolvedDependencies: TaskRecord[];
  downstreamTasks: TaskRecord[];
} {
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const depIds = task.dependsOnTaskIds ?? [];
  const blockingTasks: TaskRecord[] = [];
  const resolvedDependencies: TaskRecord[] = [];

  for (const depId of depIds) {
    const dep = byId.get(depId);
    if (!dep) continue;
    if (isTaskResolvedForDependency(dep)) {
      resolvedDependencies.push(dep);
    } else {
      blockingTasks.push(dep);
    }
  }

  const downstreamTasks = allTasks.filter(
    (candidate) =>
      candidate.id !== task.id && (candidate.dependsOnTaskIds ?? []).includes(task.id)
  );

  const isBlocked =
    blockingTasks.length > 0 && task.status !== 'Completed' && !isClosedIncompleteTask(task);

  return {
    isBlocked,
    blockingTasks,
    resolvedDependencies,
    downstreamTasks,
  };
}

export function wouldCreateDependencyCycle(
  taskId: string,
  candidateDepId: string,
  allTasks: TaskRecord[]
): boolean {
  if (!taskId || !candidateDepId) return false;
  if (taskId === candidateDepId) return true;
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const stack = [candidateDepId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === taskId) {
      return true;
    }
    if (visited.has(currentId)) {
      continue;
    }
    visited.add(currentId);
    const node = byId.get(currentId);
    if (node?.dependsOnTaskIds) {
      for (const nextId of node.dependsOnTaskIds) {
        if (!visited.has(nextId)) {
          stack.push(nextId);
        }
      }
    }
  }

  return false;
}

/* ---------------- B-10: Subtasks / Checklists ---------------- */

export function computeSubtaskSummary(task: Pick<TaskRecord, 'subtasks'>): {
  total: number;
  completed: number;
  remaining: number;
  percent: number;
  allDone: boolean;
} {
  const list = task.subtasks ?? [];
  const total = list.length;
  const completed = list.filter((s) => s.completed).length;
  const remaining = total - completed;
  return {
    total,
    completed,
    remaining,
    percent: total > 0 ? Math.round((completed / total) * 100) : 100,
    allDone: remaining === 0,
  };
}

export function canCompleteTaskWithSubtasks(task: Pick<TaskRecord, 'subtasks'>): {
  allowed: boolean;
  remaining: number;
} {
  const summary = computeSubtaskSummary(task);
  return {
    allowed: summary.allDone,
    remaining: summary.remaining,
  };
}

export function canModifyTaskChecklist(
  task: Pick<
    TaskRecord,
    'status' | 'verifiedApproved' | 'closedIncomplete' | 'closureStatus' | 'creatorId' | 'assigneeId' | 'additionalAssigneeIds' | 'reviewerId'
  >,
  role: UserRole,
  actorId: string | undefined,
  permissionMatrix?: PermissionMatrix
): boolean {
  const isLocked =
    (task.status === 'Completed' && task.verifiedApproved) || isClosedIncompleteTask(task as TaskRecord);
  if (isLocked) return false;
  if (role === 'director' || role === 'super_admin') return true;
  if (permissionMatrix?.[role]?.edit_any_task) return true;
  if (!actorId) return false;
  if (
    task.assigneeId === actorId ||
    task.additionalAssigneeIds.includes(actorId) ||
    task.creatorId === actorId ||
    task.reviewerId === actorId
  ) {
    return true;
  }
  return role === 'department_manager' || role === 'team_leader';
}

function makeChecklistHistoryEvent(
  itemId: string,
  itemTitle: string,
  action: TaskChecklistHistoryAction,
  actor: { id: string; name: string },
  timestamp: string,
  detail?: string
): TaskChecklistHistoryEvent {
  return {
    id: `CHK-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    itemId,
    itemTitle,
    action,
    detail,
    actorId: actor.id,
    actorName: actor.name,
    timestamp,
  };
}

export function addSubtask(
  task: TaskRecord,
  title: string,
  nowIso: string,
  options?: { description?: string; actor?: { id: string; name: string } }
): TaskRecord {
  const trimmed = title.trim();
  if (!trimmed) return task;
  const cleanDescription = options?.description?.trim() || undefined;
  const actor = options?.actor;
  const nextId = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const nextItem: TaskSubtaskRecord = {
    id: nextId,
    title: trimmed,
    description: cleanDescription,
    completed: false,
    createdAt: nowIso,
    createdById: actor?.id,
    createdByName: actor?.name,
  };
  const nextHistory = actor
    ? [
        makeChecklistHistoryEvent(
          nextId,
          trimmed,
          'created',
          actor,
          nowIso,
          cleanDescription ? `Added with note: ${cleanDescription}` : undefined
        ),
        ...(task.checklistHistory ?? []),
      ]
    : task.checklistHistory;
  return {
    ...task,
    subtasks: [...(task.subtasks ?? []), nextItem],
    checklistHistory: nextHistory,
    updatedAt: nowIso,
  };
}

export function updateSubtask(
  task: TaskRecord,
  subtaskId: string,
  title: string,
  description: string | undefined,
  actor: { id: string; name: string },
  nowIso: string
): TaskRecord {
  const cleanTitle = title.trim();
  if (!cleanTitle) return task;
  const cleanDescription = description?.trim() || undefined;
  const existing = (task.subtasks ?? []).find((s) => s.id === subtaskId);
  if (!existing) return task;
  const titleChanged = existing.title !== cleanTitle;
  const descChanged = (existing.description ?? undefined) !== cleanDescription;
  if (!titleChanged && !descChanged) return task;

  const detailParts: string[] = [];
  if (titleChanged) detailParts.push(`"${existing.title}" → "${cleanTitle}"`);
  if (descChanged) {
    detailParts.push(
      cleanDescription ? `Description updated` : `Description cleared`
    );
  }

  return {
    ...task,
    subtasks: (task.subtasks ?? []).map((item) =>
      item.id === subtaskId
        ? {
            ...item,
            title: cleanTitle,
            description: cleanDescription,
            updatedAt: nowIso,
            updatedByName: actor.name,
          }
        : item
    ),
    checklistHistory: [
      makeChecklistHistoryEvent(
        subtaskId,
        cleanTitle,
        'updated',
        actor,
        nowIso,
        detailParts.join(' · ')
      ),
      ...(task.checklistHistory ?? []),
    ],
    updatedAt: nowIso,
  };
}

export function toggleSubtask(
  task: TaskRecord,
  subtaskId: string,
  actor: { id: string; name: string },
  nowIso: string
): TaskRecord {
  const target = (task.subtasks ?? []).find((item) => item.id === subtaskId);
  if (!target) return task;
  const nextDone = !target.completed;
  const subtasks = (task.subtasks ?? []).map((item) => {
    if (item.id !== subtaskId) return item;
    return {
      ...item,
      completed: nextDone,
      completedAt: nextDone ? nowIso : undefined,
      completedById: nextDone ? actor.id : undefined,
      completedByName: nextDone ? actor.name : undefined,
    };
  });
  return {
    ...task,
    subtasks,
    checklistHistory: [
      makeChecklistHistoryEvent(
        subtaskId,
        target.title,
        nextDone ? 'completed' : 'reopened',
        actor,
        nowIso,
        nextDone
          ? `Marked complete by ${actor.name}`
          : `Reopened by ${actor.name}`
      ),
      ...(task.checklistHistory ?? []),
    ],
    updatedAt: nowIso,
  };
}

export function removeSubtask(
  task: TaskRecord,
  subtaskId: string,
  nowIso: string,
  actor?: { id: string; name: string }
): TaskRecord {
  const target = (task.subtasks ?? []).find((item) => item.id === subtaskId);
  if (!target) return task;
  const nextHistory = actor
    ? [
        makeChecklistHistoryEvent(
          subtaskId,
          target.title,
          'removed',
          actor,
          nowIso,
          target.completed ? 'Removed after completion' : 'Removed while pending'
        ),
        ...(task.checklistHistory ?? []),
      ]
    : task.checklistHistory;
  return {
    ...task,
    subtasks: (task.subtasks ?? []).filter((item) => item.id !== subtaskId),
    checklistHistory: nextHistory,
    updatedAt: nowIso,
  };
}

/* ---------------- B-12: Deadline Extension Requests ---------------- */

export function requestDeadlineExtension(
  task: TaskRecord,
  input: {
    requestedDueDate: string;
    reason: string;
    actorId: string;
    actorName: string;
    nowStamp: string;
  }
): { ok: boolean; task: TaskRecord; error?: string; request?: TaskExtensionRequest } {
  const date = input.requestedDueDate.trim();
  const reason = input.reason.trim();
  if (!isValidIsoDate(date)) {
    return { ok: false, task, error: 'Please select a valid extension date.' };
  }
  if (date <= task.dueDate) {
    return { ok: false, task, error: 'Requested date must be after the current due date.' };
  }
  if (!reason) {
    return { ok: false, task, error: 'Please provide a reason for the extension request.' };
  }
  const req: TaskExtensionRequest = {
    id: `ext-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    requestedById: input.actorId,
    requestedByName: input.actorName,
    requestedAt: input.nowStamp,
    currentDueDate: task.dueDate,
    requestedDueDate: date,
    reason,
    status: 'pending',
  };
  return {
    ok: true,
    request: req,
    task: {
      ...task,
      extensionRequests: [req, ...(task.extensionRequests ?? [])],
      updatedAt: input.nowStamp,
    },
  };
}

export function decideDeadlineExtension(
  task: TaskRecord,
  input: {
    requestId: string;
    decision: 'approved' | 'rejected';
    note?: string;
    actorId: string;
    actorName: string;
    nowStamp: string;
  }
): { ok: boolean; task: TaskRecord; updatedRequest?: TaskExtensionRequest } {
  let updatedRequest: TaskExtensionRequest | undefined;
  const requests = (task.extensionRequests ?? []).map((req) => {
    if (req.id !== input.requestId || req.status !== 'pending') {
      return req;
    }
    updatedRequest = {
      ...req,
      status: input.decision,
      decidedById: input.actorId,
      decidedByName: input.actorName,
      decidedAt: input.nowStamp,
      decisionNote: input.note?.trim() || undefined,
    };
    return updatedRequest;
  });
  if (!updatedRequest) {
    return { ok: false, task };
  }
  const nextDueDate =
    input.decision === 'approved' ? updatedRequest.requestedDueDate : task.dueDate;
  const editEvent =
    input.decision === 'approved'
      ? {
          id: `chg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          editorId: input.actorId,
          editorName: input.actorName,
          changedAt: input.nowStamp,
          reason: `Deadline extension approved: ${input.note?.trim() || updatedRequest.reason}`,
          changes: [
            {
              field: 'dueDate',
              label: 'Due Date',
              oldValue: task.dueDate,
              newValue: updatedRequest.requestedDueDate,
            },
          ],
        }
      : null;

  return {
    ok: true,
    updatedRequest,
    task: {
      ...task,
      dueDate: nextDueDate,
      extensionRequests: requests,
      editHistory: editEvent ? [editEvent, ...(task.editHistory ?? [])] : task.editHistory,
      updatedAt: input.nowStamp,
    },
  };
}

/* ---------------- B-04: Bulk Actions ---------------- */

export type BulkTaskAction =
  | { type: 'reassign'; toEmployeeId: string; reason?: string }
  | { type: 'set_priority'; priority: TaskPriority; reason?: string }
  | { type: 'set_due_date'; dueDate: string; reason?: string }
  | { type: 'set_status'; status: TaskStatus; reason?: string };

export interface BulkActionResult {
  updatedTasks: TaskRecord[];
  updatedCount: number;
  skippedCount: number;
  skippedReasons: string[];
  activities: ActivityLogRecord[];
  notifications: NotificationRecord[];
}

export function applyBulkTaskAction(
  allTasks: TaskRecord[],
  selectedIds: string[],
  action: BulkTaskAction,
  actor: { id: string; name: string },
  dataset: DemoDataset,
  nowStamp: string
): BulkActionResult {
  const targetSet = new Set(selectedIds);
  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const activities: ActivityLogRecord[] = [];
  const notifications: NotificationRecord[] = [];
  const skippedReasons: string[] = [];
  let updatedCount = 0;
  let skippedCount = 0;
  const dateOnly = nowStamp.slice(0, 10);
  const timeOnly = nowStamp.slice(11, 16) || '10:00';

  const updatedTasks = allTasks.map((task) => {
    if (!targetSet.has(task.id)) {
      return task;
    }

    if (action.type === 'set_due_date' && !isValidIsoDate(action.dueDate)) {
      skippedCount += 1;
      skippedReasons.push(`${task.id}: invalid date`);
      return task;
    }

    if (action.type === 'set_status' && action.status === 'Completed') {
      const subCheck = canCompleteTaskWithSubtasks(task);
      const depCheck = getDependencyState(task, allTasks);
      if (!subCheck.allowed) {
        skippedCount += 1;
        skippedReasons.push(`${task.id}: ${subCheck.remaining} checklist item(s) incomplete`);
        return task;
      }
      if (depCheck.isBlocked) {
        skippedCount += 1;
        skippedReasons.push(`${task.id}: blocked by open dependency`);
        return task;
      }
    }

    let next: TaskRecord = { ...task, updatedAt: nowStamp };
    let fieldLabel = '';
    let oldVal = '';
    let newVal = '';

    if (action.type === 'reassign') {
      const toEmp = empMap.get(action.toEmployeeId);
      if (!toEmp || toEmp.id === task.assigneeId) {
        skippedCount += 1;
        return task;
      }
      const fromEmp = empMap.get(task.assigneeId);
      fieldLabel = 'Assignee';
      oldVal = fromEmp?.name ?? task.assigneeId;
      newVal = toEmp.name;
      next.assigneeId = toEmp.id;
      const handoverEntry: TaskHandoverRecord = {
        id: `ho-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        fromEmployeeId: task.assigneeId,
        fromEmployeeName: oldVal,
        toEmployeeId: toEmp.id,
        toEmployeeName: newVal,
        reason: action.reason?.trim() || 'Bulk reassignment',
        handedOverById: actor.id,
        handedOverByName: actor.name,
        handedOverAt: nowStamp,
      };
      next.handoverHistory = [handoverEntry, ...(task.handoverHistory ?? [])];
      notifications.push({
        id: `ntf-bulk-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        userId: toEmp.linkedDemoUserId ?? toEmp.id,
        category: 'Task Reassigned',
        message: `${task.id} (${task.title}) reassigned to ${toEmp.name} by ${actor.name}.`,
        taskId: task.id,
        read: false,
        createdAt: nowStamp,
      });
    } else if (action.type === 'set_priority') {
      if (task.priority === action.priority) {
        skippedCount += 1;
        return task;
      }
      fieldLabel = 'Priority';
      oldVal = task.priority;
      newVal = action.priority;
      next.priority = action.priority;
    } else if (action.type === 'set_due_date') {
      if (task.dueDate === action.dueDate) {
        skippedCount += 1;
        return task;
      }
      fieldLabel = 'Due Date';
      oldVal = task.dueDate;
      newVal = action.dueDate;
      next.dueDate = action.dueDate;
    } else if (action.type === 'set_status') {
      if (task.status === action.status) {
        skippedCount += 1;
        return task;
      }
      fieldLabel = 'Status';
      oldVal = task.status;
      newVal = action.status;
      next.status = action.status;
      if (action.status === 'Completed') {
        next.completedAt = dateOnly;
        next.progressPercent = 100;
        next.closedById = actor.id;
        next.closedByName = actor.name;
        next.closedDate = dateOnly;
        next.closedTime = timeOnly;
        next.closureStatus = 'Completed';
        next.closureReason = action.reason?.trim() || 'Bulk status completion';
      } else if (action.status === 'Closed But Incomplete') {
        next.closedIncomplete = true;
        next.closedById = actor.id;
        next.closedByName = actor.name;
        next.closedDate = dateOnly;
        next.closedTime = timeOnly;
        next.closureStatus = 'Closed But Incomplete';
        next.closureReason = action.reason?.trim() || 'Closed incomplete via bulk action';
      }
    }

    const editEvent = {
      id: `chg-bulk-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      editorId: actor.id,
      editorName: actor.name,
      changedAt: nowStamp,
      reason: action.reason?.trim() || `Bulk action: ${fieldLabel}`,
      changes: [{ field: fieldLabel.toLowerCase(), label: fieldLabel, oldValue: oldVal, newValue: newVal }],
    };
    next.editHistory = [editEvent, ...(task.editHistory ?? [])];

    activities.push({
      id: `act-bulk-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      taskId: task.id,
      actorId: actor.id,
      actorName: actor.name,
      departmentId: task.departmentId,
      action: 'Task Updated',
      detail: `Bulk ${fieldLabel} update: ${oldVal} -> ${newVal}`,
      timestamp: nowStamp,
    });

    updatedCount += 1;
    return next;
  });

  return {
    updatedTasks,
    updatedCount,
    skippedCount,
    skippedReasons,
    activities,
    notifications,
  };
}

/* ---------------- B-11: Handover & Absence Reassignment ---------------- */

export function applyAbsenceHandover(
  allTasks: TaskRecord[],
  fromEmployeeId: string,
  toEmployeeId: string,
  reason: string,
  actor: { id: string; name: string },
  dataset: DemoDataset,
  nowStamp: string
): BulkActionResult {
  const openIds = allTasks
    .filter(
      (t) =>
        t.assigneeId === fromEmployeeId &&
        t.status !== 'Completed' &&
        !isClosedIncompleteTask(t)
    )
    .map((t) => t.id);

  if (openIds.length === 0 || fromEmployeeId === toEmployeeId) {
    return {
      updatedTasks: allTasks,
      updatedCount: 0,
      skippedCount: 0,
      skippedReasons: [],
      activities: [],
      notifications: [],
    };
  }

  return applyBulkTaskAction(
    allTasks,
    openIds,
    {
      type: 'reassign',
      toEmployeeId,
      reason: reason.trim() || 'Absence / Leave Handover',
    },
    actor,
    dataset,
    nowStamp
  );
}

/* ---------------- B-07: Employee Workload Balancing ---------------- */

export type WorkloadStatus = 'Light' | 'Balanced' | 'Overloaded';

export interface EmployeeWorkloadRow {
  employee: EmployeeRecord;
  departmentName: string;
  activeCount: number;
  highPriorityCount: number;
  overdueCount: number;
  blockedCount: number;
  capacity: number;
  utilizationPercent: number;
  status: WorkloadStatus;
}

export function computeEmployeeWorkload(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  todayIso: string,
  capacity = DEFAULT_EMPLOYEE_CAPACITY
): EmployeeWorkloadRow[] {
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));

  return dataset.employees
    .filter((emp) => emp.active)
    .map((emp) => {
      const openTasks = tasks.filter(
        (t) =>
          (t.assigneeId === emp.id || t.additionalAssigneeIds.includes(emp.id)) &&
          t.status !== 'Completed' &&
          !isClosedIncompleteTask(t)
      );
      const activeCount = openTasks.length;
      const highPriorityCount = openTasks.filter((t) => t.priority === 'High').length;
      const overdueCount = openTasks.filter((t) => isTaskOverdue(t, todayIso)).length;
      const blockedCount = openTasks.filter((t) => getDependencyState(t, tasks).isBlocked).length;
      const utilizationPercent = capacity > 0 ? Math.round((activeCount / capacity) * 100) : 0;
      let status: WorkloadStatus = 'Light';
      if (utilizationPercent >= 100 || overdueCount >= 2) {
        status = 'Overloaded';
      } else if (utilizationPercent >= 60) {
        status = 'Balanced';
      }
      return {
        employee: emp,
        departmentName: deptMap.get(emp.departmentId) ?? 'Unassigned',
        activeCount,
        highPriorityCount,
        overdueCount,
        blockedCount,
        capacity,
        utilizationPercent,
        status,
      };
    })
    .sort(
      (a, b) =>
        b.utilizationPercent - a.utilizationPercent ||
        b.overdueCount - a.overdueCount ||
        a.employee.name.localeCompare(b.employee.name)
    );
}

/* ---------------- B-09: Global Entity Search ---------------- */

export interface GlobalSearchResults {
  screens: { group: NavGroupConfig; item: NavSubItemConfig }[];
  tasks: TaskRecord[];
  employees: EmployeeRecord[];
  departments: DepartmentRecord[];
}

export function searchGlobalEntities(
  query: string,
  context: {
    navGroups: NavGroupConfig[];
    tasks: TaskRecord[];
    employees: EmployeeRecord[];
    departments: DepartmentRecord[];
    getNavExtraText?: (group: NavGroupConfig, item: NavSubItemConfig) => string;
  }
): GlobalSearchResults {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { screens: [], tasks: [], employees: [], departments: [] };
  }
  const screens = searchNavigation(context.navGroups, query, context.getNavExtraText).slice(0, 6);
  const tasks = context.tasks
    .filter((t) =>
      `${t.id} ${t.title} ${t.status} ${t.priority} ${t.category}`.toLowerCase().includes(q)
    )
    .slice(0, 6);
  const employees = context.employees
    .filter((e) =>
      `${e.employeeCode} ${e.name} ${e.email} ${e.designation}`.toLowerCase().includes(q)
    )
    .slice(0, 5);
  const departments = context.departments
    .filter((d) => d.name.toLowerCase().includes(q))
    .slice(0, 5);

  return { screens, tasks, employees, departments };
}

/* ---------------- B-15: Configurable Escalations ---------------- */

export function getDefaultEscalationRules(): EscalationRuleRecord[] {
  return [
    {
      id: 'esc-overdue-1',
      name: 'Overdue Task Alert (1+ Day)',
      trigger: 'overdue_days',
      thresholdDays: 1,
      notifyRole: 'department_manager',
      enabled: true,
      autoBumpPriority: false,
      createdAt: '2026-12-20',
    },
    {
      id: 'esc-review-2',
      name: 'Pending Approval Escalation (2+ Days)',
      trigger: 'review_pending',
      thresholdDays: 2,
      notifyRole: 'director',
      enabled: true,
      autoBumpPriority: false,
      createdAt: '2026-12-20',
    },
    {
      id: 'esc-blocked-1',
      name: 'Blocked Dependency Warning',
      trigger: 'blocked_dependency',
      thresholdDays: 0,
      notifyRole: 'department_manager',
      enabled: true,
      autoBumpPriority: false,
      createdAt: '2026-12-20',
    },
  ];
}

export function loadEscalationRules(): EscalationRuleRecord[] {
  const saved = readJsonStorage<EscalationRuleRecord[] | null>(ESCALATION_RULES_STORAGE_KEY, null);
  if (Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  return getDefaultEscalationRules();
}

export function saveEscalationRules(rules: EscalationRuleRecord[]): EscalationRuleRecord[] {
  writeJsonStorage(ESCALATION_RULES_STORAGE_KEY, rules);
  return rules;
}

export interface TriggeredEscalationItem {
  ruleId: string;
  ruleName: string;
  notifyRole: EscalationRuleRecord['notifyRole'];
  taskId: string;
  taskTitle: string;
  reason: string;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return 0;
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.max(0, Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000));
}

export function evaluateEscalationRules(
  tasks: TaskRecord[],
  rules: EscalationRuleRecord[],
  todayIso: string
): TriggeredEscalationItem[] {
  const triggered: TriggeredEscalationItem[] = [];
  const activeRules = rules.filter((r) => r.enabled);

  for (const task of tasks) {
    if (task.status === 'Completed' || isClosedIncompleteTask(task)) {
      continue;
    }
    const depState = getDependencyState(task, tasks);

    for (const rule of activeRules) {
      if (rule.trigger === 'overdue_days' && isTaskOverdue(task, todayIso)) {
        const overdueDays = diffDaysIso(task.dueDate, todayIso);
        if (overdueDays >= rule.thresholdDays) {
          triggered.push({
            ruleId: rule.id,
            ruleName: rule.name,
            notifyRole: rule.notifyRole,
            taskId: task.id,
            taskTitle: task.title,
            reason: `Overdue by ${overdueDays} day(s)`,
          });
        }
      } else if (rule.trigger === 'review_pending' && task.status === 'Under Review') {
        const submittedDay = (task.submittedAt ?? task.dueDate).slice(0, 10);
        const ageDays = diffDaysIso(submittedDay, todayIso);
        if (ageDays >= rule.thresholdDays) {
          triggered.push({
            ruleId: rule.id,
            ruleName: rule.name,
            notifyRole: rule.notifyRole,
            taskId: task.id,
            taskTitle: task.title,
            reason: `Pending review for ${ageDays} day(s)`,
          });
        }
      } else if (rule.trigger === 'blocked_dependency' && depState.isBlocked) {
        triggered.push({
          ruleId: rule.id,
          ruleName: rule.name,
          notifyRole: rule.notifyRole,
          taskId: task.id,
          taskTitle: task.title,
          reason: `Blocked by ${depState.blockingTasks.map((b) => b.id).join(', ')}`,
        });
      }
    }
  }

  return triggered;
}
