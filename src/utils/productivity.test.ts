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
  wouldCreateDependencyCycle,
} from './productivity';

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
