import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { toIsoDate } from './dashboard';
import { getDefaultPermissionMatrix } from './admin';
import {
  applyAuditedTaskUpdate,
  applyTaskUpdate,
  buildTaskFormInput,
  canEditTask,
  computeTaskFieldChanges,
  createTasksFromForm,
  duplicateTaskRecord,
  getAuthorisedTasksForRole,
  getTasksForRoute,
  hasCriticalTaskChanges,
  isTaskFormDirty,
  normalizeDataset,
  sortTasks,
  validateTaskForm,
  type TaskFormInput,
} from './tasks';
import { NOT_AVAILABLE_LABEL, isClosedIncompleteTask, resolveClosureDisplay } from './foundationSchema';

const REF_DATE = new Date(2026, 11, 21);
const TODAY = toIsoDate(REF_DATE);

function validInput(overrides: Partial<TaskFormInput> = {}): TaskFormInput {
  return {
    title: 'Prepare weekly bank reconciliation',
    instructions: 'Match bank statement entries against ledger vouchers.',
    departmentId: 'dept-acc',
    subDepartment: 'MIS',
    category: 'Weekly',
    taskType: 'Reporting',
    priority: 'High',
    startDate: '2026-12-21',
    dueDate: '2026-12-25',
    dueTime: '17:00',
    assignmentModel: 'single',
    assigneeId: 'emp-007',
    additionalAssigneeIds: [],
    reviewerId: 'emp-003',
    approvalChain: ['Department Manager'],
    recurrenceFrequency: 'None',
    requiredEvidence: 'File / Report Upload',
    attachmentMeta: null,
    notes: '',
    ...overrides,
  };
}

test('validateTaskForm enforces required fields and date order', () => {
  assert.deepEqual(validateTaskForm(validInput()), {});

  const badDates = validateTaskForm(
    validInput({ startDate: '2026-12-25', dueDate: '2026-12-20' })
  );
  assert.ok(badDates.dueDate);

  const emptyTitle = validateTaskForm(validInput({ title: 'Hi' }));
  assert.ok(emptyTitle.title);
});

test('createTasksFromForm treats shared vs individual multi-assignee models distinctly', () => {
  const ds = createDemoDataset(REF_DATE);

  const shared = createTasksFromForm(
    validInput({
      assignmentModel: 'shared',
      assigneeId: 'emp-007',
      additionalAssigneeIds: ['emp-008'],
    }),
    'emp-001',
    ds.tasks
  );
  assert.equal(shared.length, 1);
  assert.equal(shared[0].assignmentModel, 'shared');
  assert.deepEqual(shared[0].additionalAssigneeIds, ['emp-008']);

  const individual = createTasksFromForm(
    validInput({
      assignmentModel: 'individual',
      assigneeId: 'emp-007',
      additionalAssigneeIds: ['emp-008'],
    }),
    'emp-001',
    ds.tasks
  );
  assert.equal(individual.length, 2);
  assert.notEqual(individual[0].id, individual[1].id);
  assert.equal(individual[0].assigneeId, 'emp-007');
  assert.equal(individual[1].assigneeId, 'emp-008');
  assert.equal(individual[0].assignmentModel, 'individual');
});

test('applyTaskUpdate preserves id and updates editable fields cleanly', () => {
  const ds = createDemoDataset(REF_DATE);
  const updated = applyTaskUpdate(ds.tasks[0], validInput({ title: 'Updated GSTR-1 Task Title' }));
  assert.equal(updated.id, ds.tasks[0].id);
  assert.equal(updated.title, 'Updated GSTR-1 Task Title');
});

test('getTasksForRoute slices overdue, returned, submitted, and categories accurately', () => {
  const ds = createDemoDataset(REF_DATE);
  const overdue = getTasksForRoute(ds.tasks, 'tasks-overdue', 'director', TODAY);
  assert.ok(overdue.length >= 2);
  assert.ok(overdue.every((t) => t.dueDate < TODAY && t.status !== 'Completed'));

  const returned = getTasksForRoute(ds.tasks, 'tasks-returned', 'director', TODAY);
  assert.ok(returned.every((t) => t.status === 'Changes Requested'));

  const monthly = getTasksForRoute(ds.tasks, 'cat-monthly', 'director', TODAY);
  assert.ok(monthly.every((t) => t.category === 'Monthly'));
});

test('sortTasks orders by priority and due date correctly', () => {
  const ds = createDemoDataset(REF_DATE);
  const byHighFirst = sortTasks(ds.tasks, 'priority', 'desc');
  assert.equal(byHighFirst[0].priority, 'High');
  assert.equal(byHighFirst[byHighFirst.length - 1].priority, 'Low');

  const byDueAsc = sortTasks(ds.tasks, 'dueDate', 'asc');
  assert.ok(byDueAsc[0].dueDate <= byDueAsc[byDueAsc.length - 1].dueDate);
});

test('validateTaskForm rejects malformed calendar dates such as Feb 30', () => {
  const invalidStart = validateTaskForm(validInput({ startDate: '2026-02-30' }));
  assert.ok(invalidStart.startDate);

  const invalidDue = validateTaskForm(validInput({ dueDate: '2026-13-01' }));
  assert.ok(invalidDue.dueDate);
});

test('getAuthorisedTasksForRole fails closed when restricted role has no employee record', () => {
  const ds = createDemoDataset(REF_DATE);
  assert.equal(getAuthorisedTasksForRole(ds.tasks, 'director', undefined).length, ds.tasks.length);
  assert.deepEqual(getAuthorisedTasksForRole(ds.tasks, 'employee', undefined), []);
  assert.deepEqual(getAuthorisedTasksForRole(ds.tasks, 'team_leader', undefined), []);
  assert.deepEqual(getAuthorisedTasksForRole(ds.tasks, 'department_manager', undefined), []);
});

test('getTasksForRoute excludes closedIncomplete tasks from submitted and returned queues', () => {
  const ds = createDemoDataset(REF_DATE);
  const augmented = [
    ...ds.tasks,
    {
      ...ds.tasks[0],
      id: 'TSK-991',
      status: 'Under Review' as const,
      closedIncomplete: true,
    },
    {
      ...ds.tasks[0],
      id: 'TSK-992',
      status: 'Changes Requested' as const,
      closedIncomplete: true,
    },
  ];
  const submitted = getTasksForRoute(augmented, 'tasks-submitted', 'director', TODAY);
  const returned = getTasksForRoute(augmented, 'tasks-returned', 'director', TODAY);
  assert.ok(!submitted.some((t) => t.id === 'TSK-991'));
  assert.ok(!returned.some((t) => t.id === 'TSK-992'));
});

test('canEditTask enforces permissionMatrix and allows creators on unapproved tasks', () => {
  const ds = createDemoDataset(REF_DATE);
  const matrix = getDefaultPermissionMatrix();
  const sample = { ...ds.tasks[0], creatorId: 'emp-005', status: 'In Progress' as const, verifiedApproved: false };

  assert.equal(canEditTask(sample, 'director', matrix, 'emp-001'), true);
  assert.equal(canEditTask(sample, 'super_admin', matrix, 'emp-002'), true);
  assert.equal(canEditTask(sample, 'department_manager', matrix, 'emp-003'), true);
  assert.equal(canEditTask(sample, 'employee', matrix, 'emp-009'), false);
  assert.equal(canEditTask(sample, 'employee', matrix, 'emp-005'), true);
  assert.equal(canEditTask(sample, 'reviewer', matrix, 'emp-006'), false);

  const verifiedClosed = { ...sample, status: 'Completed' as const, verifiedApproved: true };
  assert.equal(canEditTask(verifiedClosed, 'employee', matrix, 'emp-005'), false);

  const restrictedMatrix = {
    ...matrix,
    director: { ...matrix.director, edit_any_task: false },
  };
  assert.equal(canEditTask(sample, 'director', restrictedMatrix, 'emp-001'), false);
});

test('computeTaskFieldChanges, hasCriticalTaskChanges, and isTaskFormDirty detect diffs accurately', () => {
  const ds = createDemoDataset(REF_DATE);
  const task = ds.tasks[0];
  const initial = buildTaskFormInput(task);
  assert.equal(isTaskFormDirty(initial, { ...initial }), false);
  assert.deepEqual(computeTaskFieldChanges(task, initial, ds), []);

  const titleOnly = { ...initial, title: `${initial.title} Updated` };
  assert.equal(isTaskFormDirty(initial, titleOnly), true);
  const titleDiff = computeTaskFieldChanges(task, titleOnly, ds);
  assert.equal(titleDiff.length, 1);
  assert.equal(titleDiff[0].field, 'title');
  assert.equal(hasCriticalTaskChanges(titleDiff), false);

  const deadlineChange = { ...initial, dueDate: '2027-01-10', assigneeId: 'emp-008' };
  const criticalDiff = computeTaskFieldChanges(task, deadlineChange, ds);
  assert.equal(hasCriticalTaskChanges(criticalDiff), true);
  assert.ok(criticalDiff.some((c) => c.field === 'dueDate'));
  assert.ok(criticalDiff.some((c) => c.field === 'assigneeId' && c.newValue !== 'emp-008'));
});

test('applyAuditedTaskUpdate appends editHistory, preserves comments & attachments, and notifies affected users', () => {
  const ds = createDemoDataset(REF_DATE);
  const originalTask = {
    ...ds.tasks[0],
    assigneeId: 'emp-007',
    reviewerId: 'emp-003',
    attachments: [
      {
        id: 'ATT-1',
        name: 'existing-proof.pdf',
        sizeBytes: 1200,
        mimeType: 'application/pdf',
        uploadedById: 'emp-007',
        uploadedByName: 'Vikas Gupta (Demo)',
        uploadedAt: '2026-12-20 10:00',
      },
    ],
  };
  const augmentedDs = {
    ...ds,
    tasks: ds.tasks.map((t, i) => (i === 0 ? originalTask : t)),
  };
  const priorCommentsCount = augmentedDs.comments.length;
  const input = {
    ...buildTaskFormInput(originalTask),
    dueDate: '2027-01-05',
    assigneeId: 'emp-008',
  };

  const result = applyAuditedTaskUpdate(augmentedDs, {
    existing: originalTask,
    input,
    editorId: 'emp-001',
    editorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-23 11:00',
    reason: 'Year-end filing extension approved.',
  });

  assert.equal(result.changes.length, 2);
  assert.ok(result.event);
  assert.equal(result.event?.reason, 'Year-end filing extension approved.');
  assert.equal(result.updatedTask.editHistory?.length, 1);
  assert.equal(result.updatedTask.attachments?.length, 1);
  assert.equal(result.dataset.comments.length, priorCommentsCount);
  assert.equal(result.dataset.activities[0].action, 'Task Edited');
  // Editor should not be notified; old assignee, new assignee, and reviewer should be notified
  assert.equal(result.notificationCount, 3);
  assert.ok(!result.dataset.notifications.slice(0, 3).some((n) => n.userId === 'emp-001'));

  // No-op edit appends nothing
  const noop = applyAuditedTaskUpdate(result.dataset, {
    existing: result.updatedTask,
    input,
    editorId: 'emp-001',
    editorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-23 11:05',
  });
  assert.equal(noop.changes.length, 0);
  assert.equal(noop.event, null);
});

test('duplicateTaskRecord creates a new TSK id with clean history, zero progress, and no copied attachments', () => {
  const ds = createDemoDataset(REF_DATE);
  const completedSource = {
    ...ds.tasks[0],
    status: 'Completed' as const,
    progressPercent: 100,
    verifiedApproved: true,
    completedAt: '2026-12-22',
    editHistory: [
      {
        id: 'EDT-1',
        editorId: 'emp-001',
        editorName: 'Rajesh Sharma (Demo)',
        changedAt: '2026-12-21 10:00',
        changes: [{ field: 'priority', label: 'Priority', oldValue: 'Low', newValue: 'High' }],
      },
    ],
    attachments: [
      {
        id: 'ATT-99',
        name: 'old.pdf',
        sizeBytes: 500,
        mimeType: 'application/pdf',
        uploadedById: 'emp-007',
        uploadedByName: 'Vikas Gupta (Demo)',
        uploadedAt: '2026-12-21 10:00',
      },
    ],
  };

  const { dataset: nextDs, duplicatedTask } = duplicateTaskRecord(ds, {
    sourceTask: completedSource,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-23 12:00',
  });

  assert.notEqual(duplicatedTask.id, completedSource.id);
  assert.match(duplicatedTask.id, /^TSK-\d+$/);
  assert.equal(duplicatedTask.title, `${completedSource.title} (Copy)`);
  assert.equal(duplicatedTask.status, 'Assigned');
  assert.equal(duplicatedTask.progressPercent, 0);
  assert.equal(duplicatedTask.verifiedApproved, false);
  assert.equal(duplicatedTask.completedAt, undefined);
  assert.deepEqual(duplicatedTask.editHistory, []);
  assert.deepEqual(duplicatedTask.closureHistory, []);
  assert.deepEqual(duplicatedTask.attachments, []);
  assert.equal(duplicatedTask.attachmentMeta, null);
  assert.equal(nextDs.activities[0].action, 'Task Duplicated');
});

test('normalizeDataset migrates legacy closedIncomplete tasks to exact Closed But Incomplete with Not Available fallbacks', () => {
  const ds = createDemoDataset(REF_DATE);
  const legacyTasks = ds.tasks.map((task, idx) =>
    idx === 0
      ? {
          ...task,
          status: 'On Hold' as const,
          closedIncomplete: true,
          rejectedReason: 'Legacy incomplete closure',
          rejectedAt: '2026-12-20',
          closedByName: undefined,
          closedTime: undefined,
        }
      : idx === 1
        ? {
            ...task,
            status: 'Completed' as const,
            verifiedApproved: true,
            completedAt: '2026-12-19',
            closedByName: undefined,
            closedTime: undefined,
          }
        : task
  );

  const normalized = normalizeDataset({ ...ds, tasks: legacyTasks });
  assert.ok(normalized);
  const migrated = normalized.tasks[0];
  assert.equal(migrated.status, 'Closed But Incomplete');
  assert.equal(isClosedIncompleteTask(migrated), true);
  const migratedDisplay = resolveClosureDisplay(migrated);
  assert.ok(migratedDisplay);
  assert.equal(migratedDisplay.closedByName, NOT_AVAILABLE_LABEL);
  assert.equal(migratedDisplay.closedTime, NOT_AVAILABLE_LABEL);
  assert.equal(migratedDisplay.closedDate, '2026-12-20');
  assert.equal(migratedDisplay.closureReason, 'Legacy incomplete closure');
  assert.equal(migratedDisplay.isHistoricalUnknown, true);

  const legacyCompletedDisplay = resolveClosureDisplay(normalized.tasks[1]);
  assert.ok(legacyCompletedDisplay);
  assert.equal(legacyCompletedDisplay.closedByName, NOT_AVAILABLE_LABEL);
  assert.equal(legacyCompletedDisplay.closedTime, NOT_AVAILABLE_LABEL);
  assert.equal(legacyCompletedDisplay.closedDate, '2026-12-19');
  assert.equal(legacyCompletedDisplay.isHistoricalUnknown, true);
});

test('normalizeDataset safely drops null and primitive entries inside dataset arrays', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const corrupted = {
    ...ds,
    tasks: [null, 'bad', 42, [], ds.tasks[0]],
    departments: [null, ds.departments[0], 123],
    employees: [undefined, ds.employees[0], 'invalid'],
    comments: [null, ...ds.comments.slice(0, 1)],
    activities: ['corrupt', ...ds.activities.slice(0, 1)],
    notifications: [false, ...ds.notifications.slice(0, 1)],
  };

  const normalized = normalizeDataset(corrupted);
  assert.ok(normalized);
  assert.equal(normalized.tasks.length, 1);
  assert.ok(normalized.departments.length >= 30);
  assert.ok(normalized.departments.every((d) => d && typeof d === 'object' && !Array.isArray(d)));
  assert.equal(normalized.employees.length, 1);
  assert.equal(normalized.comments.length, Math.min(1, ds.comments.length));
  assert.equal(normalized.activities.length, Math.min(1, ds.activities.length));
  assert.equal(normalized.notifications.length, Math.min(1, ds.notifications.length));
});

