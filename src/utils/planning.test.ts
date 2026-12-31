import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import { toIsoDate } from './dashboard';
import {
  advanceOccurrenceDate,
  buildBoardSwimlanes,
  buildCalendarMonthGrid,
  buildTaskFormInputFromTemplate,
  computeBoardAutoScrollDelta,
  computeTaskProgressRing,
  diffMovedTaskIds,
  evaluateBoardDrop,
  generateNextTaskTemplateId,
  generateTaskFromReusableTemplate,
  generateTaskFromTemplate,
  getBoardTransitionAction,
  getGeneratedTasksForTemplate,
  getMobileTabSlideDirection,
  getScheduleForDate,
  getTaskTemplatesList,
  getValidBoardDestinations,
  orderTasksForBoardExport,
  parseBoardSwimlaneMode,
  previewNextOccurrences,
  requiresBoardTransitionReason,
  validateRecurringTemplateForm,
  validateTaskTemplateForm,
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

test('previewNextOccurrences projects clamped dates and flags existing recurring tasks', () => {
  const ds = createDemoDataset(REF_DATE);
  const firstDue = ds.tasks.find((t) => t.recurringTemplateId === 'REC-001')!.dueDate;
  const preview = previewNextOccurrences(firstDue, 'Monthly', 5, ds.tasks, 'REC-001');
  assert.equal(preview.length, 5);
  assert.equal(preview[0].alreadyExists, true);
  assert.equal(preview[0].existingTaskId, 'TSK-101');
  assert.equal(preview[1].alreadyExists, false);

  const clamped = previewNextOccurrences('2026-01-31', 'Monthly', 3);
  assert.deepEqual(
    clamped.map((c) => c.isoDate),
    ['2026-01-31', '2026-02-28', '2026-03-28']
  );

  assert.deepEqual(previewNextOccurrences('bad-date', 'Daily', 4), []);
  const linked = getGeneratedTasksForTemplate(ds.tasks, 'REC-001');
  assert.ok(linked.some((t) => t.id === 'TSK-101'));
});

test('reusable Task Template Library validates inputs, generates unique IDs, and prevents duplicates', () => {
  const ds = createDemoDataset(REF_DATE);
  const templates = getTaskTemplatesList(ds);
  assert.equal(templates.length, 4);
  assert.equal(generateNextTaskTemplateId(templates), 'TPL-005');

  const invalid = validateTaskTemplateForm({
    title: 'ab',
    instructions: '   ',
    departmentId: '',
    subDepartment: '',
    category: 'Other',
    taskType: 'Audit',
    priority: 'High',
    defaultAssigneeId: '',
    defaultReviewerId: '',
    defaultDueTime: '99:00',
    defaultOffsetDays: -1,
    approvalChain: [],
    requiredEvidence: 'Written Summary',
    checklistNote: '',
    active: true,
  });
  assert.ok(invalid.title);
  assert.ok(invalid.instructions);
  assert.ok(invalid.departmentId);
  assert.ok(invalid.defaultAssigneeId);
  assert.ok(invalid.defaultReviewerId);
  assert.ok(invalid.defaultDueTime);
  assert.ok(invalid.defaultOffsetDays);

  const target = templates[0];
  const prefill = buildTaskFormInputFromTemplate(target, { todayIso: TODAY });
  assert.equal(prefill.recurrenceFrequency, 'None');
  assert.equal(prefill.title, target.title);

  // First creation succeeds with distinct TSK ID and incremented usageCount
  const created = generateTaskFromReusableTemplate(ds, {
    templateId: target.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
    overrideDueDate: TODAY,
  });
  assert.equal(created.ok, true);
  assert.ok(created.createdTaskId);
  const newTask = created.dataset.tasks.find((t) => t.id === created.createdTaskId)!;
  assert.equal(newTask.sourceTemplateId, target.id);
  assert.equal(newTask.recurrenceFrequency, 'None');
  assert.equal(newTask.recurringTemplateId, undefined);
  assert.equal(
    created.dataset.taskTemplates!.find((t) => t.id === target.id)!.usageCount,
    target.usageCount + 1
  );

  // Duplicate open task from same template + assignee + dueDate is blocked
  const dup = generateTaskFromReusableTemplate(created.dataset, {
    templateId: target.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
    overrideDueDate: TODAY,
  });
  assert.equal(dup.ok, false);
  assert.match(dup.error ?? '', /Duplicate prevented/i);

  // Restricted department blocks direct generation
  const restrictedDs = {
    ...ds,
    departments: ds.departments.map((d) =>
      d.id === target.departmentId ? { ...d, active: false } : d
    ),
  };
  const blockedDept = generateTaskFromReusableTemplate(restrictedDs, {
    templateId: target.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(blockedDept.ok, false);
  assert.match(blockedDept.error ?? '', /restricted/i);

  // Paused template blocks direct generation
  const pausedDs = {
    ...ds,
    taskTemplates: templates.map((t) => (t.id === target.id ? { ...t, active: false } : t)),
  };
  const blockedPaused = generateTaskFromReusableTemplate(pausedDs, {
    templateId: target.id,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    todayIso: TODAY,
    timestamp: STAMP,
  });
  assert.equal(blockedPaused.ok, false);
  assert.match(blockedPaused.error ?? '', /paused/i);
});

test('evaluateBoardDrop enforces lifecycle rules, mandatory reasons, and role permissions', () => {
  const ds = createDemoDataset(REF_DATE);
  const underReviewTask = ds.tasks.find((t) => t.status === 'Under Review')!;
  const assignedTask = ds.tasks.find((t) => t.status === 'Assigned')!;

  assert.equal(requiresBoardTransitionReason('return'), true);
  assert.equal(requiresBoardTransitionReason('close_incomplete'), true);
  assert.equal(requiresBoardTransitionReason('approve'), false);

  // Same column is rejected cleanly
  assert.deepEqual(
    evaluateBoardDrop({
      task: assignedTask,
      targetStatus: 'Assigned',
      role: 'director',
      actorId: 'emp-001',
    }),
    { allowed: false, reason: 'same_column' }
  );

  // Illegal lifecycle jump is rejected
  assert.deepEqual(
    evaluateBoardDrop({
      task: assignedTask,
      targetStatus: 'Completed',
      role: 'director',
      actorId: 'emp-001',
    }),
    { allowed: false, reason: 'invalid_transition' }
  );

  // Director can approve Under Review -> Completed without reason modal
  assert.deepEqual(
    evaluateBoardDrop({
      task: underReviewTask,
      targetStatus: 'Completed',
      role: 'director',
      actorId: 'emp-001',
    }),
    { allowed: true, action: 'approve', requiresReason: false }
  );

  // Director returning Under Review -> Changes Requested requires reason modal
  assert.deepEqual(
    evaluateBoardDrop({
      task: underReviewTask,
      targetStatus: 'Changes Requested',
      role: 'director',
      actorId: 'emp-001',
    }),
    { allowed: true, action: 'return', requiresReason: true }
  );

  // Director closing Under Review -> Closed But Incomplete requires reason modal
  assert.deepEqual(
    evaluateBoardDrop({
      task: underReviewTask,
      targetStatus: 'Closed But Incomplete',
      role: 'director',
      actorId: 'emp-001',
    }),
    { allowed: true, action: 'close_incomplete', requiresReason: true }
  );

  // Plain employee cannot approve a review task
  assert.deepEqual(
    evaluateBoardDrop({
      task: underReviewTask,
      targetStatus: 'Completed',
      role: 'employee',
      actorId: underReviewTask.assigneeId,
    }),
    { allowed: false, reason: 'permission_denied' }
  );

  // Assignee can start an Assigned task
  assert.deepEqual(
    evaluateBoardDrop({
      task: assignedTask,
      targetStatus: 'In Progress',
      role: 'employee',
      actorId: assignedTask.assigneeId,
    }),
    { allowed: true, action: 'start', requiresReason: false }
  );
});

test('computeBoardAutoScrollDelta scrolls near edges and stays idle in center', () => {
  assert.equal(
    computeBoardAutoScrollDelta({
      pointerX: 500,
      containerLeft: 100,
      containerRight: 1100,
    }),
    0
  );
  assert.ok(
    computeBoardAutoScrollDelta({
      pointerX: 110,
      containerLeft: 100,
      containerRight: 1100,
      edgeThreshold: 80,
      maxSpeed: 20,
    }) < 0
  );
  assert.ok(
    computeBoardAutoScrollDelta({
      pointerX: 1090,
      containerLeft: 100,
      containerRight: 1100,
      edgeThreshold: 80,
      maxSpeed: 20,
    }) > 0
  );
  // Outside container bounds does not scroll
  assert.equal(
    computeBoardAutoScrollDelta({
      pointerX: 80,
      containerLeft: 100,
      containerRight: 1100,
    }),
    0
  );
});

test('parseBoardSwimlaneMode validates stored values and falls back to none', () => {
  assert.equal(parseBoardSwimlaneMode('department'), 'department');
  assert.equal(parseBoardSwimlaneMode('priority'), 'priority');
  assert.equal(parseBoardSwimlaneMode('none'), 'none');
  assert.equal(parseBoardSwimlaneMode('invalid'), 'none');
  assert.equal(parseBoardSwimlaneMode(null), 'none');
});

test('buildBoardSwimlanes groups tasks by none, priority order, and department order with fallback and overdue counts', () => {
  const ds = createDemoDataset(REF_DATE);
  const sampleTasks = ds.tasks.slice(0, 6);

  // None mode returns a single unlabelled lane with all tasks
  const flat = buildBoardSwimlanes({
    tasks: sampleTasks,
    mode: 'none',
    departments: ds.departments,
    todayIso: TODAY,
  });
  assert.equal(flat.length, 1);
  assert.equal(flat[0].key, 'all');
  assert.equal(flat[0].tasks.length, sampleTasks.length);

  // Priority mode orders High -> Medium -> Low and supports custom labels
  const byPriority = buildBoardSwimlanes({
    tasks: ds.tasks,
    mode: 'priority',
    departments: ds.departments,
    todayIso: TODAY,
    priorityLabel: (p) => `Priority: ${p}`,
  });
  const priorityOrder = ['High', 'Medium', 'Low'];
  const returnedPriorities = byPriority.map((lane) => lane.priority);
  assert.deepEqual(
    returnedPriorities,
    priorityOrder.filter((p) => ds.tasks.some((t) => t.priority === p))
  );
  assert.ok(byPriority.every((lane) => lane.label.startsWith('Priority: ')));
  assert.equal(
    byPriority.reduce((sum, lane) => sum + lane.tasks.length, 0),
    ds.tasks.length
  );

  // Department mode follows department list order and routes unknown departments to fallback lane
  const unknownTask = { ...ds.tasks[0], id: 'TSK-UNKNOWN', departmentId: 'dept-nonexistent' };
  const byDept = buildBoardSwimlanes({
    tasks: [...ds.tasks, unknownTask],
    mode: 'department',
    departments: ds.departments,
    todayIso: TODAY,
    unassignedLabel: 'Unassigned Dept',
  });
  const lastLane = byDept[byDept.length - 1];
  assert.equal(lastLane.key, 'dept-unassigned');
  assert.equal(lastLane.label, 'Unassigned Dept');
  assert.equal(lastLane.tasks.length, 1);
  const deptKeys = byDept.slice(0, -1).map((lane) => lane.departmentId);
  const deptIndexes = deptKeys.map((id) => ds.departments.findIndex((d) => d.id === id));
  for (let i = 1; i < deptIndexes.length; i++) {
    assert.ok(deptIndexes[i] > deptIndexes[i - 1], 'Departments should preserve configured order');
  }
  assert.equal(
    byDept.reduce((sum, lane) => sum + lane.tasks.length, 0),
    ds.tasks.length + 1
  );

  // Empty task list yields no swimlanes in grouped modes
  assert.deepEqual(
    buildBoardSwimlanes({
      tasks: [],
      mode: 'department',
      departments: ds.departments,
      todayIso: TODAY,
    }),
    []
  );
  assert.deepEqual(
    buildBoardSwimlanes({
      tasks: [],
      mode: 'priority',
      departments: ds.departments,
      todayIso: TODAY,
    }),
    []
  );
});

test('computeTaskProgressRing clamps values, overrides Completed to 100, maps tones, and computes SVG geometry', () => {
  // Normal In Progress
  const inProg = computeTaskProgressRing({
    progressPercent: 65.4,
    status: 'In Progress',
    overdue: false,
    closedIncomplete: false,
    size: 40,
    strokeWidth: 4,
  });
  assert.equal(inProg.percent, 65);
  assert.equal(inProg.tone, 'active');
  assert.equal(inProg.radius, 18);
  assert.equal(inProg.center, 20);
  assert.ok(Math.abs(inProg.dashOffset - inProg.circumference * 0.35) < 0.001);

  // Overdue takes danger precedence over In Progress
  const overdueRing = computeTaskProgressRing({
    progressPercent: 45,
    status: 'In Progress',
    overdue: true,
    closedIncomplete: false,
  });
  assert.equal(overdueRing.tone, 'danger');

  // Completed forces 100% and complete tone (dashOffset == 0)
  const completedRing = computeTaskProgressRing({
    progressPercent: 80,
    status: 'Completed',
    overdue: false,
    closedIncomplete: false,
  });
  assert.equal(completedRing.percent, 100);
  assert.equal(completedRing.tone, 'complete');
  assert.ok(Math.abs(completedRing.dashOffset) < 0.0001);

  // Closed But Incomplete stays danger and keeps original percent clamped
  const closedRing = computeTaskProgressRing({
    progressPercent: 140,
    status: 'Closed But Incomplete',
    overdue: false,
    closedIncomplete: true,
  });
  assert.equal(closedRing.percent, 100);
  assert.equal(closedRing.tone, 'danger');

  // Under Review / On Hold / Changes Requested / Neutral tones + invalid numbers
  assert.equal(
    computeTaskProgressRing({
      progressPercent: Number.NaN,
      status: 'Under Review',
      overdue: false,
      closedIncomplete: false,
    }).percent,
    0
  );
  assert.equal(
    computeTaskProgressRing({
      progressPercent: 75,
      status: 'Under Review',
      overdue: false,
      closedIncomplete: false,
    }).tone,
    'review'
  );
  assert.equal(
    computeTaskProgressRing({
      progressPercent: -15,
      status: 'Assigned',
      overdue: false,
      closedIncomplete: false,
    }).percent,
    0
  );
  assert.equal(
    computeTaskProgressRing({
      progressPercent: 30,
      status: 'On Hold',
      overdue: false,
      closedIncomplete: false,
    }).tone,
    'hold'
  );
  assert.equal(
    computeTaskProgressRing({
      progressPercent: 50,
      status: 'Changes Requested',
      overdue: false,
      closedIncomplete: false,
    }).tone,
    'danger'
  );
});

test('diffMovedTaskIds detects column transitions and ignores new/unchanged tasks', () => {
  const prev = new Map([
    ['TSK-1', 'Assigned' as const],
    ['TSK-2', 'In Progress' as const],
    ['TSK-3', 'Under Review' as const],
  ]);

  const moved = diffMovedTaskIds(prev, [
    { id: 'TSK-1', status: 'In Progress' },
    { id: 'TSK-2', status: 'In Progress' },
    { id: 'TSK-3', status: 'Completed' },
    { id: 'TSK-NEW', status: 'Assigned' },
  ]);

  assert.deepEqual(moved, {
    'TSK-1': 'In Progress',
    'TSK-3': 'Completed',
  });
});

test('getMobileTabSlideDirection returns forward, backward, or none based on column order', () => {
  assert.equal(getMobileTabSlideDirection('Assigned', 'In Progress'), 'forward');
  assert.equal(getMobileTabSlideDirection('Under Review', 'Assigned'), 'backward');
  assert.equal(getMobileTabSlideDirection('In Progress', 'In Progress'), 'none');
});

test('orderTasksForBoardExport orders tasks by swimlane, board column, due date, and ID without mutating input', () => {
  const ds = createDemoDataset(REF_DATE);
  const base = ds.tasks[0];
  const deptA = ds.departments[0].id;
  const deptB = ds.departments[1].id;

  const sample = [
    { ...base, id: 'TSK-C', status: 'Completed' as const, priority: 'Low' as const, departmentId: deptB, dueDate: '2026-12-20' },
    { ...base, id: 'TSK-A2', status: 'Assigned' as const, priority: 'High' as const, departmentId: 'dept-missing', dueDate: '2026-12-25' },
    { ...base, id: 'TSK-A1', status: 'Assigned' as const, priority: 'Medium' as const, departmentId: deptA, dueDate: '2026-12-19' },
    { ...base, id: 'TSK-B', status: 'In Progress' as const, priority: 'High' as const, departmentId: deptA, dueDate: '2026-12-18' },
  ];
  const originalIds = sample.map((t) => t.id);

  // Flat board order: Assigned (dueDate asc) -> In Progress -> Completed
  const flat = orderTasksForBoardExport(sample, { swimlaneMode: 'none' });
  assert.deepEqual(
    flat.map((t) => t.id),
    ['TSK-A1', 'TSK-A2', 'TSK-B', 'TSK-C']
  );

  // Priority swimlane order: High (Assigned then In Progress) -> Medium -> Low
  const byPriority = orderTasksForBoardExport(sample, { swimlaneMode: 'priority' });
  assert.deepEqual(
    byPriority.map((t) => t.id),
    ['TSK-A2', 'TSK-B', 'TSK-A1', 'TSK-C']
  );

  // Department swimlane order: deptA -> deptB -> unknown fallback
  const byDept = orderTasksForBoardExport(sample, {
    swimlaneMode: 'department',
    departments: ds.departments,
  });
  assert.deepEqual(
    byDept.map((t) => t.id),
    ['TSK-A1', 'TSK-B', 'TSK-C', 'TSK-A2']
  );

  // Input array must remain untouched
  assert.deepEqual(
    sample.map((t) => t.id),
    originalIds
  );
});



