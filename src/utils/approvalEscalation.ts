/**
 * Phase 30 — Approval Escalation pure helpers.
 *
 * Rules:
 *  - Only Director and Super Administrator can configure escalation rules.
 *  - Employees cannot approve or reject tasks.
 *  - Pending approvals (`status === 'Under Review'`) are monitored against
 *    configurable reminder and escalation deadlines.
 *  - Tasks are NEVER automatically approved (`autoApproveEnabled` is strictly `false`).
 *  - Escalation transfers review responsibility to the next authorised person
 *    and appends permanent audit & notification records.
 */

import type { DemoDataset, EmployeeRecord, NotificationRecord, TaskRecord, UserRole } from '../types/domain';
import { isAwaitingApproval } from './approvals';

export const APPROVAL_ESCALATION_STORAGE_KEY = 'dusad_taskpad_approval_escalation_v1';

export type EscalationTargetRole = 'department_manager' | 'director' | 'super_admin';

export interface ApprovalEscalationPolicy {
  enabled: boolean;
  approvalDeadlineHours: number;
  reminderAfterHours: number;
  escalateToRole: EscalationTargetRole;
  notifyInApp: boolean;
  notifyGmail: boolean;
  notifyWhatsApp: boolean;
  /** Explicitly locked false — tasks are never auto-approved without an authorised rule. */
  autoApproveEnabled: false;
  updatedAt: string;
  updatedBy: string;
}

export function getDefaultApprovalEscalationPolicy(): ApprovalEscalationPolicy {
  return {
    enabled: true,
    approvalDeadlineHours: 24,
    reminderAfterHours: 12,
    escalateToRole: 'department_manager',
    notifyInApp: true,
    notifyGmail: false,
    notifyWhatsApp: false,
    autoApproveEnabled: false,
    updatedAt: 'Default Seed',
    updatedBy: 'System',
  };
}

export function canConfigureEscalationRules(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function canApproveOrRejectRole(role: UserRole): boolean {
  return (
    role === 'director' ||
    role === 'super_admin' ||
    role === 'department_manager' ||
    role === 'team_leader' ||
    role === 'reviewer'
  );
}

export function validateApprovalEscalationPolicy(
  policy: Pick<
    ApprovalEscalationPolicy,
    'approvalDeadlineHours' | 'reminderAfterHours'
  >
): { valid: boolean; error?: string } {
  if (
    !Number.isInteger(policy.approvalDeadlineHours) ||
    policy.approvalDeadlineHours < 2 ||
    policy.approvalDeadlineHours > 168
  ) {
    return { valid: false, error: 'Approval deadline must be between 2 and 168 hours.' };
  }
  if (
    !Number.isInteger(policy.reminderAfterHours) ||
    policy.reminderAfterHours < 1 ||
    policy.reminderAfterHours >= policy.approvalDeadlineHours
  ) {
    return {
      valid: false,
      error: 'Reminder timing must be at least 1 hour and strictly less than the approval deadline.',
    };
  }
  return { valid: true };
}

export type EscalationItemStatus = 'on_track' | 'reminder_due' | 'overdue_escalate';

export interface EvaluatedApprovalItem {
  taskId: string;
  taskTitle: string;
  departmentId: string;
  currentApproverId: string;
  currentApproverName: string;
  nextApproverId: string | null;
  nextApproverName: string;
  submittedAt: string;
  waitingHours: number;
  status: EscalationItemStatus;
}

function findNextAuthorisedApprover(
  currentApprover: EmployeeRecord | undefined,
  employees: EmployeeRecord[],
  targetRole: EscalationTargetRole
): EmployeeRecord | null {
  const active = employees.filter((e) => e.active && !e.archived);
  if (currentApprover?.managerId) {
    const manager = active.find((e) => e.id === currentApprover.managerId);
    if (manager && canApproveOrRejectRole(manager.role) && manager.id !== currentApprover.id) {
      return manager;
    }
  }
  const byRole = active.find(
    (e) => e.role === targetRole && e.id !== currentApprover?.id
  );
  if (byRole) return byRole;
  const fallback = active.find(
    (e) =>
      (e.role === 'director' || e.role === 'super_admin') &&
      e.id !== currentApprover?.id
  );
  return fallback ?? null;
}

function getSubmittedTimestampMs(task: TaskRecord, fallbackMs: number): number {
  if (task.submittedAt) {
    const parsed = Date.parse(task.submittedAt.replace(' ', 'T'));
    if (Number.isFinite(parsed)) return parsed;
  }
  if (task.dueDate) {
    const parsedDue = Date.parse(`${task.dueDate}T09:00:00Z`);
    if (Number.isFinite(parsedDue)) return parsedDue;
  }
  return fallbackMs;
}

export function evaluatePendingApprovalEscalations(
  tasks: TaskRecord[],
  employees: EmployeeRecord[],
  policy: ApprovalEscalationPolicy,
  nowMs: number = Date.now()
): EvaluatedApprovalItem[] {
  const empById = new Map(employees.map((e) => [e.id, e]));
  return tasks
    .filter((t) => isAwaitingApproval(t))
    .map((task) => {
      const submittedMs = getSubmittedTimestampMs(task, nowMs);
      const waitingHours = Math.max(0, Math.round(((nowMs - submittedMs) / 3_600_000) * 10) / 10);
      const approver = empById.get(task.reviewerId);
      const nextApprover = findNextAuthorisedApprover(approver, employees, policy.escalateToRole);
      let status: EscalationItemStatus = 'on_track';
      if (policy.enabled && waitingHours >= policy.approvalDeadlineHours) {
        status = 'overdue_escalate';
      } else if (policy.enabled && waitingHours >= policy.reminderAfterHours) {
        status = 'reminder_due';
      }
      return {
        taskId: task.id,
        taskTitle: task.title,
        departmentId: task.departmentId,
        currentApproverId: task.reviewerId,
        currentApproverName: approver?.name ?? 'Assigned Reviewer',
        nextApproverId: nextApprover?.id ?? null,
        nextApproverName: nextApprover?.name ?? 'No higher approver available',
        submittedAt: task.submittedAt ?? task.dueDate,
        waitingHours,
        status,
      };
    });
}

export interface EscalationCycleResult {
  dataset: DemoDataset;
  evaluatedCount: number;
  remindersSent: number;
  escalatedCount: number;
  channelSummary: string;
}

export function runApprovalEscalationCycle(
  dataset: DemoDataset,
  policy: ApprovalEscalationPolicy,
  options: {
    actorId: string;
    actorName: string;
    gmailConnected: boolean;
    whatsappEnabled: boolean;
    nowMs?: number;
    timestamp: string;
  }
): EscalationCycleResult {
  const evaluated = evaluatePendingApprovalEscalations(
    dataset.tasks,
    dataset.employees,
    policy,
    options.nowMs ?? Date.now()
  );

  const channels: string[] = [];
  if (policy.notifyInApp) channels.push('In-App');
  if (policy.notifyGmail) {
    channels.push(options.gmailConnected ? 'Gmail' : 'Gmail (paused — not sent live)');
  }
  if (policy.notifyWhatsApp) {
    channels.push(options.whatsappEnabled ? 'WhatsApp' : 'WhatsApp (demo/disabled)');
  }
  const channelSummary = channels.length > 0 ? channels.join(', ') : 'Audit log only';

  let remindersSent = 0;
  let escalatedCount = 0;
  const escalatedReviewerByTask = new Map<string, string>();
  const newNotifications: NotificationRecord[] = [];
  const newActivities = [...dataset.activities];

  for (const item of evaluated) {
    if (item.status === 'reminder_due') {
      remindersSent += 1;
      newNotifications.push({
        id: `NTF-REM-${Date.now()}-${remindersSent}`,
        userId: item.currentApproverId,
        category: 'Approval Reminder',
        message: `Approval reminder (${item.taskId}): "${item.taskTitle}" has been awaiting approval for ${item.waitingHours}h (deadline ${policy.approvalDeadlineHours}h). Channels: ${channelSummary}.`,
        taskId: item.taskId,
        createdAt: options.timestamp,
        read: false,
      });
    } else if (item.status === 'overdue_escalate' && item.nextApproverId) {
      escalatedCount += 1;
      escalatedReviewerByTask.set(item.taskId, item.nextApproverId);
      newNotifications.push({
        id: `NTF-ESC-${Date.now()}-${escalatedCount}`,
        userId: item.nextApproverId,
        category: 'Approval Escalation',
        message: `Escalated approval (${item.taskId}): "${item.taskTitle}" passed the ${policy.approvalDeadlineHours}h approval deadline (${item.waitingHours}h waiting) and was escalated from ${item.currentApproverName} to ${item.nextApproverName}. Status stays Under Review (no auto-approval).`,
        taskId: item.taskId,
        createdAt: options.timestamp,
        read: false,
      });
      newActivities.unshift({
        id: `ACT-ESC-${Date.now()}-${escalatedCount}`,
        actorId: options.actorId,
        actorName: options.actorName,
        taskId: item.taskId,
        departmentId: item.departmentId,
        action: 'Approval Escalated',
        detail: `Escalated "${item.taskTitle}" (${item.taskId}) after ${item.waitingHours}h from ${item.currentApproverName} to ${item.nextApproverName}. Task remains Under Review (never auto-approved). Channels: ${channelSummary}.`,
        timestamp: options.timestamp,
      });
    }
  }

  const nextTasks = dataset.tasks.map((task) => {
    const nextReviewerId = escalatedReviewerByTask.get(task.id);
    if (!nextReviewerId) return task;
    // Never auto-approve: status strictly remains 'Under Review'
    return {
      ...task,
      reviewerId: nextReviewerId,
    };
  });

  if (remindersSent > 0 || escalatedCount > 0) {
    newActivities.unshift({
      id: `ACT-ESC-CYCLE-${Date.now()}`,
      actorId: options.actorId,
      actorName: options.actorName,
      action: 'Approval Escalation Cycle Completed',
      detail: `Evaluated ${evaluated.length} pending approval(s): ${remindersSent} reminder(s), ${escalatedCount} escalation(s). Channels: ${channelSummary}. Auto-approval: disabled.`,
      timestamp: options.timestamp,
    });
  }

  return {
    dataset: {
      ...dataset,
      tasks: nextTasks,
      notifications: [...newNotifications, ...dataset.notifications].slice(0, 200),
      activities: newActivities.slice(0, 500),
    },
    evaluatedCount: evaluated.length,
    remindersSent,
    escalatedCount,
    channelSummary,
  };
}

export function sanitizeApprovalEscalationPolicy(raw: unknown): ApprovalEscalationPolicy {
  const defaults = getDefaultApprovalEscalationPolicy();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const validRoles: EscalationTargetRole[] = ['department_manager', 'director', 'super_admin'];
  const deadline =
    typeof obj.approvalDeadlineHours === 'number' &&
    Number.isInteger(obj.approvalDeadlineHours) &&
    obj.approvalDeadlineHours >= 2 &&
    obj.approvalDeadlineHours <= 168
      ? obj.approvalDeadlineHours
      : defaults.approvalDeadlineHours;
  const reminder =
    typeof obj.reminderAfterHours === 'number' &&
    Number.isInteger(obj.reminderAfterHours) &&
    obj.reminderAfterHours >= 1 &&
    obj.reminderAfterHours < deadline
      ? obj.reminderAfterHours
      : Math.max(1, Math.min(defaults.reminderAfterHours, deadline - 1));
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : defaults.enabled,
    approvalDeadlineHours: deadline,
    reminderAfterHours: reminder,
    escalateToRole:
      typeof obj.escalateToRole === 'string' &&
      validRoles.includes(obj.escalateToRole as EscalationTargetRole)
        ? (obj.escalateToRole as EscalationTargetRole)
        : defaults.escalateToRole,
    notifyInApp: typeof obj.notifyInApp === 'boolean' ? obj.notifyInApp : defaults.notifyInApp,
    notifyGmail: typeof obj.notifyGmail === 'boolean' ? obj.notifyGmail : defaults.notifyGmail,
    notifyWhatsApp:
      typeof obj.notifyWhatsApp === 'boolean' ? obj.notifyWhatsApp : defaults.notifyWhatsApp,
    autoApproveEnabled: false,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt
        : defaults.updatedAt,
    updatedBy:
      typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
        ? obj.updatedBy
        : defaults.updatedBy,
  };
}

export function loadApprovalEscalationPolicy(): ApprovalEscalationPolicy {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultApprovalEscalationPolicy();
  }
  try {
    const raw = window.localStorage.getItem(APPROVAL_ESCALATION_STORAGE_KEY);
    if (!raw) return getDefaultApprovalEscalationPolicy();
    return sanitizeApprovalEscalationPolicy(JSON.parse(raw));
  } catch {
    return getDefaultApprovalEscalationPolicy();
  }
}

export function saveApprovalEscalationPolicy(policy: ApprovalEscalationPolicy): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      APPROVAL_ESCALATION_STORAGE_KEY,
      JSON.stringify({ ...policy, autoApproveEnabled: false })
    );
  } catch {
    // Ignore storage quota errors
  }
}
