import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import type { TaskRecord } from '../types/domain';
import {
  acknowledgePolicyRecord,
  answerMockAskTaskpad,
  appendDelayReason,
  appendManagementNote,
  appendWorkEvidence,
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
  generateMockChecklistSuggestions,
  generateMockTaskDescription,
  getDefaultOperationsState,
  recordTaskAcceptance,
  removeWorkEvidence,
  suggestTaskPriority,
  toggleAnnouncementAck,
  toggleEmergencyTaskMode,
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
