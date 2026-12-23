import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  applyRejectIncompleteTransition,
  applyReopenRejectedTransition,
  filterAndSortApprovalTasks,
  getApprovalCounts,
  getApprovalHistoryEntries,
  getApprovalTasksForRoute,
  isAwaitingApproval,
} from './approvals';

const TODAY = '2026-12-21';

test('getApprovalTasksForRoute classifies pending, my reviews, returned, and approved accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const director = ds.employees.find((e) => e.id === 'emp-001')!;

  const pending = getApprovalTasksForRoute(ds.tasks, 'approvals-pending', 'director', director.id, director);
  // TSK-101, TSK-107, TSK-111, TSK-115 (Under Review) + TSK-113 (Completed & !verifiedApproved)
  assert.equal(pending.length, 5);
  assert.equal(pending.every(isAwaitingApproval), true);

  const myReviews = getApprovalTasksForRoute(ds.tasks, 'approvals-my-reviews', 'director', director.id, director);
  // Director is reviewer on TSK-113 and TSK-115 among awaiting items
  assert.deepEqual(
    myReviews.map((t) => t.id).sort(),
    ['TSK-113', 'TSK-115']
  );

  const returned = getApprovalTasksForRoute(ds.tasks, 'approvals-returned', 'director', director.id, director);
  assert.deepEqual(returned.map((t) => t.id), ['TSK-106']);

  const approved = getApprovalTasksForRoute(ds.tasks, 'approvals-approved', 'director', director.id, director);
  assert.equal(approved.length, 4);
  assert.equal(approved.every((t) => t.verifiedApproved), true);
});

test('applyRejectIncompleteTransition enforces mandatory reason and role, then reopen restores task', () => {
  const ds = createDemoDataset(new Date(TODAY));

  const missingReason = applyRejectIncompleteTransition(ds, {
    taskId: 'TSK-101',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    reason: '   ',
    todayIso: TODAY,
    timestamp: `${TODAY} 11:00`,
  });
  assert.equal(missingReason.ok, false);

  const employeeAttempt = applyRejectIncompleteTransition(ds, {
    taskId: 'TSK-115',
    actorId: 'emp-005',
    actorName: 'Suresh Yadav (Demo)',
    actorRole: 'employee',
    reason: 'Not allowed',
    todayIso: TODAY,
    timestamp: `${TODAY} 11:01`,
  });
  assert.equal(employeeAttempt.ok, false);

  const rejected = applyRejectIncompleteTransition(ds, {
    taskId: 'TSK-101',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    reason: 'Duplicate invoice numbers require audit closure.',
    todayIso: TODAY,
    timestamp: `${TODAY} 11:05`,
  });
  assert.equal(rejected.ok, true);

  const rejectedList = getApprovalTasksForRoute(
    rejected.dataset.tasks,
    'approvals-rejected',
    'director',
    'emp-001'
  );
  assert.deepEqual(rejectedList.map((t) => t.id), ['TSK-101']);
  assert.equal(rejected.dataset.activities[0].action, 'Closed But Incomplete');
  const closedTask = rejected.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(closedTask.status, 'Closed But Incomplete');
  assert.equal(closedTask.closedIncomplete, true);
  assert.equal(closedTask.closedByName, 'Rajesh Sharma (Demo)');
  assert.equal(closedTask.closedDate, TODAY);
  assert.equal(closedTask.closedTime, '11:05');
  assert.equal(closedTask.closureStatus, 'Closed But Incomplete');
  assert.equal(closedTask.closureReason, 'Duplicate invoice numbers require audit closure.');
  assert.equal(closedTask.closureHistory?.length, 1);

  const reopened = applyReopenRejectedTransition(rejected.dataset, {
    taskId: 'TSK-101',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Reopened after supplier credit note received.',
    timestamp: `${TODAY} 11:10`,
  });
  assert.equal(reopened.ok, true);
  const taskAfter = reopened.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(taskAfter.closedIncomplete, false);
  assert.equal(taskAfter.status, 'In Progress');
  assert.equal(taskAfter.closedByName, undefined);
  assert.equal(taskAfter.closedDate, undefined);
  assert.equal(taskAfter.closureHistory?.length, 1);

  const resubmitted = {
    ...reopened.dataset,
    tasks: reopened.dataset.tasks.map((t) =>
      t.id === 'TSK-101' ? { ...t, status: 'Under Review' as const } : t
    ),
  };
  const reclosed = applyRejectIncompleteTransition(resubmitted, {
    taskId: 'TSK-101',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    reason: 'Credit note mismatch still unresolved.',
    todayIso: TODAY,
    timestamp: `${TODAY} 12:15`,
  });
  assert.equal(reclosed.ok, true);
  const taskReclosed = reclosed.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(taskReclosed.status, 'Closed But Incomplete');
  assert.equal(taskReclosed.closureHistory?.length, 2);
  assert.equal(taskReclosed.closureHistory?.[0].closureReason, 'Duplicate invoice numbers require audit closure.');
  assert.equal(taskReclosed.closureHistory?.[1].closureReason, 'Credit note mismatch still unresolved.');
  assert.equal(taskReclosed.closureHistory?.[1].closedTime, '12:15');
});

test('filterAndSortApprovalTasks and getApprovalHistoryEntries filter accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const pending = getApprovalTasksForRoute(ds.tasks, 'approvals-pending', 'director', 'emp-001');

  const highOnly = filterAndSortApprovalTasks(
    pending,
    { query: 'gstr', departmentId: 'dept-acc', priority: 'High', sortBy: 'priority_desc' },
    ds.employees
  );
  assert.deepEqual(highOnly.map((t) => t.id), ['TSK-101']);

  const history = getApprovalHistoryEntries(ds.activities, {
    query: '',
    action: 'All',
    departmentId: 'all',
  });
  // Seeded activities have 5 approval-related entries (excludes Role Configuration Checked)
  assert.equal(history.length, 5);

  const counts = getApprovalCounts(ds.tasks, ds.activities, 'director', 'emp-001');
  assert.equal(counts.pending, 5);
  assert.equal(counts.myReviews, 2);
  assert.equal(counts.history, 5);
});

test('getApprovalTasksForRoute excludes closedIncomplete from pending/returned and fails closed when restricted role lacks employee record', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const modifiedTasks = ds.tasks.map((t) =>
    t.id === 'TSK-101' || t.id === 'TSK-106'
      ? { ...t, closedIncomplete: true, rejectedReason: 'Closed in test' }
      : t
  );

  const pending = getApprovalTasksForRoute(modifiedTasks, 'approvals-pending', 'director', 'emp-001');
  assert.equal(pending.some((t) => t.id === 'TSK-101'), false);

  const returned = getApprovalTasksForRoute(modifiedTasks, 'approvals-returned', 'director', 'emp-001');
  assert.equal(returned.some((t) => t.id === 'TSK-106'), false);

  const rejected = getApprovalTasksForRoute(modifiedTasks, 'approvals-rejected', 'director', 'emp-001');
  assert.deepEqual(rejected.map((t) => t.id).sort(), ['TSK-101', 'TSK-106']);

  const restrictedEmpty = getApprovalTasksForRoute(ds.tasks, 'approvals-pending', 'department_manager', '', undefined);
  assert.deepEqual(restrictedEmpty, []);
});

