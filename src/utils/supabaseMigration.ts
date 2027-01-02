/**
 * DUSAD TASKPAD — Phase 15 Supabase → Firebase Firestore Migration Engine
 *
 * Pure, deterministic, zero-dependency planner, transformer, and reconciler
 * covering all 39 PostgreSQL tables defined across supabase/migrations/0001–0008.
 *
 * Safety guarantees:
 * - Zero plaintext passwords permitted anywhere (Option A).
 * - Preserves original record IDs, dates, ISO timestamps, and exact
 *   "Closed But Incomplete" status labels (never collapsed to Completed/On Hold).
 * - Separates employee PII (email, phone, exit metadata) into
 *   /employees/{employeeId}/private/contact.
 * - Maps legacy Supabase Storage attachments to storageProvider: 'supabase_legacy'
 *   until file bytes are verified in Google Drive.
 * - Chunks writes into ordered batches <= 450 docs (safely below Firestore's 500 cap).
 * - Reports orphan FK references, count mismatches, and blueprint gaps explicitly.
 */

export const MAX_FIRESTORE_BATCH_SIZE = 450;

export const CANONICAL_TASK_STATUSES = [
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
] as const;

export const BLUEPRINT_TASK_STATUS_MISMATCH = {
  supabaseAndAppStatuses: [...CANONICAL_TASK_STATUSES],
  blueprintCurrentStatuses: [
    'Not Started',
    'In Progress',
    'Waiting',
    'Submitted for Review',
    'Returned for Correction',
    'Completed',
    'Closed But Incomplete',
  ],
  actionRequired:
    'Update firebase-blueprint.json Task.status enum (and firestore.rules if checked) to the 8 canonical statuses before live import.',
} as const;

export type MigrationDomain =
  | 'org'
  | 'auth'
  | 'tasks'
  | 'history'
  | 'files'
  | 'comms'
  | 'config'
  | 'import'
  | 'audit';

export type MigrationStrategy =
  | 'direct'
  | 'split_pii'
  | 'embed_parent'
  | 'subcollection'
  | 'config_singleton'
  | 'private_auth';

export interface SupabaseTableMapping {
  schema: 'public' | 'private';
  table: string;
  domain: MigrationDomain;
  primaryKey: string;
  foreignKeys: { column: string; references: string }[];
  firestorePathTemplate: string;
  batchOrder: number;
  strategy: MigrationStrategy;
  blueprintEntity: string | null;
  blueprintGapNote?: string;
  containsPii?: boolean;
}

export const SUPABASE_TABLE_INVENTORY: readonly SupabaseTableMapping[] = [
  // Batch 1 — Organisation & Import Provenance Roots
  {
    schema: 'public',
    table: 'departments',
    domain: 'org',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'departments/{id}',
    batchOrder: 1,
    strategy: 'direct',
    blueprintEntity: 'Department',
  },
  {
    schema: 'public',
    table: 'sub_departments',
    domain: 'org',
    primaryKey: 'id',
    foreignKeys: [{ column: 'department_id', references: 'departments' }],
    firestorePathTemplate: 'subDepartments/{id}',
    batchOrder: 1,
    strategy: 'direct',
    blueprintEntity: 'SubDepartment',
  },
  {
    schema: 'public',
    table: 'import_batches',
    domain: 'import',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'importBatches/{id}',
    batchOrder: 1,
    strategy: 'direct',
    blueprintEntity: 'ImportBatch',
  },
  {
    schema: 'public',
    table: 'import_batch_records',
    domain: 'import',
    primaryKey: 'id',
    foreignKeys: [{ column: 'batch_id', references: 'import_batches' }],
    firestorePathTemplate: 'importBatches/{batch_id}/records/{id}',
    batchOrder: 2,
    strategy: 'subcollection',
    blueprintEntity: null,
    blueprintGapNote: 'Add ImportBatchRecord subcollection to firebase-blueprint.json before live import.',
  },

  // Batch 2 — Employees, Isolated PII, Auth Identities & Transfers
  {
    schema: 'public',
    table: 'employees',
    domain: 'org',
    primaryKey: 'id',
    foreignKeys: [{ column: 'department_id', references: 'departments' }],
    firestorePathTemplate: 'employees/{id} + employees/{id}/private/contact',
    batchOrder: 2,
    strategy: 'split_pii',
    blueprintEntity: 'Employee',
    containsPii: true,
  },
  {
    schema: 'private',
    table: 'company_auth_identities',
    domain: 'auth',
    primaryKey: 'login_id_normalized',
    foreignKeys: [{ column: 'employee_id', references: 'employees' }],
    firestorePathTemplate: 'authIdentities/{login_id_normalized}',
    batchOrder: 2,
    strategy: 'private_auth',
    blueprintEntity: 'AuthIdentity',
    containsPii: true,
  },
  {
    schema: 'public',
    table: 'employee_department_transfers',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'employee_id', references: 'employees' },
      { column: 'to_department_id', references: 'departments' },
    ],
    firestorePathTemplate: 'departmentTransfers/{id}',
    batchOrder: 2,
    strategy: 'direct',
    blueprintEntity: 'DepartmentTransfer',
  },

  // Batch 3 — Permissions, Settings & Templates
  {
    schema: 'public',
    table: 'permission_matrix',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'permissionMatrix/{id}',
    batchOrder: 3,
    strategy: 'direct',
    blueprintEntity: 'PermissionEntry',
  },
  {
    schema: 'public',
    table: 'department_permissions',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [{ column: 'department_id', references: 'departments' }],
    firestorePathTemplate: 'departmentPermissions/{id}',
    batchOrder: 3,
    strategy: 'direct',
    blueprintEntity: 'PermissionEntry',
  },
  {
    schema: 'public',
    table: 'permission_policy',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/permissionPolicy',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: null,
    blueprintGapNote: 'Add permissionPolicy document schema under /systemSettings.',
  },
  {
    schema: 'public',
    table: 'system_settings',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/global',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: 'SystemSettings',
  },
  {
    schema: 'public',
    table: 'calendar_config',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/calendarConfig',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: null,
    blueprintGapNote: 'Add calendarConfig document schema under /systemSettings.',
  },
  {
    schema: 'public',
    table: 'notification_prefs',
    domain: 'comms',
    primaryKey: 'employee_id',
    foreignKeys: [{ column: 'employee_id', references: 'employees' }],
    firestorePathTemplate: 'employees/{employee_id}/private/notificationPrefs',
    batchOrder: 3,
    strategy: 'subcollection',
    blueprintEntity: null,
    blueprintGapNote: 'Add notificationPrefs subcollection schema under /employees/{employeeId}/private.',
  },
  {
    schema: 'public',
    table: 'notification_channels',
    domain: 'comms',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/notificationChannels',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: null,
    blueprintGapNote: 'Add notificationChannels document schema under /systemSettings.',
  },
  {
    schema: 'public',
    table: 'escalation_rules',
    domain: 'comms',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/escalationRules_{id}',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: null,
    blueprintGapNote: 'Add escalationRules collection or /systemSettings doc schema.',
  },
  {
    schema: 'public',
    table: 'operations_state',
    domain: 'config',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'systemSettings/operationsState',
    batchOrder: 3,
    strategy: 'config_singleton',
    blueprintEntity: null,
    blueprintGapNote: 'Add operationsState document schema under /systemSettings.',
  },
  {
    schema: 'public',
    table: 'recurring_templates',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'department_id', references: 'departments' },
      { column: 'assignee_id', references: 'employees' },
    ],
    firestorePathTemplate: 'recurringTemplates/{id}',
    batchOrder: 3,
    strategy: 'direct',
    blueprintEntity: 'RecurringTemplate',
  },
  {
    schema: 'public',
    table: 'task_templates',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [{ column: 'department_id', references: 'departments' }],
    firestorePathTemplate: 'taskTemplates/{id}',
    batchOrder: 3,
    strategy: 'direct',
    blueprintEntity: 'TaskTemplate',
  },

  // Batch 4 — Core Tasks & Relations
  {
    schema: 'public',
    table: 'tasks',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'department_id', references: 'departments' },
      { column: 'creator_id', references: 'employees' },
      { column: 'assignee_id', references: 'employees' },
      { column: 'reviewer_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{id}',
    batchOrder: 4,
    strategy: 'direct',
    blueprintEntity: 'Task',
    blueprintGapNote: 'Align Task.status enum in firebase-blueprint.json with all 8 canonical statuses.',
  },
  {
    schema: 'public',
    table: 'task_additional_assignees',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'employee_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id} (field: additionalAssigneeIds)',
    batchOrder: 4,
    strategy: 'embed_parent',
    blueprintEntity: 'Task',
  },
  {
    schema: 'public',
    table: 'task_dependencies',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'depends_on_task_id', references: 'tasks' },
    ],
    firestorePathTemplate: 'tasks/{task_id} (field: dependencyTaskIds)',
    batchOrder: 4,
    strategy: 'embed_parent',
    blueprintEntity: 'Task',
  },

  // Batch 5 — Task Subcollections, History, Files & Discussion
  {
    schema: 'public',
    table: 'task_checklist_items',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [{ column: 'task_id', references: 'tasks' }],
    firestorePathTemplate: 'tasks/{task_id}/checklists/{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskChecklistItem',
  },
  {
    schema: 'public',
    table: 'task_checklist_history',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [{ column: 'task_id', references: 'tasks' }],
    firestorePathTemplate: 'tasks/{task_id}/history/chk_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_approval_stage_history',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [{ column: 'task_id', references: 'tasks' }],
    firestorePathTemplate: 'tasks/{task_id}/history/apr_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_closure_history',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [{ column: 'task_id', references: 'tasks' }],
    firestorePathTemplate: 'tasks/{task_id}/history/cls_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_field_change_history',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [{ column: 'task_id', references: 'tasks' }],
    firestorePathTemplate: 'tasks/{task_id}/history/chg_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_extension_requests',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'requested_by_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/history/ext_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_handover_history',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'from_employee_id', references: 'employees' },
      { column: 'to_employee_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/history/hnd_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_delay_reasons',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'recorded_by_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/history/dly_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_work_evidence',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'submitted_by_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/history/evd_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_management_notes',
    domain: 'history',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'author_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/history/mgn_{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskHistoryEntry',
  },
  {
    schema: 'public',
    table: 'task_attachments',
    domain: 'files',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'uploaded_by_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/attachments/{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskAttachment',
  },
  {
    schema: 'public',
    table: 'linked_documents',
    domain: 'files',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'added_by_id', references: 'employees' },
    ],
    firestorePathTemplate: 'linkedDocuments/{id}',
    batchOrder: 5,
    strategy: 'direct',
    blueprintEntity: 'LinkedDocument',
  },
  {
    schema: 'public',
    table: 'task_comments',
    domain: 'comms',
    primaryKey: 'id',
    foreignKeys: [
      { column: 'task_id', references: 'tasks' },
      { column: 'author_id', references: 'employees' },
    ],
    firestorePathTemplate: 'tasks/{task_id}/comments/{id}',
    batchOrder: 5,
    strategy: 'subcollection',
    blueprintEntity: 'TaskComment',
  },

  // Batch 6 — Notifications, Audit Logs, Login History & Personal Productivity
  {
    schema: 'public',
    table: 'notifications',
    domain: 'comms',
    primaryKey: 'id',
    foreignKeys: [{ column: 'user_id', references: 'employees' }],
    firestorePathTemplate: 'notifications/{id}',
    batchOrder: 6,
    strategy: 'direct',
    blueprintEntity: 'Notification',
  },
  {
    schema: 'public',
    table: 'activity_logs',
    domain: 'audit',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'activityLogs/{id}',
    batchOrder: 6,
    strategy: 'direct',
    blueprintEntity: 'ActivityLog',
  },
  {
    schema: 'public',
    table: 'auth_login_audit_logs',
    domain: 'audit',
    primaryKey: 'id',
    foreignKeys: [],
    firestorePathTemplate: 'loginHistory/{id}',
    batchOrder: 6,
    strategy: 'direct',
    blueprintEntity: 'LoginHistory',
  },
  {
    schema: 'public',
    table: 'saved_task_views',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [{ column: 'owner_employee_id', references: 'employees' }],
    firestorePathTemplate: 'employees/{owner_employee_id}/private/savedView_{id}',
    batchOrder: 6,
    strategy: 'subcollection',
    blueprintEntity: null,
    blueprintGapNote: 'Add savedTaskViews subcollection schema under /employees/{employeeId}/private.',
  },
  {
    schema: 'public',
    table: 'task_drafts',
    domain: 'tasks',
    primaryKey: 'id',
    foreignKeys: [{ column: 'owner_employee_id', references: 'employees' }],
    firestorePathTemplate: 'employees/{owner_employee_id}/private/draft_{id}',
    batchOrder: 6,
    strategy: 'subcollection',
    blueprintEntity: null,
    blueprintGapNote: 'Add taskDrafts subcollection schema under /employees/{employeeId}/private.',
  },
] as const;

export const FORBIDDEN_PASSWORD_KEYS = new Set([
  'password',
  'raw_password',
  'plaintext_password',
  'password_plaintext',
  'temp_password',
  'temporary_password',
  'user_password',
  'initial_password',
]);

export type SupabaseRow = Record<string, unknown>;
export type SupabaseExportSnapshot = Record<string, SupabaseRow[]>;

export interface FirestoreWriteOp {
  batchOrder: number;
  sourceTable: string;
  sourceId: string;
  path: string;
  data: Record<string, unknown>;
}

export interface MigrationBatch {
  batchNumber: number;
  batchOrder: number;
  ops: FirestoreWriteOp[];
}

export interface OrphanForeignKeyIssue {
  table: string;
  rowId: string;
  column: string;
  missingRefTable: string;
  missingRefId: string;
}

export interface MigrationValidationSummary {
  totalSourceRows: number;
  totalDestinationWrites: number;
  batchCount: number;
  forbiddenPasswordViolations: { table: string; rowId: string; field: string }[];
  orphanForeignKeys: OrphanForeignKeyIssue[];
  blueprintGapTables: string[];
  sourceClosedIncompleteCount: number;
  destinationClosedIncompleteCount: number;
  checksum: string;
  ok: boolean;
}

export interface MigrationPlanResult {
  batches: MigrationBatch[];
  writes: FirestoreWriteOp[];
  sourceCounts: Record<string, number>;
  destinationCounts: Record<string, number>;
  validation: MigrationValidationSummary;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : value == null ? fallback : String(value);
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function computeDeterministicChecksum(input: string): string {
  // Fast deterministic 64-bit-ish dual FNV-1a hex digest for reconciliation
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function getBlueprintGapTables(): string[] {
  return SUPABASE_TABLE_INVENTORY.filter((entry) => Boolean(entry.blueprintGapNote)).map(
    (entry) => entry.table
  );
}

export function scanForbiddenPasswordFields(snapshot: SupabaseExportSnapshot): {
  table: string;
  rowId: string;
  field: string;
}[] {
  const hits: { table: string; rowId: string; field: string }[] = [];
  for (const [table, rows] of Object.entries(snapshot)) {
    for (const row of rows ?? []) {
      const rowId = asString(row.id ?? row.login_id_normalized ?? row.employee_id, 'unknown');
      for (const key of Object.keys(row)) {
        if (FORBIDDEN_PASSWORD_KEYS.has(key.toLowerCase())) {
          hits.push({ table, rowId, field: key });
        }
      }
    }
  }
  return hits;
}

export function detectOrphanForeignKeys(snapshot: SupabaseExportSnapshot): OrphanForeignKeyIssue[] {
  const idSets = new Map<string, Set<string>>();
  for (const mapping of SUPABASE_TABLE_INVENTORY) {
    const rows = snapshot[mapping.table] ?? [];
    const set = new Set<string>();
    for (const row of rows) {
      const pkVal = row[mapping.primaryKey];
      if (pkVal != null && String(pkVal).trim()) {
        set.add(String(pkVal));
      }
    }
    idSets.set(mapping.table, set);
  }

  const issues: OrphanForeignKeyIssue[] = [];
  for (const mapping of SUPABASE_TABLE_INVENTORY) {
    const rows = snapshot[mapping.table] ?? [];
    for (const row of rows) {
      const rowId = asString(row[mapping.primaryKey], 'unknown');
      for (const fk of mapping.foreignKeys) {
        const refVal = row[fk.column];
        if (refVal == null || String(refVal).trim() === '') {
          continue;
        }
        const refSet = idSets.get(fk.references);
        if (refSet && !refSet.has(String(refVal))) {
          issues.push({
            table: mapping.table,
            rowId,
            column: fk.column,
            missingRefTable: fk.references,
            missingRefId: String(refVal),
          });
        }
      }
    }
  }
  return issues;
}

export function chunkIntoFirestoreBatches(
  writes: FirestoreWriteOp[],
  maxBatchSize = MAX_FIRESTORE_BATCH_SIZE
): MigrationBatch[] {
  const safeSize = Math.max(1, Math.min(maxBatchSize, MAX_FIRESTORE_BATCH_SIZE));
  const sorted = [...writes].sort((a, b) => {
    if (a.batchOrder !== b.batchOrder) return a.batchOrder - b.batchOrder;
    return a.path.localeCompare(b.path);
  });

  const batches: MigrationBatch[] = [];
  let batchNumber = 1;
  let i = 0;
  while (i < sorted.length) {
    const order = sorted[i].batchOrder;
    const ops: FirestoreWriteOp[] = [];
    while (i < sorted.length && sorted[i].batchOrder === order && ops.length < safeSize) {
      ops.push(sorted[i]);
      i += 1;
    }
    batches.push({ batchNumber, batchOrder: order, ops });
    batchNumber += 1;
  }
  return batches;
}

function historyPrefix(table: string): string {
  switch (table) {
    case 'task_checklist_history':
      return 'chk_';
    case 'task_approval_stage_history':
      return 'apr_';
    case 'task_closure_history':
      return 'cls_';
    case 'task_field_change_history':
      return 'chg_';
    case 'task_extension_requests':
      return 'ext_';
    case 'task_handover_history':
      return 'hnd_';
    case 'task_delay_reasons':
      return 'dly_';
    case 'task_work_evidence':
      return 'evd_';
    case 'task_management_notes':
      return 'mgn_';
    default:
      return '';
  }
}

export function transformSupabaseExportToFirestore(
  snapshot: SupabaseExportSnapshot,
  options?: { maxBatchSize?: number }
): MigrationPlanResult {
  const forbiddenPasswordViolations = scanForbiddenPasswordFields(snapshot);
  const orphanForeignKeys = detectOrphanForeignKeys(snapshot);

  const writes: FirestoreWriteOp[] = [];
  const sourceCounts: Record<string, number> = {};
  const destinationCounts: Record<string, number> = {};

  const additionalAssigneesByTask = new Map<string, string[]>();
  for (const row of snapshot.task_additional_assignees ?? []) {
    const taskId = asString(row.task_id);
    const empId = asString(row.employee_id);
    if (!taskId || !empId) continue;
    const list = additionalAssigneesByTask.get(taskId) ?? [];
    list.push(empId);
    additionalAssigneesByTask.set(taskId, list);
  }

  const dependenciesByTask = new Map<string, string[]>();
  for (const row of snapshot.task_dependencies ?? []) {
    const taskId = asString(row.task_id);
    const depId = asString(row.depends_on_task_id);
    if (!taskId || !depId) continue;
    const list = dependenciesByTask.get(taskId) ?? [];
    list.push(depId);
    dependenciesByTask.set(taskId, list);
  }

  let sourceClosedIncompleteCount = 0;
  let destinationClosedIncompleteCount = 0;

  for (const mapping of SUPABASE_TABLE_INVENTORY) {
    const rows = snapshot[mapping.table] ?? [];
    sourceCounts[mapping.table] = rows.length;
    let writtenForTable = 0;

    if (mapping.strategy === 'embed_parent') {
      // Folded directly into parent task document fields; count tracked for reconciliation.
      destinationCounts[mapping.table] = rows.length;
      continue;
    }

    for (const row of rows) {
      const id = asString(row[mapping.primaryKey]);
      if (!id) continue;

      if (mapping.table === 'employees') {
        const publicProfile: Record<string, unknown> = {
          id,
          authUid: asString(row.auth_user_id, ''),
          employeeCode: asString(row.employee_code),
          loginId: asString(row.login_id, asString(row.employee_code)).toUpperCase(),
          name: asString(row.name),
          departmentId: asString(row.department_id),
          subDepartment: row.sub_department ?? null,
          designation: asString(row.designation),
          role: asString(row.role),
          managerId: row.manager_id ?? null,
          teamLeaderId: row.team_leader_id ?? null,
          active: asBoolean(row.active, true),
          archived: asBoolean(row.archived, false),
          passwordStatus: row.must_change_password ? 'temporary' : 'changed_by_employee',
          createdAt: asString(row.created_at),
          updatedAt: asString(row.updated_at),
          migratedFromSupabase: true,
        };
        const privateContact: Record<string, unknown> = {
          employeeId: id,
          authUid: asString(row.auth_user_id, ''),
          email: asString(row.email),
          phone: asString(row.phone),
          lastLoginAt: row.last_login_at ?? null,
          passwordChangedAt: row.password_changed_at ?? null,
          exitDate: row.exit_date ?? null,
          exitReason: row.exit_reason ?? null,
          updatedAt: asString(row.updated_at),
        };
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: 'employees',
          sourceId: id,
          path: `employees/${id}`,
          data: publicProfile,
        });
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: 'employees',
          sourceId: id,
          path: `employees/${id}/private/contact`,
          data: privateContact,
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.table === 'tasks') {
        const status = asString(row.status);
        const closedIncomplete =
          asBoolean(row.closed_incomplete, false) || status === 'Closed But Incomplete';
        if (closedIncomplete) sourceClosedIncompleteCount += 1;
        const docData: Record<string, unknown> = {
          ...row,
          id,
          status,
          closedIncomplete,
          additionalAssigneeIds: additionalAssigneesByTask.get(id) ?? [],
          dependencyTaskIds: dependenciesByTask.get(id) ?? [],
          migratedFromSupabase: true,
        };
        if (status === 'Closed But Incomplete') {
          destinationClosedIncompleteCount += 1;
        }
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: 'tasks',
          sourceId: id,
          path: `tasks/${id}`,
          data: docData,
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.table === 'task_attachments') {
        const rawProvider = asString(row.storage_provider, 'supabase');
        const storageProvider =
          rawProvider === 'google_drive' ? 'google_drive' : 'supabase_legacy';
        const taskId = asString(row.task_id);
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: 'task_attachments',
          sourceId: id,
          path: `tasks/${taskId}/attachments/${id}`,
          data: {
            id,
            taskId,
            name: asString(row.file_name ?? row.name),
            mimeType: asString(row.mime_type ?? row.mimeType),
            sizeBytes: Number(row.file_size_bytes ?? row.sizeBytes ?? 0),
            storageProvider,
            supabaseStoragePath: row.storage_path ?? null,
            driveFileId: row.drive_file_id ?? null,
            driveFolderId: row.drive_folder_id ?? null,
            driveFolderPath: row.drive_folder_path ?? null,
            driveWebViewLink: row.drive_web_view_link ?? null,
            uploadedByUid: asString(row.uploaded_by_id),
            archived: Boolean(row.deleted_at),
            deletedAt: row.deleted_at ?? null,
            deletedById: row.deleted_by_id ?? null,
            createdAt: asString(row.uploaded_at ?? row.created_at),
            migratedFromSupabase: true,
          },
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.table === 'company_auth_identities') {
        const norm = asString(row.login_id_normalized ?? id).toUpperCase();
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: mapping.table,
          sourceId: norm,
          path: `authIdentities/${norm}`,
          data: {
            loginIdNormalized: norm,
            employeeId: asString(row.employee_id),
            authUid: asString(row.auth_user_id),
            updatedAt: asString(row.updated_at),
          },
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.table === 'task_comments') {
        const taskId = asString(row.task_id);
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: mapping.table,
          sourceId: id,
          path: `tasks/${taskId}/comments/${id}`,
          data: { ...row, id, taskId, migratedFromSupabase: true },
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.table === 'task_checklist_items') {
        const taskId = asString(row.task_id);
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: mapping.table,
          sourceId: id,
          path: `tasks/${taskId}/checklists/${id}`,
          data: { ...row, id, taskId, migratedFromSupabase: true },
        });
        writtenForTable += 1;
        continue;
      }

      if (mapping.domain === 'history' && mapping.table !== 'employee_department_transfers') {
        const taskId = asString(row.task_id);
        const prefixed = `${historyPrefix(mapping.table)}${id}`;
        writes.push({
          batchOrder: mapping.batchOrder,
          sourceTable: mapping.table,
          sourceId: id,
          path: `tasks/${taskId}/history/${prefixed}`,
          data: {
            ...row,
            id: prefixed,
            originalId: id,
            taskId,
            eventType: mapping.table,
            migratedFromSupabase: true,
          },
        });
        writtenForTable += 1;
        continue;
      }

      const resolvedPath = mapping.firestorePathTemplate
        .replace('{id}', id)
        .replace('{batch_id}', asString(row.batch_id))
        .replace('{employee_id}', asString(row.employee_id))
        .replace('{owner_employee_id}', asString(row.owner_employee_id))
        .replace('{login_id_normalized}', id.toUpperCase());

      writes.push({
        batchOrder: mapping.batchOrder,
        sourceTable: mapping.table,
        sourceId: id,
        path: resolvedPath,
        data: { ...row, id, migratedFromSupabase: true },
      });
      writtenForTable += 1;
    }

    destinationCounts[mapping.table] = writtenForTable;
  }

  const batches = chunkIntoFirestoreBatches(writes, options?.maxBatchSize);
  const totalSourceRows = Object.values(sourceCounts).reduce((a, b) => a + b, 0);
  const checksumInput = writes
    .map((w) => `${w.batchOrder}:${w.sourceTable}:${w.path}`)
    .sort()
    .join('|');
  const checksum = computeDeterministicChecksum(checksumInput);

  const countsMatch = Object.keys(sourceCounts).every(
    (tbl) => sourceCounts[tbl] === (destinationCounts[tbl] ?? 0)
  );
  const closedMatch = sourceClosedIncompleteCount === destinationClosedIncompleteCount;

  const validation: MigrationValidationSummary = {
    totalSourceRows,
    totalDestinationWrites: writes.length,
    batchCount: batches.length,
    forbiddenPasswordViolations,
    orphanForeignKeys,
    blueprintGapTables: getBlueprintGapTables(),
    sourceClosedIncompleteCount,
    destinationClosedIncompleteCount,
    checksum,
    ok:
      countsMatch &&
      closedMatch &&
      forbiddenPasswordViolations.length === 0 &&
      orphanForeignKeys.length === 0,
  };

  return {
    batches,
    writes,
    sourceCounts,
    destinationCounts,
    validation,
  };
}

export function reconcileMigrationCounts(
  sourceCounts: Record<string, number>,
  destinationCounts: Record<string, number>
): { ok: boolean; mismatches: { table: string; source: number; destination: number }[] } {
  const keys = new Set([...Object.keys(sourceCounts), ...Object.keys(destinationCounts)]);
  const mismatches: { table: string; source: number; destination: number }[] = [];
  for (const table of keys) {
    const src = sourceCounts[table] ?? 0;
    const dst = destinationCounts[table] ?? 0;
    if (src !== dst) {
      mismatches.push({ table, source: src, destination: dst });
    }
  }
  return { ok: mismatches.length === 0, mismatches };
}
