import { APP_NAME, COMPANY_NAME, ROLE_SIMULATION_MATRIX } from '../constants/foundation';
import { DEMO_USERS } from '../constants/demoUsers';
import type {
  DemoDataset,
  PermissionPolicyConfig,
  PermissionScopeLevel,
  TaskCategory,
  TaskPriority,
  UserRole,
} from '../types/domain';

export type AdminRouteId =
  | 'admin-users'
  | 'admin-roles'
  | 'admin-permissions'
  | 'admin-settings'
  | 'admin-google-hub';

export type PermissionKey =
  | 'view_company_dashboard'
  | 'create_tasks'
  | 'edit_any_task'
  | 'delete_tasks'
  | 'manage_recurring'
  | 'approve_tasks'
  | 'reject_incomplete'
  | 'manage_organisation'
  | 'export_reports'
  | 'view_user_activity'
  | 'view_audit_history'
  | 'manage_admin_settings';

export interface PermissionDefinition {
  key: PermissionKey;
  group: 'Tasks' | 'Workflow' | 'Organisation & Reports' | 'Administration';
  label: string;
  description: string;
}

export type PermissionMatrix = Record<UserRole, Record<PermissionKey, boolean>>;

export interface PerformanceScoringConfig {
  enabled: boolean;
  completionWeight: number;
  onTimeWeight: number;
  verificationWeight: number;
  earlyWeight: number;
  overduePenalty: number;
  reworkPenalty: number;
}

export type SystemDateFormat = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';

export type SystemTimeZone =
  | 'Asia/Kolkata'
  | 'UTC'
  | 'Asia/Dubai'
  | 'Asia/Singapore'
  | 'Europe/London'
  | 'America/New_York';

export const SYSTEM_DATE_FORMAT_OPTIONS: { value: SystemDateFormat; label: string; example: string }[] = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (India Standard)', example: '02/01/2027' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (ISO)', example: '2027-01-02' },
  { value: 'DD MMM YYYY', label: 'DD MMM YYYY (Readable)', example: '02 Jan 2027' },
];

export const SYSTEM_TIME_ZONE_OPTIONS: { value: SystemTimeZone; label: string }[] = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+05:30)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, UTC+08:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
];

export interface SystemSettings {
  companyName: string;
  companyDetails?: string;
  appTitle: string;
  dateFormat?: SystemDateFormat;
  timeZone?: SystemTimeZone;
  defaultTaskCategory: TaskCategory;
  defaultTaskPriority: TaskPriority;
  defaultTaskDueTime: string;
  dueSoonWarningDays: number;
  requireReturnReason: boolean;
  allowMultiLevelApproval: boolean;
  performanceScoring: PerformanceScoringConfig;
  forgotPasswordEnabled?: boolean;
  employeePasswordChangeEnabled?: boolean;
  maxFailedLoginAttempts?: number;
  lockoutMinutes?: number;
  backupRetentionDays?: number;
  auditRetentionDays?: number;
  updatedAt: string;
  updatedBy: string;
}

export interface RoleAccountSummary {
  role: UserRole;
  label: string;
  primaryDashboard: string;
  scopeNote: string;
  demoEmail: string;
  demoUserName: string;
  employeeCount: number;
  activeEmployeeCount: number;
  enabledPermissions: number;
  totalPermissions: number;
}

export const PERMISSION_MATRIX_KEY = 'dusad_taskpad_permissions_v1';
export const SYSTEM_SETTINGS_KEY = 'dusad_taskpad_settings_v1';

export const ADMIN_ROLES_ORDER: UserRole[] = [
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
];

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'view_company_dashboard',
    group: 'Organisation & Reports',
    label: 'View Company Dashboard',
    description: 'Access company-wide KPI cards and department comparisons.',
  },
  {
    key: 'create_tasks',
    group: 'Tasks',
    label: 'Create Tasks',
    description: 'Create new single, shared, or individual multi-assignee tasks.',
  },
  {
    key: 'edit_any_task',
    group: 'Tasks',
    label: 'Edit Any Authorised Task',
    description: 'Modify task metadata and deadlines across visible scope.',
  },
  {
    key: 'delete_tasks',
    group: 'Tasks',
    label: 'Cancel / Archive Tasks',
    description: 'Cancel or archive tasks as Closed But Incomplete (permanent delete disabled).',
  },
  {
    key: 'manage_recurring',
    group: 'Tasks',
    label: 'Manage Recurring Templates',
    description: 'Create, pause, edit, and generate tasks from recurring templates.',
  },
  {
    key: 'approve_tasks',
    group: 'Workflow',
    label: 'Review & Approve Tasks',
    description: 'Verify submitted work or return items for correction.',
  },
  {
    key: 'reject_incomplete',
    group: 'Workflow',
    label: 'Close But Incomplete',
    description: 'Close a task as Closed But Incomplete with a mandatory reason.',
  },
  {
    key: 'manage_organisation',
    group: 'Organisation & Reports',
    label: 'Manage Employees & Departments',
    description: 'Add/edit employees, departments, and reporting lines.',
  },
  {
    key: 'export_reports',
    group: 'Organisation & Reports',
    label: 'Access & Export Reports',
    description: 'Open printable reports and download UTF-8 CSV exports.',
  },
  {
    key: 'view_user_activity',
    group: 'Administration',
    label: 'View User Activity',
    description: 'Inspect recent browser-local actions grouped by user.',
  },
  {
    key: 'view_audit_history',
    group: 'Administration',
    label: 'View Audit History',
    description: 'Inspect local configuration and workflow audit events.',
  },
  {
    key: 'manage_admin_settings',
    group: 'Administration',
    label: 'Manage Administration',
    description: 'Modify simulated permissions and local system settings.',
  },
];

export function getDefaultPermissionMatrix(): PermissionMatrix {
  return {
    director: {
      view_company_dashboard: true,
      create_tasks: true,
      edit_any_task: true,
      delete_tasks: true,
      manage_recurring: true,
      approve_tasks: true,
      reject_incomplete: true,
      manage_organisation: true,
      export_reports: true,
      view_user_activity: true,
      view_audit_history: true,
      manage_admin_settings: true,
    },
    super_admin: {
      view_company_dashboard: true,
      create_tasks: true,
      edit_any_task: true,
      delete_tasks: true,
      manage_recurring: true,
      approve_tasks: true,
      reject_incomplete: true,
      manage_organisation: true,
      export_reports: true,
      view_user_activity: true,
      view_audit_history: true,
      manage_admin_settings: true,
    },
    department_manager: {
      view_company_dashboard: false,
      create_tasks: true,
      edit_any_task: true,
      delete_tasks: false,
      manage_recurring: true,
      approve_tasks: true,
      reject_incomplete: true,
      manage_organisation: false,
      export_reports: true,
      view_user_activity: true,
      view_audit_history: false,
      manage_admin_settings: false,
    },
    team_leader: {
      view_company_dashboard: false,
      create_tasks: true,
      edit_any_task: false,
      delete_tasks: false,
      manage_recurring: true,
      approve_tasks: true,
      reject_incomplete: false,
      manage_organisation: false,
      export_reports: true,
      view_user_activity: false,
      view_audit_history: false,
      manage_admin_settings: false,
    },
    employee: {
      view_company_dashboard: false,
      create_tasks: true,
      edit_any_task: false,
      delete_tasks: false,
      manage_recurring: false,
      approve_tasks: false,
      reject_incomplete: false,
      manage_organisation: false,
      export_reports: false,
      view_user_activity: false,
      view_audit_history: false,
      manage_admin_settings: false,
    },
    reviewer: {
      view_company_dashboard: false,
      create_tasks: true,
      edit_any_task: false,
      delete_tasks: false,
      manage_recurring: false,
      approve_tasks: true,
      reject_incomplete: true,
      manage_organisation: false,
      export_reports: true,
      view_user_activity: false,
      view_audit_history: false,
      manage_admin_settings: false,
    },
  };
}

export function isPermissionLocked(role: UserRole, key: PermissionKey): boolean {
  return (
    key === 'manage_admin_settings' &&
    (role === 'director' || role === 'super_admin')
  );
}

export function toggleMatrixPermission(
  matrix: PermissionMatrix,
  role: UserRole,
  key: PermissionKey
): { ok: boolean; matrix: PermissionMatrix; error?: string } {
  if (isPermissionLocked(role, key) && matrix[role][key]) {
    return {
      ok: false,
      matrix,
      error: 'Director and Super Admin must retain Administration access in the demo matrix.',
    };
  }
  return {
    ok: true,
    matrix: {
      ...matrix,
      [role]: {
        ...matrix[role],
        [key]: !matrix[role][key],
      },
    },
  };
}

export function countEnabledPermissions(
  matrix: PermissionMatrix,
  role: UserRole
): number {
  return PERMISSION_DEFINITIONS.reduce(
    (sum, def) => sum + (matrix[role][def.key] ? 1 : 0),
    0
  );
}

export function sanitizePermissionMatrix(raw: unknown): PermissionMatrix {
  const merged = getDefaultPermissionMatrix();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return merged;
  }
  const parsed = raw as Record<string, unknown>;
  for (const role of ADMIN_ROLES_ORDER) {
    const savedRole = parsed[role];
    if (!savedRole || typeof savedRole !== 'object' || Array.isArray(savedRole)) {
      continue;
    }
    const roleRecord = savedRole as Record<string, unknown>;
    for (const def of PERMISSION_DEFINITIONS) {
      if (typeof roleRecord[def.key] === 'boolean') {
        merged[role][def.key] = roleRecord[def.key] as boolean;
      }
    }
    if (isPermissionLocked(role, 'manage_admin_settings')) {
      merged[role].manage_admin_settings = true;
    }
  }
  return merged;
}

export function loadPermissionMatrix(): PermissionMatrix {
  const defaults = getDefaultPermissionMatrix();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(PERMISSION_MATRIX_KEY);
    if (!raw) return defaults;
    return sanitizePermissionMatrix(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

export function savePermissionMatrix(matrix: PermissionMatrix): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  try {
    window.localStorage.setItem(PERMISSION_MATRIX_KEY, JSON.stringify(matrix));
    return true;
  } catch {
    return false;
  }
}

export function getDefaultPerformanceScoring(): PerformanceScoringConfig {
  return {
    enabled: true,
    completionWeight: 40,
    onTimeWeight: 35,
    verificationWeight: 15,
    earlyWeight: 10,
    overduePenalty: 5,
    reworkPenalty: 3,
  };
}

export function getDefaultSystemSettings(): SystemSettings {
  return {
    companyName: COMPANY_NAME,
    companyDetails: 'Head Office · Operations & Manufacturing',
    appTitle: APP_NAME,
    dateFormat: 'DD/MM/YYYY',
    timeZone: 'Asia/Kolkata',
    defaultTaskCategory: 'Daily',
    defaultTaskPriority: 'Medium',
    defaultTaskDueTime: '17:00',
    dueSoonWarningDays: 2,
    requireReturnReason: true,
    allowMultiLevelApproval: true,
    performanceScoring: getDefaultPerformanceScoring(),
    forgotPasswordEnabled: true,
    employeePasswordChangeEnabled: true,
    maxFailedLoginAttempts: 5,
    lockoutMinutes: 15,
    backupRetentionDays: 90,
    auditRetentionDays: 365,
    updatedAt: 'Default Seed',
    updatedBy: 'System',
  };
}

export interface SystemSettingsErrors {
  companyName?: string;
  companyDetails?: string;
  appTitle?: string;
  defaultTaskDueTime?: string;
  dueSoonWarningDays?: string;
  scoringWeights?: string;
  scoringPenalties?: string;
  maxFailedLoginAttempts?: string;
  lockoutMinutes?: string;
  backupRetentionDays?: string;
  auditRetentionDays?: string;
}

const SECRET_LIKE_PATTERN =
  /(sk-[a-zA-Z0-9]{12,}|AIza[a-zA-Z0-9_-]{20,}|BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY|eyJ[a-zA-Z0-9_-]{12,}\.[a-zA-Z0-9_-]{12,})/i;

export function hasSecretLikeValue(value: string): boolean {
  return SECRET_LIKE_PATTERN.test(value);
}

export function validateSystemSettings(
  input: Omit<SystemSettings, 'updatedAt' | 'updatedBy'>
): SystemSettingsErrors {
  const errors: SystemSettingsErrors = {};
  if (!input.companyName.trim()) {
    errors.companyName = 'Company name is required.';
  } else if (hasSecretLikeValue(input.companyName)) {
    errors.companyName = 'Do not enter API keys, tokens, or secrets in Company Name.';
  }
  if (input.companyDetails && input.companyDetails.length > 240) {
    errors.companyDetails = 'Company details must be 240 characters or fewer.';
  } else if (input.companyDetails && hasSecretLikeValue(input.companyDetails)) {
    errors.companyDetails = 'Do not enter API keys, tokens, or secrets in Company Details.';
  }
  if (!input.appTitle.trim()) {
    errors.appTitle = 'Application title is required.';
  } else if (hasSecretLikeValue(input.appTitle)) {
    errors.appTitle = 'Do not enter API keys, tokens, or secrets in Application Title.';
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.defaultTaskDueTime)) {
    errors.defaultTaskDueTime = 'Enter a valid 24-hour time (HH:MM).';
  }
  if (
    !Number.isInteger(input.dueSoonWarningDays) ||
    input.dueSoonWarningDays < 1 ||
    input.dueSoonWarningDays > 14
  ) {
    errors.dueSoonWarningDays = 'Warning window must be between 1 and 14 days.';
  }
  const s = input.performanceScoring;
  if (s) {
    const weights = [s.completionWeight, s.onTimeWeight, s.verificationWeight, s.earlyWeight];
    const invalidWeight = weights.some((w) => !Number.isFinite(w) || w < 0 || w > 100);
    const weightSum = Math.round(weights.reduce((acc, w) => acc + w, 0) * 100) / 100;
    if (invalidWeight) {
      errors.scoringWeights = 'Each weight must be between 0% and 100%.';
    } else if (weightSum !== 100) {
      errors.scoringWeights = `Positive scoring weights must total 100% (currently ${weightSum}%).`;
    }
    if (
      !Number.isFinite(s.overduePenalty) ||
      s.overduePenalty < 0 ||
      s.overduePenalty > 25 ||
      !Number.isFinite(s.reworkPenalty) ||
      s.reworkPenalty < 0 ||
      s.reworkPenalty > 25
    ) {
      errors.scoringPenalties = 'Penalty points must be between 0 and 25 per task.';
    }
  }
  if (
    input.maxFailedLoginAttempts !== undefined &&
    (!Number.isInteger(input.maxFailedLoginAttempts) ||
      input.maxFailedLoginAttempts < 3 ||
      input.maxFailedLoginAttempts > 20)
  ) {
    errors.maxFailedLoginAttempts = 'Max failed login attempts must be between 3 and 20.';
  }
  if (
    input.lockoutMinutes !== undefined &&
    (!Number.isInteger(input.lockoutMinutes) ||
      input.lockoutMinutes < 1 ||
      input.lockoutMinutes > 1440)
  ) {
    errors.lockoutMinutes = 'Lockout duration must be between 1 and 1440 minutes.';
  }
  if (
    input.backupRetentionDays !== undefined &&
    (!Number.isInteger(input.backupRetentionDays) ||
      input.backupRetentionDays < 7 ||
      input.backupRetentionDays > 3650)
  ) {
    errors.backupRetentionDays = 'Backup retention must be between 7 and 3650 days.';
  }
  if (
    input.auditRetentionDays !== undefined &&
    (!Number.isInteger(input.auditRetentionDays) ||
      input.auditRetentionDays < 90 ||
      input.auditRetentionDays > 3650)
  ) {
    errors.auditRetentionDays = 'Audit log retention must be between 90 and 3650 days.';
  }
  return errors;
}

export function sanitizeSystemSettings(raw: unknown): SystemSettings {
  const defaults = getDefaultSystemSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const parsed = raw as Record<string, unknown>;
  const validCategories = ['Daily', 'Weekly', 'Monthly', 'Other'];
  const validPriorities = ['Low', 'Medium', 'High', 'Critical'];
  const validDateFormats = SYSTEM_DATE_FORMAT_OPTIONS.map((opt) => opt.value);
  const validTimeZones = SYSTEM_TIME_ZONE_OPTIONS.map((opt) => opt.value);
  const rawDetails =
    typeof parsed.companyDetails === 'string' && !hasSecretLikeValue(parsed.companyDetails)
      ? parsed.companyDetails.trim().slice(0, 240)
      : defaults.companyDetails;
  return {
    companyName:
      typeof parsed.companyName === 'string' &&
      parsed.companyName.trim() &&
      !hasSecretLikeValue(parsed.companyName)
        ? parsed.companyName
        : defaults.companyName,
    companyDetails: rawDetails,
    appTitle:
      typeof parsed.appTitle === 'string' &&
      parsed.appTitle.trim() &&
      !hasSecretLikeValue(parsed.appTitle)
        ? parsed.appTitle
        : defaults.appTitle,
    dateFormat:
      typeof parsed.dateFormat === 'string' &&
      validDateFormats.includes(parsed.dateFormat as SystemDateFormat)
        ? (parsed.dateFormat as SystemDateFormat)
        : defaults.dateFormat,
    timeZone:
      typeof parsed.timeZone === 'string' &&
      validTimeZones.includes(parsed.timeZone as SystemTimeZone)
        ? (parsed.timeZone as SystemTimeZone)
        : defaults.timeZone,
    defaultTaskCategory:
      typeof parsed.defaultTaskCategory === 'string' &&
      validCategories.includes(parsed.defaultTaskCategory)
        ? (parsed.defaultTaskCategory as SystemSettings['defaultTaskCategory'])
        : defaults.defaultTaskCategory,
    defaultTaskPriority:
      typeof parsed.defaultTaskPriority === 'string' &&
      validPriorities.includes(parsed.defaultTaskPriority)
        ? (parsed.defaultTaskPriority as SystemSettings['defaultTaskPriority'])
        : defaults.defaultTaskPriority,
    defaultTaskDueTime:
      typeof parsed.defaultTaskDueTime === 'string' &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.defaultTaskDueTime)
        ? parsed.defaultTaskDueTime
        : defaults.defaultTaskDueTime,
    dueSoonWarningDays:
      typeof parsed.dueSoonWarningDays === 'number' &&
      Number.isInteger(parsed.dueSoonWarningDays) &&
      parsed.dueSoonWarningDays >= 1 &&
      parsed.dueSoonWarningDays <= 14
        ? parsed.dueSoonWarningDays
        : defaults.dueSoonWarningDays,
    requireReturnReason:
      typeof parsed.requireReturnReason === 'boolean'
        ? parsed.requireReturnReason
        : defaults.requireReturnReason,
    allowMultiLevelApproval:
      typeof parsed.allowMultiLevelApproval === 'boolean'
        ? parsed.allowMultiLevelApproval
        : defaults.allowMultiLevelApproval,
    performanceScoring: sanitizePerformanceScoring(parsed.performanceScoring),
    forgotPasswordEnabled:
      typeof parsed.forgotPasswordEnabled === 'boolean'
        ? parsed.forgotPasswordEnabled
        : defaults.forgotPasswordEnabled,
    employeePasswordChangeEnabled:
      typeof parsed.employeePasswordChangeEnabled === 'boolean'
        ? parsed.employeePasswordChangeEnabled
        : defaults.employeePasswordChangeEnabled,
    maxFailedLoginAttempts:
      typeof parsed.maxFailedLoginAttempts === 'number' &&
      Number.isInteger(parsed.maxFailedLoginAttempts) &&
      parsed.maxFailedLoginAttempts >= 3 &&
      parsed.maxFailedLoginAttempts <= 20
        ? parsed.maxFailedLoginAttempts
        : defaults.maxFailedLoginAttempts,
    lockoutMinutes:
      typeof parsed.lockoutMinutes === 'number' &&
      Number.isInteger(parsed.lockoutMinutes) &&
      parsed.lockoutMinutes >= 1 &&
      parsed.lockoutMinutes <= 1440
        ? parsed.lockoutMinutes
        : defaults.lockoutMinutes,
    backupRetentionDays:
      typeof parsed.backupRetentionDays === 'number' &&
      Number.isInteger(parsed.backupRetentionDays) &&
      parsed.backupRetentionDays >= 7 &&
      parsed.backupRetentionDays <= 3650
        ? parsed.backupRetentionDays
        : defaults.backupRetentionDays,
    auditRetentionDays:
      typeof parsed.auditRetentionDays === 'number' &&
      Number.isInteger(parsed.auditRetentionDays) &&
      parsed.auditRetentionDays >= 90 &&
      parsed.auditRetentionDays <= 3650
        ? parsed.auditRetentionDays
        : defaults.auditRetentionDays,
    updatedAt:
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
        ? parsed.updatedAt
        : defaults.updatedAt,
    updatedBy:
      typeof parsed.updatedBy === 'string' && parsed.updatedBy.trim()
        ? parsed.updatedBy
        : defaults.updatedBy,
  };
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateWithSystemSetting(
  isoDate: string,
  dateFormat: SystemDateFormat = 'DD/MM/YYYY'
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const [, yyyy, mm, dd] = match;
  if (dateFormat === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  if (dateFormat === 'DD MMM YYYY') {
    const monthName = SHORT_MONTHS[Number(mm) - 1] ?? mm;
    return `${dd} ${monthName} ${yyyy}`;
  }
  return `${dd}/${mm}/${yyyy}`;
}

export function formatNowInTimeZone(
  timeZone: SystemTimeZone = 'Asia/Kolkata',
  now: Date = new Date()
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')} (${timeZone})`;
  } catch {
    return now.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function diffSystemSettings(
  prev: SystemSettings,
  next: SystemSettings
): { field: string; before: string; after: string }[] {
  const fields: { key: keyof SystemSettings; label: string }[] = [
    { key: 'companyName', label: 'Company Name' },
    { key: 'companyDetails', label: 'Company Details' },
    { key: 'appTitle', label: 'App Title' },
    { key: 'dateFormat', label: 'Date Format' },
    { key: 'timeZone', label: 'Time Zone' },
    { key: 'defaultTaskCategory', label: 'Default Category' },
    { key: 'defaultTaskPriority', label: 'Default Priority' },
    { key: 'defaultTaskDueTime', label: 'Default Due Time' },
    { key: 'dueSoonWarningDays', label: 'Due-Soon Days' },
    { key: 'requireReturnReason', label: 'Return Reason Required' },
    { key: 'allowMultiLevelApproval', label: 'Multi-Level Approval' },
    { key: 'forgotPasswordEnabled', label: 'Forgot Password' },
    { key: 'employeePasswordChangeEnabled', label: 'Self Password Change' },
    { key: 'maxFailedLoginAttempts', label: 'Max Failed Logins' },
    { key: 'lockoutMinutes', label: 'Lockout Minutes' },
    { key: 'backupRetentionDays', label: 'Backup Retention (Days)' },
    { key: 'auditRetentionDays', label: 'Audit Retention (Days)' },
  ];
  const changes: { field: string; before: string; after: string }[] = [];
  for (const { key, label } of fields) {
    const before = String(prev[key] ?? '');
    const after = String(next[key] ?? '');
    if (before !== after) {
      changes.push({ field: label, before: before || '—', after: after || '—' });
    }
  }
  const prevScoring = JSON.stringify(prev.performanceScoring ?? {});
  const nextScoring = JSON.stringify(next.performanceScoring ?? {});
  if (prevScoring !== nextScoring) {
    changes.push({
      field: 'Performance Scoring',
      before: `${prev.performanceScoring?.enabled ? 'On' : 'Off'} (${prev.performanceScoring?.completionWeight ?? 40}/${prev.performanceScoring?.onTimeWeight ?? 35}/${prev.performanceScoring?.verificationWeight ?? 15}/${prev.performanceScoring?.earlyWeight ?? 10})`,
      after: `${next.performanceScoring?.enabled ? 'On' : 'Off'} (${next.performanceScoring?.completionWeight ?? 40}/${next.performanceScoring?.onTimeWeight ?? 35}/${next.performanceScoring?.verificationWeight ?? 15}/${next.performanceScoring?.earlyWeight ?? 10})`,
    });
  }
  return changes;
}

function sanitizePerformanceScoring(raw: unknown): PerformanceScoringConfig {
  const defaults = getDefaultPerformanceScoring();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const p = raw as Record<string, unknown>;
  const validWeight = (val: unknown, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 100
      ? Math.round(val)
      : fallback;
  const validPenalty = (val: unknown, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 25
      ? Math.round(val)
      : fallback;

  const completionWeight = validWeight(p.completionWeight, defaults.completionWeight);
  const onTimeWeight = validWeight(p.onTimeWeight, defaults.onTimeWeight);
  const verificationWeight = validWeight(p.verificationWeight, defaults.verificationWeight);
  const earlyWeight = validWeight(p.earlyWeight, defaults.earlyWeight);
  const sum = completionWeight + onTimeWeight + verificationWeight + earlyWeight;

  return {
    enabled: typeof p.enabled === 'boolean' ? p.enabled : defaults.enabled,
    completionWeight: sum === 100 ? completionWeight : defaults.completionWeight,
    onTimeWeight: sum === 100 ? onTimeWeight : defaults.onTimeWeight,
    verificationWeight: sum === 100 ? verificationWeight : defaults.verificationWeight,
    earlyWeight: sum === 100 ? earlyWeight : defaults.earlyWeight,
    overduePenalty: validPenalty(p.overduePenalty, defaults.overduePenalty),
    reworkPenalty: validPenalty(p.reworkPenalty, defaults.reworkPenalty),
  };
}

export function loadSystemSettings(): SystemSettings {
  const defaults = getDefaultSystemSettings();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(SYSTEM_SETTINGS_KEY);
    if (!raw) return defaults;
    return sanitizeSystemSettings(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

export function saveSystemSettings(settings: SystemSettings): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  try {
    window.localStorage.setItem(SYSTEM_SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function getRoleAccountSummaries(
  dataset: DemoDataset,
  matrix: PermissionMatrix
): RoleAccountSummary[] {
  const demoByRole = new Map(DEMO_USERS.map((u) => [u.role, u]));

  return ROLE_SIMULATION_MATRIX.map((spec) => {
    const roleEmps = dataset.employees.filter((e) => e.role === spec.role);
    const demoUser = demoByRole.get(spec.role);
    return {
      role: spec.role,
      label: spec.label,
      primaryDashboard: spec.primaryDashboard,
      scopeNote: spec.scopeNote,
      demoEmail: demoUser?.email ?? '—',
      demoUserName: demoUser?.name ?? '—',
      employeeCount: roleEmps.length,
      activeEmployeeCount: roleEmps.filter((e) => e.active).length,
      enabledPermissions: countEnabledPermissions(matrix, spec.role),
      totalPermissions: PERMISSION_DEFINITIONS.length,
    };
  });
}

export function appendAdminAuditEvent(
  dataset: DemoDataset,
  event: {
    action: string;
    detail: string;
    actorId: string;
    actorName: string;
    departmentId?: string;
    timestamp: string;
  }
): DemoDataset {
  return {
    ...dataset,
    activities: [
      {
        id: `ACT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actorId: event.actorId,
        actorName: event.actorName,
        departmentId: event.departmentId,
        action: event.action,
        detail: event.detail,
        timestamp: event.timestamp,
      },
      ...dataset.activities,
    ],
  };
}

export const PERMISSION_POLICY_KEY = 'dusad_taskpad_permission_policy_v1';

export const PERMISSION_SCOPE_OPTIONS: {
  value: PermissionScopeLevel;
  label: string;
  description: string;
}[] = [
  { value: 'company', label: 'Company', description: 'Unrestricted company-wide oversight across departments.' },
  { value: 'department', label: 'Department', description: 'Scoped to assigned department records.' },
  { value: 'sub_department', label: 'Sub-Department', description: 'Scoped to specific sub-department within a department.' },
  { value: 'team', label: 'Team', description: 'Scoped to direct team reports.' },
  { value: 'employee', label: 'Employee', description: 'Scoped to self and specifically assigned staff.' },
  { value: 'assigned_task', label: 'Assigned Task', description: 'Scoped strictly to tasks assigned to or reviewed by the user.' },
];

export function hasRolePermission(
  role: UserRole,
  key: PermissionKey,
  matrix: PermissionMatrix
): boolean {
  return Boolean(matrix[role]?.[key]);
}

export function getDefaultPermissionPolicy(): PermissionPolicyConfig {
  return {
    roleScopes: {
      director: 'company',
      super_admin: 'company',
      department_manager: 'department',
      team_leader: 'team',
      reviewer: 'assigned_task',
      employee: 'assigned_task',
    },
    allowCrossDepartmentAssignment: true,
    receivingManagerMonitorsCrossDept: true,
    delegationEnabled: false,
    delegationNote: 'No active temporary delegation configured (demo placeholder).',
    updatedAt: 'Default Seed',
    updatedBy: 'System',
  };
}

export function sanitizePermissionPolicy(raw: unknown): PermissionPolicyConfig {
  const defaults = getDefaultPermissionPolicy();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const parsed = raw as Record<string, unknown>;
  const validScopes = new Set<PermissionScopeLevel>(
    PERMISSION_SCOPE_OPTIONS.map((o) => o.value)
  );
  const roleScopes: Record<UserRole, PermissionScopeLevel> = { ...defaults.roleScopes };
  if (parsed.roleScopes && typeof parsed.roleScopes === 'object' && !Array.isArray(parsed.roleScopes)) {
    const rawScopes = parsed.roleScopes as Record<string, unknown>;
    for (const role of ADMIN_ROLES_ORDER) {
      const candidate = rawScopes[role];
      if (typeof candidate === 'string' && validScopes.has(candidate as PermissionScopeLevel)) {
        roleScopes[role] = candidate as PermissionScopeLevel;
      }
    }
  }
  return {
    roleScopes,
    allowCrossDepartmentAssignment:
      typeof parsed.allowCrossDepartmentAssignment === 'boolean'
        ? parsed.allowCrossDepartmentAssignment
        : defaults.allowCrossDepartmentAssignment,
    receivingManagerMonitorsCrossDept:
      typeof parsed.receivingManagerMonitorsCrossDept === 'boolean'
        ? parsed.receivingManagerMonitorsCrossDept
        : defaults.receivingManagerMonitorsCrossDept,
    delegationEnabled:
      typeof parsed.delegationEnabled === 'boolean'
        ? parsed.delegationEnabled
        : defaults.delegationEnabled,
    delegationNote:
      typeof parsed.delegationNote === 'string'
        ? parsed.delegationNote
        : defaults.delegationNote,
    updatedAt:
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
        ? parsed.updatedAt
        : defaults.updatedAt,
    updatedBy:
      typeof parsed.updatedBy === 'string' && parsed.updatedBy.trim()
        ? parsed.updatedBy
        : defaults.updatedBy,
  };
}

export function loadPermissionPolicy(): PermissionPolicyConfig {
  const defaults = getDefaultPermissionPolicy();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(PERMISSION_POLICY_KEY);
    if (!raw) return defaults;
    return sanitizePermissionPolicy(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

export function savePermissionPolicy(policy: PermissionPolicyConfig): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  try {
    window.localStorage.setItem(PERMISSION_POLICY_KEY, JSON.stringify(policy));
    return true;
  } catch {
    return false;
  }
}

