import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import type { TaskRecord } from '../types/domain';
import { localMockAiPreviewService } from '../services/aiPreviewAdapter';
import {
  acknowledgePolicyRecord,
  answerMockAskTaskpad,
  appendDelayReason,
  appendManagementNote,
  appendWorkEvidence,
  buildBottleneckReasonSummary,
  buildDailyPlannerGroups,
  buildEmployeeTimeline,
  buildMockPerformanceInsights,
  buildMockReportSummary,
  buildOwnershipHistory,
  computeSlaBreaches,
  computeTaskRisk,
  deriveObjectiveStatus,
  detectBottlenecks,
  evaluateWorkflowRules,
  extractMeetingTasksMock,
  filterDailyPlannerTasks,
  filterEmployeeTimeline,
  generateMockChecklistSuggestions,
  generateMockClearerInstructions,
  generateMockTaskDescription,
  getDefaultOperationsState,
  getVisibleAnnouncementsForUser,
  isSlaDraftDirty,
  recordTaskAcceptance,
  removeWorkEvidence,
  suggestImprovedTaskTitle,
  suggestTaskPriority,
  toggleAnnouncementAck,
  toggleEmergencyTaskMode,
  updateAnnouncementRecord,
  updateObjectiveRecord,
  validateSlaConfigDraft,
} from './operations';

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'TSK-900',
    title: 'GST Reconciliation',
    instructions: 'Reconcile monthly GST filings.',
    departmentId: 'dept-acc',
    category: 'Monthly',
    priority: 'Medium',
    status: 'In Progress',
    assignmentModel: 'single',
    creatorId: 'emp-001',
    assigneeId: 'emp-003',
    additionalAssigneeIds: [],
    reviewerId: 'emp-001',
    startDate: '2026-12-10',
    dueDate: '2026-12-28',
    dueTime: '17:00',
    verifiedApproved: false,
    progressPercent: 20,
    ...overrides,
  };
}

test('computeTaskRisk distinguishes future, due-today, overdue, blocked, and emergency tasks', () => {
  const futureTask = makeTask({ dueDate: '2026-12-30', acceptance: { acceptedById: 'emp-003', acceptedByName: 'Amit', acceptedAt: '2026-12-11 09:00' } });
  const dueTodayTask = makeTask({ id: 'TSK-901', dueDate: '2026-12-23' });
  const criticalTask = makeTask({
    id: 'TSK-902',
    dueDate: '2026-12-19',
    priority: 'High',
    isEmergency: true,
    progressPercent: 0,
  });
  const closedTask = makeTask({ id: 'TSK-903', status: 'Completed', dueDate: '2026-12-01' });

  assert.equal(computeTaskRisk(futureTask, [futureTask], '2026-12-23').level, 'Low');
  assert.equal(computeTaskRisk(dueTodayTask, [dueTodayTask], '2026-12-23').level, 'Medium');
  assert.equal(computeTaskRisk(criticalTask, [criticalTask], '2026-12-23').level, 'Critical');
  assert.equal(computeTaskRisk(closedTask, [closedTask], '2026-12-23').score, 0);
});

test('suggestTaskPriority recommends High for overdue, emergency, and blocking tasks', () => {
  const blocker = makeTask({ id: 'TSK-10', dueDate: '2026-12-30', priority: 'Low' });
  const dependent = makeTask({ id: 'TSK-11', dueDate: '2026-12-31', dependsOnTaskIds: ['TSK-10'] });

  const blockerSug = suggestTaskPriority(blocker, [blocker, dependent], '2026-12-23');
  assert.equal(blockerSug.suggestedPriority, 'High');
  assert.equal(blockerSug.shouldChange, true);

  const overdueSug = suggestTaskPriority(makeTask({ dueDate: '2026-12-20', priority: 'Medium' }), [], '2026-12-23');
  assert.equal(overdueSug.suggestedPriority, 'High');
  assert.equal(overdueSug.shouldChange, true);
});

test('task intelligence mutators capture acceptance, delay reasons, evidence, notes, and emergency mode', () => {
  let task = makeTask();
  task = recordTaskAcceptance(task, 'emp-003', 'Amit', '2026-12-23 10:00', 'Will start today');
  assert.equal(task.acceptance?.acceptedByName, 'Amit');

  task = appendDelayReason(task, 'External Vendor', 'Awaiting invoice PDF', 'emp-003', 'Amit', '2026-12-23 11:00');
  assert.equal(task.delayReasons?.length, 1);

  task = appendWorkEvidence(task, 'GST Sheet', 'https://example.com/gst', 'emp-003', 'Amit', '2026-12-23 12:00');
  assert.equal(task.workEvidence?.length, 1);
  const evId = task.workEvidence![0].id;
  task = removeWorkEvidence(task, evId, '2026-12-23 12:05');
  assert.equal(task.workEvidence?.length, 0);

  task = appendManagementNote(task, 'Review before Friday close.', 'emp-001', 'Director', '2026-12-23 13:00');
  assert.equal(task.managementNotes?.length, 1);

  task = toggleEmergencyTaskMode(task, true, 'Compliance deadline risk', 'Director', '2026-12-23 13:10');
  assert.equal(task.isEmergency, true);
  assert.equal(task.emergencyReason, 'Compliance deadline risk');
});

test('detectBottlenecks, evaluateWorkflowRules, SLA breaches, and Daily Planner work on live tasks', () => {
  const dataset = createDemoDataset();
  const state = getDefaultOperationsState();
  const t1 = makeTask({ id: 'TSK-B1', dueDate: '2026-12-18', priority: 'High', isEmergency: true });
  const t2 = makeTask({ id: 'TSK-B2', dueDate: '2026-12-23', status: 'Under Review', submittedAt: '2026-12-20 09:00' });
  const t3 = makeTask({ id: 'TSK-B3', dueDate: '2026-12-25', dependsOnTaskIds: ['TSK-B1'] });
  const t4 = makeTask({ id: 'TSK-B4', dueDate: '2027-01-10' });
  const tasks = [t1, t2, t3, t4];
  const fullDataset = { ...dataset, tasks };

  const bottlenecks = detectBottlenecks(fullDataset, tasks, '2026-12-23');
  assert.ok(bottlenecks.length > 0);
  assert.equal(bottlenecks[0].id, 'dept-acc');

  const matches = evaluateWorkflowRules(state.workflowRules, tasks, tasks, '2026-12-23');
  assert.ok(matches.some((m) => m.rule.condition === 'emergency_active' && m.tasks.length === 1));
  assert.ok(matches.some((m) => m.rule.condition === 'overdue_gt_days' && m.tasks.length === 1));

  const planner = buildDailyPlannerGroups(tasks, tasks, '2026-12-23');
  assert.equal(planner.overdue.length, 1);
  assert.equal(planner.dueToday.length, 1);
  assert.equal(planner.nextThreeDays.length, 1);
  assert.equal(planner.blocked.length, 1);
  assert.equal(planner.emergency.length, 1);

  const sla = computeSlaBreaches(tasks, state.slaConfig, '2026-12-23');
  assert.equal(sla.overdueBreaches, 1);
  assert.equal(sla.reviewPendingOverSla, 1);
  assert.equal(sla.unacceptedHighPriority, 1);
});

test('ownership history, employee timeline, announcements, policies, and objectives helpers', () => {
  const dataset = createDemoDataset();
  const baseTask = recordTaskAcceptance(
    appendDelayReason(
      makeTask({
        id: 'TSK-T1',
        handoverHistory: [
          {
            id: 'ho-1',
            fromEmployeeId: 'emp-002',
            fromEmployeeName: 'Neha',
            toEmployeeId: 'emp-003',
            toEmployeeName: 'Amit',
            reason: 'Leave cover',
            handedOverById: 'emp-001',
            handedOverByName: 'Director',
            handedOverAt: '2026-12-15 10:00',
          },
        ],
      }),
      'Resource',
      'Staff shortage',
      'emp-003',
      'Amit',
      '2026-12-16 09:00'
    ),
    'emp-003',
    'Amit',
    '2026-12-15 11:00'
  );

  const ownership = buildOwnershipHistory(baseTask, dataset.employees);
  assert.equal(ownership.length, 3);

  const timeline = buildEmployeeTimeline('emp-003', { ...dataset, tasks: [baseTask] });
  assert.ok(timeline.some((i) => i.kind === 'acceptance'));
  assert.ok(timeline.some((i) => i.kind === 'delay'));

  const state = getDefaultOperationsState();
  const ackedAnn = toggleAnnouncementAck(state.announcements, 'ann-2', 'emp-003');
  assert.ok(ackedAnn.find((a) => a.id === 'ann-2')?.acknowledgedByIds.includes('emp-003'));

  const ackedPol = acknowledgePolicyRecord(state.policies, 'pol-2', 'demo-emp', 'Suresh', '2026-12-23 14:00');
  assert.equal(ackedPol.find((p) => p.id === 'pol-2')?.acknowledgedBy.length, 1);

  assert.equal(deriveObjectiveStatus(80), 'On Track');
  assert.equal(deriveObjectiveStatus(50), 'At Risk');
  assert.equal(deriveObjectiveStatus(20), 'Behind');
});

test('mock AI deterministic helpers never return empty responses and parse meeting bullets', () => {
  const dataset = createDemoDataset();
  const tasks = [makeTask({ id: 'TSK-AI1', dueDate: '2026-12-20', isEmergency: true })];

  assert.ok(generateMockTaskDescription('Monthly Audit', 'Monthly', 'ACCOUNTS').includes('Objective:'));
  assert.equal(generateMockChecklistSuggestions('GST Return', 'Monthly').length, 4);
  assert.ok(answerMockAskTaskpad('show emergency tasks', dataset, tasks, '2026-12-23').includes('TSK-AI1'));
  assert.ok(answerMockAskTaskpad('any overdue?', dataset, tasks, '2026-12-23').includes('1 overdue'));
  const drafts = extractMeetingTasksMock('- Urgent check dispatch gate pass today\n• Weekly quality sample review');
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].priority, 'High');
  assert.equal(drafts[1].suggestedCategory, 'Weekly');
  assert.ok(buildMockPerformanceInsights(dataset, tasks, '2026-12-23').length >= 2);
  assert.ok(buildMockReportSummary(dataset, tasks, '2026-12-23').includes('Mock Preview'));
});

test('Phase 3 OPS helpers: planner filter, bottleneck reasons, announcements, objectives, SLA, timeline filters', () => {
  const dataset = createDemoDataset();
  const t1 = makeTask({ id: 'TSK-P3A', title: 'GST Audit Check', departmentId: 'dept-acc', priority: 'High', dueDate: '2026-12-19', isEmergency: true });
  const t2 = makeTask({ id: 'TSK-P3B', title: 'Batch Hygiene Check', departmentId: 'dept-prd', priority: 'Low', dueDate: '2026-12-23' });

  // Daily planner filter
  assert.equal(filterDailyPlannerTasks([t1, t2], { departmentId: 'dept-prd' }).length, 1);
  assert.equal(filterDailyPlannerTasks([t1, t2], { priority: 'High' }).length, 1);
  assert.equal(filterDailyPlannerTasks([t1, t2], { query: 'hygiene' })[0]?.id, 'TSK-P3B');

  // Bottleneck sampleTaskIds & reason summary
  const bottlenecks = detectBottlenecks({ ...dataset, tasks: [t1, t2] }, [t1, t2], '2026-12-23');
  assert.ok(bottlenecks[0]?.sampleTaskIds?.includes('TSK-P3A'));
  assert.ok(buildBottleneckReasonSummary(bottlenecks[0], 'en').includes('overdue'));
  assert.ok(buildBottleneckReasonSummary(bottlenecks[0], 'hi').includes('लेट'));

  // Announcement visibility & editing
  const state = getDefaultOperationsState();
  const accVisible = getVisibleAnnouncementsForUser(state.announcements, false, 'dept-acc');
  assert.equal(accVisible.some((a) => a.departmentId === 'dept-prd'), false);
  assert.equal(getVisibleAnnouncementsForUser(state.announcements, false, 'dept-prd').length, state.announcements.length);
  assert.equal(getVisibleAnnouncementsForUser(state.announcements, true, 'dept-acc').length, state.announcements.length);
  const editedAnn = updateAnnouncementRecord(state.announcements, 'ann-1', {
    title: 'Updated Closing Notice',
    body: 'New body text',
    severity: 'urgent',
    departmentId: 'dept-acc',
  });
  assert.equal(editedAnn.find((a) => a.id === 'ann-1')?.title, 'Updated Closing Notice');
  assert.equal(editedAnn.find((a) => a.id === 'ann-1')?.acknowledgedByIds.length, 1);

  // Objective editing
  const editedObj = updateObjectiveRecord(
    state.objectives,
    'obj-1',
    { title: 'Zero Late Filings v2', targetMetric: '100% on-time', departmentId: 'dept-acc', targetDate: '2027-01-31' },
    '2026-12-23'
  );
  assert.equal(editedObj.find((o) => o.id === 'obj-1')?.title, 'Zero Late Filings v2');
  assert.equal(editedObj.find((o) => o.id === 'obj-1')?.progressPercent, 85);

  // SLA dirty & validation
  assert.equal(isSlaDraftDirty(state.slaConfig, state.slaConfig), false);
  assert.equal(isSlaDraftDirty({ ...state.slaConfig, highResolutionHours: 16 }, state.slaConfig), true);
  assert.equal(validateSlaConfigDraft(state.slaConfig), null);
  assert.ok(validateSlaConfigDraft({ ...state.slaConfig, highResolutionHours: 0 }) !== null);
  assert.ok(validateSlaConfigDraft({ ...state.slaConfig, reviewerTurnaroundHours: 900 }) !== null);

  // Employee timeline handover + date/kind filtering
  const handTask = makeTask({
    id: 'TSK-P3H',
    handoverHistory: [
      {
        id: 'ho-p3',
        fromEmployeeId: 'emp-002',
        fromEmployeeName: 'Neha',
        toEmployeeId: 'emp-003',
        toEmployeeName: 'Amit',
        reason: 'Coverage',
        handedOverById: 'emp-001',
        handedOverByName: 'Director',
        handedOverAt: '2026-12-20 10:00',
      },
    ],
  });
  const tl = buildEmployeeTimeline('emp-003', { ...dataset, tasks: [handTask], activities: [] });
  assert.ok(tl.some((item) => item.id === 'tl-ho-ho-p3'));
  assert.equal(filterEmployeeTimeline(tl, { fromDate: '2026-12-21' }).length, 0);
  assert.equal(filterEmployeeTimeline(tl, { fromDate: '2026-12-19', toDate: '2026-12-21', kind: 'activity' }).length, 1);
  assert.equal(filterEmployeeTimeline(tl, { kind: 'closure' }).length, 0);
});

test('Phase 4 AI Studio helpers: bilingual drafts, Hindi keywords, uncertainty flags, and adapter contract', () => {
  const dataset = createDemoDataset();
  const tasks = [
    makeTask({ id: 'TSK-P4-OVERDUE', dueDate: '2026-12-20', isEmergency: true, priority: 'High' }),
    makeTask({ id: 'TSK-P4-REV', dueDate: '2026-12-25', status: 'Under Review' }),
    makeTask({ id: 'TSK-P4-BLK', dueDate: '2026-12-26', dependsOnTaskIds: ['TSK-P4-OVERDUE'] }),
  ];
  const fullDataset = { ...dataset, tasks };

  // Improved titles (EN & HI, empty & short)
  assert.ok(suggestImprovedTaskTitle('', 'Weekly', 'en').includes('Weekly'));
  assert.ok(suggestImprovedTaskTitle('', 'Weekly', 'hi').includes('Weekly'));
  assert.ok(suggestImprovedTaskTitle('gst check', 'Monthly', 'en').includes('Verification & Evidence Update'));
  assert.ok(suggestImprovedTaskTitle('gst check', 'Monthly', 'hi').includes('जाँच व सबूत सहित अपडेट'));

  // Clearer instructions (EN & HI)
  const enInstr = generateMockClearerInstructions('Stock Audit', 'Count racks', 'en');
  const hiInstr = generateMockClearerInstructions('स्टॉक जाँच', 'गोदाम गिनती करें', 'hi');
  assert.ok(enInstr.includes('Core Requirement: Count racks'));
  assert.ok(hiInstr.includes('मुख्य निर्देश: गोदाम गिनती करें'));

  // Descriptions (EN & HI)
  assert.ok(generateMockTaskDescription('Monthly Audit', 'Monthly', 'ACCOUNTS', 'en').includes('Objective:'));
  assert.ok(generateMockTaskDescription('मासिक ऑडिट', 'Monthly', 'ACCOUNTS', 'hi').includes('लक्ष्य:'));

  // Hindi keyword checklists
  const gstList = generateMockChecklistSuggestions('जीएसटी मिलान', 'Monthly', 'hi');
  const qaList = generateMockChecklistSuggestions('क्वालिटी बैच जांच', 'Daily', 'hi');
  const stockList = generateMockChecklistSuggestions('गोदाम स्टॉक', 'Weekly', 'hi');
  assert.equal(gstList.length, 4);
  assert.ok(gstList[0].includes('लेज़र'));
  assert.ok(qaList[0].includes('बैच'));
  assert.ok(stockList[0].includes('स्टॉक'));

  // Ask TASKPAD: empty, unsupported, and Hindi keywords
  assert.ok(answerMockAskTaskpad('', fullDataset, tasks, '2026-12-23', 'en').includes('Ask about overdue'));
  assert.ok(answerMockAskTaskpad('', fullDataset, tasks, '2026-12-23', 'hi').includes('लेट काम'));
  assert.ok(answerMockAskTaskpad('weather forecast tomorrow', fullDataset, tasks, '2026-12-23', 'en').includes('Unsupported query fallback'));
  assert.ok(answerMockAskTaskpad('आज का मौसम', fullDataset, tasks, '2026-12-23', 'hi').includes('सीधे सपोर्टेड नहीं'));
  assert.ok(answerMockAskTaskpad('इमरजेंसी काम दिखाओ', fullDataset, tasks, '2026-12-23', 'hi').includes('TSK-P4-OVERDUE'));
  assert.ok(answerMockAskTaskpad('लेट काम कौन से हैं', fullDataset, tasks, '2026-12-23', 'hi').includes('1 लेट काम'));
  assert.ok(answerMockAskTaskpad('रुका हुआ काम', fullDataset, tasks, '2026-12-23', 'hi').includes('TSK-P4-BLK'));
  assert.ok(answerMockAskTaskpad('मंजूरी बाकी', fullDataset, tasks, '2026-12-23', 'hi').includes('TSK-P4-REV'));
  assert.ok(answerMockAskTaskpad('विभाग का दबाव', fullDataset, tasks, '2026-12-23', 'hi').includes('सबसे ज़्यादा दबाव'));

  // Meeting-to-Task extraction (Hindi keywords, ISO date, uncertainty badge)
  const drafts = extractMeetingTasksMock(
    '- तुरंत GST जांच आज\n• साप्ताहिक स्टॉक मिलान 2026-12-29\nGeneral follow up note',
    'hi'
  );
  assert.equal(drafts.length, 3);
  assert.equal(drafts[0].priority, 'High');
  assert.equal(drafts[0].possibleDeadline, 'आज');
  assert.equal(drafts[0].isUncertain, false);
  assert.equal(drafts[1].suggestedCategory, 'Weekly');
  assert.equal(drafts[1].possibleDeadline, '2026-12-29');
  assert.equal(drafts[1].isUncertain, false);
  assert.equal(drafts[2].isUncertain, true);

  // Performance insights & executive report summary (EN & HI)
  const enInsights = buildMockPerformanceInsights(fullDataset, tasks, '2026-12-23', 'en');
  const hiInsights = buildMockPerformanceInsights(fullDataset, tasks, '2026-12-23', 'hi');
  assert.ok(enInsights.some((line) => line.includes('no estimated rankings')));
  assert.ok(hiInsights.some((line) => line.includes('कोई अनुमान या कर्मचारी रैंकिंग नहीं')));

  const enSummary = buildMockReportSummary(fullDataset, tasks, '2026-12-23', 'en');
  const hiSummary = buildMockReportSummary(fullDataset, tasks, '2026-12-23', 'hi');
  assert.ok(enSummary.includes('Reporting Period (Due Dates): 2026-12-20 → 2026-12-26'));
  assert.ok(enSummary.includes('Data Limitations:'));
  assert.ok(hiSummary.includes('रिपोर्टिंग अवधि (तय तारीख़ें): 2026-12-20 → 2026-12-26'));
  assert.ok(hiSummary.includes('डेटा सीमा:'));

  // Future-ready adapter contract smoke checks
  assert.equal(localMockAiPreviewService.mode, 'mock-local-only');
  assert.ok(
    localMockAiPreviewService
      .askTaskpad({ query: 'overdue', dataset: fullDataset, scopedTasks: tasks, todayIso: '2026-12-23', language: 'en' })
      .includes('1 overdue')
  );
  assert.equal(localMockAiPreviewService.extractMeetingTasks('- Urgent check today', 'en')[0].priority, 'High');
  assert.ok(
    localMockAiPreviewService
      .buildPerformanceInsights({ dataset: fullDataset, scopedTasks: tasks, todayIso: '2026-12-23', language: 'en' })
      .length >= 2
  );
  assert.ok(
    localMockAiPreviewService
      .buildReportSummary({ dataset: fullDataset, scopedTasks: tasks, todayIso: '2026-12-23', language: 'hi' })
      .includes('डेमो प्रीव्यू')
  );
  assert.ok(localMockAiPreviewService.improveTaskTitle('audit', 'Monthly', 'en').includes('Audit'));
  assert.ok(localMockAiPreviewService.draftDescription('audit', 'Monthly', 'ACCOUNTS', 'en').includes('Objective:'));
  assert.ok(localMockAiPreviewService.draftClearerInstructions('audit', 'Check bills', 'en').includes('Check bills'));
  assert.equal(localMockAiPreviewService.suggestChecklist('gst', 'Monthly', 'en').length, 4);
});

