/**
 * Pure Firestore payload & ID validation constants synchronized verbatim with
 * `firebase-blueprint.json` and `firestore.rules`.
 */

export const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const FIRESTORE_LOGIN_ID_PATTERN = /^[A-Z0-9_-]+$/;
export const FIRESTORE_BRANCH_CODE_PATTERN = /^[A-Z0-9_-]+$/;
export const FIRESTORE_HTTPS_URL_PATTERN = /^https:\/\/.*/;

export const FIELD_LIMITS = {
  id: 128,
  departmentName: 120,
  subDepartmentName: 120,
  employeeCode: 40,
  loginId: 40,
  employeeName: 120,
  designation: 120,
  email: 180,
  phone: 30,
  taskTitle: 240,
  taskDescription: 4000,
  commentBody: 3000,
  checklistText: 300,
  attachmentName: 255,
  attachmentMaxBytes: 26_214_400, // 25 MiB
  linkedDocTitle: 200,
  linkedDocUrl: 1000,
  reason: 500,
  detail: 1000,
  loginReason: 240,
  companyName: 160,
  maintenanceMessage: 500,
} as const;

export const TASK_STATUSES = [
  'Not Started',
  'In Progress',
  'Waiting',
  'Submitted for Review',
  'Returned for Correction',
  'Completed',
  'Closed But Incomplete',
] as const;

export const TERMINAL_TASK_STATUSES = ['Completed', 'Closed But Incomplete'] as const;

export const USER_ROLES = [
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
] as const;

export const PERMISSION_KEYS = [
  'view_company_dashboard',
  'create_tasks',
  'edit_any_task',
  'delete_tasks',
  'manage_recurring',
  'approve_tasks',
  'reject_incomplete',
  'manage_organisation',
  'export_reports',
  'view_user_activity',
  'view_audit_history',
  'manage_admin_settings',
] as const;

export const TIMEZONE_DEFAULT = 'Asia/Kolkata';

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= FIELD_LIMITS.id &&
    FIRESTORE_ID_PATTERN.test(id)
  );
}

export function isTerminalTaskStatus(status: string): boolean {
  return (TERMINAL_TASK_STATUSES as readonly string[]).includes(status);
}

export function validateTaskCreatePayload(payload: {
  id: string;
  title: string;
  departmentId: string;
  progressPercent: number;
  status: string;
  description?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidFirestoreId(payload.id)) {
    errors.push('Task ID must be 1-128 characters using letters, numbers, underscores, or hyphens.');
  }
  const titleLen = payload.title.trim().length;
  if (titleLen < 1 || titleLen > FIELD_LIMITS.taskTitle) {
    errors.push(`Task title must be 1-${FIELD_LIMITS.taskTitle} characters.`);
  }
  if (!isValidFirestoreId(payload.departmentId)) {
    errors.push('A valid Department ID is required.');
  }
  if (
    typeof payload.progressPercent !== 'number' ||
    Number.isNaN(payload.progressPercent) ||
    payload.progressPercent < 0 ||
    payload.progressPercent > 100
  ) {
    errors.push('Progress must be between 0 and 100.');
  }
  if (!(TASK_STATUSES as readonly string[]).includes(payload.status)) {
    errors.push('Invalid task status.');
  }
  if (payload.description && payload.description.length > FIELD_LIMITS.taskDescription) {
    errors.push(`Description cannot exceed ${FIELD_LIMITS.taskDescription} characters.`);
  }
  return { valid: errors.length === 0, errors };
}
