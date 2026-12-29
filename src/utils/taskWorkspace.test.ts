import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { getDefaultPermissionMatrix } from './admin';
import { toIsoDate } from './dashboard';
import {
  addTaskAttachment,
  addTaskComment,
  applyTaskProgressUpdate,
  applyTaskWorkflowTransition,
  canPerformWorkflowAction,
  formatFileSize,
  getApprovalStages,
  getTaskAttachments,
  removeTaskAttachment,
} from './taskWorkspace';

const REF_DATE = new Date(2026, 11, 21);
const TODAY = toIsoDate(REF_DATE);
const STAMP = `${TODAY} 14:30`;

test('workflow transitions enforce return reason and update status, activities, and notifications', () => {
  const ds = createDemoDataset(REF_DATE);
  // TSK-101 is Under Review
  const missingReason = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'return',
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    actorRole: 'department_manager',
    note: '   ',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(missingReason.ok, false);
  assert.ok(missingReason.error);

  const returned = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'return',
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    actorRole: 'department_manager',
    note: 'Invoice count mismatch / बिल संख्या मिलान नहीं हुआ',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(returned.ok, true);
  const updatedTask = returned.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(updatedTask.status, 'Changes Requested');
  assert.equal(updatedTask.verifiedApproved, false);
  assert.equal(updatedTask.returnReason, 'Invoice count mismatch / बिल संख्या मिलान नहीं हुआ');
  assert.ok(returned.dataset.activities.some((a) => a.taskId === 'TSK-101' && a.action === 'Returned for Correction'));
  assert.ok(returned.dataset.notifications.some((n) => n.taskId === 'TSK-101' && n.userId === 'emp-007'));

  // Resubmit and approve
  const resubmitted = applyTaskWorkflowTransition(returned.dataset, {
    taskId: 'TSK-101',
    action: 'submit',
    actorId: 'emp-007',
    actorName: 'Vikas Gupta (Demo)',
    actorRole: 'employee',
    note: 'Corrected invoice total.',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(resubmitted.ok, true);
  assert.equal(resubmitted.dataset.tasks.find((t) => t.id === 'TSK-101')!.status, 'Under Review');
  assert.equal(resubmitted.dataset.tasks.find((t) => t.id === 'TSK-101')!.returnReason, undefined);

  const approved = applyTaskWorkflowTransition(resubmitted.dataset, {
    taskId: 'TSK-101',
    action: 'approve',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(approved.ok, true);
  const finalTask = approved.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(finalTask.status, 'Completed');
  assert.equal(finalTask.verifiedApproved, true);
  assert.equal(finalTask.progressPercent, 100);
});

test('employees cannot approve or return tasks unless assigned as reviewer', () => {
  const ds = createDemoDataset(REF_DATE);
  const tsk101 = ds.tasks.find((t) => t.id === 'TSK-101')!; // reviewer is emp-003
  assert.equal(canPerformWorkflowAction(tsk101, 'approve', 'employee', 'emp-007'), false);
  assert.equal(canPerformWorkflowAction(tsk101, 'return', 'employee', 'emp-007'), false);
  assert.equal(canPerformWorkflowAction(tsk101, 'approve', 'department_manager', 'emp-003'), true);
});

test('progress updates clamp bounds and auto-advance Assigned tasks to In Progress', () => {
  const ds = createDemoDataset(REF_DATE);
  // TSK-102 is Assigned with 0%
  const updated = applyTaskProgressUpdate(ds, {
    taskId: 'TSK-102',
    progressPercent: 140,
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    timestamp: STAMP,
  });
  const task = updated.tasks.find((t) => t.id === 'TSK-102')!;
  assert.equal(task.progressPercent, 100);
  assert.equal(task.status, 'In Progress');
  assert.equal(task.verifiedApproved, false);
});

test('addTaskComment validates text and supports bilingual English/Hindi comments', () => {
  const ds = createDemoDataset(REF_DATE);
  const empty = addTaskComment(ds, {
    taskId: 'TSK-105',
    authorId: 'emp-005',
    authorName: 'Suresh Yadav (Demo)',
    body: '   ',
    timestamp: STAMP,
  });
  assert.equal(empty.ok, false);

  const ok = addTaskComment(ds, {
    taskId: 'TSK-105',
    authorId: 'emp-005',
    authorName: 'Suresh Yadav (Demo)',
    body: 'Moisture report ready / नमी परीक्षण रिपोर्ट तैयार है।',
    timestamp: STAMP,
  });
  assert.equal(ok.ok, true);
  assert.ok(ok.dataset.comments.some((c) => c.body.includes('नमी परीक्षण')));
  assert.ok(ok.dataset.notifications.some((n) => n.taskId === 'TSK-105' && n.category === 'New comment'));
});

test('attachments add, normalize legacy metadata, and remove cleanly', () => {
  const ds = createDemoDataset(REF_DATE);
  const withAdded = addTaskAttachment(ds, {
    taskId: 'TSK-105',
    attachment: {
      id: 'ATT-1',
      name: 'moisture-log.txt',
      sizeBytes: 2048,
      mimeType: 'text/plain',
      uploadedById: 'emp-005',
      uploadedByName: 'Suresh Yadav (Demo)',
      uploadedAt: STAMP,
      dataUrl: 'data:text/plain;base64,aGVsbG8=',
    },
    actorId: 'emp-005',
    actorName: 'Suresh Yadav (Demo)',
    timestamp: STAMP,
  });
  const taskAfterAdd = withAdded.tasks.find((t) => t.id === 'TSK-105')!;
  assert.equal(getTaskAttachments(taskAfterAdd).length, 1);
  assert.equal(taskAfterAdd.attachmentMeta?.name, 'moisture-log.txt');
  assert.equal(formatFileSize(2048), '2.0 KB');

  const withRemoved = removeTaskAttachment(withAdded, {
    taskId: 'TSK-105',
    attachmentId: 'ATT-1',
    actorId: 'emp-005',
    actorName: 'Suresh Yadav (Demo)',
    timestamp: STAMP,
  });
  const taskAfterRemove = withRemoved.tasks.find((t) => t.id === 'TSK-105')!;
  assert.equal(getTaskAttachments(taskAfterRemove).length, 0);
  assert.equal(taskAfterRemove.attachmentMeta, null);
});

test('getApprovalStages maps workflow statuses onto approval sequence steps accurately', () => {
  const ds = createDemoDataset(REF_DATE);
  const reviewTask = {
    ...ds.tasks.find((t) => t.id === 'TSK-101')!,
    approvalChain: ['Team Leader', 'Department Manager', 'Director'],
  };
  assert.deepEqual(getApprovalStages(reviewTask), [
    { label: 'Team Leader', state: 'active' },
    { label: 'Department Manager', state: 'upcoming' },
    { label: 'Director', state: 'upcoming' },
  ]);

  const verified = { ...reviewTask, status: 'Completed' as const, verifiedApproved: true };
  assert.ok(getApprovalStages(verified).every((s) => s.state === 'done'));

  const returned = { ...reviewTask, status: 'Changes Requested' as const };
  assert.equal(getApprovalStages(returned)[0].state, 'returned');
});

test('close_incomplete captures closing identity, reopen preserves closureHistory, and re-close as Completed appends entry 2', () => {
  const ds = createDemoDataset(REF_DATE);

  const missingReason = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'close_incomplete',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: '   ',
    todayIso: TODAY,
    timestamp: `${TODAY} 09:40`,
  });
  assert.equal(missingReason.ok, false);

  const closedIncomplete = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'close_incomplete',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Missing GSTR-2B input credit sheet',
    todayIso: TODAY,
    timestamp: `${TODAY} 09:45`,
  });
  assert.equal(closedIncomplete.ok, true);
  const t1 = closedIncomplete.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(t1.status, 'Closed But Incomplete');
  assert.equal(t1.closedIncomplete, true);
  assert.equal(t1.closedById, 'emp-001');
  assert.equal(t1.closedByName, 'Rajesh Sharma (Demo)');
  assert.equal(t1.closedDate, TODAY);
  assert.equal(t1.closedTime, '09:45');
  assert.equal(t1.closureStatus, 'Closed But Incomplete');
  assert.equal(t1.closureReason, 'Missing GSTR-2B input credit sheet');
  assert.equal(t1.closureHistory?.length, 1);

  const reopened = applyTaskWorkflowTransition(closedIncomplete.dataset, {
    taskId: 'TSK-101',
    action: 'reopen',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Reopened after GSTR-2B sheet arrived',
    todayIso: TODAY,
    timestamp: `${TODAY} 10:10`,
  });
  assert.equal(reopened.ok, true);
  const t2 = reopened.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(t2.status, 'In Progress');
  assert.equal(t2.closedIncomplete, false);
  assert.equal(t2.closedByName, undefined);
  assert.equal(t2.closureHistory?.length, 1);

  const submitted = applyTaskWorkflowTransition(reopened.dataset, {
    taskId: 'TSK-101',
    action: 'submit',
    actorId: 'emp-007',
    actorName: 'Vikas Gupta (Demo)',
    actorRole: 'employee',
    note: 'Attached updated reconciliation',
    todayIso: TODAY,
    timestamp: `${TODAY} 11:00`,
  });
  assert.equal(submitted.ok, true);

  const approved = applyTaskWorkflowTransition(submitted.dataset, {
    taskId: 'TSK-101',
    action: 'approve',
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    actorRole: 'department_manager',
    note: 'Verified and complete',
    todayIso: TODAY,
    timestamp: `${TODAY} 11:30`,
  });
  assert.equal(approved.ok, true);
  const t3 = approved.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(t3.status, 'Completed');
  assert.equal(t3.closedByName, 'Amit Kulkarni (Demo)');
  assert.equal(t3.closedTime, '11:30');
  assert.equal(t3.closureStatus, 'Completed');
  assert.equal(t3.closureHistory?.length, 2);
  assert.equal(t3.closureHistory?.[0].closureStatus, 'Closed But Incomplete');
  assert.equal(t3.closureHistory?.[1].closureStatus, 'Completed');
});

test('Phase 8: advance_stage progresses multi-stage approval chain and records stage history cleanly', () => {
  const ds = createDemoDataset(REF_DATE);
  // TSK-101 is seeded with ['Department Manager', 'Director']
  const tsk101 = ds.tasks.find((t) => t.id === 'TSK-101')!;
  assert.deepEqual(tsk101.approvalChain, ['Department Manager', 'Director']);

  const advanced = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'advance_stage',
    actorId: 'emp-003',
    actorName: 'Amit Kulkarni (Demo)',
    actorRole: 'department_manager',
    note: 'GST figures verified by manager.',
    todayIso: TODAY,
    timestamp: `${TODAY} 12:00`,
  });
  assert.equal(advanced.ok, true);
  const afterStage1 = advanced.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(afterStage1.status, 'Under Review');
  assert.equal(afterStage1.verifiedApproved, false);
  assert.equal(afterStage1.currentApprovalStage, 1);
  assert.equal(afterStage1.approvalStageHistory?.length, 1);
  assert.equal(afterStage1.approvalStageHistory?.[0].stageLabel, 'Department Manager');
  assert.equal(afterStage1.approvalStageHistory?.[0].decision, 'approved');
  assert.deepEqual(getApprovalStages(afterStage1), [
    { label: 'Department Manager', state: 'done' },
    { label: 'Director', state: 'active' },
  ]);
  assert.equal(advanced.dataset.activities[0].action, 'Approval Stage Advanced');

  // Cannot advance again on final stage
  assert.equal(canPerformWorkflowAction(afterStage1, 'advance_stage', 'director', 'emp-001'), false);

  // Return at stage 2 keeps currentApprovalStage = 1
  const returned = applyTaskWorkflowTransition(advanced.dataset, {
    taskId: 'TSK-101',
    action: 'return',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Need updated annexure.',
    todayIso: TODAY,
    timestamp: `${TODAY} 13:00`,
  });
  assert.equal(returned.ok, true);
  const afterReturn = returned.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(afterReturn.currentApprovalStage, 1);
  assert.equal(afterReturn.approvalStageHistory?.length, 2);
  assert.equal(getApprovalStages(afterReturn)[1].state, 'returned');

  // Close But Incomplete captures stage + closure history
  const closed = applyTaskWorkflowTransition(returned.dataset, {
    taskId: 'TSK-101',
    action: 'close_incomplete',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Deferred to next quarter.',
    todayIso: TODAY,
    timestamp: `${TODAY} 14:00`,
  });
  assert.equal(closed.ok, true);
  const afterClose = closed.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(getApprovalStages(afterClose)[1].state, 'closed_incomplete');
  assert.equal(afterClose.approvalStageHistory?.length, 3);
  assert.equal(afterClose.closureHistory?.length, 1);

  // Reopen resets stage index to 0 while keeping both history arrays
  const reopened = applyTaskWorkflowTransition(closed.dataset, {
    taskId: 'TSK-101',
    action: 'reopen',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Reopened for filing.',
    todayIso: TODAY,
    timestamp: `${TODAY} 15:00`,
  });
  assert.equal(reopened.ok, true);
  const afterReopen = reopened.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(afterReopen.currentApprovalStage, 0);
  assert.equal(afterReopen.approvalStageHistory?.length, 4);
  assert.equal(afterReopen.closureHistory?.length, 1);
});

test('Phase 8: permissionMatrix and system setting flags gate workflow actions accurately', () => {
  const ds = createDemoDataset(REF_DATE);
  const tsk101 = ds.tasks.find((t) => t.id === 'TSK-101')!;
  const matrix = getDefaultPermissionMatrix();
  matrix.reviewer.approve_tasks = false;
  matrix.reviewer.reject_incomplete = false;

  assert.equal(
    canPerformWorkflowAction(tsk101, 'approve', 'reviewer', 'emp-006', { permissionMatrix: matrix }),
    false
  );
  assert.equal(
    canPerformWorkflowAction(tsk101, 'advance_stage', 'reviewer', 'emp-006', { permissionMatrix: matrix }),
    false
  );
  assert.equal(
    canPerformWorkflowAction(tsk101, 'advance_stage', 'director', 'emp-001', {
      permissionMatrix: matrix,
      allowMultiLevelApproval: false,
    }),
    false
  );

  // Optional return reason respected when requireReturnReason === false
  const returnOptional = applyTaskWorkflowTransition(ds, {
    taskId: 'TSK-101',
    action: 'return',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: '',
    todayIso: TODAY,
    timestamp: `${TODAY} 16:00`,
    requireReturnReason: false,
  });
  assert.equal(returnOptional.ok, true);
});

test('Phase 10: addTaskComment supports threaded replies, deduplicated @mention notifications, and attachment-only posts', () => {
  const ds = createDemoDataset(REF_DATE);

  // Attachment-only comment with no body text is accepted
  const attachmentOnly = addTaskComment(ds, {
    taskId: 'TSK-106',
    authorId: 'emp-005',
    authorName: 'Suresh Yadav (Demo)',
    body: '   ',
    timestamp: STAMP,
    parentCommentId: 'CMT-1',
    mentionedEmployeeIds: ['emp-006', 'emp-006', 'emp-005', 'emp-999'],
    attachmentRefs: [
      {
        attachmentId: 'ATT-101',
        name: 'lot-moisture-proof.txt',
        storageKind: 'localstorage',
      },
    ],
  });
  assert.equal(attachmentOnly.ok, true);
  const posted = attachmentOnly.dataset.comments.find((c) => c.id === attachmentOnly.commentId)!;
  assert.equal(posted.body, '(Shared attachment)');
  assert.equal(posted.parentCommentId, 'CMT-1');
  // Author (emp-005) and non-existent (emp-999) filtered; emp-006 deduplicated
  assert.deepEqual(posted.mentionedEmployeeIds, ['emp-006']);
  assert.equal(posted.attachmentRefs?.length, 1);

  // Activity log reflects reply + mention + file link counts
  const latestActivity = attachmentOnly.dataset.activities[0];
  assert.equal(latestActivity.action, 'Comment Reply Added');
  assert.ok(latestActivity.detail.includes('[Reply, 1 @mention, 1 file link]'));

  // Notification sent once to emp-006 (no duplicate if emp-006 is also reviewer)
  const newMentions = attachmentOnly.dataset.notifications.filter(
    (n) => n.userId === 'emp-006' && n.message.includes('mentioned you')
  );
  assert.equal(newMentions.length, 1);
  assert.equal(newMentions[0].category, 'New comment');

  // Wrong-task parentCommentId is ignored safely
  const wrongParent = addTaskComment(ds, {
    taskId: 'TSK-105',
    authorId: 'emp-005',
    authorName: 'Suresh Yadav (Demo)',
    body: 'Cross-task parent check',
    timestamp: STAMP,
    parentCommentId: 'CMT-1', // belongs to TSK-106
  });
  assert.equal(wrongParent.ok, true);
  const postedWrong = wrongParent.dataset.comments.find((c) => c.id === wrongParent.commentId)!;
  assert.equal(postedWrong.parentCommentId, undefined);
});

test('reopen clears archived metadata and completedAt while preserving closureHistory', () => {
  const ds = createDemoDataset(REF_DATE);
  const archivedDataset: typeof ds = {
    ...ds,
    tasks: ds.tasks.map((t) =>
      t.id === 'TSK-101'
        ? {
            ...t,
            status: 'Closed But Incomplete',
            closedIncomplete: true,
            verifiedApproved: false,
            completedAt: '2026-12-20',
            archived: true,
            archivedAt: `${TODAY} 09:00`,
            archivedByName: 'Rajesh Sharma (Demo)',
            archiveReason: 'Cancelled duplicate scope',
            closureHistory: [
              {
                id: 'CLS-ARCH-1',
                closedById: 'emp-001',
                closedByName: 'Rajesh Sharma (Demo)',
                closedDate: TODAY,
                closedTime: '09:00',
                closureStatus: 'Closed But Incomplete',
                closureReason: 'Cancelled duplicate scope',
              },
            ],
          }
        : t
    ),
  };

  const reopened = applyTaskWorkflowTransition(archivedDataset, {
    taskId: 'TSK-101',
    action: 'reopen',
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    actorRole: 'director',
    note: 'Restored after scope clarification',
    todayIso: TODAY,
    timestamp: `${TODAY} 10:30`,
  });
  assert.equal(reopened.ok, true);
  const updated = reopened.dataset.tasks.find((t) => t.id === 'TSK-101')!;
  assert.equal(updated.status, 'In Progress');
  assert.equal(updated.closedIncomplete, false);
  assert.equal(updated.completedAt, undefined);
  assert.equal(updated.archived, false);
  assert.equal(updated.archivedAt, undefined);
  assert.equal(updated.archivedByName, undefined);
  assert.equal(updated.archiveReason, undefined);
  assert.equal(updated.closureHistory?.length, 1);
});


