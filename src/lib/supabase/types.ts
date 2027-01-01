/**
 * DUSAD TASKPAD — Supabase Integration Architecture Types (Phase 1)
 *
 * Defines the backend adapter contract so the existing browser storage layer
 * can cleanly transition to Supabase PostgreSQL, Auth, Storage, and RLS in
 * Phase 7 without rewriting UI components.
 */

import type {
  ActivityLogRecord,
  DepartmentRecord,
  EmployeeRecord,
  TaskRecord,
  TaskSubtaskRecord,
  UserRole,
} from '../../types/domain';

export type DataBackendMode = 'local_browser' | 'supabase_ready' | 'invalid_config';

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseConnectionStatus {
  mode: DataBackendMode;
  configured: boolean;
  message: string;
  /** Clearly lists missing items awaiting Phase 7 connection (never leaks secret values). */
  awaitingItems: string[];
}

export interface DepartmentRow {
  id: string;
  name: string;
  active: boolean;
  manager_id: string | null;
  is_legacy_demo: boolean;
  restricted_at: string | null;
  restricted_by_id: string | null;
  source_ref: string | null;
  source_row_number: number | null;
}

export interface SubDepartmentRow {
  id: string;
  department_id: string;
  name: string;
  active: boolean;
  restricted_at: string | null;
  restricted_by_id: string | null;
  source_ref: string | null;
  source_row_number: number | null;
}

export interface DepartmentPermissionRow {
  department_id: string;
  role: UserRole;
  permission_key: string;
  allowed: boolean;
  updated_by_id: string | null;
}

export interface EmployeeRow {
  id: string;
  employee_code: string;
  login_id?: string | null;
  name: string;
  email: string | null;
  phone: string;
  department_id: string;
  sub_department: string | null;
  designation: string;
  role: UserRole;
  manager_id: string | null;
  team_leader_id: string | null;
  active: boolean;
  is_locked?: boolean;
  locked_at?: string | null;
  locked_reason?: string | null;
  locked_until?: string | null;
  failed_login_count?: number;
  must_change_password?: boolean;
  last_login_at?: string | null;
  password_changed_at?: string | null;
  archived: boolean;
  archived_at: string | null;
  archived_by_id: string | null;
  archive_reason: string | null;
  restored_at?: string | null;
  restored_by_id?: string | null;
  source_ref: string | null;
  source_row_number: number | null;
}

export interface TaskChecklistItemRow {
  id: string;
  task_id: string;
  title: string;
  description: string | null;
  sort_order: number;
  completed: boolean;
  completed_at: string | null;
  completed_by_id: string | null;
  completed_by_name: string | null;
  archived: boolean;
}

export interface TaskRow {
  id: string;
  title: string;
  instructions: string;
  department_id: string;
  sub_department: string | null;
  category: TaskRecord['category'];
  task_type: string | null;
  priority: TaskRecord['priority'];
  status: TaskRecord['status'];
  assignment_model: TaskRecord['assignmentModel'];
  creator_id: string;
  assignee_id: string;
  reviewer_id: string;
  approval_chain: string[];
  current_approval_stage: number;
  recurrence_frequency: NonNullable<TaskRecord['recurrenceFrequency']>;
  required_evidence: string | null;
  notes: string | null;
  start_date: string;
  due_date: string;
  due_time: string;
  submitted_at: string | null;
  completed_at: string | null;
  verified_approved: boolean;
  progress_percent: number;
  return_reason: string | null;
  closed_incomplete: boolean;
  rejected_reason: string | null;
  rejected_at?: string | null;
  rejected_by_id?: string | null;
  closed_by_id?: string | null;
  closed_by_name?: string | null;
  closed_date?: string | null;
  closed_time?: string | null;
  closure_status?: TaskRecord['closureStatus'] | null;
  closure_reason?: string | null;
  recurring_template_id?: string | null;
  source_template_id?: string | null;
  acceptance?: TaskRecord['acceptance'] | null;
  is_emergency?: boolean;
  emergency_reason?: string | null;
  emergency_flagged_by_name?: string | null;
  emergency_flagged_at?: string | null;
  archived: boolean;
  archived_at: string | null;
  archived_by_name: string | null;
  archive_reason: string | null;
  source_ref?: string | null;
  source_row_number?: number | null;
  updated_at?: string;
}

export interface TaskAdditionalAssigneeRow {
  task_id: string;
  employee_id: string;
}

export interface TaskDependencyRow {
  task_id: string;
  depends_on_task_id: string;
}

export type DbChecklistHistoryAction =
  | 'created'
  | 'edited'
  | 'completed'
  | 'reopened'
  | 'removed'
  | 'reordered';

export interface TaskChecklistHistoryRow {
  id?: string;
  task_id: string;
  checklist_item_id: string;
  action: DbChecklistHistoryAction;
  actor_id: string | null;
  actor_name: string;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at?: string;
}

export interface TaskApprovalStageHistoryRow {
  id: string;
  task_id: string;
  stage_index: number;
  stage_label: string;
  decision: 'approved' | 'returned' | 'closed_incomplete' | 'reopened';
  actor_id: string | null;
  actor_name: string;
  note: string | null;
  decided_at?: string;
}

export interface TaskClosureHistoryRow {
  id: string;
  task_id: string;
  closed_by_id: string | null;
  closed_by_name: string;
  closed_date: string;
  closed_time: string;
  closure_status: NonNullable<TaskRecord['closureStatus']>;
  closure_reason: string | null;
}

export interface TaskFieldChangeHistoryRow {
  id: string;
  task_id: string;
  editor_id: string | null;
  editor_name: string;
  reason: string | null;
  changes: Array<{ field: string; label: string; oldValue: string; newValue: string }>;
  changed_at?: string;
}

export interface TaskExtensionRequestRow {
  id: string;
  task_id: string;
  requested_by_id: string;
  requested_by_name: string;
  requested_at?: string;
  current_due_date: string;
  requested_due_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by_id: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
}

export interface TaskHandoverHistoryRow {
  id: string;
  task_id: string;
  from_employee_id: string;
  from_employee_name: string;
  to_employee_id: string;
  to_employee_name: string;
  reason: string;
  handed_over_by_id: string;
  handed_over_by_name: string;
  handed_over_at?: string;
}

export interface TaskDelayReasonRow {
  id: string;
  task_id: string;
  category: NonNullable<TaskRecord['delayReasons']>[number]['category'];
  detail: string;
  recorded_by_id: string;
  recorded_by_name: string;
  recorded_at?: string;
}

export interface TaskWorkEvidenceRow {
  id: string;
  task_id: string;
  label: string;
  reference: string;
  submitted_by_id: string;
  submitted_by_name: string;
  submitted_at?: string;
}

export interface TaskManagementNoteRow {
  id: string;
  task_id: string;
  body: string;
  author_id: string;
  author_name: string;
  created_at?: string;
}

export interface TaskAttachmentDbRow {
  id: string;
  task_id: string;
  name: string;
  size_bytes: number;
  mime_type: string;
  storage_bucket: string;
  storage_path: string;
  storage_provider?: 'supabase' | 'google_drive' | null;
  drive_file_id?: string | null;
  drive_folder_id?: string | null;
  drive_folder_path?: string | null;
  drive_web_view_link?: string | null;
  deleted_at?: string | null;
  uploaded_by_id: string;
  uploaded_by_name: string;
  uploaded_at?: string;
}

export interface TaskCommentRow {
  id: string;
  task_id: string;
  author_id: string;
  author_name: string;
  body: string;
  parent_comment_id: string | null;
  mentioned_employee_ids: string[];
  attachment_refs: Array<{
    attachmentId: string;
    name: string;
    storageKind?: 'localstorage' | 'indexeddb' | 'metadata' | 'supabase' | 'google_drive';
  }>;
  created_at?: string;
}

export interface ActivityLogRow {
  id: string;
  task_id: string | null;
  actor_id: string | null;
  actor_name: string;
  department_id: string | null;
  action: string;
  detail: string;
  timestamp?: string;
}

export interface DataRepositoryAdapter {
  readonly mode: DataBackendMode;
  listDepartments(): Promise<DepartmentRecord[]>;
  listEmployees(): Promise<EmployeeRecord[]>;
  listTasks(): Promise<TaskRecord[]>;
  listChecklistItems(taskId: string): Promise<TaskSubtaskRecord[]>;
  listActivityLogs(taskId?: string): Promise<ActivityLogRecord[]>;
}
