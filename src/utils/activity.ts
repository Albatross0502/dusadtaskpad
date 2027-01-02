import type {
  ActivityAffectedRecordType,
  ActivityLogRecord,
  ActivitySource,
  CustomDateSelection,
  DemoDataset,
  EmployeeRecord,
  UserRole,
} from '../types/domain';
import { isCustomDateSelectionActive, matchesCustomDateSelection } from './customDates';
import { buildPerformanceCsv } from './performance';

export type ActivityRouteId = 'activity-task' | 'activity-user' | 'activity-audit';

export type ActivityCategory =
  | 'Tasks'
  | 'Approvals'
  | 'Collaboration'
  | 'Organisation'
  | 'Planning'
  | 'System';

export type AuditSeverity = 'Info' | 'Standard' | 'Sensitive';

export type ActivityOutcome = 'Succeeded' | 'Failed';

export interface ActivityLogFilters {
  query: string;
  actorId: string;
  role: 'All' | UserRole;
  departmentId: string;
  category: 'All' | ActivityCategory;
  severity: 'All' | AuditSeverity;
  source?: 'All' | ActivitySource;
  action: string;
  dateFrom: string;
  dateTo: string;
  customDates?: CustomDateSelection;
}

export interface UserActivitySummaryRow {
  actorId: string;
  actorName: string;
  employeeCode: string;
  designation: string;
  role: UserRole | 'unknown';
  departmentId: string;
  departmentName: string;
  totalEvents: number;
  taskEvents: number;
  approvalEvents: number;
  collaborationEvents: number;
  orgAndSystemEvents: number;
  sensitiveEvents: number;
  lastAction: string;
  lastTimestamp: string;
}

export interface ActivityKpis {
  totalEvents: number;
  uniqueActors: number;
  approvalEvents: number;
  sensitiveEvents: number;
  departmentsCovered: number;
}

export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  'Tasks',
  'Approvals',
  'Collaboration',
  'Organisation',
  'Planning',
  'System',
];

export const AUDIT_SEVERITIES: AuditSeverity[] = ['Info', 'Standard', 'Sensitive'];

export const ACTIVITY_SOURCES: ActivitySource[] = [
  'website',
  'integration',
  'migration',
  'system',
];

const SENSITIVE_ASSIGNMENT_PATTERN =
  /\b(password|passwd|pwd|secret|token|api[_-]?key|service[_-]?account|private[_-]?key)\b\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi;

const SENSITIVE_KEY_NAME_PATTERN =
  /(password|passwd|pwd|secret|token|api[_-]?key|service[_-]?account|private[_-]?key)/i;

/**
 * Redacts credentials/secrets before writing or displaying audit records so
 * password reset and account changes never expose plaintext secrets.
 */
export function redactSensitiveAuditText(text: string): string {
  return text.replace(SENSITIVE_ASSIGNMENT_PATTERN, '$1=[REDACTED]');
}

export function sanitizeAuditValue(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(record)) {
      sanitized[key] = SENSITIVE_KEY_NAME_PATTERN.test(key) ? '[REDACTED]' : val;
    }
    return redactSensitiveAuditText(JSON.stringify(sanitized));
  }
  return redactSensitiveAuditText(String(value));
}

export interface CreateSafeActivityInput {
  id: string;
  actorId: string;
  actorName: string;
  actorEmployeeCode?: string;
  departmentId?: string;
  taskId?: string;
  action: string;
  detail: string;
  timestamp: string;
  affectedRecordId?: string;
  affectedRecordType?: ActivityAffectedRecordType;
  previousValue?: unknown;
  updatedValue?: unknown;
  source?: ActivitySource;
}

/**
 * Builds an immutable, password-redacted ActivityLogRecord with Phase 21 metadata.
 */
export function createSafeActivityEntry(
  input: CreateSafeActivityInput
): Readonly<ActivityLogRecord> {
  const entry: ActivityLogRecord = {
    id: input.id,
    actorId: input.actorId,
    actorName: input.actorName,
    actorEmployeeCode: input.actorEmployeeCode,
    departmentId: input.departmentId,
    taskId: input.taskId,
    action: redactSensitiveAuditText(input.action),
    detail: redactSensitiveAuditText(input.detail),
    timestamp: input.timestamp,
    affectedRecordId: input.affectedRecordId ?? input.taskId,
    affectedRecordType: input.affectedRecordType,
    previousValue: sanitizeAuditValue(input.previousValue),
    updatedValue: sanitizeAuditValue(input.updatedValue),
    source: input.source ?? 'website',
  };
  return Object.freeze(entry);
}

export const ROLE_DISPLAY_LABELS: Record<UserRole, string> = {
  director: 'Director',
  super_admin: 'Super Admin',
  department_manager: 'Dept. Manager',
  team_leader: 'Team Leader',
  employee: 'Employee',
  reviewer: 'Reviewer',
};

export function getDefaultActivityFilters(): ActivityLogFilters {
  return {
    query: '',
    actorId: 'All',
    role: 'All',
    departmentId: 'All',
    category: 'All',
    severity: 'All',
    source: 'All',
    action: 'All',
    dateFrom: '',
    dateTo: '',
  };
}

export function classifyActivityCategory(action: string): ActivityCategory {
  const a = action.toLowerCase();
  if (
    a.includes('submitted for review') ||
    a.includes('returned') ||
    a.includes('approved') ||
    a.includes('rejected') ||
    a.includes('reopened')
  ) {
    return 'Approvals';
  }
  if (
    a.includes('comment') ||
    a.includes('attachment') ||
    a.includes('document') ||
    a.includes('notification') ||
    a.includes('gmail') ||
    a.includes('whatsapp')
  ) {
    return 'Collaboration';
  }
  if (
    a.includes('employee') ||
    a.includes('department') ||
    a.includes('reporting line') ||
    a.includes('deactivat') ||
    a.includes('activat')
  ) {
    return 'Organisation';
  }
  if (a.includes('template') || a.includes('recurring')) {
    return 'Planning';
  }
  if (
    a.includes('role') ||
    a.includes('permission') ||
    a.includes('setting') ||
    a.includes('backup') ||
    a.includes('system') ||
    a.includes('config') ||
    a.includes('password') ||
    a.includes('account') ||
    a.includes('integration') ||
    a.includes('sync')
  ) {
    return 'System';
  }
  return 'Tasks';
}

export function classifyAuditSeverity(action: string): AuditSeverity {
  const a = action.toLowerCase();
  if (
    a.includes('progress updated') ||
    a.includes('comment added') ||
    a.includes('submitted for review')
  ) {
    return 'Info';
  }
  if (
    a.includes('deleted') ||
    a.includes('rejected') ||
    a.includes('deactivated') ||
    a.includes('inactive') ||
    a.includes('password') ||
    a.includes('role') ||
    a.includes('permission') ||
    a.includes('reporting line') ||
    a.includes('setting') ||
    a.includes('config') ||
    a.includes('backup') ||
    a.includes('account')
  ) {
    return 'Sensitive';
  }
  if (
    a.includes('approved') ||
    a.includes('returned') ||
    a.includes('reopened') ||
    a.includes('employee') ||
    a.includes('department') ||
    a.includes('reassign') ||
    a.includes('created') ||
    a.includes('updated') ||
    a.includes('removed') ||
    a.includes('paused') ||
    a.includes('resumed') ||
    a.includes('activat')
  ) {
    return 'Standard';
  }
  return 'Info';
}

const FAILURE_OUTCOME_PATTERN = /\b(failed|failure|error|denied|blocked|unauthorized|unauthorised)\b/i;

export function classifyActivityOutcome(
  entry: Pick<ActivityLogRecord, 'action' | 'detail'>
): ActivityOutcome {
  const combined = `${entry.action} ${entry.detail}`;
  if (/\[failed\]/i.test(combined)) {
    return 'Failed';
  }
  if (/\[succeeded\]/i.test(combined)) {
    return 'Succeeded';
  }
  return FAILURE_OUTCOME_PATTERN.test(combined) ? 'Failed' : 'Succeeded';
}

export function extractDateFromTimestamp(timestamp: string): string {
  const match = timestamp.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export function getScopedActivitiesForRole(
  dataset: DemoDataset,
  departmentScopeId?: string | null
): ActivityLogRecord[] {
  if (!departmentScopeId) {
    return dataset.activities;
  }
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  return dataset.activities.filter((entry) => {
    if (entry.departmentId === departmentScopeId) {
      return true;
    }
    const actor = empById.get(entry.actorId);
    return actor?.departmentId === departmentScopeId;
  });
}

export function filterActivityLogs(
  activities: ActivityLogRecord[],
  dataset: DemoDataset,
  filters: ActivityLogFilters
): ActivityLogRecord[] {
  const empById = new Map<string, EmployeeRecord>(
    dataset.employees.map((e) => [e.id, e])
  );
  const deptById = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const needle = filters.query.trim().toLowerCase();

  return activities
    .filter((entry) => {
      const actor = empById.get(entry.actorId);
      const effectiveDeptId = entry.departmentId ?? actor?.departmentId ?? '';
      const category = classifyActivityCategory(entry.action);
      const severity = classifyAuditSeverity(entry.action);
      const entryDate = extractDateFromTimestamp(entry.timestamp);

      if (filters.actorId !== 'All' && entry.actorId !== filters.actorId) {
        return false;
      }
      if (filters.role !== 'All' && actor?.role !== filters.role) {
        return false;
      }
      if (filters.departmentId !== 'All' && effectiveDeptId !== filters.departmentId) {
        return false;
      }
      if (filters.category !== 'All' && category !== filters.category) {
        return false;
      }
      if (filters.severity !== 'All' && severity !== filters.severity) {
        return false;
      }
      const entrySource: ActivitySource = entry.source ?? 'website';
      if (filters.source && filters.source !== 'All' && entrySource !== filters.source) {
        return false;
      }
      if (filters.action !== 'All' && entry.action !== filters.action) {
        return false;
      }
      if (filters.dateFrom && entryDate && entryDate < filters.dateFrom) {
        return false;
      }
      if (filters.dateFrom && !entryDate) {
        return false;
      }
      if (filters.dateTo && entryDate && entryDate > filters.dateTo) {
        return false;
      }
      if (filters.dateTo && !entryDate) {
        return false;
      }
      if (
        isCustomDateSelectionActive(filters.customDates) &&
        !matchesCustomDateSelection(entryDate, filters.customDates)
      ) {
        return false;
      }
      if (needle) {
        const deptName = deptById.get(effectiveDeptId) ?? '';
        const roleLabel = actor ? ROLE_DISPLAY_LABELS[actor.role] : '';
        const empCode = entry.actorEmployeeCode ?? actor?.employeeCode ?? '';
        const hay = `${entry.id} ${entry.taskId ?? ''} ${entry.affectedRecordId ?? ''} ${entry.actorName} ${empCode} ${entry.action} ${entry.detail} ${entry.previousValue ?? ''} ${entry.updatedValue ?? ''} ${entrySource} ${deptName} ${roleLabel}`.toLowerCase();
        if (!hay.includes(needle)) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
}

export function buildUserActivitySummaries(
  dataset: DemoDataset,
  logs: ActivityLogRecord[]
): UserActivitySummaryRow[] {
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  const deptById = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const grouped = new Map<string, ActivityLogRecord[]>();

  for (const log of logs) {
    const existing = grouped.get(log.actorId);
    if (existing) {
      existing.push(log);
    } else {
      grouped.set(log.actorId, [log]);
    }
  }

  const rows: UserActivitySummaryRow[] = [];
  for (const [actorId, actorLogs] of grouped.entries()) {
    const sorted = actorLogs
      .slice()
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
    const latest = sorted[0];
    const emp = empById.get(actorId);
    const departmentId = emp?.departmentId ?? latest.departmentId ?? '';

    let taskEvents = 0;
    let approvalEvents = 0;
    let collaborationEvents = 0;
    let orgAndSystemEvents = 0;
    let sensitiveEvents = 0;

    for (const entry of sorted) {
      const cat = classifyActivityCategory(entry.action);
      if (cat === 'Tasks' || cat === 'Planning') {
        taskEvents += 1;
      } else if (cat === 'Approvals') {
        approvalEvents += 1;
      } else if (cat === 'Collaboration') {
        collaborationEvents += 1;
      } else {
        orgAndSystemEvents += 1;
      }
      if (classifyAuditSeverity(entry.action) === 'Sensitive') {
        sensitiveEvents += 1;
      }
    }

    rows.push({
      actorId,
      actorName: emp?.name ?? latest.actorName,
      employeeCode: emp?.employeeCode ?? actorId,
      designation: emp?.designation ?? 'User',
      role: emp?.role ?? 'unknown',
      departmentId,
      departmentName: deptById.get(departmentId) ?? 'Unassigned',
      totalEvents: sorted.length,
      taskEvents,
      approvalEvents,
      collaborationEvents,
      orgAndSystemEvents,
      sensitiveEvents,
      lastAction: latest.action,
      lastTimestamp: latest.timestamp,
    });
  }

  return rows.sort(
    (a, b) =>
      b.totalEvents - a.totalEvents ||
      b.lastTimestamp.localeCompare(a.lastTimestamp) ||
      a.actorName.localeCompare(b.actorName)
  );
}

export function getActivityKpis(
  logs: ActivityLogRecord[],
  dataset: DemoDataset
): ActivityKpis {
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  const actors = new Set<string>();
  const departments = new Set<string>();
  let approvalEvents = 0;
  let sensitiveEvents = 0;

  for (const log of logs) {
    actors.add(log.actorId);
    const deptId = log.departmentId ?? empById.get(log.actorId)?.departmentId;
    if (deptId) {
      departments.add(deptId);
    }
    if (classifyActivityCategory(log.action) === 'Approvals') {
      approvalEvents += 1;
    }
    if (classifyAuditSeverity(log.action) === 'Sensitive') {
      sensitiveEvents += 1;
    }
  }

  return {
    totalEvents: logs.length,
    uniqueActors: actors.size,
    approvalEvents,
    sensitiveEvents,
    departmentsCovered: departments.size,
  };
}

export function buildAuditLogMatrix(
  dataset: DemoDataset,
  logs: ActivityLogRecord[]
): { headers: string[]; rows: (string | number)[][] } {
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  const deptById = new Map(dataset.departments.map((d) => [d.id, d.name]));

  return {
    headers: [
      'Event ID',
      'Timestamp',
      'Category',
      'Severity',
      'Action',
      'Actor',
      'Role',
      'Department',
      'Task ID',
      'Detail',
      'Employee ID',
      'Affected Record ID',
      'Source',
      'Previous Value',
      'Updated Value',
    ],
    rows: logs.map((entry) => {
      const emp = empById.get(entry.actorId);
      const deptId = entry.departmentId ?? emp?.departmentId ?? '';
      return [
        entry.id,
        entry.timestamp,
        classifyActivityCategory(entry.action),
        classifyAuditSeverity(entry.action),
        redactSensitiveAuditText(entry.action),
        entry.actorName,
        emp ? ROLE_DISPLAY_LABELS[emp.role] : 'Unknown',
        deptById.get(deptId) ?? deptId,
        entry.taskId ?? '',
        redactSensitiveAuditText(entry.detail),
        entry.actorEmployeeCode ?? emp?.employeeCode ?? entry.actorId,
        entry.affectedRecordId ?? entry.taskId ?? '',
        entry.source ?? 'website',
        entry.previousValue ? redactSensitiveAuditText(entry.previousValue) : '',
        entry.updatedValue ? redactSensitiveAuditText(entry.updatedValue) : '',
      ];
    }),
  };
}

export function buildAuditLogCsv(
  dataset: DemoDataset,
  logs: ActivityLogRecord[]
): string {
  const matrix = buildAuditLogMatrix(dataset, logs);
  return buildPerformanceCsv(matrix.headers, matrix.rows);
}

export function buildUserActivityMatrix(rows: UserActivitySummaryRow[]): {
  headers: string[];
  rows: (string | number)[][];
} {
  return {
    headers: [
      'Employee Code',
      'User',
      'Role',
      'Department',
      'Total Events',
      'Tasks & Planning',
      'Approvals',
      'Collaboration',
      'Org & System',
      'Sensitive',
      'Last Action',
      'Last Active',
    ],
    rows: rows.map((r) => [
      r.employeeCode,
      r.actorName,
      r.role === 'unknown' ? 'Unknown' : ROLE_DISPLAY_LABELS[r.role],
      r.departmentName,
      r.totalEvents,
      r.taskEvents,
      r.approvalEvents,
      r.collaborationEvents,
      r.orgAndSystemEvents,
      r.sensitiveEvents,
      r.lastAction,
      r.lastTimestamp,
    ]),
  };
}

export function buildUserActivityCsv(rows: UserActivitySummaryRow[]): string {
  const matrix = buildUserActivityMatrix(rows);
  return buildPerformanceCsv(matrix.headers, matrix.rows);
}
