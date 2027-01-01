/**
 * DUSAD TASKPAD — Live Supabase Templates, Linked Documents, Notifications & Settings Sync (Cutover Phase C)
 *
 * Strictly enforces PostgreSQL Row Level Security (`0002_rls_and_storage_policies.sql`)
 * and zero-DELETE grants (`0003_grants_and_permission_matrix.sql`):
 *  - Singleton config tables (`system_settings`, `permission_policy`, `operations_state`)
 *    have UPDATE-only RLS policies, so writes use `.update().eq('id', 'global')`.
 *  - `linked_documents` has INSERT-only RLS; edits/removals surface honest local-only notices.
 *  - `notifications` has SELECT/UPDATE-own RLS; server-side creation requires triggers/Edge Functions.
 *  - Template deletion pauses (`active = false`) in Supabase rather than issuing DELETE.
 */

import type {
  DemoDataset,
  LinkedDocumentRecord,
  NotificationRecord,
  OperationsStateRecord,
  PermissionPolicyConfig,
  RecurringTemplateRecord,
  TaskTemplateRecord,
  UserRole,
} from '../../types/domain';
import type { PermissionKey, PermissionMatrix, SystemSettings } from '../../utils/admin';
import type { NotificationPrefs } from '../../utils/communication';
import { sanitizeCompanyAuthPolicy } from '../../utils/companyAuth';
import { getSupabaseClient } from './client';
import { fromPgTimestamptz, toPgDate, toPgTimestamptz } from './mappers';
import { getActiveSupabaseAuthUser, type SupabaseSyncResult } from './service';

/* -------------------------------------------------------------------------- */
/* Row Types                                                                  */
/* -------------------------------------------------------------------------- */

export interface RecurringTemplateRow {
  id: string;
  title: string;
  description: string | null;
  department_id: string;
  sub_department: string | null;
  assignee_id: string;
  category: RecurringTemplateRecord['category'];
  frequency: RecurringTemplateRecord['frequency'];
  next_occurrence: string;
  due_time: string;
  active: boolean;
}

export interface TaskTemplateRow {
  id: string;
  title: string;
  instructions: string;
  department_id: string;
  sub_department: string | null;
  category: TaskTemplateRecord['category'];
  task_type: string;
  priority: TaskTemplateRecord['priority'];
  default_assignee_id: string;
  default_reviewer_id: string;
  default_due_time: string;
  default_offset_days: number;
  approval_chain: string[];
  required_evidence: string;
  checklist_note: string | null;
  active: boolean;
  usage_count: number;
  created_by_id: string;
  updated_at?: string;
}

export interface LinkedDocumentRow {
  id: string;
  task_id: string;
  title: string;
  url: string;
  category: LinkedDocumentRecord['category'];
  note: string | null;
  added_by_id: string;
  added_by_name: string;
  created_at?: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  category: string;
  message: string;
  task_id: string | null;
  read: boolean;
  created_at?: string;
}

export interface PermissionMatrixRow {
  role: UserRole;
  permission_key: string;
  allowed: boolean;
  updated_by?: string | null;
}

export interface SystemSettingsRow {
  id: 'global';
  company_name: string;
  app_title: string;
  default_task_category: SystemSettings['defaultTaskCategory'];
  default_task_priority: SystemSettings['defaultTaskPriority'];
  default_task_due_time: string;
  due_soon_warning_days: number;
  require_return_reason: boolean;
  allow_multi_level_approval: boolean;
  performance_scoring: SystemSettings['performanceScoring'];
  forgot_password_enabled?: boolean;
  employee_password_change_enabled?: boolean;
  max_failed_login_attempts?: number;
  lockout_minutes?: number;
  updated_by: string | null;
  updated_at?: string;
}

export interface PermissionPolicyRow {
  id: 'global';
  role_scopes: PermissionPolicyConfig['roleScopes'];
  allow_cross_department_assignment: boolean;
  receiving_manager_monitors_cross_dept: boolean;
  delegation_enabled: boolean;
  delegation_note: string;
  updated_by: string | null;
  updated_at?: string;
}

export interface OperationsStateRow {
  id: 'global';
  workflow_rules: OperationsStateRecord['workflowRules'];
  announcements: OperationsStateRecord['announcements'];
  policies: OperationsStateRecord['policies'];
  objectives: OperationsStateRecord['objectives'];
  sla_config: OperationsStateRecord['slaConfig'];
  updated_at?: string;
}

/* -------------------------------------------------------------------------- */
/* Pure Lossless Mappers                                                      */
/* -------------------------------------------------------------------------- */

export function mapRecurringTemplateToRow(tpl: RecurringTemplateRecord): RecurringTemplateRow {
  return {
    id: tpl.id,
    title: tpl.title,
    description: tpl.description ?? null,
    department_id: tpl.departmentId,
    sub_department: tpl.subDepartment ?? null,
    assignee_id: tpl.assigneeId,
    category: tpl.category,
    frequency: tpl.frequency,
    next_occurrence: toPgDate(tpl.nextOccurrence) ?? tpl.nextOccurrence,
    due_time: tpl.dueTime,
    active: Boolean(tpl.active),
  };
}

export function mapRowToRecurringTemplate(row: RecurringTemplateRow): RecurringTemplateRecord {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    departmentId: row.department_id,
    subDepartment: row.sub_department ?? undefined,
    assigneeId: row.assignee_id,
    category: row.category,
    frequency: row.frequency,
    nextOccurrence: row.next_occurrence,
    dueTime: row.due_time,
    active: Boolean(row.active),
  };
}

export function mapTaskTemplateToRow(tpl: TaskTemplateRecord): TaskTemplateRow {
  const row: TaskTemplateRow = {
    id: tpl.id,
    title: tpl.title,
    instructions: tpl.instructions,
    department_id: tpl.departmentId,
    sub_department: tpl.subDepartment ?? null,
    category: tpl.category,
    task_type: tpl.taskType,
    priority: tpl.priority,
    default_assignee_id: tpl.defaultAssigneeId,
    default_reviewer_id: tpl.defaultReviewerId,
    default_due_time: tpl.defaultDueTime,
    default_offset_days: Math.max(0, Math.trunc(tpl.defaultOffsetDays)),
    approval_chain: [...(tpl.approvalChain ?? [])],
    required_evidence: tpl.requiredEvidence,
    checklist_note: tpl.checklistNote ?? null,
    active: Boolean(tpl.active),
    usage_count: Math.max(0, Math.trunc(tpl.usageCount)),
    created_by_id: tpl.createdById,
  };
  const updatedAt = toPgTimestamptz(tpl.updatedAt);
  if (updatedAt) row.updated_at = updatedAt;
  return row;
}

export function mapRowToTaskTemplate(row: TaskTemplateRow): TaskTemplateRecord {
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions,
    departmentId: row.department_id,
    subDepartment: row.sub_department ?? undefined,
    category: row.category,
    taskType: row.task_type,
    priority: row.priority,
    defaultAssigneeId: row.default_assignee_id,
    defaultReviewerId: row.default_reviewer_id,
    defaultDueTime: row.default_due_time,
    defaultOffsetDays: Number(row.default_offset_days ?? 0),
    approvalChain: [...(row.approval_chain ?? [])],
    requiredEvidence: row.required_evidence,
    checklistNote: row.checklist_note ?? undefined,
    active: Boolean(row.active),
    usageCount: Number(row.usage_count ?? 0),
    createdById: row.created_by_id,
    updatedAt: fromPgTimestamptz(row.updated_at) ?? '',
  };
}

export function mapLinkedDocumentToRow(doc: LinkedDocumentRecord): LinkedDocumentRow {
  return {
    id: doc.id,
    task_id: doc.taskId,
    title: doc.title,
    url: doc.url,
    category: doc.category,
    note: doc.note ?? null,
    added_by_id: doc.addedById,
    added_by_name: doc.addedByName,
    created_at: toPgTimestamptz(doc.createdAt) ?? new Date().toISOString(),
  };
}

export function mapRowToLinkedDocument(row: LinkedDocumentRow): LinkedDocumentRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    url: row.url,
    category: row.category,
    note: row.note ?? undefined,
    addedById: row.added_by_id,
    addedByName: row.added_by_name,
    createdAt: fromPgTimestamptz(row.created_at) ?? '',
  };
}

export function mapRowToNotification(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    message: row.message,
    taskId: row.task_id ?? undefined,
    read: Boolean(row.read),
    createdAt: fromPgTimestamptz(row.created_at) ?? '',
  };
}

export function mapSystemSettingsToRow(settings: SystemSettings): SystemSettingsRow {
  const authPolicy = sanitizeCompanyAuthPolicy({
    forgotPasswordEnabled: settings.forgotPasswordEnabled,
    employeePasswordChangeEnabled: settings.employeePasswordChangeEnabled,
    maxFailedLoginAttempts: settings.maxFailedLoginAttempts,
    lockoutMinutes: settings.lockoutMinutes,
  });
  return {
    id: 'global',
    company_name: settings.companyName,
    app_title: settings.appTitle,
    default_task_category: settings.defaultTaskCategory,
    default_task_priority: settings.defaultTaskPriority,
    default_task_due_time: settings.defaultTaskDueTime,
    due_soon_warning_days: Math.max(0, Math.trunc(settings.dueSoonWarningDays)),
    require_return_reason: Boolean(settings.requireReturnReason),
    allow_multi_level_approval: Boolean(settings.allowMultiLevelApproval),
    performance_scoring: settings.performanceScoring,
    forgot_password_enabled: authPolicy.forgotPasswordEnabled,
    employee_password_change_enabled: authPolicy.employeePasswordChangeEnabled,
    max_failed_login_attempts: authPolicy.maxFailedLoginAttempts,
    lockout_minutes: authPolicy.lockoutMinutes,
    updated_by: settings.updatedBy || null,
  };
}

const AUTH_POLICY_COLUMN_NAMES = [
  'forgot_password_enabled',
  'employee_password_change_enabled',
  'max_failed_login_attempts',
  'lockout_minutes',
] as const;

export function isMissingAuthPolicyColumnError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const message = String(err.message ?? '').toLowerCase();
  const isMissingColCode =
    code === '42703' ||
    code === 'PGRST204' ||
    message.includes('schema cache') ||
    message.includes('does not exist');
  if (!isMissingColCode) return false;
  return AUTH_POLICY_COLUMN_NAMES.some((col) => message.includes(col));
}

export function mapRowToSystemSettings(
  row: SystemSettingsRow,
  fallback: SystemSettings
): SystemSettings {
  return {
    companyName: row.company_name || fallback.companyName,
    appTitle: row.app_title || fallback.appTitle,
    defaultTaskCategory: row.default_task_category ?? fallback.defaultTaskCategory,
    defaultTaskPriority: row.default_task_priority ?? fallback.defaultTaskPriority,
    defaultTaskDueTime: row.default_task_due_time || fallback.defaultTaskDueTime,
    dueSoonWarningDays:
      typeof row.due_soon_warning_days === 'number'
        ? row.due_soon_warning_days
        : fallback.dueSoonWarningDays,
    requireReturnReason: Boolean(row.require_return_reason),
    allowMultiLevelApproval: Boolean(row.allow_multi_level_approval),
    performanceScoring: {
      ...fallback.performanceScoring,
      ...(row.performance_scoring ?? {}),
    },
    forgotPasswordEnabled:
      typeof row.forgot_password_enabled === 'boolean'
        ? row.forgot_password_enabled
        : fallback.forgotPasswordEnabled,
    employeePasswordChangeEnabled:
      typeof row.employee_password_change_enabled === 'boolean'
        ? row.employee_password_change_enabled
        : fallback.employeePasswordChangeEnabled,
    maxFailedLoginAttempts:
      typeof row.max_failed_login_attempts === 'number'
        ? row.max_failed_login_attempts
        : fallback.maxFailedLoginAttempts,
    lockoutMinutes:
      typeof row.lockout_minutes === 'number'
        ? row.lockout_minutes
        : fallback.lockoutMinutes,
    updatedBy: row.updated_by ?? fallback.updatedBy,
    updatedAt: fromPgTimestamptz(row.updated_at) ?? fallback.updatedAt,
  };
}

export function mapPermissionPolicyToRow(policy: PermissionPolicyConfig): PermissionPolicyRow {
  return {
    id: 'global',
    role_scopes: policy.roleScopes,
    allow_cross_department_assignment: Boolean(policy.allowCrossDepartmentAssignment),
    receiving_manager_monitors_cross_dept: Boolean(policy.receivingManagerMonitorsCrossDept),
    delegation_enabled: Boolean(policy.delegationEnabled),
    delegation_note: policy.delegationNote ?? '',
    updated_by: policy.updatedBy || null,
  };
}

export function mapRowToPermissionPolicy(
  row: PermissionPolicyRow,
  fallback: PermissionPolicyConfig
): PermissionPolicyConfig {
  return {
    roleScopes: { ...fallback.roleScopes, ...(row.role_scopes ?? {}) },
    allowCrossDepartmentAssignment: Boolean(row.allow_cross_department_assignment),
    receivingManagerMonitorsCrossDept: Boolean(row.receiving_manager_monitors_cross_dept),
    delegationEnabled: Boolean(row.delegation_enabled),
    delegationNote: row.delegation_note ?? '',
    updatedBy: row.updated_by ?? fallback.updatedBy,
    updatedAt: fromPgTimestamptz(row.updated_at) ?? fallback.updatedAt,
  };
}

export function mapPermissionMatrixToRows(
  matrix: PermissionMatrix,
  updatedBy: string
): PermissionMatrixRow[] {
  const rows: PermissionMatrixRow[] = [];
  for (const role of Object.keys(matrix) as UserRole[]) {
    const perms = matrix[role];
    for (const key of Object.keys(perms) as PermissionKey[]) {
      rows.push({
        role,
        permission_key: key,
        allowed: Boolean(perms[key]),
        updated_by: updatedBy,
      });
    }
  }
  return rows;
}

export function mergePermissionMatrixRows(
  base: PermissionMatrix,
  rows: PermissionMatrixRow[]
): PermissionMatrix {
  const next: PermissionMatrix = {
    director: { ...base.director },
    super_admin: { ...base.super_admin },
    department_manager: { ...base.department_manager },
    team_leader: { ...base.team_leader },
    employee: { ...base.employee },
    reviewer: { ...base.reviewer },
  };
  for (const row of rows) {
    if (next[row.role] && row.permission_key in next[row.role]) {
      next[row.role][row.permission_key as PermissionKey] = Boolean(row.allowed);
    }
  }
  return next;
}

export function mapOperationsStateToRow(state: OperationsStateRecord): OperationsStateRow {
  return {
    id: 'global',
    workflow_rules: state.workflowRules,
    announcements: state.announcements,
    policies: state.policies,
    objectives: state.objectives,
    sla_config: state.slaConfig,
  };
}

export function mapRowToOperationsState(
  row: OperationsStateRow,
  fallback: OperationsStateRecord
): OperationsStateRecord {
  return {
    workflowRules: Array.isArray(row.workflow_rules) ? row.workflow_rules : fallback.workflowRules,
    announcements: Array.isArray(row.announcements) ? row.announcements : fallback.announcements,
    policies: Array.isArray(row.policies) ? row.policies : fallback.policies,
    objectives: Array.isArray(row.objectives) ? row.objectives : fallback.objectives,
    slaConfig: row.sla_config && Object.keys(row.sla_config).length > 0
      ? { ...fallback.slaConfig, ...row.sla_config }
      : fallback.slaConfig,
  };
}

/* -------------------------------------------------------------------------- */
/* Non-Destructive Dataset Merger                                             */
/* -------------------------------------------------------------------------- */

function mergeById<T extends { id: string }>(localItems: T[] = [], liveItems: T[] = []): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) map.set(item.id, item);
  for (const item of liveItems) map.set(item.id, item);
  return Array.from(map.values());
}

export function mergeWorkspaceSnapshotIntoDataset(
  dataset: DemoDataset,
  snapshot: {
    recurringTemplates?: RecurringTemplateRecord[];
    taskTemplates?: TaskTemplateRecord[];
    linkedDocuments?: LinkedDocumentRecord[];
    notifications?: NotificationRecord[];
  }
): DemoDataset {
  return {
    ...dataset,
    recurringTemplates: snapshot.recurringTemplates
      ? mergeById(dataset.recurringTemplates, snapshot.recurringTemplates)
      : dataset.recurringTemplates,
    taskTemplates: snapshot.taskTemplates
      ? mergeById(dataset.taskTemplates ?? [], snapshot.taskTemplates)
      : dataset.taskTemplates,
    linkedDocuments: snapshot.linkedDocuments
      ? mergeById(dataset.linkedDocuments ?? [], snapshot.linkedDocuments)
      : dataset.linkedDocuments,
    notifications: snapshot.notifications
      ? mergeById(dataset.notifications, snapshot.notifications)
      : dataset.notifications,
  };
}

/* -------------------------------------------------------------------------- */
/* Live RLS-Enforced Reads & Writes                                           */
/* -------------------------------------------------------------------------- */

export interface LiveWorkspaceSnapshotResult {
  ok: boolean;
  reason?: 'not_configured' | 'no_session' | 'error';
  recurringTemplates: RecurringTemplateRecord[];
  taskTemplates: TaskTemplateRecord[];
  linkedDocuments: LinkedDocumentRecord[];
  notifications: NotificationRecord[];
  permissionMatrixRows: PermissionMatrixRow[];
  systemSettingsRow: SystemSettingsRow | null;
  permissionPolicyRow: PermissionPolicyRow | null;
  operationsStateRow: OperationsStateRow | null;
  notificationPrefs: Partial<NotificationPrefs> | null;
  error?: string;
}

export async function fetchLiveWorkspaceSnapshot(
  employeeId?: string | null
): Promise<LiveWorkspaceSnapshotResult> {
  const empty: LiveWorkspaceSnapshotResult = {
    ok: false,
    recurringTemplates: [],
    taskTemplates: [],
    linkedDocuments: [],
    notifications: [],
    permissionMatrixRows: [],
    systemSettingsRow: null,
    permissionPolicyRow: null,
    operationsStateRow: null,
    notificationPrefs: null,
  };
  const client = getSupabaseClient();
  if (!client) return { ...empty, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { ...empty, reason: 'no_session' };

  try {
    const [
      recRes,
      tplRes,
      docRes,
      notifRes,
      permRes,
      settingsRes,
      policyRes,
      opsRes,
      prefsRes,
    ] = await Promise.all([
      client.from('recurring_templates').select('*').order('next_occurrence', { ascending: true }),
      client.from('task_templates').select('*').order('updated_at', { ascending: false }),
      client.from('linked_documents').select('*').order('created_at', { ascending: false }),
      client.from('notifications').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('permission_matrix').select('role, permission_key, allowed, updated_by'),
      client.from('system_settings').select('*').eq('id', 'global').maybeSingle(),
      client.from('permission_policy').select('*').eq('id', 'global').maybeSingle(),
      client.from('operations_state').select('*').eq('id', 'global').maybeSingle(),
      employeeId
        ? client
            .from('notification_prefs')
            .select('prefs')
            .eq('employee_id', employeeId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const firstErr =
      recRes.error ??
      tplRes.error ??
      docRes.error ??
      notifRes.error ??
      permRes.error ??
      settingsRes.error ??
      policyRes.error ??
      opsRes.error ??
      prefsRes.error;

    return {
      ok: true,
      recurringTemplates: ((recRes.data ?? []) as RecurringTemplateRow[]).map(
        mapRowToRecurringTemplate
      ),
      taskTemplates: ((tplRes.data ?? []) as TaskTemplateRow[]).map(mapRowToTaskTemplate),
      linkedDocuments: ((docRes.data ?? []) as LinkedDocumentRow[]).map(mapRowToLinkedDocument),
      notifications: ((notifRes.data ?? []) as NotificationRow[]).map(mapRowToNotification),
      permissionMatrixRows: (permRes.data ?? []) as PermissionMatrixRow[],
      systemSettingsRow: (settingsRes.data as SystemSettingsRow | null) ?? null,
      permissionPolicyRow: (policyRes.data as PermissionPolicyRow | null) ?? null,
      operationsStateRow: (opsRes.data as OperationsStateRow | null) ?? null,
      notificationPrefs:
        (prefsRes.data as { prefs?: Partial<NotificationPrefs> } | null)?.prefs ?? null,
      error: firstErr?.message,
    };
  } catch (err) {
    return {
      ...empty,
      reason: 'error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to load templates and workspace settings from Supabase.',
    };
  }
}

export async function syncRecurringTemplateToSupabase(
  tpl: RecurringTemplateRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('recurring_templates')
      .upsert(mapRecurringTemplateToRow(tpl));
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save recurring template to Supabase.',
    };
  }
}

export async function syncTaskTemplateToSupabase(
  tpl: TaskTemplateRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client.from('task_templates').upsert(mapTaskTemplateToRow(tpl));
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save task template to Supabase.',
    };
  }
}

export async function syncLinkedDocumentInsertToSupabase(
  doc: LinkedDocumentRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('linked_documents')
      .upsert(mapLinkedDocumentToRow(doc), { onConflict: 'id', ignoreDuplicates: true });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save linked document to Supabase.',
    };
  }
}

export async function syncNotificationReadToSupabase(
  notificationIds: string[],
  read: boolean
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  if (notificationIds.length === 0) return { synced: true };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('notifications')
      .update({ read })
      .in('id', notificationIds);
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not update notification status in Supabase.',
    };
  }
}

export async function syncNotificationPrefsToSupabase(
  employeeId: string,
  prefs: NotificationPrefs
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('notification_prefs')
      .upsert({ employee_id: employeeId, prefs }, { onConflict: 'employee_id' });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save notification preferences to Supabase.',
    };
  }
}

export async function syncPermissionMatrixRowToSupabase(
  row: PermissionMatrixRow
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('permission_matrix')
      .upsert(row, { onConflict: 'role,permission_key' });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not update permission matrix in Supabase.',
    };
  }
}

export async function syncFullPermissionMatrixToSupabase(
  matrix: PermissionMatrix,
  updatedBy: string
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('permission_matrix')
      .upsert(mapPermissionMatrixToRows(matrix, updatedBy), {
        onConflict: 'role,permission_key',
      });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not reset permission matrix in Supabase.',
    };
  }
}

export async function syncPermissionPolicyToSupabase(
  policy: PermissionPolicyConfig
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const row = mapPermissionPolicyToRow(policy);
    const { data, error } = await client
      .from('permission_policy')
      .update({
        role_scopes: row.role_scopes,
        allow_cross_department_assignment: row.allow_cross_department_assignment,
        receiving_manager_monitors_cross_dept: row.receiving_manager_monitors_cross_dept,
        delegation_enabled: row.delegation_enabled,
        delegation_note: row.delegation_note,
        updated_by: row.updated_by,
      })
      .eq('id', 'global')
      .select('id');
    if (error) return { synced: false, reason: 'error', error: error.message };
    if (!data || data.length === 0) {
      return {
        synced: false,
        reason: 'error',
        error: 'Global permission_policy row is not seeded yet in Supabase.',
      };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save permission policy to Supabase.',
    };
  }
}

export async function syncSystemSettingsToSupabase(
  settings: SystemSettings
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const row = mapSystemSettingsToRow(settings);
    const baseUpdate = {
      company_name: row.company_name,
      app_title: row.app_title,
      default_task_category: row.default_task_category,
      default_task_priority: row.default_task_priority,
      default_task_due_time: row.default_task_due_time,
      due_soon_warning_days: row.due_soon_warning_days,
      require_return_reason: row.require_return_reason,
      allow_multi_level_approval: row.allow_multi_level_approval,
      performance_scoring: row.performance_scoring,
      updated_by: row.updated_by,
    };
    const fullUpdate = {
      ...baseUpdate,
      forgot_password_enabled: row.forgot_password_enabled,
      employee_password_change_enabled: row.employee_password_change_enabled,
      max_failed_login_attempts: row.max_failed_login_attempts,
      lockout_minutes: row.lockout_minutes,
    };
    const { data, error } = await client
      .from('system_settings')
      .update(fullUpdate)
      .eq('id', 'global')
      .select('id');
    if (error) {
      if (isMissingAuthPolicyColumnError(error)) {
        const retry = await client
          .from('system_settings')
          .update(baseUpdate)
          .eq('id', 'global')
          .select('id');
        if (retry.error) {
          return { synced: false, reason: 'error', error: retry.error.message };
        }
        return {
          synced: false,
          reason: 'error',
          error:
            'General settings synced, but login policy requires applying database migration 0005 in Supabase.',
        };
      }
      return { synced: false, reason: 'error', error: error.message };
    }
    if (!data || data.length === 0) {
      return {
        synced: false,
        reason: 'error',
        error: 'Global system_settings row is not seeded yet in Supabase.',
      };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save system settings to Supabase.',
    };
  }
}

export async function syncOperationsStateToSupabase(
  state: OperationsStateRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const row = mapOperationsStateToRow(state);
    const { data, error } = await client
      .from('operations_state')
      .update({
        workflow_rules: row.workflow_rules,
        announcements: row.announcements,
        policies: row.policies,
        objectives: row.objectives,
        sla_config: row.sla_config,
      })
      .eq('id', 'global')
      .select('id');
    if (error) return { synced: false, reason: 'error', error: error.message };
    if (!data || data.length === 0) {
      return {
        synced: false,
        reason: 'error',
        error: 'Global operations_state row is not seeded yet in Supabase.',
      };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save operations settings to Supabase.',
    };
  }
}
