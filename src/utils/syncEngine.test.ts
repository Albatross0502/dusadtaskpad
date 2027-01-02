import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPLOYEE_REGISTER_HEADERS } from '../lib/firebase/authAccountsHelpers';
import {
  clearSyncedQueueItems,
  enqueueSyncEvent,
  markSyncItemFailed,
  markSyncItemSynced,
  parseDelimitedSheetText,
  planSheetsToWebsiteImport,
  resetFailedItemForRetry,
  summarizeSyncQueue,
  type DatabaseEmployeeRef,
} from '../lib/google/syncEngine';

const EMPLOYEES: DatabaseEmployeeRef[] = [
  { id: 'emp-1', employeeCode: 'EMP001', name: 'Asha Sharma', loginId: 'DUSAD001', role: 'employee', active: true },
  { id: 'emp-2', employeeCode: 'EMP002', name: 'Ravi Verma', loginId: 'DUSAD002', role: 'department_manager', active: true },
];

describe('google/syncEngine (Phase 8)', () => {
  it('deduplicates idempotent Website -> Sheets events and never stores plaintext passwords', () => {
    const fixed = new Date('2027-01-02T05:30:00Z');
    const first = enqueueSyncEvent([], {
      eventType: 'password_status_updated',
      entityId: 'EMP001',
      entityLabel: 'Asha Sharma (EMP001)',
      passwordStatus: 'reset_pending',
      versionStamp: '2027-01-02-reset-1',
      now: fixed,
    });
    assert.equal(first.deduplicated, false);
    assert.equal('password' in first.item, false);

    const dup = enqueueSyncEvent(first.queue, {
      eventType: 'password_status_updated',
      entityId: 'emp001',
      entityLabel: 'Asha Sharma (EMP001)',
      passwordStatus: 'reset_pending',
      versionStamp: '2027-01-02-reset-1',
      now: fixed,
    });
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.queue.length, 1);
  });

  it('tracks failure backoff, manual retry, synced status, and cleanup', () => {
    const fixed = new Date('2027-01-02T05:30:00Z');
    const { queue, item } = enqueueSyncEvent([], {
      eventType: 'employee_updated',
      entityId: 'EMP002',
      entityLabel: 'Ravi Verma (EMP002)',
      now: fixed,
    });

    const failed = markSyncItemFailed(queue, item.id, 'Rate limit', fixed);
    assert.equal(failed[0].status, 'failed');
    assert.equal(failed[0].attempts, 1);
    assert.ok((failed[0].nextRetryAtMs ?? 0) > fixed.getTime());

    const retried = resetFailedItemForRetry(failed, item.id, fixed);
    assert.equal(retried[0].status, 'pending');

    const synced = markSyncItemSynced(retried, item.id, fixed);
    assert.deepEqual(summarizeSyncQueue(synced), {
      total: 1,
      pending: 0,
      processing: 0,
      failed: 0,
      synced: 1,
    });
    assert.equal(clearSyncedQueueItems(synced).length, 0);
  });

  it('parses quoted CSV and tab-separated Google Sheets pastes', () => {
    const csv = parseDelimitedSheetText('Employee ID,Employee Name\nEMP001,"Sharma, Asha"');
    assert.deepEqual(csv, [
      ['Employee ID', 'Employee Name'],
      ['EMP001', 'Sharma, Asha'],
    ]);

    const tsv = parseDelimitedSheetText('Employee ID\tEmployee Name\nEMP001\tAsha Sharma');
    assert.deepEqual(tsv, [
      ['Employee ID', 'Employee Name'],
      ['EMP001', 'Asha Sharma'],
    ]);
  });

  it('validates Sheets -> Website import strictly: blocks unknown IDs, duplicates, extra columns, and never deletes missing DB rows', () => {
    const rows = [
      [...EMPLOYEE_REGISTER_HEADERS, 'Role'],
      ['EMP001', 'Asha S. Sharma', 'DUSAD001', 'Changed by Employee', '2027-01-02 10:00:00 IST', 'super_admin'],
      ['EMP001', 'Duplicate Row', 'DUSAD001', 'Temporary', '2027-01-02 10:00:00 IST', 'employee'],
      ['EMP999', 'Ghost User', 'DUSAD999', 'Temporary', '2027-01-02 10:00:00 IST', 'super_admin'],
    ];

    const plan = planSheetsToWebsiteImport(rows, EMPLOYEES);
    assert.equal(plan.headerValid, true);
    assert.deepEqual(plan.blockedExtraColumns, ['Role']);

    // Only Employee Name proposed; Role column ignored completely
    assert.equal(plan.proposedChanges.length, 1);
    assert.equal(plan.proposedChanges[0].field, 'Employee Name');
    assert.equal(plan.proposedChanges[0].proposedValue, 'Asha S. Sharma');

    // Duplicate + unknown ID rejected
    assert.deepEqual(plan.duplicateIdsInSheet, ['EMP001']);
    assert.equal(plan.rejectedRows.length, 2);

    // EMP002 missing from sheet MUST NOT be deleted from database
    assert.equal(plan.missingFromSheet.length, 1);
    assert.equal(plan.missingFromSheet[0].employeeId, 'EMP002');
    assert.equal(plan.missingFromSheet[0].willDeleteFromDatabase, false);
  });

  it('blocks import completely if any required Option A header column is deleted or replaced', () => {
    const plan = planSheetsToWebsiteImport(
      [['Employee ID', 'Employee Name', 'Login ID', 'Password', 'Last Updated']],
      EMPLOYEES
    );
    assert.equal(plan.headerValid, false);
    assert.equal(plan.proposedChanges.length, 0);
  });
});
