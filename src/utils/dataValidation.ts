/**
 * Phase 31 — Central Data Validation and Duplicate Prevention.
 *
 * Enforces organisation-wide integrity rules in one shared pure module:
 *  1. Unique Employee IDs (`id`) and Employee Codes (`employeeCode`)
 *  2. Unique Login IDs (`loginId`, case-insensitive)
 *  3. Unique Task IDs (`id`)
 *  4. Valid ISO calendar dates and chronological date ranges
 *  5. Complete mandatory fields on employees and tasks
 *  6. Valid department and employee references
 *  7. Accidental duplicate submission guard (time-windowed fingerprint)
 *  8. Live dataset integrity audit for Admin Control Center
 *
 * Backend enforcement mirrors these checks in `firestore.rules`
 * (`isValidEmployee`, `isValidAuthIdentity`, `isValidTask`, `exists(...)`).
 */

import type {
  DemoDataset,
  DepartmentRecord,
  EmployeeRecord,
  TaskRecord,
  TaskStatus,
} from '../types/domain';

export const DUPLICATE_SUBMISSION_WINDOW_MS = 15_000;

export const ALLOWED_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
]);

export interface ValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  entityType: 'employee' | 'task' | 'department' | 'submission';
  recordId: string;
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
}

export function normalizeUniqueKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function isValidIsoCalendarDate(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateDateRange(
  startDate: string | null | undefined,
  dueDate: string | null | undefined
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const start = (startDate ?? '').trim();
  const due = (dueDate ?? '').trim();

  if (start && !isValidIsoCalendarDate(start)) {
    issues.push({
      code: 'INVALID_START_DATE',
      severity: 'error',
      entityType: 'task',
      recordId: 'new',
      field: 'startDate',
      message: `Start date "${start}" is not a valid calendar date (use YYYY-MM-DD).`,
    });
  }

  if (due && !isValidIsoCalendarDate(due)) {
    issues.push({
      code: 'INVALID_DUE_DATE',
      severity: 'error',
      entityType: 'task',
      recordId: 'new',
      field: 'dueDate',
      message: `Due date "${due}" is not a valid calendar date (use YYYY-MM-DD).`,
    });
  }

  if (start && due && isValidIsoCalendarDate(start) && isValidIsoCalendarDate(due)) {
    if (due < start) {
      issues.push({
        code: 'INVERTED_DATE_RANGE',
        severity: 'error',
        entityType: 'task',
        recordId: 'new',
        field: 'dueDate',
        message: `Due date (${due}) cannot be earlier than start date (${start}).`,
      });
    }
  }

  return issues;
}

export interface CentralEmployeeValidationInput {
  id?: string | null;
  employeeCode: string;
  loginId?: string | null;
  name: string;
  email?: string | null;
  departmentId: string;
  managerId?: string | null;
  teamLeaderId?: string | null;
}

export function validateCentralEmployeeRecord(
  input: CentralEmployeeValidationInput,
  employees: EmployeeRecord[],
  departments: DepartmentRecord[],
  editingId?: string | null
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const recId = input.id?.trim() || editingId || 'new';

  if (input.id && !editingId) {
    const idKey = normalizeUniqueKey(input.id);
    if (employees.some((e) => normalizeUniqueKey(e.id) === idKey)) {
      errors.push({
        code: 'DUPLICATE_EMPLOYEE_ID',
        severity: 'error',
        entityType: 'employee',
        recordId: input.id,
        field: 'id',
        message: `Employee ID "${input.id}" already exists. Employee IDs must be unique.`,
      });
    }
  }

  const code = input.employeeCode.trim();
  if (!code) {
    errors.push({
      code: 'MISSING_EMPLOYEE_CODE',
      severity: 'error',
      entityType: 'employee',
      recordId: recId,
      field: 'employeeCode',
      message: 'Employee Code is mandatory.',
    });
  } else {
    const codeKey = normalizeUniqueKey(code);
    if (
      employees.some(
        (e) => e.id !== editingId && normalizeUniqueKey(e.employeeCode) === codeKey
      )
    ) {
      errors.push({
        code: 'DUPLICATE_EMPLOYEE_CODE',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'employeeCode',
        message: `Employee Code "${code}" is already assigned to another employee.`,
      });
    }
  }

  const loginId = (input.loginId ?? '').trim();
  if (loginId) {
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(loginId)) {
      errors.push({
        code: 'INVALID_LOGIN_ID',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'loginId',
        message: `Login ID "${loginId}" must be 3–40 characters using letters, numbers, "_" or "-".`,
      });
    } else {
      const loginKey = normalizeUniqueKey(loginId);
      if (
        employees.some(
          (e) => e.id !== editingId && normalizeUniqueKey(e.loginId) === loginKey
        )
      ) {
        errors.push({
          code: 'DUPLICATE_LOGIN_ID',
          severity: 'error',
          entityType: 'employee',
          recordId: recId,
          field: 'loginId',
          message: `Login ID "${loginId}" is already in use. Login IDs must be unique.`,
        });
      }
    }
  }

  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.push({
      code: 'MISSING_EMPLOYEE_NAME',
      severity: 'error',
      entityType: 'employee',
      recordId: recId,
      field: 'name',
      message: 'Employee full name is mandatory (at least 2 characters).',
    });
  }

  const email = (input.email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push({
      code: 'INVALID_EMAIL',
      severity: 'error',
      entityType: 'employee',
      recordId: recId,
      field: 'email',
      message: `Email "${email}" is not a valid email address.`,
    });
  }

  const deptId = input.departmentId.trim();
  if (!deptId) {
    errors.push({
      code: 'MISSING_DEPARTMENT',
      severity: 'error',
      entityType: 'employee',
      recordId: recId,
      field: 'departmentId',
      message: 'Department reference is mandatory.',
    });
  } else {
    const dept = departments.find((d) => d.id === deptId);
    if (!dept) {
      errors.push({
        code: 'INVALID_DEPARTMENT_REF',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'departmentId',
        message: `Department "${deptId}" does not exist.`,
      });
    }
  }

  if (input.managerId && input.managerId.trim()) {
    const mgrId = input.managerId.trim();
    if (editingId && mgrId === editingId) {
      errors.push({
        code: 'SELF_MANAGER_REF',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'managerId',
        message: 'An employee cannot be assigned as their own manager.',
      });
    } else if (!employees.some((e) => e.id === mgrId)) {
      errors.push({
        code: 'INVALID_MANAGER_REF',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'managerId',
        message: `Reporting manager reference "${mgrId}" does not exist.`,
      });
    }
  }

  if (input.teamLeaderId && input.teamLeaderId.trim()) {
    const tlId = input.teamLeaderId.trim();
    if (editingId && tlId === editingId) {
      errors.push({
        code: 'SELF_TEAM_LEADER_REF',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'teamLeaderId',
        message: 'An employee cannot be assigned as their own team leader.',
      });
    } else if (!employees.some((e) => e.id === tlId)) {
      errors.push({
        code: 'INVALID_TEAM_LEADER_REF',
        severity: 'error',
        entityType: 'employee',
        recordId: recId,
        field: 'teamLeaderId',
        message: `Team leader reference "${tlId}" does not exist.`,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface CentralTaskValidationInput {
  id?: string | null;
  title: string;
  departmentId: string;
  assigneeIds?: string[];
  assigneeId?: string;
  reviewerId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  progress?: number;
  status?: TaskStatus;
}

export function validateCentralTaskRecord(
  input: CentralTaskValidationInput,
  tasks: TaskRecord[],
  employees: EmployeeRecord[],
  departments: DepartmentRecord[],
  editingId?: string | null
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const recId = input.id?.trim() || editingId || 'new';

  if (input.id && !editingId) {
    const idKey = normalizeUniqueKey(input.id);
    if (tasks.some((t) => normalizeUniqueKey(t.id) === idKey)) {
      errors.push({
        code: 'DUPLICATE_TASK_ID',
        severity: 'error',
        entityType: 'task',
        recordId: input.id,
        field: 'id',
        message: `Task ID "${input.id}" already exists. Task IDs must be unique.`,
      });
    }
  }

  if (!input.title.trim() || input.title.trim().length < 2) {
    errors.push({
      code: 'MISSING_TASK_TITLE',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'title',
      message: 'Task title is mandatory (at least 2 characters).',
    });
  }

  const deptId = input.departmentId.trim();
  if (!deptId) {
    errors.push({
      code: 'MISSING_DEPARTMENT',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'departmentId',
      message: 'Task department reference is mandatory.',
    });
  } else if (!departments.some((d) => d.id === deptId)) {
    errors.push({
      code: 'INVALID_DEPARTMENT_REF',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'departmentId',
      message: `Department "${deptId}" does not exist.`,
    });
  }

  const assignees =
    input.assigneeIds && input.assigneeIds.length > 0
      ? input.assigneeIds
      : input.assigneeId
        ? [input.assigneeId]
        : [];
  if (assignees.length === 0) {
    errors.push({
      code: 'MISSING_ASSIGNEE',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'assigneeId',
      message: 'At least one assigned employee is required.',
    });
  } else {
    for (const empId of assignees) {
      if (!employees.some((e) => e.id === empId)) {
        errors.push({
          code: 'INVALID_ASSIGNEE_REF',
          severity: 'error',
          entityType: 'task',
          recordId: recId,
          field: 'assigneeId',
          message: `Assigned employee reference "${empId}" does not exist.`,
        });
      }
    }
  }

  if (input.reviewerId && input.reviewerId.trim()) {
    const revId = input.reviewerId.trim();
    if (!employees.some((e) => e.id === revId)) {
      errors.push({
        code: 'INVALID_REVIEWER_REF',
        severity: 'error',
        entityType: 'task',
        recordId: recId,
        field: 'reviewerId',
        message: `Reviewer reference "${revId}" does not exist.`,
      });
    }
  }

  if (typeof input.progress === 'number' && (input.progress < 0 || input.progress > 100 || Number.isNaN(input.progress))) {
    errors.push({
      code: 'INVALID_PROGRESS',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'progress',
      message: 'Task progress must be between 0 and 100.',
    });
  }

  if (input.status && !ALLOWED_TASK_STATUSES.has(input.status)) {
    errors.push({
      code: 'INVALID_TASK_STATUS',
      severity: 'error',
      entityType: 'task',
      recordId: recId,
      field: 'status',
      message: `Status "${input.status}" is not an allowed workflow status.`,
    });
  }

  const dateIssues = validateDateRange(input.startDate, input.dueDate).map((issue) => ({
    ...issue,
    recordId: recId,
  }));
  errors.push(...dateIssues);

  return { valid: errors.length === 0, errors };
}

export function buildTaskSubmissionFingerprint(
  input: {
    title: string;
    departmentId: string;
    assigneeIds: string[];
    startDate?: string;
    dueDate?: string;
  },
  actorId: string
): string {
  const sortedAssignees = [...input.assigneeIds].map(normalizeUniqueKey).sort().join(',');
  return [
    normalizeUniqueKey(actorId),
    normalizeUniqueKey(input.title),
    normalizeUniqueKey(input.departmentId),
    sortedAssignees,
    normalizeUniqueKey(input.startDate),
    normalizeUniqueKey(input.dueDate),
  ].join('|');
}

export function isRecentDuplicateSubmission(
  registry: Record<string, number>,
  fingerprint: string,
  nowMs: number = Date.now(),
  windowMs: number = DUPLICATE_SUBMISSION_WINDOW_MS
): boolean {
  const lastMs = registry[fingerprint];
  if (!lastMs) return false;
  return nowMs - lastMs < windowMs;
}

export function recordSubmissionFingerprint(
  registry: Record<string, number>,
  fingerprint: string,
  nowMs: number = Date.now(),
  windowMs: number = DUPLICATE_SUBMISSION_WINDOW_MS
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [key, ts] of Object.entries(registry)) {
    if (nowMs - ts < windowMs) {
      next[key] = ts;
    }
  }
  next[fingerprint] = nowMs;
  return next;
}

export interface DatasetIntegrityReport {
  checkedAt: string;
  status: 'healthy' | 'issues_found';
  employeeCount: number;
  taskCount: number;
  departmentCount: number;
  duplicateEmployeeIds: number;
  duplicateEmployeeCodes: number;
  duplicateLoginIds: number;
  duplicateTaskIds: number;
  brokenReferences: number;
  invalidDatesOrRanges: number;
  incompleteRecords: number;
  issues: ValidationIssue[];
}

export function auditDatasetIntegrity(
  dataset: DemoDataset,
  checkedAt: string = new Date().toISOString()
): DatasetIntegrityReport {
  const issues: ValidationIssue[] = [];
  const deptIds = new Set(dataset.departments.map((d) => d.id));
  const empIds = new Set(dataset.employees.map((e) => e.id));

  const seenEmpIds = new Set<string>();
  const seenEmpCodes = new Set<string>();
  const seenLoginIds = new Set<string>();
  let duplicateEmployeeIds = 0;
  let duplicateEmployeeCodes = 0;
  let duplicateLoginIds = 0;
  let brokenReferences = 0;
  let invalidDatesOrRanges = 0;
  let incompleteRecords = 0;

  for (const emp of dataset.employees) {
    const idKey = normalizeUniqueKey(emp.id);
    if (!emp.id.trim() || !emp.name.trim() || !emp.employeeCode.trim()) {
      incompleteRecords += 1;
      issues.push({
        code: 'INCOMPLETE_EMPLOYEE',
        severity: 'error',
        entityType: 'employee',
        recordId: emp.id || 'unknown',
        field: 'mandatory',
        message: `Employee "${emp.id || 'unknown'}" is missing a mandatory ID, code, or name.`,
      });
    }
    if (idKey && seenEmpIds.has(idKey)) {
      duplicateEmployeeIds += 1;
      issues.push({
        code: 'DUPLICATE_EMPLOYEE_ID',
        severity: 'error',
        entityType: 'employee',
        recordId: emp.id,
        field: 'id',
        message: `Duplicate Employee ID "${emp.id}".`,
      });
    }
    seenEmpIds.add(idKey);

    const codeKey = normalizeUniqueKey(emp.employeeCode);
    if (codeKey && seenEmpCodes.has(codeKey)) {
      duplicateEmployeeCodes += 1;
      issues.push({
        code: 'DUPLICATE_EMPLOYEE_CODE',
        severity: 'error',
        entityType: 'employee',
        recordId: emp.id,
        field: 'employeeCode',
        message: `Duplicate Employee Code "${emp.employeeCode}".`,
      });
    }
    seenEmpCodes.add(codeKey);

    const loginKey = normalizeUniqueKey(emp.loginId);
    if (loginKey) {
      if (seenLoginIds.has(loginKey)) {
        duplicateLoginIds += 1;
        issues.push({
          code: 'DUPLICATE_LOGIN_ID',
          severity: 'error',
          entityType: 'employee',
          recordId: emp.id,
          field: 'loginId',
          message: `Duplicate Login ID "${emp.loginId}".`,
        });
      }
      seenLoginIds.add(loginKey);
    }

    if (!deptIds.has(emp.departmentId)) {
      brokenReferences += 1;
      issues.push({
        code: 'ORPHAN_EMPLOYEE_DEPT',
        severity: 'error',
        entityType: 'employee',
        recordId: emp.id,
        field: 'departmentId',
        message: `Employee "${emp.name}" references missing department "${emp.departmentId}".`,
      });
    }
    if (emp.managerId && !empIds.has(emp.managerId)) {
      brokenReferences += 1;
      issues.push({
        code: 'ORPHAN_EMPLOYEE_MANAGER',
        severity: 'warning',
        entityType: 'employee',
        recordId: emp.id,
        field: 'managerId',
        message: `Employee "${emp.name}" references missing manager "${emp.managerId}".`,
      });
    }
  }

  const seenTaskIds = new Set<string>();
  let duplicateTaskIds = 0;

  for (const task of dataset.tasks) {
    const idKey = normalizeUniqueKey(task.id);
    if (!task.id.trim() || !task.title.trim()) {
      incompleteRecords += 1;
      issues.push({
        code: 'INCOMPLETE_TASK',
        severity: 'error',
        entityType: 'task',
        recordId: task.id || 'unknown',
        field: 'mandatory',
        message: `Task "${task.id || 'unknown'}" is missing a mandatory ID or title.`,
      });
    }
    if (idKey && seenTaskIds.has(idKey)) {
      duplicateTaskIds += 1;
      issues.push({
        code: 'DUPLICATE_TASK_ID',
        severity: 'error',
        entityType: 'task',
        recordId: task.id,
        field: 'id',
        message: `Duplicate Task ID "${task.id}".`,
      });
    }
    seenTaskIds.add(idKey);

    if (!deptIds.has(task.departmentId)) {
      brokenReferences += 1;
      issues.push({
        code: 'ORPHAN_TASK_DEPT',
        severity: 'error',
        entityType: 'task',
        recordId: task.id,
        field: 'departmentId',
        message: `Task "${task.id}" references missing department "${task.departmentId}".`,
      });
    }
    const taskAssignees = [task.assigneeId, ...(task.additionalAssigneeIds ?? [])].filter(Boolean);
    if (taskAssignees.length === 0 || taskAssignees.some((id) => !empIds.has(id))) {
      brokenReferences += 1;
      issues.push({
        code: 'ORPHAN_TASK_ASSIGNEE',
        severity: 'error',
        entityType: 'task',
        recordId: task.id,
        field: 'assigneeId',
        message: `Task "${task.id}" has a missing or invalid assignee reference.`,
      });
    }
    if (task.reviewerId && !empIds.has(task.reviewerId)) {
      brokenReferences += 1;
      issues.push({
        code: 'ORPHAN_TASK_REVIEWER',
        severity: 'warning',
        entityType: 'task',
        recordId: task.id,
        field: 'reviewerId',
        message: `Task "${task.id}" references missing reviewer "${task.reviewerId}".`,
      });
    }

    const dateIssues = validateDateRange(task.startDate, task.dueDate);
    if (dateIssues.length > 0) {
      invalidDatesOrRanges += dateIssues.length;
      issues.push(
        ...dateIssues.map((issue) => ({
          ...issue,
          recordId: task.id,
        }))
      );
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  return {
    checkedAt,
    status: hasErrors ? 'issues_found' : 'healthy',
    employeeCount: dataset.employees.length,
    taskCount: dataset.tasks.length,
    departmentCount: dataset.departments.length,
    duplicateEmployeeIds,
    duplicateEmployeeCodes,
    duplicateLoginIds,
    duplicateTaskIds,
    brokenReferences,
    invalidDatesOrRanges,
    incompleteRecords,
    issues,
  };
}

export interface BackendValidationRuleEntry {
  rule: string;
  collection: string;
  enforcement: string;
  liveStatus: 'Rule Written (Pending Live Deploy)';
}

export const BACKEND_VALIDATION_MATRIX: BackendValidationRuleEntry[] = [
  {
    rule: 'Unique Employee IDs',
    collection: '/employees/{employeeId}',
    enforcement: 'Document ID === incoming().id; allow create only if ID does not exist',
    liveStatus: 'Rule Written (Pending Live Deploy)',
  },
  {
    rule: 'Unique Login IDs',
    collection: '/authIdentities/{loginIdNormalized}',
    enforcement: 'Normalized uppercase key (^[A-Z0-9_\\-]+$); immutable loginIdNormalized',
    liveStatus: 'Rule Written (Pending Live Deploy)',
  },
  {
    rule: 'Unique Task IDs',
    collection: '/tasks/{taskId}',
    enforcement: 'Document ID === incoming().id; strict immutable id/creatorUid/createdAt',
    liveStatus: 'Rule Written (Pending Live Deploy)',
  },
  {
    rule: 'Department References',
    collection: '/employees & /tasks',
    enforcement: 'exists(/databases/$(database)/documents/departments/$(incoming().departmentId))',
    liveStatus: 'Rule Written (Pending Live Deploy)',
  },
  {
    rule: 'Date & Status Schema',
    collection: '/tasks/{taskId}',
    enforcement: 'ISO YYYY-MM-DD dueDate regex, progress 0–100, exact workflow status enum',
    liveStatus: 'Rule Written (Pending Live Deploy)',
  },
];
