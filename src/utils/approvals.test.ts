import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  APPROVAL_ACTION_LABELS,
  applyBulkApprovalDecision,
  applyRejectIncompleteTransition,
  applyReopenRejectedTransition,
  canRejectOrCloseIncomplete,
  computeReviewerMetrics,
  filterAndSortApprovalTasks,
  formatTurnaroundHours,
  getApprovalCounts,
  getApprovalHistoryEntries,
  getApprovalTasksForRoute,
  getPendingWaitInfo,
  getStageProgressSummary,
  getTaskBulkEligibility,
  isAwaitingApproval,
  parseApprovalTimestampMs,
} from './approvals';
import { getDefaultPermissionMatrix } from './admin';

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

test('Phase 8: multi-stage summary, pending wait info, and turnaround formatting work accurately', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const tsk101 = ds.tasks.find((t) => t.id === 'TSK-101')!;
  const summary = getStageProgressSummary(tsk101);
  assert.equal(summary.isMultiStage, true);
  assert.equal(summary.current, 1);
  assert.equal(summary.total, 2);
  assert.equal(summary.activeLabel, 'Department Manager');

  const wait1 = getPendingWaitInfo(tsk101, TODAY);
  assert.equal(wait1.daysWaiting, 1);
  assert.equal(wait1.bucket, 'normal');

  const agingTask = { ...tsk101, submittedAt: '2026-12-17' };
  const waitAging = getPendingWaitInfo(agingTask, TODAY);
  assert.equal(waitAging.daysWaiting, 4);
  assert.equal(waitAging.bucket, 'aging');

  const unknownWait = getPendingWaitInfo({ ...tsk101, submittedAt: undefined }, TODAY);
  assert.equal(unknownWait.bucket, 'unknown');

  assert.equal(formatTurnaroundHours(null), 'Not Available');
  assert.equal(formatTurnaroundHours(0.5), '30m');
  assert.equal(formatTurnaroundHours(6.25), '6.3h');
  assert.equal(formatTurnaroundHours(72), '3.0d');
  assert.ok(parseApprovalTimestampMs('2026-12-21 14:30') !== null);
  assert.equal(APPROVAL_ACTION_LABELS.has('Approval Stage Advanced'), true);
});

test('Phase 8: computeReviewerMetrics derives real turnaround from submission and decision timestamps', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const withDecision = {
    ...ds,
    activities: [
      {
        id: 'ACT-S1',
        taskId: 'TSK-115',
        actorId: 'emp-006',
        actorName: 'Kavita Joshi (Demo)',
        departmentId: 'dept-mgt',
        action: 'Submitted for Review',
        detail: 'Submitted',
        timestamp: `${TODAY} 08:00`,
      },
      {
        id: 'ACT-D1',
        taskId: 'TSK-115',
        actorId: 'emp-001',
        actorName: 'Rajesh Sharma (Demo)',
        departmentId: 'dept-mgt',
        action: 'Approval Stage Advanced',
        detail: 'Passed stage 1',
        timestamp: `${TODAY} 10:00`,
      },
    ],
  };

  const metrics = computeReviewerMetrics(withDecision, TODAY);
  assert.equal(metrics.totalPending, 5);
  assert.equal(metrics.overduePending, 1); // TSK-113 due d(-2)
  assert.equal(metrics.measuredDecisions, 1);
  assert.equal(metrics.overallAvgHours, 2);

  const directorRow = metrics.rows.find((r) => r.reviewerId === 'emp-001')!;
  assert.equal(directorRow.pendingCount, 2);
  assert.equal(directorRow.decisionsCount, 1);
  assert.equal(directorRow.avgResponseHours, 2);
});

test('Phase 8: permissionMatrix gates Close But Incomplete and Reopen transitions', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const tsk101 = ds.tasks.find((t) => t.id === 'TSK-101')!;
  const matrix = getDefaultPermissionMatrix();
  matrix.team_leader.reject_incomplete = false;
  matrix.department_manager.reject_incomplete = false;

  assert.equal(canRejectOrCloseIncomplete(tsk101, 'department_manager', 'emp-003', matrix), false);
  assert.equal(canRejectOrCloseIncomplete(tsk101, 'director', 'emp-001', matrix), true);

  const blocked = applyRejectIncompleteTransition(ds, {
    taskId: 'TSK-101',
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    actorRole: 'department_manager',
    reason: 'Blocked by matrix',
    todayIso: TODAY,
    timestamp: `${TODAY} 10:00`,
    permissionMatrix: matrix,
  });
  assert.equal(blocked.ok, false);
});

test('applyReopenRejectedTransition clears archived metadata and completedAt while preserving closureHistory', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const archivedDataset = {
    ...ds,
    tasks: ds.tasks.map((t) =>
      t.id === 'TSK-101'
        ? {
            ...t,
            status: 'Closed But Incomplete' as const,
            closedIncomplete: true,
            verifiedApproved: false,
            completedAt: '2026-12-20',
            archived: true,
            archivedAt: `${TODAY} 09:00`,
            archivedByName: 'Rajesh Sharma (Demo)',
            archiveReason: 'Archived before revision',
            closureHistory: [
              {
                id: 'CLS-APPR-1',
                closedById: 'emp-001',
                closedByName: 'Rajesh Sharma (Demo)',
                closedDate: TODAY,
                closedTime: '09:00',
                closureStatus: 'Closed But Incomplete' as const,
                closureReason: 'Archived before revision',
              },
            ],
          }
        : t
    ),
  };

  const res = applyReopenRejectedTransition(archivedDataset, {
    taskId: 'TSK-101',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Reopened for follow-up',
    timestamp: `${TODAY} 11:00`,
    permissionMatrix: getDefaultPermissionMatrix(),
  });
  assert.equal(res.ok, true);
  const updated = res.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(updated.status, 'In Progress');
  assert.equal(updated.closedIncomplete, false);
  assert.equal(updated.completedAt, undefined);
  assert.equal(updated.archived, false);
  assert.equal(updated.archivedAt, undefined);
  assert.equal(updated.archivedByName, undefined);
  assert.equal(updated.archiveReason, undefined);
  assert.equal(updated.closureHistory?.length, 1);
});

test('applyBulkApprovalDecision approves eligible tasks, skips ineligible ones, and requires return reason', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const pending = getApprovalTasksForRoute(ds.tasks, 'approvals-pending', 'director', 'emp-001');
  assert.ok(pending.length >= 2);
  const firstId = pending[0].id;
  const secondId = pending[1].id;
  const assignedTask = ds.tasks.find((t) => t.status === 'Assigned')!;

  // Mark one task with an open subtask so it is skipped during bulk approve
  const preparedDs = {
    ...ds,
    tasks: ds.tasks.map((t) =>
      t.id === secondId
        ? {
            ...t,
            subtasks: [{ id: 'sub-1', title: 'Verify backup copy', completed: false }],
          }
        : t
    ),
  };

  const eligibilityBad = getTaskBulkEligibility(
    assignedTask,
    preparedDs.tasks,
    'approve',
    'director',
    'emp-001'
  );
  assert.equal(eligibilityBad.eligible, false);
  assert.equal(eligibilityBad.reason, 'permission_denied');

  const eligibilitySub = getTaskBulkEligibility(
    preparedDs.tasks.find((t) => t.id === secondId)!,
    preparedDs.tasks,
    'approve',
    'director',
    'emp-001'
  );
  assert.equal(eligibilitySub.eligible, false);
  assert.equal(eligibilitySub.reason, 'open_subtasks');

  // Bulk approve approves eligible task and skips blocked/ineligible ones
  const bulkApprove = applyBulkApprovalDecision(preparedDs, {
    taskIds: [firstId, secondId, assignedTask.id],
    action: 'approve',
    note: 'Verified in batch review',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    todayIso: TODAY,
    timestamp: `${TODAY} 12:00`,
    allowMultiLevelApproval: false,
  });
  assert.equal(bulkApprove.ok, true);
  assert.deepEqual(bulkApprove.succeededIds, [firstId]);
  assert.equal(bulkApprove.skipped.length, 2);
  assert.equal(bulkApprove.dataset.tasks.find((t) => t.id === firstId)?.verifiedApproved, true);
  assert.equal(bulkApprove.dataset.tasks.find((t) => t.id === secondId)?.verifiedApproved, false);

  // Bulk return enforces reason when requireReturnReason is true
  const missingReason = applyBulkApprovalDecision(ds, {
    taskIds: [firstId],
    action: 'return',
    note: '   ',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    todayIso: TODAY,
    timestamp: `${TODAY} 12:05`,
    requireReturnReason: true,
  });
  assert.equal(missingReason.ok, false);

  const bulkReturn = applyBulkApprovalDecision(ds, {
    taskIds: [firstId, secondId],
    action: 'return',
    note: 'Please attach signed copy',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    todayIso: TODAY,
    timestamp: `${TODAY} 12:10`,
    requireReturnReason: true,
  });
  assert.equal(bulkReturn.ok, true);
  assert.equal(bulkReturn.succeededIds.length, 2);
  assert.ok(
    bulkReturn.succeededIds.every(
      (id) => bulkReturn.dataset.tasks.find((t) => t.id === id)?.status === 'Changes Requested'
    )
  );
});


