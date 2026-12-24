import type {
  CompanyAnnouncementRecord,
  DelayReasonCategory,
  DemoDataset,
  DepartmentObjectiveRecord,
  EmployeeRecord,
  OperationsStateRecord,
  PolicyAcknowledgementRecord,
  SlaConfigRecord,
  SmartPrioritySuggestion,
  TaskAcceptanceRecord,
  TaskCategory,
  TaskDelayReasonRecord,
  TaskManagementNoteRecord,
  TaskOwnershipEvent,
  TaskPriority,
  TaskRecord,
  TaskRiskAssessment,
  TaskRiskLevel,
  TaskWorkEvidenceRecord,
  WorkflowRuleRecord,
} from '../types/domain';
import { getDependencyState } from './productivity';
import { daysBetweenIso } from './reports';

function signedDaysFromDueDate(dueIso: string, todayIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueIso) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    return null;
  }
  const [y1, m1, d1] = dueIso.split('-').map(Number);
  const [y2, m2, d2] = todayIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export const OPERATIONS_STORAGE_KEY = 'dusad_taskpad_operations_v1';

export const DELAY_REASON_CATEGORIES: DelayReasonCategory[] = [
  'Dependency',
  'Resource',
  'Approval Pending',
  'External Vendor',
  'Scope Change',
  'Technical Issue',
  'Other',
];

function isOpenTask(task: TaskRecord): boolean {
  return task.status !== 'Completed' && task.status !== 'Closed But Incomplete';
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getDefaultSlaConfig(): SlaConfigRecord {
  return {
    highResponseHours: 2,
    highResolutionHours: 24,
    mediumResponseHours: 6,
    mediumResolutionHours: 72,
    lowResponseHours: 12,
    lowResolutionHours: 120,
    reviewerTurnaroundHours: 12,
    updatedAt: '2026-12-23 09:00',
    updatedBy: 'System Default',
  };
}

export function getDefaultOperationsState(): OperationsStateRecord {
  return {
    workflowRules: [
      {
        id: 'wf-rule-1',
        name: 'Emergency Active Alert',
        condition: 'emergency_active',
        thresholdDays: 0,
        actionLabel: 'Flag on Director & Ops Hub immediately',
        enabled: true,
        createdAt: '2026-12-23',
      },
      {
        id: 'wf-rule-2',
        name: 'Overdue > 2 Days Review',
        condition: 'overdue_gt_days',
        thresholdDays: 2,
        actionLabel: 'Suggest High priority & delay reason capture',
        enabled: true,
        createdAt: '2026-12-23',
      },
      {
        id: 'wf-rule-3',
        name: 'High-Risk Unaccepted Task',
        condition: 'high_risk_unaccepted',
        thresholdDays: 1,
        actionLabel: 'Remind assignee to confirm acceptance',
        enabled: true,
        createdAt: '2026-12-23',
      },
      {
        id: 'wf-rule-4',
        name: 'Blocked Dependency Check',
        condition: 'blocked_gt_days',
        thresholdDays: 0,
        actionLabel: 'Surface prerequisite blocker to manager',
        enabled: false,
        createdAt: '2026-12-23',
      },
    ],
    announcements: [
      {
        id: 'ann-1',
        title: 'Monthly Closing & Dispatch Coordination',
        body: 'All Accounts, Dispatch, and Warehouse leads must submit pending reconciliation evidence before 6:00 PM on month-end closing day.',
        departmentId: 'all',
        severity: 'warning',
        createdById: 'emp-001',
        createdByName: 'Rajesh Sharma (Demo)',
        createdAt: '2026-12-22 10:15',
        acknowledgedByIds: ['emp-001'],
      },
      {
        id: 'ann-2',
        title: 'Food Safety Audit Readiness Reminder',
        body: 'Production and Quality teams should verify batch hygiene checklists and attach signed scan copies under Work Evidence.',
        departmentId: 'dept-prd',
        severity: 'info',
        createdById: 'emp-004',
        createdByName: 'Priya Nair (Demo)',
        createdAt: '2026-12-21 14:30',
        acknowledgedByIds: [],
      },
    ],
    policies: [
      {
        id: 'pol-1',
        title: 'Task Closure & Evidence SOP',
        summary:
          'Completed tasks must include verifiable work evidence (link, document, or signed scan). Tasks closed without completion must use Closed But Incomplete with a mandatory reason.',
        version: 'v1.2',
        effectiveDate: '2026-12-01',
        departmentId: 'all',
        acknowledgedBy: [
          {
            userId: 'demo-director',
            userName: 'Rajesh Sharma (Demo)',
            acknowledgedAt: '2026-12-02 09:30',
          },
        ],
      },
      {
        id: 'pol-2',
        title: 'Emergency Task Escalation Protocol',
        summary:
          'Only genuine safety, compliance, or critical dispatch blockers should be marked Emergency Mode. Managers review active emergencies daily.',
        version: 'v1.0',
        effectiveDate: '2026-12-10',
        departmentId: 'all',
        acknowledgedBy: [],
      },
    ],
    objectives: [
      {
        id: 'obj-1',
        departmentId: 'dept-acc',
        title: 'Zero Late GST & TDS Filings',
        targetMetric: '100% on-time filing compliance',
        progressPercent: 85,
        status: 'On Track',
        targetDate: '2026-12-31',
        updatedAt: '2026-12-22',
      },
      {
        id: 'obj-2',
        departmentId: 'dept-prd',
        title: 'Reduce Batch Packaging Rework',
        targetMetric: '< 2% returned review tasks',
        progressPercent: 52,
        status: 'At Risk',
        targetDate: '2027-01-15',
        updatedAt: '2026-12-21',
      },
      {
        id: 'obj-3',
        departmentId: 'dept-qty',
        title: 'Same-Day Quality Inspection Sign-Off',
        targetMetric: 'Reviewer turnaround <= 12 hrs',
        progressPercent: 34,
        status: 'Behind',
        targetDate: '2027-01-10',
        updatedAt: '2026-12-20',
      },
    ],
    slaConfig: getDefaultSlaConfig(),
  };
}

export function loadOperationsState(): OperationsStateRecord {
  const storage = getStorage();
  const fallback = getDefaultOperationsState();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(OPERATIONS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsedRaw: unknown = JSON.parse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return fallback;
    }
    const parsed = parsedRaw as Partial<OperationsStateRecord>;
    const validSla =
      parsed.slaConfig &&
      typeof parsed.slaConfig === 'object' &&
      !Array.isArray(parsed.slaConfig);
    return {
      workflowRules: Array.isArray(parsed.workflowRules)
        ? parsed.workflowRules
        : fallback.workflowRules,
      announcements: Array.isArray(parsed.announcements)
        ? parsed.announcements
        : fallback.announcements,
      policies: Array.isArray(parsed.policies) ? parsed.policies : fallback.policies,
      objectives: Array.isArray(parsed.objectives) ? parsed.objectives : fallback.objectives,
      slaConfig: validSla
        ? { ...getDefaultSlaConfig(), ...parsed.slaConfig }
        : fallback.slaConfig,
    };
  } catch {
    return fallback;
  }
}

export function saveOperationsState(state: OperationsStateRecord): OperationsStateRecord {
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(OPERATIONS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in local demo mode
    }
  }
  return state;
}

/* 1. Task Risk Detection */
export function computeTaskRisk(
  task: TaskRecord,
  allTasks: TaskRecord[],
  todayIso: string
): TaskRiskAssessment {
  if (!isOpenTask(task)) {
    return { level: 'Low', score: 0, reasons: ['Task is closed.'] };
  }

  let score = 0;
  const reasons: string[] = [];

  if (task.isEmergency) {
    score += 45;
    reasons.push('Emergency task mode is active');
  }

  const overdueDays = signedDaysFromDueDate(task.dueDate, todayIso);
  if (overdueDays !== null && overdueDays > 0) {
    score += Math.min(45, 25 + overdueDays * 5);
    reasons.push(`Overdue by ${overdueDays} day(s)`);
  } else if (overdueDays !== null && overdueDays === 0) {
    score += 20;
    reasons.push('Due today');
  } else if (overdueDays !== null && overdueDays >= -2) {
    score += 12;
    reasons.push(`Due in ${Math.abs(overdueDays)} day(s)`);
  }

  const depState = getDependencyState(task, allTasks);
  if (depState.isBlocked) {
    score += 25;
    reasons.push(`Blocked by ${depState.blockingTasks.length} prerequisite task(s)`);
  }

  if (task.priority === 'High') {
    score += 15;
    reasons.push('High priority task');
  }

  if (task.status === 'Changes Requested' || Boolean(task.returnReason)) {
    score += 18;
    reasons.push('Returned for correction');
  }

  if (task.progressPercent === 0 && overdueDays !== null && overdueDays >= -1) {
    score += 10;
    reasons.push('Zero progress recorded near/past deadline');
  }

  if (!task.acceptance && task.status !== 'Under Review') {
    score += 8;
    reasons.push('Pending assignee acceptance');
  }

  const clamped = Math.min(100, score);
  let level: TaskRiskLevel = 'Low';
  if (clamped >= 70) level = 'Critical';
  else if (clamped >= 45) level = 'High';
  else if (clamped >= 22) level = 'Medium';

  if (reasons.length === 0) {
    reasons.push('On track within normal schedule');
  }

  return { level, score: clamped, reasons };
}

/* 2. Smart Priority Suggestions */
export function suggestTaskPriority(
  task: TaskRecord,
  allTasks: TaskRecord[],
  todayIso: string
): SmartPrioritySuggestion {
  if (!isOpenTask(task)) {
    return {
      suggestedPriority: task.priority,
      reason: 'Closed tasks do not require priority changes.',
      shouldChange: false,
    };
  }

  const blockingOthers = allTasks.filter(
    (other) => isOpenTask(other) && (other.dependsOnTaskIds ?? []).includes(task.id)
  ).length;
  const overdueDays = signedDaysFromDueDate(task.dueDate, todayIso);

  if (task.isEmergency) {
    return {
      suggestedPriority: 'High',
      reason: 'Emergency mode tasks should be tracked at High priority.',
      shouldChange: task.priority !== 'High',
    };
  }

  if (overdueDays !== null && overdueDays > 0) {
    return {
      suggestedPriority: 'High',
      reason: `Task is overdue by ${overdueDays} day(s) and needs immediate focus.`,
      shouldChange: task.priority !== 'High',
    };
  }

  if (blockingOthers > 0) {
    return {
      suggestedPriority: 'High',
      reason: `Task blocks ${blockingOthers} downstream open task(s).`,
      shouldChange: task.priority !== 'High',
    };
  }

  if (overdueDays !== null && overdueDays >= -2) {
    return {
      suggestedPriority: task.priority === 'Low' ? 'Medium' : task.priority,
      reason: 'Deadline is within 2 days.',
      shouldChange: task.priority === 'Low',
    };
  }

  return {
    suggestedPriority: task.priority,
    reason: 'Current priority aligns with schedule and dependencies.',
    shouldChange: false,
  };
}

/* 3. Bottleneck Detection */
export interface BottleneckEntry {
  kind: 'department' | 'reviewer' | 'employee';
  id: string;
  name: string;
  overdueCount: number;
  blockedCount: number;
  pendingReviewCount: number;
  emergencyCount: number;
  score: number;
  sampleTaskIds?: string[];
}

export function detectBottlenecks(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  todayIso: string
): BottleneckEntry[] {
  const deptStats = new Map<string, BottleneckEntry>();
  const reviewerStats = new Map<string, BottleneckEntry>();
  const employeeStats = new Map<string, BottleneckEntry>();

  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? id;
  const deptName = (id: string) =>
    dataset.departments.find((d) => d.id === id)?.name ?? id;

  for (const task of tasks) {
    if (!isOpenTask(task)) continue;
    const overdueDays = signedDaysFromDueDate(task.dueDate, todayIso);
    const isOverdue = overdueDays !== null && overdueDays > 0;
    const isBlocked = getDependencyState(task, dataset.tasks).isBlocked;
    const isPendingReview = task.status === 'Under Review';
    const isEmergency = Boolean(task.isEmergency);

    if (!isOverdue && !isBlocked && !isPendingReview && !isEmergency) continue;

    const addTo = (
      map: Map<string, BottleneckEntry>,
      kind: BottleneckEntry['kind'],
      id: string,
      name: string
    ) => {
      const existing = map.get(id) ?? {
        kind,
        id,
        name,
        overdueCount: 0,
        blockedCount: 0,
        pendingReviewCount: 0,
        emergencyCount: 0,
        score: 0,
        sampleTaskIds: [],
      };
      if (isOverdue) existing.overdueCount += 1;
      if (isBlocked) existing.blockedCount += 1;
      if (isPendingReview) existing.pendingReviewCount += 1;
      if (isEmergency) existing.emergencyCount += 1;
      if (existing.sampleTaskIds && existing.sampleTaskIds.length < 3 && !existing.sampleTaskIds.includes(task.id)) {
        existing.sampleTaskIds.push(task.id);
      }
      existing.score =
        existing.overdueCount * 3 +
        existing.blockedCount * 2 +
        existing.pendingReviewCount * 2 +
        existing.emergencyCount * 4;
      map.set(id, existing);
    };

    addTo(deptStats, 'department', task.departmentId, deptName(task.departmentId));
    addTo(employeeStats, 'employee', task.assigneeId, empName(task.assigneeId));
    if (isPendingReview && task.reviewerId) {
      addTo(reviewerStats, 'reviewer', task.reviewerId, empName(task.reviewerId));
    }
  }

  return [
    ...Array.from(deptStats.values()),
    ...Array.from(reviewerStats.values()),
    ...Array.from(employeeStats.values()),
  ]
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

export function buildBottleneckReasonSummary(
  entry: BottleneckEntry,
  language: 'en' | 'hi' = 'en'
): string {
  const parts: string[] = [];
  if (entry.emergencyCount > 0) {
    parts.push(
      language === 'hi'
        ? `${entry.emergencyCount} इमरजेंसी (×4)`
        : `${entry.emergencyCount} emergency (×4)`
    );
  }
  if (entry.overdueCount > 0) {
    parts.push(
      language === 'hi'
        ? `${entry.overdueCount} लेट (×3)`
        : `${entry.overdueCount} overdue (×3)`
    );
  }
  if (entry.blockedCount > 0) {
    parts.push(
      language === 'hi'
        ? `${entry.blockedCount} रुके हुए (×2)`
        : `${entry.blockedCount} blocked (×2)`
    );
  }
  if (entry.pendingReviewCount > 0) {
    parts.push(
      language === 'hi'
        ? `${entry.pendingReviewCount} रिव्यू बाकी (×2)`
        : `${entry.pendingReviewCount} pending review (×2)`
    );
  }
  return parts.join(' + ');
}

/* 4. Workflow Rules Live Evaluation */
export interface MatchedWorkflowRuleItem {
  rule: WorkflowRuleRecord;
  tasks: TaskRecord[];
}

export function evaluateWorkflowRules(
  rules: WorkflowRuleRecord[],
  tasks: TaskRecord[],
  allTasks: TaskRecord[],
  todayIso: string
): MatchedWorkflowRuleItem[] {
  return rules
    .filter((rule) => rule.enabled)
    .map((rule) => {
      const matched = tasks.filter((task) => {
        if (!isOpenTask(task)) return false;
        if (rule.condition === 'emergency_active') {
          return Boolean(task.isEmergency);
        }
        if (rule.condition === 'overdue_gt_days') {
          const overdue = signedDaysFromDueDate(task.dueDate, todayIso);
          return overdue !== null && overdue > rule.thresholdDays;
        }
        if (rule.condition === 'high_risk_unaccepted') {
          const risk = computeTaskRisk(task, allTasks, todayIso);
          return (risk.level === 'High' || risk.level === 'Critical') && !task.acceptance;
        }
        if (rule.condition === 'blocked_gt_days') {
          return getDependencyState(task, allTasks).isBlocked;
        }
        return false;
      });
      return { rule, tasks: matched };
    });
}

/* 5. Task Acceptance, Delay Reasons, Work Evidence, Mgmt Notes & Emergency Mode */
export function recordTaskAcceptance(
  task: TaskRecord,
  actorId: string,
  actorName: string,
  timestamp: string,
  note?: string
): TaskRecord {
  const acceptance: TaskAcceptanceRecord = {
    acceptedById: actorId,
    acceptedByName: actorName,
    acceptedAt: timestamp,
    note: note?.trim() || undefined,
  };
  return {
    ...task,
    acceptance,
    updatedAt: timestamp,
  };
}

export function appendDelayReason(
  task: TaskRecord,
  category: DelayReasonCategory,
  detail: string,
  actorId: string,
  actorName: string,
  timestamp: string
): TaskRecord {
  const entry: TaskDelayReasonRecord = {
    id: `delay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    category,
    detail: detail.trim(),
    recordedById: actorId,
    recordedByName: actorName,
    recordedAt: timestamp,
  };
  return {
    ...task,
    delayReasons: [entry, ...(task.delayReasons ?? [])],
    updatedAt: timestamp,
  };
}

export function appendWorkEvidence(
  task: TaskRecord,
  label: string,
  reference: string,
  actorId: string,
  actorName: string,
  timestamp: string
): TaskRecord {
  const entry: TaskWorkEvidenceRecord = {
    id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    label: label.trim(),
    reference: reference.trim(),
    submittedById: actorId,
    submittedByName: actorName,
    submittedAt: timestamp,
  };
  return {
    ...task,
    workEvidence: [entry, ...(task.workEvidence ?? [])],
    updatedAt: timestamp,
  };
}

export function removeWorkEvidence(
  task: TaskRecord,
  evidenceId: string,
  timestamp: string
): TaskRecord {
  return {
    ...task,
    workEvidence: (task.workEvidence ?? []).filter((item) => item.id !== evidenceId),
    updatedAt: timestamp,
  };
}

export function appendManagementNote(
  task: TaskRecord,
  body: string,
  actorId: string,
  actorName: string,
  timestamp: string
): TaskRecord {
  const entry: TaskManagementNoteRecord = {
    id: `mnote-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    body: body.trim(),
    authorId: actorId,
    authorName: actorName,
    createdAt: timestamp,
  };
  return {
    ...task,
    managementNotes: [entry, ...(task.managementNotes ?? [])],
    updatedAt: timestamp,
  };
}

export function toggleEmergencyTaskMode(
  task: TaskRecord,
  isEmergency: boolean,
  reason: string,
  actorName: string,
  timestamp: string
): TaskRecord {
  return {
    ...task,
    isEmergency,
    emergencyReason: isEmergency ? reason.trim() : undefined,
    emergencyFlaggedByName: isEmergency ? actorName : undefined,
    emergencyFlaggedAt: isEmergency ? timestamp : undefined,
    updatedAt: timestamp,
  };
}

/* 6. Ownership History Synthesis */
export function buildOwnershipHistory(
  task: TaskRecord,
  employees: EmployeeRecord[]
): TaskOwnershipEvent[] {
  const findName = (id: string) =>
    employees.find((e) => e.id === id)?.name ?? id;
  const events: TaskOwnershipEvent[] = [
    {
      id: `own-create-${task.id}`,
      type: 'created',
      ownerId: task.creatorId,
      ownerName: findName(task.creatorId),
      actorName: findName(task.creatorId),
      timestamp: task.startDate,
      note: 'Task created',
    },
  ];

  const initialOwner =
    task.handoverHistory && task.handoverHistory.length > 0
      ? task.handoverHistory[0].fromEmployeeId
      : task.assigneeId;

  events.push({
    id: `own-init-${task.id}`,
    type: 'assigned',
    ownerId: initialOwner,
    ownerName: findName(initialOwner),
    actorName: findName(task.creatorId),
    timestamp: task.startDate,
    note: 'Primary assignee',
  });

  for (const h of task.handoverHistory ?? []) {
    events.push({
      id: `own-ho-${h.id}`,
      type: 'handover',
      ownerId: h.toEmployeeId,
      ownerName: h.toEmployeeName,
      actorName: h.handedOverByName,
      timestamp: h.handedOverAt,
      note: `${h.fromEmployeeName} → ${h.toEmployeeName} (${h.reason})`,
    });
  }

  for (const edit of task.editHistory ?? []) {
    const assigneeChange = edit.changes.find((c) => c.field === 'assigneeId');
    if (assigneeChange) {
      events.push({
        id: `own-edit-${edit.id}`,
        type: 'reassigned',
        ownerId: assigneeChange.newValue,
        ownerName: assigneeChange.newValue,
        actorName: edit.editorName,
        timestamp: edit.changedAt,
        note: `${assigneeChange.oldValue} → ${assigneeChange.newValue}`,
      });
    }
  }

  return events;
}

/* 7. Employee Activity Timeline */
export interface EmployeeTimelineItem {
  id: string;
  taskId: string;
  taskTitle: string;
  kind: 'activity' | 'acceptance' | 'delay' | 'evidence' | 'note' | 'closure';
  summary: string;
  timestamp: string;
}

export function buildEmployeeTimeline(
  employeeId: string,
  dataset: DemoDataset
): EmployeeTimelineItem[] {
  const items: EmployeeTimelineItem[] = [];
  const taskMap = new Map(dataset.tasks.map((t) => [t.id, t]));

  for (const act of dataset.activities) {
    if (act.actorId !== employeeId) continue;
    const task = act.taskId ? taskMap.get(act.taskId) : undefined;
    items.push({
      id: `tl-act-${act.id}`,
      taskId: act.taskId ?? '',
      taskTitle: task?.title ?? '',
      kind: 'activity',
      summary: `${act.action}: ${act.detail}`,
      timestamp: act.timestamp,
    });
  }

  for (const task of dataset.tasks) {
    if (task.acceptance && task.acceptance.acceptedById === employeeId) {
      items.push({
        id: `tl-acc-${task.id}`,
        taskId: task.id,
        taskTitle: task.title,
        kind: 'acceptance',
        summary: `Accepted task${task.acceptance.note ? ` — ${task.acceptance.note}` : ''}`,
        timestamp: task.acceptance.acceptedAt,
      });
    }
    for (const d of task.delayReasons ?? []) {
      if (d.recordedById === employeeId) {
        items.push({
          id: `tl-del-${d.id}`,
          taskId: task.id,
          taskTitle: task.title,
          kind: 'delay',
          summary: `Delay (${d.category}): ${d.detail}`,
          timestamp: d.recordedAt,
        });
      }
    }
    for (const e of task.workEvidence ?? []) {
      if (e.submittedById === employeeId) {
        items.push({
          id: `tl-ev-${e.id}`,
          taskId: task.id,
          taskTitle: task.title,
          kind: 'evidence',
          summary: `Evidence added: ${e.label}`,
          timestamp: e.submittedAt,
        });
      }
    }
    for (const n of task.managementNotes ?? []) {
      if (n.authorId === employeeId) {
        items.push({
          id: `tl-mn-${n.id}`,
          taskId: task.id,
          taskTitle: task.title,
          kind: 'note',
          summary: `Review note: ${n.body}`,
          timestamp: n.createdAt,
        });
      }
    }
    for (const c of task.closureHistory ?? []) {
      if (c.closedById === employeeId) {
        items.push({
          id: `tl-cl-${c.id}`,
          taskId: task.id,
          taskTitle: task.title,
          kind: 'closure',
          summary: `Closed as ${c.closureStatus}${c.closureReason ? ` — ${c.closureReason}` : ''}`,
          timestamp: `${c.closedDate} ${c.closedTime}`,
        });
      }
    }
    for (const h of task.handoverHistory ?? []) {
      if (h.handedOverById === employeeId || h.fromEmployeeId === employeeId || h.toEmployeeId === employeeId) {
        items.push({
          id: `tl-ho-${h.id}`,
          taskId: task.id,
          taskTitle: task.title,
          kind: 'activity',
          summary: `Handover: ${h.fromEmployeeName} → ${h.toEmployeeName} (${h.reason})`,
          timestamp: h.handedOverAt,
        });
      }
    }
  }

  return items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 60);
}

export interface EmployeeTimelineFilters {
  fromDate?: string;
  toDate?: string;
  kind?: EmployeeTimelineItem['kind'] | 'all';
}

export function filterEmployeeTimeline(
  items: EmployeeTimelineItem[],
  filters: EmployeeTimelineFilters
): EmployeeTimelineItem[] {
  const from = (filters.fromDate ?? '').trim();
  const to = (filters.toDate ?? '').trim();
  const kind = filters.kind ?? 'all';

  return items.filter((item) => {
    if (kind !== 'all' && item.kind !== kind) return false;
    const itemDate = item.timestamp.slice(0, 10);
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(itemDate) && itemDate < from) return false;
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(itemDate) && itemDate > to) return false;
    return true;
  });
}

/* 8. Daily Work Planner Grouping */
export interface DailyPlannerFilters {
  departmentId?: string;
  priority?: TaskPriority | 'all';
  query?: string;
}

export function filterDailyPlannerTasks(
  tasks: TaskRecord[],
  filters: DailyPlannerFilters
): TaskRecord[] {
  const dept = filters.departmentId ?? 'all';
  const priority = filters.priority ?? 'all';
  const q = (filters.query ?? '').trim().toLowerCase();

  return tasks.filter((task) => {
    if (dept !== 'all' && task.departmentId !== dept) return false;
    if (priority !== 'all' && task.priority !== priority) return false;
    if (q) {
      const hay = `${task.id} ${task.title} ${task.instructions}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface DailyPlannerGroups {
  overdue: TaskRecord[];
  dueToday: TaskRecord[];
  nextThreeDays: TaskRecord[];
  blocked: TaskRecord[];
  emergency: TaskRecord[];
}

export function buildDailyPlannerGroups(
  tasks: TaskRecord[],
  allTasks: TaskRecord[],
  todayIso: string
): DailyPlannerGroups {
  const overdue: TaskRecord[] = [];
  const dueToday: TaskRecord[] = [];
  const nextThreeDays: TaskRecord[] = [];
  const blocked: TaskRecord[] = [];
  const emergency: TaskRecord[] = [];

  for (const task of tasks) {
    if (!isOpenTask(task)) continue;
    if (task.isEmergency) emergency.push(task);
    if (getDependencyState(task, allTasks).isBlocked) blocked.push(task);
    const diff = signedDaysFromDueDate(task.dueDate, todayIso);
    if (diff === null) continue;
    if (diff > 0) overdue.push(task);
    else if (diff === 0) dueToday.push(task);
    else if (diff >= -3) nextThreeDays.push(task);
  }

  return { overdue, dueToday, nextThreeDays, blocked, emergency };
}

/* 9. SLA Breach Summary */
export interface SlaBreachSummary {
  totalOpen: number;
  overdueBreaches: number;
  highPriorityBreaches: number;
  reviewPendingOverSla: number;
  unacceptedHighPriority: number;
}

export function computeSlaBreaches(
  tasks: TaskRecord[],
  slaConfig: SlaConfigRecord,
  todayIso: string
): SlaBreachSummary {
  let totalOpen = 0;
  let overdueBreaches = 0;
  let highPriorityBreaches = 0;
  let reviewPendingOverSla = 0;
  let unacceptedHighPriority = 0;

  for (const task of tasks) {
    if (!isOpenTask(task)) continue;
    totalOpen += 1;
    const overdueDays = signedDaysFromDueDate(task.dueDate, todayIso) ?? 0;
    if (overdueDays > 0) {
      overdueBreaches += 1;
      if (task.priority === 'High' || overdueDays * 24 > slaConfig.highResolutionHours) {
        highPriorityBreaches += 1;
      }
    }
    if (task.status === 'Under Review' && task.submittedAt) {
      const waitDays = daysBetweenIso(task.submittedAt.slice(0, 10), todayIso) ?? 0;
      if (waitDays * 24 >= slaConfig.reviewerTurnaroundHours) {
        reviewPendingOverSla += 1;
      }
    }
    if (task.priority === 'High' && !task.acceptance) {
      unacceptedHighPriority += 1;
    }
  }

  return {
    totalOpen,
    overdueBreaches,
    highPriorityBreaches,
    reviewPendingOverSla,
    unacceptedHighPriority,
  };
}

/* 10. Announcements, Policies & Objectives Helpers */
export function deriveObjectiveStatus(progressPercent: number): DepartmentObjectiveRecord['status'] {
  if (progressPercent >= 70) return 'On Track';
  if (progressPercent >= 45) return 'At Risk';
  return 'Behind';
}

export function updateObjectiveRecord(
  objectives: DepartmentObjectiveRecord[],
  objectiveId: string,
  patch: {
    title: string;
    targetMetric: string;
    departmentId: string;
    targetDate: string;
  },
  todayIso: string
): DepartmentObjectiveRecord[] {
  return objectives.map((obj) =>
    obj.id === objectiveId
      ? {
          ...obj,
          title: patch.title.trim(),
          targetMetric: patch.targetMetric.trim(),
          departmentId: patch.departmentId,
          targetDate: patch.targetDate || obj.targetDate,
          updatedAt: todayIso,
        }
      : obj
  );
}

export function getVisibleAnnouncementsForUser(
  announcements: CompanyAnnouncementRecord[],
  canManageOps: boolean,
  userDepartmentId?: string
): CompanyAnnouncementRecord[] {
  if (canManageOps) return announcements;
  return announcements.filter(
    (ann) => ann.departmentId === 'all' || (Boolean(userDepartmentId) && ann.departmentId === userDepartmentId)
  );
}

export function updateAnnouncementRecord(
  announcements: CompanyAnnouncementRecord[],
  announcementId: string,
  patch: {
    title: string;
    body: string;
    severity: CompanyAnnouncementRecord['severity'];
    departmentId: string;
  }
): CompanyAnnouncementRecord[] {
  return announcements.map((ann) =>
    ann.id === announcementId
      ? {
          ...ann,
          title: patch.title.trim(),
          body: patch.body.trim(),
          severity: patch.severity,
          departmentId: patch.departmentId,
        }
      : ann
  );
}

export function isSlaDraftDirty(draft: SlaConfigRecord, saved: SlaConfigRecord): boolean {
  return (
    draft.highResolutionHours !== saved.highResolutionHours ||
    draft.mediumResolutionHours !== saved.mediumResolutionHours ||
    draft.lowResolutionHours !== saved.lowResolutionHours ||
    draft.reviewerTurnaroundHours !== saved.reviewerTurnaroundHours
  );
}

export function validateSlaConfigDraft(draft: SlaConfigRecord): string | null {
  const fields: Array<[string, number]> = [
    ['High Resolution', draft.highResolutionHours],
    ['Medium Resolution', draft.mediumResolutionHours],
    ['Low Resolution', draft.lowResolutionHours],
    ['Reviewer Turnaround', draft.reviewerTurnaroundHours],
  ];
  for (const [label, value] of fields) {
    if (!Number.isFinite(value) || value < 1 || value > 720) {
      return `${label} must be between 1 and 720 hours.`;
    }
  }
  return null;
}

export function toggleAnnouncementAck(
  announcements: CompanyAnnouncementRecord[],
  announcementId: string,
  userId: string
): CompanyAnnouncementRecord[] {
  return announcements.map((a) => {
    if (a.id !== announcementId) return a;
    if (a.acknowledgedByIds.includes(userId)) return a;
    return { ...a, acknowledgedByIds: [...a.acknowledgedByIds, userId] };
  });
}

export function acknowledgePolicyRecord(
  policies: PolicyAcknowledgementRecord[],
  policyId: string,
  userId: string,
  userName: string,
  timestamp: string
): PolicyAcknowledgementRecord[] {
  return policies.map((p) => {
    if (p.id !== policyId) return p;
    if (p.acknowledgedBy.some((ack) => ack.userId === userId)) return p;
    return {
      ...p,
      acknowledgedBy: [...p.acknowledgedBy, { userId, userName, acknowledgedAt: timestamp }],
    };
  });
}

/* 11. Deterministic Local Mock AI Assistance Helpers (NO external API calls) */

export function suggestImprovedTaskTitle(
  title: string,
  category: TaskCategory,
  language: 'en' | 'hi' = 'en'
): string {
  const clean = title.trim().replace(/\s+/g, ' ');
  if (!clean) {
    return language === 'hi'
      ? `${category} काम की जाँच व रिपोर्ट`
      : `${category} Review & Completion Update`;
  }
  const normalized = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (normalized.length < 18) {
    return language === 'hi'
      ? `${normalized} — जाँच व सबूत सहित अपडेट`
      : `${normalized} — Verification & Evidence Update`;
  }
  return normalized;
}

export function generateMockClearerInstructions(
  title: string,
  rawInstructions: string,
  language: 'en' | 'hi' = 'en'
): string {
  const cleanTitle = title.trim() || (language === 'hi' ? 'काम' : 'Operational Task');
  const raw = rawInstructions.trim();
  if (language === 'hi') {
    return [
      `काम का नाम: ${cleanTitle}`,
      raw ? `मुख्य निर्देश: ${raw}` : 'मुख्य निर्देश: ज़रूरी जाँच और रिकॉर्ड मिलान पूरा करें।',
      '1. काम शुरू करने से पहले जरूरी दस्तावेज़ या डेटा देख लें।',
      '2. कोई भी रुकावट या देरी हो तो तुरंत कारण दर्ज करें।',
      '3. रिव्यू के लिए भेजने से पहले साइन की हुई कॉपी या सबूत जोड़ें।',
    ].join('\n');
  }
  return [
    `Task: ${cleanTitle}`,
    raw ? `Core Requirement: ${raw}` : 'Core Requirement: Complete the required checks and record reconciliation.',
    '1. Confirm required documents or source entries before starting.',
    '2. Log any blocker or delay reason early so managers can help.',
    '3. Attach verifiable work evidence before submitting for review.',
  ].join('\n');
}

export function generateMockTaskDescription(
  title: string,
  category: TaskCategory,
  departmentName: string,
  language: 'en' | 'hi' = 'en'
): string {
  const cleanTitle = title.trim() || (language === 'hi' ? 'काम' : 'Operational Task');
  if (language === 'hi') {
    return [
      `लक्ष्य: ${departmentName || 'विभाग'} के लिए "${cleanTitle}" (${category}) समय पर पूरा करें।`,
      'दायरा: पिछले रिकॉर्ड देखें, ज़रूरी कदम पूरे करें, और रुकावट तुरंत बताएँ।',
      'ज़रूरी सबूत: रिव्यू भेजने से पहले साइन की हुई चेकलिस्ट, फ़ाइल या लिंक जोड़ें।',
      'समाप्ति जाँच: सभी चेकलिस्ट बिंदु पूरे करें और प्रगति 100% अपडेट करें।',
    ].join('\n');
  }
  return [
    `Objective: Complete "${cleanTitle}" for ${departmentName || 'the assigned department'} under the ${category} category.`,
    `Scope: Review prior cycle references, execute required verification steps, and flag blockers early.`,
    `Evidence Required: Attach signed checklist, ledger export, or reference link under Work Evidence before requesting review.`,
    `Completion Check: Confirm all subtasks are checked off and update progress to 100% prior to submission.`,
  ].join('\n');
}

export function generateMockChecklistSuggestions(
  title: string,
  category: TaskCategory,
  language: 'en' | 'hi' = 'en'
): string[] {
  const lower = title.toLowerCase();
  const isTax =
    lower.includes('gst') ||
    lower.includes('tds') ||
    lower.includes('tax') ||
    lower.includes('audit') ||
    lower.includes('जीएसटी') ||
    lower.includes('टीडीएस') ||
    lower.includes('टैक्स') ||
    lower.includes('ऑडिट');
  if (isTax) {
    return language === 'hi'
      ? [
          'लेज़र डेटा निकालें और कुल राशि मिलाएँ',
          'बिल और वाउचर की आपस में जाँच करें',
          'मैनेजर जाँच के लिए ड्राफ्ट रिपोर्ट तैयार करें',
          'सबूत के तौर पर साइन की हुई कॉपी अपलोड करें',
        ]
      : [
          'Export source ledger and reconcile totals',
          'Cross-verify invoices against supporting vouchers',
          'Prepare draft filing summary for manager check',
          'Upload signed acknowledgement copy as evidence',
        ];
  }
  const isQuality =
    lower.includes('quality') ||
    lower.includes('batch') ||
    lower.includes('inspect') ||
    lower.includes('hygiene') ||
    lower.includes('गुणवत्ता') ||
    lower.includes('क्वालिटी') ||
    lower.includes('बैच') ||
    lower.includes('जांच') ||
    lower.includes('जाँच') ||
    lower.includes('सफाई');
  if (isQuality) {
    return language === 'hi'
      ? [
          'सैंपल या बैच के सभी पैरामीटर की जाँच करें',
          'कोई कमी या दिक्कत दिखे तो लिखें',
          'लाइन सुपरवाइज़र के साथ सुधार की जाँच करें',
          'जाँच रिपोर्ट जोड़कर रिव्यू के लिए भेजें',
        ]
      : [
          'Inspect physical sample / batch parameters',
          'Record deviation or defect observations',
          'Verify corrective action with line supervisor',
          'Attach inspection report and submit for review',
        ];
  }
  const isDispatch =
    lower.includes('dispatch') ||
    lower.includes('warehouse') ||
    lower.includes('stock') ||
    lower.includes('store') ||
    lower.includes('डिस्पैच') ||
    lower.includes('गोदाम') ||
    lower.includes('स्टॉक') ||
    lower.includes('स्टोर');
  if (isDispatch) {
    return language === 'hi'
      ? [
          'असली स्टॉक की गिनती सिस्टम रिकॉर्ड से मिलाएँ',
          'पैकिंग और लेबलिंग ठीक से जाँचें',
          'गेट पास / LR कागज़ ऑर्डर से मिलाएँ',
          'डिस्पैच कन्फ़र्मेशन लॉग अपडेट करें',
        ]
      : [
          'Verify physical stock count against system entry',
          'Confirm packaging integrity and labelling',
          'Match gate pass / LR documents with order',
          'Update dispatch confirmation log',
        ];
  }
  if (language === 'hi') {
    const freqLabel = category === 'Daily' ? 'आज' : `इस ${category} चक्र`;
    return [
      `${freqLabel} के लिए काम का दायरा और ज़रूरी चीज़ें पक्की करें`,
      'मुख्य काम पूरे करें और प्रगति अपडेट करें',
      'सबूत फ़ाइल या ज़रूरी नोट जोड़ें',
      'रिव्यू भेजने से पहले एक बार खुद जाँच करें',
    ];
  }
  const freqLabel = category === 'Daily' ? 'today' : `for this ${category.toLowerCase()} cycle`;
  return [
    `Confirm scope and prerequisites ${freqLabel}`,
    'Execute primary action items and update progress',
    'Attach verifiable work evidence or notes',
    'Perform self-check before submitting for review',
  ];
}

export function answerMockAskTaskpad(
  query: string,
  dataset: DemoDataset,
  tasks: TaskRecord[],
  todayIso: string,
  language: 'en' | 'hi' = 'en'
): string {
  const q = query.trim().toLowerCase();
  const openTasks = tasks.filter(isOpenTask);
  const overdue = openTasks.filter((t) => (signedDaysFromDueDate(t.dueDate, todayIso) ?? 0) > 0);
  const blocked = openTasks.filter((t) => getDependencyState(t, dataset.tasks).isBlocked);
  const emergency = openTasks.filter((t) => Boolean(t.isEmergency));
  const pendingReview = openTasks.filter((t) => t.status === 'Under Review');
  const highPriority = openTasks.filter((t) => t.priority === 'High');

  if (!q) {
    return language === 'hi'
      ? 'लेट काम, रुके हुए काम, इमरजेंसी, रिव्यू बाकी काम, या विभाग के दबाव के बारे में पूछें।'
      : 'Ask about overdue tasks, blocked items, emergencies, pending approvals, or department workload.';
  }
  const isEmergency =
    q.includes('emergency') ||
    q.includes('urgent') ||
    q.includes('इमरजेंसी') ||
    q.includes('तुरंत') ||
    q.includes('आपात');
  if (isEmergency) {
    if (language === 'hi') {
      return emergency.length === 0
        ? 'अभी कोई खुला काम इमरजेंसी मोड में नहीं है।'
        : `${emergency.length} इमरजेंसी काम: ${emergency.map((t) => `${t.id} (${t.title})`).join('; ')}।`;
    }
    return emergency.length === 0
      ? 'No open tasks are currently flagged in Emergency Mode.'
      : `${emergency.length} Emergency task(s): ${emergency.map((t) => `${t.id} (${t.title})`).join('; ')}.`;
  }
  const isOverdue =
    q.includes('overdue') ||
    q.includes('late') ||
    q.includes('delay') ||
    q.includes('लेट') ||
    q.includes('देरी') ||
    q.includes('समय निकल');
  if (isOverdue) {
    if (language === 'hi') {
      return overdue.length === 0
        ? 'बढ़िया — आपके अभी के दृश्य में कोई लेट खुला काम नहीं है।'
        : `${overdue.length} लेट काम: ${overdue.slice(0, 5).map((t) => `${t.id} (अंतिम तारीख़ ${t.dueDate})`).join(', ')}${overdue.length > 5 ? '…' : ''}।`;
    }
    return overdue.length === 0
      ? 'Great — there are zero overdue open tasks in your current view.'
      : `${overdue.length} overdue task(s): ${overdue.slice(0, 5).map((t) => `${t.id} (due ${t.dueDate})`).join(', ')}${overdue.length > 5 ? '…' : ''}.`;
  }
  const isBlocked =
    q.includes('block') ||
    q.includes('depend') ||
    q.includes('रुका') ||
    q.includes('रुके') ||
    q.includes('अटक') ||
    q.includes('निर्भर');
  if (isBlocked) {
    if (language === 'hi') {
      return blocked.length === 0
        ? 'अभी कोई काम किसी पहले के काम पर रुका नहीं है।'
        : `${blocked.length} रुके हुए काम: ${blocked.map((t) => `${t.id} (${t.title})`).join('; ')}।`;
    }
    return blocked.length === 0
      ? 'No tasks are currently blocked by open prerequisites.'
      : `${blocked.length} blocked task(s): ${blocked.map((t) => `${t.id} (${t.title})`).join('; ')}.`;
  }
  const isReview =
    q.includes('approv') ||
    q.includes('review') ||
    q.includes('pending') ||
    q.includes('मंजूरी') ||
    q.includes('रिव्यू') ||
    q.includes('बाकी');
  if (isReview) {
    if (language === 'hi') {
      return pendingReview.length === 0
        ? 'अभी कोई काम रिव्यू या मंजूरी के लिए नहीं रुका है।'
        : `${pendingReview.length} काम रिव्यू के लिए बाकी हैं: ${pendingReview.map((t) => `${t.id} (${t.title})`).join('; ')}।`;
    }
    return pendingReview.length === 0
      ? 'Zero tasks are currently waiting in Under Review.'
      : `${pendingReview.length} task(s) awaiting review: ${pendingReview.map((t) => `${t.id} (${t.title})`).join('; ')}.`;
  }
  const isHigh =
    q.includes('high') ||
    q.includes('priority') ||
    q.includes('जरूरी') ||
    q.includes('ज़रूरी') ||
    q.includes('उच्च') ||
    q.includes('हाई') ||
    q.includes('प्राथमिकता');
  if (isHigh) {
    return language === 'hi'
      ? `${openTasks.length} खुले कामों में से ${highPriority.length} काम ज़्यादा ज़रूरी (High) हैं।`
      : `${highPriority.length} open High-priority task(s) out of ${openTasks.length} total open tasks.`;
  }
  const isDept =
    q.includes('department') ||
    q.includes('bottleneck') ||
    q.includes('विभाग') ||
    q.includes('बॉटलनेक') ||
    q.includes('दबाव');
  if (isDept) {
    const top = detectBottlenecks(dataset, tasks, todayIso).filter((b) => b.kind === 'department')[0];
    if (language === 'hi') {
      return top
        ? `सबसे ज़्यादा दबाव वाला विभाग: ${top.name} (${top.overdueCount} लेट, ${top.blockedCount} रुके हुए, ${top.pendingReviewCount} रिव्यू बाकी)।`
        : 'अभी के सैंपल कामों में किसी विभाग पर गंभीर दबाव नहीं दिखा।';
    }
    return top
      ? `Top department bottleneck: ${top.name} (${top.overdueCount} overdue, ${top.blockedCount} blocked, ${top.pendingReviewCount} pending review).`
      : 'No severe department bottlenecks detected from the current sample tasks.';
  }
  if (language === 'hi') {
    return `यह सवाल सीधे सपोर्टेड नहीं है, लेकिन अभी का लोकल सारांश यह है: ${openTasks.length} खुले काम, ${overdue.length} लेट, ${blocked.length} रुके हुए, ${pendingReview.length} रिव्यू बाकी, ${emergency.length} इमरजेंसी। "लेट", "रुका हुआ", "इमरजेंसी", "मंजूरी", या "विभाग" पूछकर देखें।`;
  }
  return `Unsupported query fallback — local preview summary: ${openTasks.length} open task(s), ${overdue.length} overdue, ${blocked.length} blocked, ${pendingReview.length} awaiting review, ${emergency.length} emergency. Try asking about "overdue", "blocked", "emergency", "approvals", or "bottlenecks".`;
}

export interface MeetingTaskDraftPreview {
  id: string;
  title: string;
  priority: TaskPriority;
  suggestedCategory: TaskCategory;
  possibleDeadline?: string;
  isUncertain?: boolean;
}

export function extractMeetingTasksMock(
  notes: string,
  language: 'en' | 'hi' = 'en'
): MeetingTaskDraftPreview[] {
  const lines = notes
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 4);

  return lines.slice(0, 8).map((line, idx) => {
    const lower = line.toLowerCase();
    let priority: TaskPriority = 'Medium';
    let matchedPriority = false;
    if (
      /\b(urgent|asap|today|high)\b/.test(lower) ||
      lower.includes('तुरंत') ||
      lower.includes('बहुत जरूरी') ||
      lower.includes('बहुत ज़रूरी') ||
      lower.includes('उच्च प्राथमिकता') ||
      lower.includes('जरूरी') ||
      lower.includes('ज़रूरी') ||
      lower.includes('जल्दी') ||
      lower.includes('आज')
    ) {
      priority = 'High';
      matchedPriority = true;
    } else if (
      /\b(later|low)\b/.test(lower) ||
      lower.includes('बाद में') ||
      lower.includes('कम')
    ) {
      priority = 'Low';
      matchedPriority = true;
    }

    let suggestedCategory: TaskCategory = 'Other';
    if (lower.includes('daily') || lower.includes('today') || lower.includes('दैनिक') || lower.includes('रोज') || lower.includes('आज')) {
      suggestedCategory = 'Daily';
    } else if (lower.includes('weekly') || lower.includes('week') || lower.includes('साप्ताहिक') || lower.includes('हफ्ते')) {
      suggestedCategory = 'Weekly';
    } else if (lower.includes('monthly') || lower.includes('month') || lower.includes('मासिक') || lower.includes('महीने') || lower.includes('महीना')) {
      suggestedCategory = 'Monthly';
    }

    let possibleDeadline: string | undefined;
    if (lower.includes('today') || lower.includes('आज')) {
      possibleDeadline = language === 'hi' ? 'आज' : 'Today';
    } else if (lower.includes('tomorrow') || lower.includes('कल')) {
      possibleDeadline = language === 'hi' ? 'कल' : 'Tomorrow';
    } else {
      const isoMatch = line.match(/\b\d{4}-\d{2}-\d{2}\b/);
      if (isoMatch) possibleDeadline = isoMatch[0];
    }

    return {
      id: `mtg-${idx + 1}`,
      title: line.slice(0, 90),
      priority,
      suggestedCategory,
      possibleDeadline,
      isUncertain: !matchedPriority && !possibleDeadline,
    };
  });
}

export function buildMockPerformanceInsights(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  todayIso: string,
  language: 'en' | 'hi' = 'en'
): string[] {
  const open = tasks.filter(isOpenTask);
  const completed = tasks.filter((t) => t.status === 'Completed');
  const incomplete = tasks.filter((t) => t.status === 'Closed But Incomplete');
  const overdue = open.filter((t) => (signedDaysFromDueDate(t.dueDate, todayIso) ?? 0) > 0);
  const early = completed.filter(
    (t) => t.completedAt && (daysBetweenIso(t.completedAt.slice(0, 10), t.dueDate) ?? 0) > 0
  );
  const unverified = completed.filter((t) => !t.verifiedApproved);
  const bottlenecks = detectBottlenecks(dataset, tasks, todayIso);

  if (language === 'hi') {
    const insights = [
      `असली लोकल गिनती: ${completed.length} पूरे हुए (${early.length} समय से पहले, ${unverified.length} बिना जाँच), ${incomplete.length} अधूरे बंद (Closed But Incomplete), और ${open.length} खुले काम।`,
      `गणना तरीका: हर गिनती सीधे आपके अनुमत (${tasks.length}) डेमो कामों से निकाली गई है — कोई अनुमान या कर्मचारी रैंकिंग नहीं।`,
      overdue.length > 0
        ? `${overdue.length} खुले काम लेट हैं (आज ${todayIso} से पहले की तारीख़) — देरी कारण लिखने और तारीख़ बढ़ाने की जाँच करें।`
        : 'अभी कोई खुला काम लेट नहीं है।',
    ];
    if (bottlenecks[0]) {
      insights.push(
        `दबाव संकेत (फ़ॉर्मूला आधारित): ${bottlenecks[0].name} (स्कोर ${bottlenecks[0].score})।`
      );
    }
    return insights;
  }

  const insights = [
    `Recorded counts: ${completed.length} Completed (${early.length} early, ${unverified.length} Not Checked), ${incomplete.length} Closed But Incomplete, and ${open.length} open task(s).`,
    `Calculation method: Derived directly from your ${tasks.length} permitted local demo record(s) — no estimated rankings or productivity scores are invented.`,
    overdue.length > 0
      ? `${overdue.length} open task(s) are overdue (due before ${todayIso}) — prioritise Delay Reason capture and Deadline Extension review.`
      : 'No open tasks are currently overdue.',
  ];
  if (bottlenecks[0]) {
    insights.push(
      `Formula-based bottleneck flag: ${bottlenecks[0].name} (${bottlenecks[0].kind}) with score ${bottlenecks[0].score}.`
    );
  }
  return insights;
}

export function buildMockReportSummary(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  todayIso: string,
  language: 'en' | 'hi' = 'en'
): string {
  const open = tasks.filter(isOpenTask).length;
  const completed = tasks.filter((t) => t.status === 'Completed').length;
  const incomplete = tasks.filter((t) => t.status === 'Closed But Incomplete').length;
  const overdue = tasks.filter((t) => isOpenTask(t) && (signedDaysFromDueDate(t.dueDate, todayIso) ?? 0) > 0).length;
  const emergency = tasks.filter((t) => isOpenTask(t) && Boolean(t.isEmergency)).length;
  const activeDepts = dataset.departments.filter((d) => d.active).length;

  const validDates = tasks
    .map((t) => t.dueDate)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const periodLabel =
    validDates.length > 0
      ? `${validDates[0]} → ${validDates[validDates.length - 1]}`
      : todayIso;

  if (language === 'hi') {
    return [
      `रिपोर्ट का मुख्य सारांश (डेमो प्रीव्यू — ${todayIso})`,
      `रिपोर्टिंग अवधि (तय तारीख़ें): ${periodLabel}`,
      `सक्रिय विभाग: ${activeDepts} | आपके अनुमत काम: ${tasks.length}`,
      `खुले: ${open} | पूरे हुए: ${completed} | अधूरे बंद (Closed But Incomplete): ${incomplete} | लेट: ${overdue} | इमरजेंसी: ${emergency}`,
      `डेटा सीमा: यह केवल लोकल ब्राउज़र डेमो डेटा पर आधारित है — कोई लाइव सर्वर या AI मॉडल जुड़ा नहीं है।`,
      overdue > 0
        ? `सुझाव: ${overdue} लेट कामों की समीक्षा करें और ज़रूरत हो तो हैंडओवर या तारीख़ बदलाव देखें।`
        : 'सुझाव: इसी तरह समय पर रिव्यू जारी रखें और मंजूरी से पहले सबूत जोड़ें।',
    ].join('\n');
  }

  return [
    `EXECUTIVE BRIEF (Mock Preview — ${todayIso})`,
    `Reporting Period (Due Dates): ${periodLabel}`,
    `Active Departments: ${activeDepts} | Total Scoped Tasks: ${tasks.length}`,
    `Open: ${open} | Completed: ${completed} | Closed But Incomplete: ${incomplete} | Overdue: ${overdue} | Emergency: ${emergency}`,
    `Data Limitations: Calculated from local browser demo records only — no live server sync or external AI model is connected.`,
    overdue > 0
      ? `Recommended Action: Review the ${overdue} overdue task(s) and confirm ownership/handover coverage in Operations Hub.`
      : `Recommended Action: Maintain current review turnaround and ensure work evidence is attached before approval.`,
  ].join('\n');
}
