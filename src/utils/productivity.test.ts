import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import { APP_NAVIGATION } from '../constants/navigation';
import type { TaskRecord } from '../types/domain';
import {
  addSubtask,
  applyAbsenceHandover,
  applyBulkTaskAction,
  canCompleteTaskWithSubtasks,
  canModifyTaskChecklist,
  computeEmployeeWorkload,
  computeSubtaskSummary,
  decideDeadlineExtension,
  evaluateEscalationRules,
  getDefaultEscalationRules,
  getDependencyState,
  getLatestDraftForUser,
  hasEditConflict,
  removeSubtask,
  requestDeadlineExtension,
  searchGlobalEntities,
  toggleSubtask,
  updateSubtask,
  wouldCreateDependencyCycle,
} from './productivity';
import {
  applyTaskUpdate,
  buildTaskFormInput,
  createTasksFromForm,
  isTaskFormDirty,
} from './tasks';

const TODAY = '2026-12-23';
const NOW = '2026-12-23 10:30';
const ACTOR = { id: 'emp-001', name: 'Rajesh Dusad' };

function makeTask(overrides: Partial<TaskRecord>): TaskRecord {
  return {
    id: 'TSK-901',
    title: 'Sample Task',
    instructions: 'Check process',
    departmentId: 'dept-ops',
    category: 'Daily',
    priority: 'Medium',
    status: 'In Progress',
    assignmentModel: 'single',
    creatorId: 'emp-001',
    assigneeId: 'emp-002',
    additionalAssigneeIds: [],
    reviewerId: 'emp-001',
    startDate: '2026-12-20',
    dueDate: '2026-12-25',
    dueTime: '17:00',
    verifiedApproved: false,
    progressPercent: 40,
    ...overrides,
  };
}

test('hasEditConflict detects stale edit timestamps cleanly', () => {
  assert.equal(hasEditConflict('2026-12-23 10:00', '2026-12-23 10:00'), false);
  assert.equal(hasEditConflict('2026-12-23 10:00', '2026-12-23 10:15'), true);
  assert.equal(hasEditConflict(undefined, '2026-12-23 10:15'), false);
});

test('getLatestDraftForUser returns newest draft matching user and mode', () => {
  const base = {
    title: 'Draft',
    instructions: '',
    departmentId: 'dept-ops',
    category: 'Daily' as const,
    priority: 'Medium' as const,
    startDate: TODAY,
    dueDate: TODAY,
    dueTime: '17:00',
    assigneeId: 'emp-002',
    notes: '',
  };
  const drafts = [
    { ...base, id: 'd1', ownerUserId: 'u1', mode: 'create' as const, updatedAt: '2026-12-23T09:00:00Z' },
    { ...base, id: 'd2', ownerUserId: 'u1', mode: 'create' as const, updatedAt: '2026-12-23T11:00:00Z' },
    { ...base, id: 'd3', ownerUserId: 'u2', mode: 'create' as const, updatedAt: '2026-12-23T12:00:00Z' },
  ];
  assert.equal(getLatestDraftForUser(drafts, 'u1', 'create')?.id, 'd2');
  assert.equal(getLatestDraftForUser(drafts, 'u1', 'edit', 'TSK-101'), null);
});

test('dependency blocking and DFS cycle detection work correctly', () => {
  const a = makeTask({ id: 'TSK-A', dependsOnTaskIds: ['TSK-B'] });
  const b = makeTask({ id: 'TSK-B', dependsOnTaskIds: ['TSK-C'] });
  const c = makeTask({ id: 'TSK-C', status: 'In Progress' });
  const all = [a, b, c];

  assert.equal(getDependencyState(a, all).isBlocked, true);
  assert.equal(wouldCreateDependencyCycle('TSK-C', 'TSK-A', all), true);
  assert.equal(wouldCreateDependencyCycle('TSK-A', 'TSK-A', all), true);
  assert.equal(wouldCreateDependencyCycle('TSK-A', 'TSK-C', all), false);

  const completedB = { ...b, status: 'Completed' as const };
  assert.equal(getDependencyState(a, [a, completedB, c]).isBlocked, false);
});

test('subtask checklist CRUD and parent completion validation', () => {
  let t = makeTask({ id: 'TSK-S1' });
  t = addSubtask(t, 'Verify weight log', NOW);
  t = addSubtask(t, 'Sign dispatch sheet', NOW);
  assert.equal(computeSubtaskSummary(t).total, 2);
  assert.equal(canCompleteTaskWithSubtasks(t).allowed, false);

  const firstId = t.subtasks![0].id;
  t = toggleSubtask(t, firstId, ACTOR, NOW);
  assert.equal(computeSubtaskSummary(t).completed, 1);
  assert.equal(computeSubtaskSummary(t).percent, 50);
  assert.equal(canCompleteTaskWithSubtasks(t).allowed, false);

  const secondId = t.subtasks![1].id;
  t = removeSubtask(t, secondId, NOW);
  assert.equal(canCompleteTaskWithSubtasks(t).allowed, true);
});

test('deadline extension request and approve/reject update dueDate and editHistory', () => {
  const t = makeTask({ id: 'TSK-E1', dueDate: '2026-12-24' });
  const bad = requestDeadlineExtension(t, {
    requestedDueDate: '2026-12-24',
    reason: 'Same day',
    actorId: ACTOR.id,
    actorName: ACTOR.name,
    nowStamp: NOW,
  });
  assert.equal(bad.ok, false);

  const req = requestDeadlineExtension(t, {
    requestedDueDate: '2026-12-28',
    reason: 'Vendor delay',
    actorId: ACTOR.id,
    actorName: ACTOR.name,
    nowStamp: NOW,
  });
  assert.equal(req.ok, true);
  assert.equal(req.task.dueDate, '2026-12-24');

  const approved = decideDeadlineExtension(req.task, {
    requestId: req.request!.id,
    decision: 'approved',
    note: 'Approved for 4 days',
    actorId: ACTOR.id,
    actorName: ACTOR.name,
    nowStamp: NOW,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.task.dueDate, '2026-12-28');
  assert.equal(approved.task.editHistory?.length, 1);
});

test('applyBulkTaskAction skips blocked or incomplete-subtask tasks on Complete', () => {
  const dataset = createDemoDataset(new Date('2026-12-23T10:00:00Z'));
  const t1 = makeTask({ id: 'TSK-B1', status: 'In Progress' });
  const t2 = makeTask({
    id: 'TSK-B2',
    status: 'In Progress',
    subtasks: [{ id: 's1', title: 'Checklist', completed: false }],
  });
  const t3 = makeTask({ id: 'TSK-B3', status: 'In Progress', dependsOnTaskIds: ['TSK-B1'] });

  const res = applyBulkTaskAction(
    [t1, t2, t3],
    ['TSK-B1', 'TSK-B2', 'TSK-B3'],
    { type: 'set_status', status: 'Completed' },
    ACTOR,
    dataset,
    NOW
  );
  assert.equal(res.updatedCount, 1);
  assert.equal(res.skippedCount, 2);
  assert.equal(res.updatedTasks.find((t) => t.id === 'TSK-B1')?.status, 'Completed');
  assert.equal(res.updatedTasks.find((t) => t.id === 'TSK-B2')?.status, 'In Progress');
  assert.equal(res.updatedTasks.find((t) => t.id === 'TSK-B3')?.status, 'In Progress');
});

test('applyAbsenceHandover transfers open tasks with handoverHistory and notifications', () => {
  const dataset = createDemoDataset(new Date('2026-12-23T10:00:00Z'));
  const [empA, empB] = dataset.employees.filter((e) => e.active);
  const open = makeTask({ id: 'TSK-H1', assigneeId: empA.id, status: 'In Progress' });
  const done = makeTask({ id: 'TSK-H2', assigneeId: empA.id, status: 'Completed' });

  const res = applyAbsenceHandover(
    [open, done],
    empA.id,
    empB.id,
    'Annual leave cover',
    ACTOR,
    dataset,
    NOW
  );
  assert.equal(res.updatedCount, 1);
  const moved = res.updatedTasks.find((t) => t.id === 'TSK-H1')!;
  assert.equal(moved.assigneeId, empB.id);
  assert.equal(moved.handoverHistory?.length, 1);
  assert.equal(res.updatedTasks.find((t) => t.id === 'TSK-H2')?.assigneeId, empA.id);
});

test('computeEmployeeWorkload, searchGlobalEntities, and evaluateEscalationRules work end-to-end', () => {
  const dataset = createDemoDataset(new Date('2026-12-23T10:00:00Z'));
  const rows = computeEmployeeWorkload(dataset, dataset.tasks, TODAY);
  assert.ok(rows.length > 0);
  assert.ok(['Light', 'Balanced', 'Overloaded'].includes(rows[0].status));

  const firstTask = dataset.tasks[0];
  const search = searchGlobalEntities(firstTask.id, {
    navGroups: APP_NAVIGATION,
    tasks: dataset.tasks,
    employees: dataset.employees,
    departments: dataset.departments,
  });
  assert.ok(search.tasks.some((t) => t.id === firstTask.id));

  const rules = getDefaultEscalationRules();
  const overdueTask = makeTask({ id: 'TSK-OV1', dueDate: '2026-12-19', status: 'In Progress' });
  const triggered = evaluateEscalationRules([overdueTask], rules, TODAY);
  assert.ok(triggered.some((item) => item.taskId === 'TSK-OV1'));
});

test('Prod Phase 4: task creation checklist, optional descriptions, multi-user history, auto-close safety, and permissions', () => {
  const dataset = createDemoDataset(new Date('2026-12-23T10:00:00Z'));
  const baseInput = buildTaskFormInput(dataset.tasks[0]);
  baseInput.title = 'Quarterly Audit Prep';
  baseInput.instructions = 'Prepare and verify all statutory files';
  baseInput.assignmentModel = 'single';
  baseInput.additionalAssigneeIds = [];
  baseInput.checklistItems = [];

  // 0 items allowed
  const [zeroTask] = createTasksFromForm(baseInput, 'emp-001', dataset.tasks, {
    actorName: 'Rajesh Sharma (Demo)',
    createdAt: NOW,
  });
  assert.equal(zeroTask.subtasks, undefined);

  // Multiple items with optional descriptions & multi-assignee individual cloning
  const multiInput = {
    ...baseInput,
    assignmentModel: 'individual' as const,
    assigneeId: 'emp-007',
    additionalAssigneeIds: ['emp-008'],
    checklistItems: [
      { id: 'draft-1', title: 'Collect GST returns', description: 'Months Oct–Dec' },
      { id: 'draft-2', title: 'Reconcile ledger balances' },
    ],
  };
  const [indA, indB] = createTasksFromForm(multiInput, 'emp-001', dataset.tasks, {
    actorName: 'Rajesh Sharma (Demo)',
    createdAt: NOW,
  });
  assert.equal(indA.subtasks?.length, 2);
  assert.equal(indB.subtasks?.length, 2);
  assert.notEqual(indA.subtasks![0].id, indB.subtasks![0].id);
  assert.equal(indA.subtasks![0].description, 'Months Oct–Dec');
  assert.equal(indA.subtasks![1].description, undefined);
  assert.equal(indA.checklistHistory?.length, 2);
  assert.equal(indA.checklistHistory![0].action, 'created');

  // isTaskFormDirty catches checklist changes
  const initialClean = { ...baseInput, checklistItems: [] };
  const dirtyChanged = {
    ...baseInput,
    checklistItems: [{ id: 'd1', title: 'New Step', description: 'Opt' }],
  };
  assert.equal(isTaskFormDirty(initialClean, dirtyChanged), true);

  // Multi-user workflow inside task details + history tracking
  const userA = { id: 'emp-007', name: 'Vikas Gupta (Demo)' };
  const userB = { id: 'emp-003', name: 'Amit Kulkarni (Demo)' };

  let t = addSubtask(indA, 'Confirm TDS challans', '2026-12-23 11:00', {
    description: 'Attach bank receipt',
    actor: userA,
  });
  assert.equal(t.subtasks?.length, 3);
  assert.equal(t.checklistHistory?.[0].action, 'created');

  // Edit title/description keeps completion state intact & logs updated event
  const targetId = t.subtasks![0].id;
  t = updateSubtask(t, targetId, 'Collect GSTR-1 & GSTR-3B', 'Oct–Dec signed PDFs', userB, '2026-12-23 11:10');
  assert.equal(t.subtasks![0].title, 'Collect GSTR-1 & GSTR-3B');
  assert.equal(t.subtasks![0].description, 'Oct–Dec signed PDFs');
  assert.equal(t.checklistHistory?.[0].action, 'updated');

  // Complete all 3 items across two users — task status MUST NOT auto-close
  t = toggleSubtask(t, t.subtasks![0].id, userA, '2026-12-23 12:00');
  t = toggleSubtask(t, t.subtasks![1].id, userB, '2026-12-23 12:05');
  t = toggleSubtask(t, t.subtasks![2].id, userA, '2026-12-23 12:10');
  const summary = computeSubtaskSummary(t);
  assert.equal(summary.completed, 3);
  assert.equal(summary.remaining, 0);
  assert.equal(summary.percent, 100);
  assert.equal(t.status, 'Assigned');
  assert.equal(t.subtasks![0].completedByName, 'Vikas Gupta (Demo)');
  assert.equal(t.subtasks![1].completedByName, 'Amit Kulkarni (Demo)');

  // Reopen & remove record append-only history
  t = toggleSubtask(t, t.subtasks![0].id, userB, '2026-12-23 12:20');
  assert.equal(t.subtasks![0].completed, false);
  assert.equal(t.checklistHistory?.[0].action, 'reopened');
  t = removeSubtask(t, t.subtasks![2].id, '2026-12-23 12:25', userB);
  assert.equal(t.checklistHistory?.[0].action, 'removed');
  assert.equal(t.subtasks?.length, 2);

  // applyTaskUpdate preserves checklist items, completion flags & history
  const edited = applyTaskUpdate(t, {
    ...buildTaskFormInput(t),
    title: 'Quarterly Audit Prep (Updated)',
  });
  assert.equal(edited.subtasks?.length, 2);
  assert.equal(edited.subtasks![1].completed, true);
  assert.equal(edited.checklistHistory?.length, t.checklistHistory?.length);

  // Permission gate respects role, assignment & closed/locked status
  assert.equal(canModifyTaskChecklist(t, 'director', 'emp-001'), true);
  assert.equal(canModifyTaskChecklist(t, 'employee', 'emp-007'), true);
  assert.equal(canModifyTaskChecklist(t, 'employee', 'emp-009'), false);
  assert.equal(
    canModifyTaskChecklist({ ...t, status: 'Completed', verifiedApproved: true }, 'director', 'emp-001'),
    false
  );
  assert.equal(
    canModifyTaskChecklist({ ...t, status: 'Closed But Incomplete', closedIncomplete: true }, 'director', 'emp-001'),
    false
  );
});

