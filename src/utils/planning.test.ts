import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { toIsoDate } from './dashboard';
import {
  advanceOccurrenceDate,
  buildCalendarMonthGrid,
  generateTaskFromTemplate,
  getBoardTransitionAction,
  getScheduleForDate,
  getValidBoardDestinations,
  validateRecurringTemplateForm,
} from './planning';

const REF_DATE = new Date(2026, 11, 21);
const TODAY = toIsoDate(REF_DATE);
const STAMP = `${TODAY} 10:00`;

test('advanceOccurrenceDate handles daily, weekly, month-end, and leap-year clamping', () => {
  assert.equal(advanceOccurrenceDate('2026-12-21', 'Daily'), '2026-12-22');
  assert.equal(advanceOccurrenceDate('2026-12-21', 'Weekly'), '2026-12-28');
  assert.equal(advanceOccurrenceDate('2026-01-31', 'Monthly'), '2026-02-28');
  assert.equal(advanceOccurrenceDate('2024-02-29', 'Yearly'), '2025-02-28');
});

test('validateRecurringTemplateForm flags missing required fields', () => {
  const errors = validateRecurringTemplateForm({
    title: 'Hi',
    departmentId: '',
    assigneeId: '',
    subDepartment: '',
    category: 'Monthly',
    frequency: 'Monthly',
    nextOccurrence: '',
    dueTime: '',
    active: true,
  });
  assert.ok(errors.title);
  assert.ok(errors.departmentId);
  assert.ok(errors.assigneeId);
  assert.ok(errors.nextOccurrence);
  assert.ok(errors.dueTime);
});

test('generateTaskFromTemplate creates a task, advances nextOccurrence, and prevents duplicates', () => {
  const ds = createDemoDataset(REF_DATE);
  const template = ds.recurringTemplates[0]; // REC-001 GSTR-1
  const originalDue = template.nextOccurrence;

  const first = generateTaskFromTemplate(ds, {
    templateId: template.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(first.ok, true);
  assert.ok(first.createdTaskId);
  const created = first.dataset.tasks.find((t) => t.id === first.createdTaskId)!;
  assert.equal(created.recurringTemplateId, template.id);
  assert.equal(created.dueDate, originalDue);
  const updatedTpl = first.dataset.recurringTemplates.find((r) => r.id === template.id)!;
  assert.notEqual(updatedTpl.nextOccurrence, originalDue);

  // Force duplicate check with same due date
  const forcedDupDs = {
    ...first.dataset,
    recurringTemplates: first.dataset.recurringTemplates.map((r) =>
      r.id === template.id ? { ...r, nextOccurrence: originalDue } : r
    ),
  };
  const dup = generateTaskFromTemplate(forcedDupDs, {
    templateId: template.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(dup.ok, false);
  assert.match(dup.error ?? '', /Duplicate prevented/i);
});

test('buildCalendarMonthGrid builds Monday-first weeks and getScheduleForDate matches tasks & recurring items', () => {
  const grid = buildCalendarMonthGrid(2026, 11); // December 2026
  assert.equal(grid.length % 7, 0);
  assert.ok(grid.length >= 35);
  assert.equal(grid.filter((c) => c.inCurrentMonth).length, 31);

  const ds = createDemoDataset(REF_DATE);
  const todaySchedule = getScheduleForDate(ds.tasks, ds.recurringTemplates, TODAY);
  assert.ok(todaySchedule.tasks.length >= 1);
});

test('getBoardTransitionAction enforces valid workflow transitions and blocks illegal jumps', () => {
  assert.equal(getBoardTransitionAction('Assigned', 'In Progress'), 'start');
  assert.equal(getBoardTransitionAction('Assigned', 'Completed'), null);
  assert.equal(getBoardTransitionAction('Under Review', 'Completed'), 'approve');
  assert.equal(getBoardTransitionAction('Under Review', 'Changes Requested'), 'return');
  assert.equal(getBoardTransitionAction('On Hold', 'In Progress'), 'resume');
  assert.equal(getBoardTransitionAction('Completed', 'In Progress'), 'reopen');
  assert.equal(getBoardTransitionAction('Under Review', 'Closed But Incomplete'), 'close_incomplete');
  assert.equal(getBoardTransitionAction('Changes Requested', 'Closed But Incomplete'), 'close_incomplete');
  assert.equal(getBoardTransitionAction('Closed But Incomplete', 'In Progress'), 'reopen');

  const fromAssigned = getValidBoardDestinations('Assigned');
  assert.ok(fromAssigned.includes('In Progress'));
  assert.ok(!fromAssigned.includes('Completed'));

  const fromClosedIncomplete = getValidBoardDestinations('Closed But Incomplete');
  assert.deepEqual(fromClosedIncomplete, ['In Progress']);
});

test('recurring validation, occurrence advancement, and generation guard malformed dates and times', () => {
  const errors = validateRecurringTemplateForm({
    title: 'Valid Title',
    departmentId: 'dept-acc',
    assigneeId: 'emp-002',
    subDepartment: '',
    category: 'Monthly',
    frequency: 'Monthly',
    nextOccurrence: '2026-02-31',
    dueTime: '25:99',
    active: true,
  });
  assert.ok(errors.nextOccurrence);
  assert.ok(errors.dueTime);

  assert.equal(advanceOccurrenceDate('not-a-date', 'Monthly'), 'not-a-date');
  assert.equal(advanceOccurrenceDate('2026-02-31', 'Daily'), '2026-02-31');

  const ds = createDemoDataset(REF_DATE);
  const target = ds.recurringTemplates[0];
  const brokenDs = {
    ...ds,
    recurringTemplates: ds.recurringTemplates.map((r) =>
      r.id === target.id ? { ...r, nextOccurrence: '2026-02-31' } : r
    ),
  };
  const res = generateTaskFromTemplate(brokenDs, {
    templateId: target.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /invalid next occurrence date/i);
});

