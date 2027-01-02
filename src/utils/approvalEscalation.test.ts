import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  canApproveOrRejectRole,
  canConfigureEscalationRules,
  evaluatePendingApprovalEscalations,
  getDefaultApprovalEscalationPolicy,
  runApprovalEscalationCycle,
  validateApprovalEscalationPolicy,
} from './approvalEscalation';

test('Phase 30: approval escalation reminders, overdue hand-off, strict role guards, and zero auto-approval', () => {
  const dataset = createDemoDataset(new Date('2027-01-02T09:00:00Z'));
  const policy = getDefaultApprovalEscalationPolicy();
  assert.equal(policy.autoApproveEnabled, false);

  // Role authorization checks
  assert.equal(canConfigureEscalationRules('super_admin'), true);
  assert.equal(canConfigureEscalationRules('director'), true);
  assert.equal(canConfigureEscalationRules('employee'), false);
  assert.equal(canApproveOrRejectRole('employee'), false);
  assert.equal(canApproveOrRejectRole('reviewer'), true);

  // Validation checks
  assert.equal(
    validateApprovalEscalationPolicy({ approvalDeadlineHours: 24, reminderAfterHours: 24 }).valid,
    false
  );
  assert.equal(
    validateApprovalEscalationPolicy({ approvalDeadlineHours: 24, reminderAfterHours: 12 }).valid,
    true
  );

  // Real dataset evaluation matches isAwaitingApproval (includes Completed && !verifiedApproved)
  const fullEval = evaluatePendingApprovalEscalations(dataset.tasks, dataset.employees, policy, Date.parse('2027-01-02T09:00:00Z'));
  const unverifiedCompletedCount = dataset.tasks.filter((t) => t.status === 'Completed' && !t.verifiedApproved).length;
  const underReviewCount = dataset.tasks.filter((t) => t.status === 'Under Review').length;
  assert.equal(fullEval.length, underReviewCount + unverifiedCompletedCount);

  // Pick a task currently Under Review or force one for deterministic SLA test
  const sampleTask = dataset.tasks.find((t) => t.status === 'Under Review') ?? dataset.tasks[0];
  const baseMs = Date.parse('2027-01-02T09:00:00Z');
  const testTasks = dataset.tasks.map((t) =>
    t.id === sampleTask.id
      ? {
          ...t,
          status: 'Under Review' as const,
          reviewerId: 'emp-004', // Priya Nair (Team Leader) -> manager/higher exists
          submittedAt: '2027-01-02T09:00:00Z',
        }
      : {
          ...t,
          status:
            t.status === 'Under Review' || (t.status === 'Completed' && !t.verifiedApproved)
              ? ('In Progress' as const)
              : t.status,
        }
  );
  const preparedDataset = { ...dataset, tasks: testTasks };

  // 1) Normal (2h later) -> on_track
  const onTrack = evaluatePendingApprovalEscalations(
    preparedDataset.tasks,
    preparedDataset.employees,
    policy,
    baseMs + 2 * 3_600_000
  );
  assert.equal(onTrack.length, 1);
  assert.equal(onTrack[0].status, 'on_track');

  // 2) Reminder due (14h later) -> sends reminder, no escalation, no auto-approve
  const remCycle = runApprovalEscalationCycle(preparedDataset, { ...policy, notifyGmail: true }, {
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    gmailConnected: false,
    whatsappEnabled: false,
    nowMs: baseMs + 14 * 3_600_000,
    timestamp: '2027-01-02 23:00',
  });
  assert.equal(remCycle.remindersSent, 1);
  assert.equal(remCycle.escalatedCount, 0);
  assert.match(remCycle.channelSummary, /paused/i);
  assert.equal(
    remCycle.dataset.tasks.find((t) => t.id === sampleTask.id)?.status,
    'Under Review'
  );

  // 3) Overdue (30h later) -> escalates reviewerId, NEVER auto-approves
  const escCycle = runApprovalEscalationCycle(preparedDataset, policy, {
    actorId: 'emp-002',
    actorName: 'Neha Verma (Demo)',
    gmailConnected: false,
    whatsappEnabled: false,
    nowMs: baseMs + 30 * 3_600_000,
    timestamp: '2027-01-03 15:00',
  });
  assert.equal(escCycle.escalatedCount, 1);
  const escalatedTask = escCycle.dataset.tasks.find((t) => t.id === sampleTask.id);
  assert.ok(escalatedTask);
  assert.equal(escalatedTask.status, 'Under Review'); // NEVER auto-approved!
  assert.notEqual(escalatedTask.reviewerId, 'emp-004');
  assert.ok(
    escCycle.dataset.activities.some((a) => a.action === 'Approval Escalated' && a.taskId === sampleTask.id)
  );
});
