import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { toIsoDate } from './dashboard';
import {
  applyTaskUpdate,
  createTasksFromForm,
  getAuthorisedTasksForRole,
  getTasksForRoute,
  sortTasks,
  validateTaskForm,
  type TaskFormInput,
} from './tasks';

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
