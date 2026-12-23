import assert from 'node:assert/strict';
import test from 'node:test';
import type { TaskRecord } from '../types/domain';
import {
  buildFieldChanges,
  createEmptyCustomDateSelection,
  hasUnsavedChanges,
  isValidCustomDateRange,
  NOT_AVAILABLE_LABEL,
  normalizeSubDepartmentEntries,
  resolveClosureDisplay,
} from './foundationSchema';

test('createEmptyCustomDateSelection returns empty ranges and dates arrays', () => {
  const selection = createEmptyCustomDateSelection();
  assert.deepEqual(selection, { ranges: [], dates: [] });
});

test('isValidCustomDateRange enforces valid ISO calendar dates and start <= end', () => {
  assert.equal(isValidCustomDateRange({ start: '2026-12-01', end: '2026-12-15' }), true);
  assert.equal(isValidCustomDateRange({ start: '2026-12-19', end: '2026-12-19' }), true);
  assert.equal(isValidCustomDateRange({ start: '2026-12-20', end: '2026-12-10' }), false);
  assert.equal(isValidCustomDateRange({ start: '2026-02-30', end: '2026-03-01' }), false);
  assert.equal(isValidCustomDateRange({ start: '', end: '2026-12-10' }), false);
});

test('normalizeSubDepartmentEntries preserves legacy names and existing restriction state', () => {
  const normalized = normalizeSubDepartmentEntries(
    'dept-acc',
    ['GST', 'TDS', 'gst'],
    [
      {
        id: 'dept-acc::sub::gst',
        name: 'GST',
        active: false,
        restrictedAt: '2026-12-20',
        restrictedById: 'emp-001',
      },
    ]
  );

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].name, 'GST');
  assert.equal(normalized[0].active, false);
  assert.equal(normalized[0].restrictedById, 'emp-001');
  assert.equal(normalized[1].name, 'TDS');
  assert.equal(normalized[1].active, true);
});

test('resolveClosureDisplay falls back to Not Available for historical closures without actor identity', () => {
  const baseTask: TaskRecord = {
    id: 'TSK-900',
    title: 'Sample historical completed task',
    instructions: 'Check archive',
    departmentId: 'dept-acc',
    category: 'Monthly',
    priority: 'Medium',
    status: 'Completed',
    assignmentModel: 'single',
    creatorId: 'emp-001',
    assigneeId: 'emp-002',
    additionalAssigneeIds: [],
    reviewerId: 'emp-003',
    startDate: '2026-12-01',
    dueDate: '2026-12-05',
    dueTime: '17:00',
    completedAt: '2026-12-05',
    verifiedApproved: true,
    progressPercent: 100,
  };

  const legacy = resolveClosureDisplay(baseTask);
  assert.ok(legacy);
  assert.equal(legacy.status, 'Completed');
  assert.equal(legacy.closedByName, NOT_AVAILABLE_LABEL);
  assert.equal(legacy.closedDate, '2026-12-05');
  assert.equal(legacy.closedTime, NOT_AVAILABLE_LABEL);
  assert.equal(legacy.isHistoricalUnknown, true);

  const tracked = resolveClosureDisplay({
    ...baseTask,
    status: 'On Hold',
    closedIncomplete: true,
    closedById: 'emp-006',
    closedByName: 'Kavita Joshi (Demo)',
    closedDate: '2026-12-22',
    closedTime: '15:40',
    closureStatus: 'Closed But Incomplete',
    closureReason: 'Vendor documents not received.',
  });
  assert.ok(tracked);
  assert.equal(tracked.status, 'Closed But Incomplete');
  assert.equal(tracked.closedByName, 'Kavita Joshi (Demo)');
  assert.equal(tracked.closedTime, '15:40');
  assert.equal(tracked.isHistoricalUnknown, false);
  assert.equal(tracked.closureReason, 'Vendor documents not received.');
});

test('buildFieldChanges detects only modified fields and formats values cleanly', () => {
  const before = { title: 'Draft A', priority: 'Medium', dueDate: '2026-12-20', tags: ['GST'] };
  const after = { title: 'Draft A', priority: 'High', dueDate: '2026-12-25', tags: ['GST'] };

  const diffs = buildFieldChanges(before, after, [
    { field: 'title', label: 'Title' },
    { field: 'priority', label: 'Priority' },
    { field: 'dueDate', label: 'Due Date' },
    { field: 'tags', label: 'Tags' },
  ]);

  assert.deepEqual(diffs, [
    { field: 'priority', label: 'Priority', oldValue: 'Medium', newValue: 'High' },
    { field: 'dueDate', label: 'Due Date', oldValue: '2026-12-20', newValue: '2026-12-25' },
  ]);
});

test('hasUnsavedChanges detects form modifications reliably', () => {
  assert.equal(hasUnsavedChanges({ a: 1, b: 'x' }, { a: 1, b: 'x' }), false);
  assert.equal(hasUnsavedChanges({ a: 1, b: 'x' }, { a: 1, b: 'y' }), true);
});
