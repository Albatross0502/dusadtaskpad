import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildIdempotentPublishPayload,
  canPublishTaskToGoogle,
  canUseGoogleTasksFunction,
  classifyGoogleTasksApiError,
  computeSafeCompletionAction,
  createDefaultGoogleTasksPolicy,
  extractTaskpadIdFromNotes,
  filterGoogleTasks,
  findExistingTaskLink,
  getEffectiveGoogleTasksPermissions,
  isListAuthorizedForCaller,
  isValidGoogleTaskId,
  normalizeDueDateInput,
  validateGoogleTaskInput,
  type GoogleTaskItem,
  type GoogleTaskLinkRecord,
  type GoogleTasksPolicyConfig,
} from './googleTasksIntegration.ts';

describe('googleTasksIntegration (Phase 41)', () => {
  it('validates task IDs, due dates, and task payloads safely', () => {
    assert.equal(isValidGoogleTaskId('MTIzNDU2Nzg5MA'), true);
    assert.equal(isValidGoogleTaskId('list_ops-2027.01'), true);
    assert.equal(isValidGoogleTaskId('../etc/passwd'), false);
    assert.equal(isValidGoogleTaskId('bad/id'), false);
    assert.equal(isValidGoogleTaskId(''), false);

    assert.equal(normalizeDueDateInput('2027-01-15'), '2027-01-15');
    assert.equal(normalizeDueDateInput('2027-01-15T10:30:00Z'), '2027-01-15');
    assert.equal(normalizeDueDateInput('not-a-date'), null);

    const invalid = validateGoogleTaskInput({ listId: 'list_1', title: '   ' });
    assert.equal(invalid.ok, false);

    const badDate = validateGoogleTaskInput({ listId: 'list_1', title: 'Check inventory', dueDate: '99/99' });
    assert.equal(badDate.ok, false);

    const valid = validateGoogleTaskInput({
      listId: 'list_1',
      title: '  Follow up   vendor  ',
      notes: 'Confirm delivery slot',
      dueDate: '2027-02-10',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.value.title, 'Follow up vendor');
      assert.equal(valid.value.dueDate, '2027-02-10');
      assert.equal(valid.value.status, 'needsAction');
    }
  });

  it('enforces RBAC and keeps personal Google Task lists private by default', () => {
    const policy: GoogleTasksPolicyConfig = {
      ...createDefaultGoogleTasksPolicy(),
      authorizedListIds: ['company_ops_list'],
      employeeCanView: true,
      employeeCanComplete: false,
      managerCanPublish: true,
      allowPersonalListAccess: false,
    };

    const empPerms = getEffectiveGoogleTasksPermissions({ role: 'employee', departmentId: 'dept-ops', policy });
    assert.equal(empPerms.view, true);
    assert.equal(empPerms.create, false);
    assert.equal(empPerms.edit, false);
    assert.equal(empPerms.complete, false);
    assert.equal(empPerms.publish, false);
    assert.equal(empPerms.retry, false);

    const mgrPerms = getEffectiveGoogleTasksPermissions({ role: 'department_manager', departmentId: 'dept-ops', policy });
    assert.equal(mgrPerms.view, true);
    assert.equal(mgrPerms.create, false);
    assert.equal(mgrPerms.edit, true);
    assert.equal(mgrPerms.publish, true);
    assert.equal(mgrPerms.retry, false);

    assert.equal(
      canUseGoogleTasksFunction({ role: 'super_admin', policy: { ...policy, enabled: false }, fn: 'create' }),
      true
    );

    // Personal list stays private unless explicitly allowed
    assert.equal(
      isListAuthorizedForCaller({ listId: 'personal_default', isDefaultPersonal: true, role: 'employee', policy }),
      false
    );
    assert.equal(
      isListAuthorizedForCaller({ listId: 'personal_default', isDefaultPersonal: true, role: 'super_admin', policy }),
      false
    );
    assert.equal(
      isListAuthorizedForCaller({ listId: 'company_ops_list', role: 'employee', policy }),
      true
    );
    assert.equal(
      isListAuthorizedForCaller({ listId: 'unlisted_private_id', role: 'employee', policy }),
      false
    );
  });

  it('prevents duplicate publishing and requires approved TASKPAD tasks', () => {
    assert.equal(
      canPublishTaskToGoogle({ id: 'TSK-1', verifiedApproved: false, status: 'Under Review' }).ok,
      false
    );
    assert.equal(
      canPublishTaskToGoogle({ id: 'TSK-2', verifiedApproved: true, status: 'Completed', closedIncomplete: true }).ok,
      false
    );
    assert.equal(
      canPublishTaskToGoogle({ id: 'TSK-3', verifiedApproved: true, status: 'Completed' }).ok,
      true
    );

    const payload = buildIdempotentPublishPayload({
      id: 'TSK-1042',
      title: 'Verify Dispatch Manifest',
      instructions: 'Audit pallets before departure.',
      departmentId: 'dept-ops',
      subDepartment: 'Logistics',
      dueDate: '2027-02-01',
      dueTime: '17:00',
      status: 'In Progress',
      priority: 'High',
      creatorId: 'emp-1',
      assigneeId: 'emp-2',
      verifiedApproved: true,
    });
    assert.equal(extractTaskpadIdFromNotes(payload.notes), 'TSK-1042');
    assert.equal(payload.due, '2027-02-01T00:00:00.000Z');
    assert.equal(payload.status, 'needsAction');

    const links: GoogleTaskLinkRecord[] = [
      {
        taskpadTaskId: 'TSK-1042',
        taskpadTitle: 'Verify Dispatch Manifest',
        googleTaskListId: 'company_ops_list',
        googleTaskId: 'gtask_abc',
        syncStatus: 'synced',
        lastSyncedAt: '2027-01-02T00:00:00.000Z',
        retryCount: 0,
        updatedAt: '2027-01-02T00:00:00.000Z',
      },
      {
        taskpadTaskId: 'TSK-9999',
        taskpadTitle: 'Removed Remote Task',
        googleTaskListId: 'company_ops_list',
        googleTaskId: 'gtask_deleted',
        syncStatus: 'unlinked_remote_deleted',
        lastSyncedAt: '2027-01-01T00:00:00.000Z',
        retryCount: 0,
        updatedAt: '2027-01-02T00:00:00.000Z',
      },
    ];
    assert.equal(findExistingTaskLink(links, 'TSK-1042')?.googleTaskId, 'gtask_abc');
    assert.equal(findExistingTaskLink(links, 'TSK-9999'), null);
  });

  it('protects official TASKPAD records when a Google Task is deleted remotely', () => {
    const link: GoogleTaskLinkRecord = {
      taskpadTaskId: 'TSK-200',
      taskpadTitle: 'Quarterly Tax Filing',
      googleTaskListId: 'company_ops_list',
      googleTaskId: 'gtask_200',
      syncStatus: 'synced',
      lastSyncedAt: '2027-01-02T00:00:00.000Z',
      retryCount: 0,
      updatedAt: '2027-01-02T00:00:00.000Z',
    };

    const deletedAction = computeSafeCompletionAction({ existingLink: link, remoteDeleted: true });
    assert.equal(deletedAction.deleteTaskpadRecord, false);
    assert.equal(deletedAction.nextSyncStatus, 'unlinked_remote_deleted');

    const completedAction = computeSafeCompletionAction({ existingLink: link, remoteStatus: 'completed' });
    assert.equal(completedAction.deleteTaskpadRecord, false);
    assert.equal(completedAction.nextSyncStatus, 'synced');
    assert.equal(completedAction.remoteCompleted, true);
  });

  it('filters pending/completed tasks and classifies API errors accurately', () => {
    const items: GoogleTaskItem[] = [
      { id: '1', listId: 'L1', title: 'Approve invoice', notes: '[TASKPAD:TSK-10]', status: 'needsAction' },
      { id: '2', listId: 'L1', title: 'Send memo', status: 'completed' },
      { id: '3', listId: 'L1', title: 'Deleted item', status: 'needsAction', deleted: true },
    ];
    assert.equal(filterGoogleTasks(items, { statusFilter: 'all' }).length, 2);
    assert.equal(filterGoogleTasks(items, { statusFilter: 'pending' }).length, 1);
    assert.equal(filterGoogleTasks(items, { statusFilter: 'completed' }).length, 1);
    assert.equal(filterGoogleTasks(items, { query: 'TSK-10' })[0]?.id, '1');

    assert.equal(classifyGoogleTasksApiError(401).code, 'auth_failed');
    assert.equal(classifyGoogleTasksApiError(403, 'quota exceeded').retryable, true);
    assert.equal(classifyGoogleTasksApiError(404).code, 'not_found');
    assert.equal(classifyGoogleTasksApiError(429).retryable, true);
    assert.equal(classifyGoogleTasksApiError(503).retryable, true);
  });
});
