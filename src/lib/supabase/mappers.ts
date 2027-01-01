/**
 * DUSAD TASKPAD — Lossless Domain <-> PostgreSQL Row Mappers (Phase 1)
 *
 * Data preservation guarantee:
 *  - Preserves exact original department names, employee names, task titles,
 *    and instructions without trimming, rewriting, or auto-correcting spelling.
 *  - Preserves original identifiers and optional historical fields losslessly.
 */

import type {
  ActivityLogRecord,
  ApprovalStageHistoryEntry,
  DepartmentRecord,
  EmployeeRecord,
  TaskAttachmentRecord,
  TaskChecklistHistoryAction,
  TaskChecklistHistoryEvent,
  TaskClosureEvent,
  TaskCommentRecord,
  TaskDelayReasonRecord,
  TaskExtensionRequest,
  TaskFieldChangeEvent,
  TaskHandoverRecord,
  TaskManagementNoteRecord,
  TaskRecord,
  TaskSubtaskRecord,
  TaskWorkEvidenceRecord,
} from '../../types/domain';
import type {
  ActivityLogRow,
  DbChecklistHistoryAction,
  DepartmentRow,
  EmployeeRow,
  TaskApprovalStageHistoryRow,
  TaskAttachmentDbRow,
  TaskChecklistHistoryRow,
  TaskChecklistItemRow,
  TaskClosureHistoryRow,
  TaskCommentRow,
  TaskDelayReasonRow,
  TaskExtensionRequestRow,
  TaskFieldChangeHistoryRow,
  TaskHandoverHistoryRow,
  TaskManagementNoteRow,
  TaskRow,
  TaskWorkEvidenceRow,
} from './types';

/**
 * Normalizes frontend stamps (`YYYY-MM-DD HH:mm` or ISO strings) into a
 * PostgreSQL-safe ISO-8601 TIMESTAMPTZ string, returning `null` if empty/invalid.
 */
export function toPgTimestamptz(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return Number.isNaN(Date.parse(trimmed)) ? null : trimmed;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
    const candidate = `${withSeconds.replace(' ', 'T')}Z`;
    return Number.isNaN(Date.parse(candidate)) ? null : candidate;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/**
 * Formats a PostgreSQL TIMESTAMPTZ string back to the app's compact `YYYY-MM-DD HH:mm` display stamp.
 */
export function fromPgTimestamptz(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return new Date(parsed).toISOString().slice(0, 16).replace('T', ' ');
}

/**
 * Normalizes a date-like string to `YYYY-MM-DD` for PostgreSQL `DATE` columns.
 */
export function toPgDate(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : null;
}

export function mapDepartmentToRow(
  dept: DepartmentRecord,
  sourceRef?: string,
  sourceRowNumber?: number
): DepartmentRow {
  return {
    id: dept.id,
    name: dept.name,
    active: dept.active,
    manager_id: dept.managerId || null,
    is_legacy_demo: Boolean(dept.isLegacyDemo),
    restricted_at: dept.restrictedAt ?? null,
    restricted_by_id: dept.restrictedById ?? null,
    source_ref: sourceRef ?? dept.sourceRef ?? null,
    source_row_number: sourceRowNumber ?? dept.sourceRowNumber ?? null,
  };
}

export function mapRowToDepartment(
  row: DepartmentRow,
  subDepartments: string[] = []
): DepartmentRecord {
  return {
    id: row.id,
    name: row.name,
    subDepartments: [...subDepartments],
    active: row.active,
    managerId: row.manager_id ?? '',
    isLegacyDemo: row.is_legacy_demo || undefined,
    restrictedAt: row.restricted_at ?? undefined,
    restrictedById: row.restricted_by_id ?? undefined,
    sourceRef: row.source_ref ?? undefined,
    sourceRowNumber: row.source_row_number ?? undefined,
  };
}

export function mapEmployeeToRow(
  emp: EmployeeRecord,
  options?: {
    archived?: boolean;
    archivedAt?: string;
    archivedById?: string;
    archiveReason?: string;
    restoredById?: string;
    sourceRef?: string;
    sourceRowNumber?: number;
  }
): EmployeeRow {
  const row: EmployeeRow = {
    id: emp.id,
    employee_code: emp.employeeCode,
    name: emp.name,
    email: emp.email ?? '',
    phone: emp.phone,
    department_id: emp.departmentId,
    sub_department: emp.subDepartment ?? null,
    designation: emp.designation,
    role: emp.role,
    manager_id: emp.managerId,
    team_leader_id: emp.teamLeaderId,
    active: emp.active,
    archived: Boolean(options?.archived ?? emp.archived),
    archived_at: options?.archivedAt ?? emp.archivedAt ?? null,
    archived_by_id: options?.archivedById ?? emp.archivedById ?? null,
    archive_reason: options?.archiveReason ?? emp.archiveReason ?? null,
    restored_at: emp.restoredAt ?? null,
    restored_by_id: options?.restoredById ?? null,
    source_ref: options?.sourceRef ?? emp.sourceRef ?? null,
    source_row_number: options?.sourceRowNumber ?? emp.sourceRowNumber ?? null,
  };
  // Include login_id only when explicitly provided so existing pre-0005 syncs remain safe.
  if (emp.loginId !== undefined) {
    row.login_id = emp.loginId ? emp.loginId.trim().toUpperCase() : null;
  }
  return row;
}

export function mapRowToEmployee(row: EmployeeRow, actorNameById?: Map<string, string>): EmployeeRecord {
  const restoredByName =
    row.restored_by_id && actorNameById ? actorNameById.get(row.restored_by_id) : undefined;
  return {
    id: row.id,
    employeeCode: row.employee_code,
    loginId: row.login_id ?? undefined,
    name: row.name,
    email: row.email ?? '',
    phone: row.phone,
    departmentId: row.department_id,
    subDepartment: row.sub_department ?? undefined,
    designation: row.designation,
    role: row.role,
    managerId: row.manager_id,
    teamLeaderId: row.team_leader_id,
    active: row.active,
    isLocked: row.is_locked ?? undefined,
    lockedAt: row.locked_at ?? undefined,
    lockedReason: row.locked_reason ?? undefined,
    lockedUntil: row.locked_until ?? undefined,
    failedLoginCount: typeof row.failed_login_count === 'number' ? row.failed_login_count : undefined,
    mustChangePassword: row.must_change_password ?? undefined,
    lastLoginAt: row.last_login_at ?? undefined,
    passwordChangedAt: row.password_changed_at ?? undefined,
    archived: row.archived || undefined,
    archivedAt: row.archived_at ?? undefined,
    archivedById: row.archived_by_id ?? undefined,
    archiveReason: row.archive_reason ?? undefined,
    restoredAt: row.restored_at ?? undefined,
    restoredByName,
    sourceRef: row.source_ref ?? undefined,
    sourceRowNumber: row.source_row_number ?? undefined,
  };
}

export function mapTaskToRow(task: TaskRecord): TaskRow {
  const normalizedUpdatedAt = toPgTimestamptz(task.updatedAt);
  const row: TaskRow = {
    id: task.id,
    title: task.title,
    instructions: task.instructions,
    department_id: task.departmentId,
    sub_department: task.subDepartment ?? null,
    category: task.category,
    task_type: task.taskType ?? null,
    priority: task.priority,
    status: task.status,
    assignment_model: task.assignmentModel,
    creator_id: task.creatorId,
    assignee_id: task.assigneeId,
    reviewer_id: task.reviewerId,
    approval_chain: [...(task.approvalChain ?? [])],
    current_approval_stage: task.currentApprovalStage ?? 0,
    recurrence_frequency: task.recurrenceFrequency ?? 'None',
    required_evidence: task.requiredEvidence ?? null,
    notes: task.notes ?? null,
    start_date: toPgDate(task.startDate) ?? task.startDate,
    due_date: toPgDate(task.dueDate) ?? task.dueDate,
    due_time: task.dueTime,
    submitted_at: toPgTimestamptz(task.submittedAt),
    completed_at: toPgTimestamptz(task.completedAt),
    verified_approved: task.verifiedApproved,
    progress_percent: task.progressPercent,
    return_reason: task.returnReason ?? null,
    closed_incomplete: Boolean(task.closedIncomplete),
    rejected_reason: task.rejectedReason ?? null,
    rejected_at: toPgTimestamptz(task.rejectedAt),
    rejected_by_id: task.rejectedById ?? null,
    closed_by_id: task.closedById ?? null,
    closed_by_name: task.closedByName ?? null,
    closed_date: toPgDate(task.closedDate),
    closed_time: task.closedTime ?? null,
    closure_status: task.closureStatus ?? null,
    closure_reason: task.closureReason ?? null,
    recurring_template_id: task.recurringTemplateId ?? null,
    source_template_id: task.sourceTemplateId ?? null,
    acceptance: task.acceptance ?? null,
    is_emergency: Boolean(task.isEmergency),
    emergency_reason: task.emergencyReason ?? null,
    emergency_flagged_by_name: task.emergencyFlaggedByName ?? null,
    emergency_flagged_at: toPgTimestamptz(task.emergencyFlaggedAt),
    archived: Boolean(task.archived),
    archived_at: toPgTimestamptz(task.archivedAt),
    archived_by_name: task.archivedByName ?? null,
    archive_reason: task.archiveReason ?? null,
    source_ref: task.sourceRef ?? null,
    source_row_number: task.sourceRowNumber ?? null,
  };
  if (normalizedUpdatedAt) {
    row.updated_at = normalizedUpdatedAt;
  }
  return row;
}

export function mapRowToTask(
  row: TaskRow,
  extras?: {
    additionalAssigneeIds?: string[];
    dependsOnTaskIds?: string[];
    subtasks?: TaskSubtaskRecord[];
    checklistHistory?: TaskChecklistHistoryEvent[];
    approvalStageHistory?: ApprovalStageHistoryEntry[];
    closureHistory?: TaskClosureEvent[];
    editHistory?: TaskFieldChangeEvent[];
    extensionRequests?: TaskExtensionRequest[];
    handoverHistory?: TaskHandoverRecord[];
    delayReasons?: TaskDelayReasonRecord[];
    workEvidence?: TaskWorkEvidenceRecord[];
    managementNotes?: TaskManagementNoteRecord[];
    attachments?: TaskAttachmentRecord[];
  }
): TaskRecord {
  const attachments = extras?.attachments;
  const firstAtt = attachments && attachments.length > 0 ? attachments[0] : undefined;
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions,
    departmentId: row.department_id,
    subDepartment: row.sub_department ?? undefined,
    category: row.category,
    taskType: row.task_type ?? undefined,
    priority: row.priority,
    status: row.status,
    assignmentModel: row.assignment_model,
    creatorId: row.creator_id,
    assigneeId: row.assignee_id,
    additionalAssigneeIds: [...(extras?.additionalAssigneeIds ?? [])],
    reviewerId: row.reviewer_id,
    approvalChain: [...(row.approval_chain ?? [])],
    currentApprovalStage: row.current_approval_stage,
    recurrenceFrequency: row.recurrence_frequency,
    requiredEvidence: row.required_evidence ?? undefined,
    notes: row.notes ?? undefined,
    startDate: row.start_date,
    dueDate: row.due_date,
    dueTime: row.due_time,
    submittedAt: fromPgTimestamptz(row.submitted_at),
    completedAt: fromPgTimestamptz(row.completed_at),
    verifiedApproved: row.verified_approved,
    progressPercent: row.progress_percent,
    returnReason: row.return_reason ?? undefined,
    closedIncomplete: row.closed_incomplete || undefined,
    rejectedReason: row.rejected_reason ?? undefined,
    rejectedAt: fromPgTimestamptz(row.rejected_at),
    rejectedById: row.rejected_by_id ?? undefined,
    closedById: row.closed_by_id ?? undefined,
    closedByName: row.closed_by_name ?? undefined,
    closedDate: row.closed_date ?? undefined,
    closedTime: row.closed_time ?? undefined,
    closureStatus: row.closure_status ?? undefined,
    closureReason: row.closure_reason ?? undefined,
    recurringTemplateId: row.recurring_template_id ?? undefined,
    sourceTemplateId: row.source_template_id ?? undefined,
    acceptance: row.acceptance ?? undefined,
    isEmergency: row.is_emergency || undefined,
    emergencyReason: row.emergency_reason ?? undefined,
    emergencyFlaggedByName: row.emergency_flagged_by_name ?? undefined,
    emergencyFlaggedAt: fromPgTimestamptz(row.emergency_flagged_at),
    dependsOnTaskIds: extras?.dependsOnTaskIds?.length ? [...extras.dependsOnTaskIds] : undefined,
    subtasks: extras?.subtasks ? [...extras.subtasks] : undefined,
    checklistHistory: extras?.checklistHistory ? [...extras.checklistHistory] : undefined,
    approvalStageHistory: extras?.approvalStageHistory ? [...extras.approvalStageHistory] : undefined,
    closureHistory: extras?.closureHistory ? [...extras.closureHistory] : undefined,
    editHistory: extras?.editHistory ? [...extras.editHistory] : undefined,
    extensionRequests: extras?.extensionRequests ? [...extras.extensionRequests] : undefined,
    handoverHistory: extras?.handoverHistory ? [...extras.handoverHistory] : undefined,
    delayReasons: extras?.delayReasons ? [...extras.delayReasons] : undefined,
    workEvidence: extras?.workEvidence ? [...extras.workEvidence] : undefined,
    managementNotes: extras?.managementNotes ? [...extras.managementNotes] : undefined,
    attachments: attachments ? [...attachments] : undefined,
    attachmentMeta: firstAtt
      ? { name: firstAtt.name, sizeBytes: firstAtt.sizeBytes, mimeType: firstAtt.mimeType }
      : undefined,
    archived: row.archived || undefined,
    archivedAt: fromPgTimestamptz(row.archived_at),
    archivedByName: row.archived_by_name ?? undefined,
    archiveReason: row.archive_reason ?? undefined,
    sourceRef: row.source_ref ?? undefined,
    sourceRowNumber: row.source_row_number ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

export function mapChecklistItemToRow(
  taskId: string,
  item: TaskSubtaskRecord,
  sortOrder: number,
  archived = false
): TaskChecklistItemRow {
  return {
    id: item.id,
    task_id: taskId,
    title: item.title,
    description: item.description ?? null,
    sort_order: sortOrder,
    completed: item.completed,
    completed_at: toPgTimestamptz(item.completedAt),
    completed_by_id: item.completedById ?? null,
    completed_by_name: item.completedByName ?? null,
    archived,
  };
}

export function mapRowToChecklistItem(
  row: TaskChecklistItemRow
): TaskSubtaskRecord {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    completed: row.completed,
    completedAt: row.completed_at ?? undefined,
    completedById: row.completed_by_id ?? undefined,
    completedByName: row.completed_by_name ?? undefined,
  };
}

export function mapChecklistHistoryActionToDb(
  action: TaskChecklistHistoryAction
): DbChecklistHistoryAction {
  return action === 'updated' ? 'edited' : action;
}

export function mapChecklistHistoryActionFromDb(
  action: DbChecklistHistoryAction
): TaskChecklistHistoryAction {
  return action === 'edited' || action === 'reordered' ? 'updated' : action;
}

export function mapChecklistHistoryEventToRow(
  taskId: string,
  event: TaskChecklistHistoryEvent
): TaskChecklistHistoryRow {
  const row: TaskChecklistHistoryRow = {
    task_id: taskId,
    checklist_item_id: event.itemId,
    action: mapChecklistHistoryActionToDb(event.action),
    actor_id: event.actorId || null,
    actor_name: event.actorName,
    previous_value: null,
    new_value: {
      clientEventId: event.id,
      itemTitle: event.itemTitle,
      ...(event.detail ? { detail: event.detail } : {}),
    },
  };
  const createdAt = toPgTimestamptz(event.timestamp);
  if (createdAt) {
    row.created_at = createdAt;
  }
  return row;
}

export function mapRowToChecklistHistoryEvent(
  row: TaskChecklistHistoryRow
): TaskChecklistHistoryEvent {
  const newVal = row.new_value ?? {};
  const itemTitle =
    typeof newVal.itemTitle === 'string' && newVal.itemTitle
      ? newVal.itemTitle
      : row.checklist_item_id;
  const detail = typeof newVal.detail === 'string' ? newVal.detail : undefined;
  const clientEventId =
    typeof newVal.clientEventId === 'string' && newVal.clientEventId
      ? newVal.clientEventId
      : row.id ?? `CHKH-${row.checklist_item_id}-${row.created_at ?? ''}`;
  return {
    id: clientEventId,
    itemId: row.checklist_item_id,
    itemTitle,
    action: mapChecklistHistoryActionFromDb(row.action),
    detail,
    actorId: row.actor_id ?? '',
    actorName: row.actor_name,
    timestamp: fromPgTimestamptz(row.created_at) ?? '',
  };
}

export function mapApprovalEntryToRow(
  taskId: string,
  entry: ApprovalStageHistoryEntry
): TaskApprovalStageHistoryRow {
  return {
    id: entry.id,
    task_id: taskId,
    stage_index: entry.stageIndex,
    stage_label: entry.stageLabel,
    decision: entry.decision,
    actor_id: entry.actorId || null,
    actor_name: entry.actorName,
    note: entry.note ?? null,
    decided_at: toPgTimestamptz(entry.decidedAt) ?? new Date().toISOString(),
  };
}

export function mapRowToApprovalEntry(
  row: TaskApprovalStageHistoryRow
): ApprovalStageHistoryEntry {
  return {
    id: row.id,
    stageIndex: row.stage_index,
    stageLabel: row.stage_label,
    decision: row.decision,
    actorId: row.actor_id ?? '',
    actorName: row.actor_name,
    decidedAt: fromPgTimestamptz(row.decided_at) ?? '',
    note: row.note ?? undefined,
  };
}

export function mapClosureEventToRow(
  taskId: string,
  event: TaskClosureEvent
): TaskClosureHistoryRow {
  return {
    id: event.id,
    task_id: taskId,
    closed_by_id: event.closedById || null,
    closed_by_name: event.closedByName,
    closed_date: toPgDate(event.closedDate) ?? event.closedDate,
    closed_time: event.closedTime,
    closure_status: event.closureStatus,
    closure_reason: event.closureReason ?? null,
  };
}

export function mapRowToClosureEvent(row: TaskClosureHistoryRow): TaskClosureEvent {
  return {
    id: row.id,
    closedById: row.closed_by_id,
    closedByName: row.closed_by_name,
    closedDate: row.closed_date,
    closedTime: row.closed_time,
    closureStatus: row.closure_status,
    closureReason: row.closure_reason ?? undefined,
  };
}

export function mapFieldChangeEventToRow(
  taskId: string,
  event: TaskFieldChangeEvent
): TaskFieldChangeHistoryRow {
  return {
    id: event.id,
    task_id: taskId,
    editor_id: event.editorId || null,
    editor_name: event.editorName,
    reason: event.reason ?? null,
    changes: [...event.changes],
    changed_at: toPgTimestamptz(event.changedAt) ?? new Date().toISOString(),
  };
}

export function mapRowToFieldChangeEvent(row: TaskFieldChangeHistoryRow): TaskFieldChangeEvent {
  return {
    id: row.id,
    editorId: row.editor_id ?? '',
    editorName: row.editor_name,
    changedAt: fromPgTimestamptz(row.changed_at) ?? '',
    reason: row.reason ?? undefined,
    changes: [...(row.changes ?? [])],
  };
}

export function mapExtensionRequestToRow(
  taskId: string,
  req: TaskExtensionRequest
): TaskExtensionRequestRow {
  return {
    id: req.id,
    task_id: taskId,
    requested_by_id: req.requestedById,
    requested_by_name: req.requestedByName,
    requested_at: toPgTimestamptz(req.requestedAt) ?? new Date().toISOString(),
    current_due_date: toPgDate(req.currentDueDate) ?? req.currentDueDate,
    requested_due_date: toPgDate(req.requestedDueDate) ?? req.requestedDueDate,
    reason: req.reason,
    status: req.status,
    decided_by_id: req.decidedById ?? null,
    decided_by_name: req.decidedByName ?? null,
    decided_at: toPgTimestamptz(req.decidedAt),
    decision_note: req.decisionNote ?? null,
  };
}

export function mapRowToExtensionRequest(row: TaskExtensionRequestRow): TaskExtensionRequest {
  return {
    id: row.id,
    requestedById: row.requested_by_id,
    requestedByName: row.requested_by_name,
    requestedAt: fromPgTimestamptz(row.requested_at) ?? '',
    currentDueDate: row.current_due_date,
    requestedDueDate: row.requested_due_date,
    reason: row.reason,
    status: row.status,
    decidedById: row.decided_by_id ?? undefined,
    decidedByName: row.decided_by_name ?? undefined,
    decidedAt: fromPgTimestamptz(row.decided_at),
    decisionNote: row.decision_note ?? undefined,
  };
}

export function mapHandoverRecordToRow(
  taskId: string,
  record: TaskHandoverRecord
): TaskHandoverHistoryRow {
  return {
    id: record.id,
    task_id: taskId,
    from_employee_id: record.fromEmployeeId,
    from_employee_name: record.fromEmployeeName,
    to_employee_id: record.toEmployeeId,
    to_employee_name: record.toEmployeeName,
    reason: record.reason,
    handed_over_by_id: record.handedOverById,
    handed_over_by_name: record.handedOverByName,
    handed_over_at: toPgTimestamptz(record.handedOverAt) ?? new Date().toISOString(),
  };
}

export function mapRowToHandoverRecord(row: TaskHandoverHistoryRow): TaskHandoverRecord {
  return {
    id: row.id,
    fromEmployeeId: row.from_employee_id,
    fromEmployeeName: row.from_employee_name,
    toEmployeeId: row.to_employee_id,
    toEmployeeName: row.to_employee_name,
    reason: row.reason,
    handedOverById: row.handed_over_by_id,
    handedOverByName: row.handed_over_by_name,
    handedOverAt: fromPgTimestamptz(row.handed_over_at) ?? '',
  };
}

export function mapDelayReasonToRow(
  taskId: string,
  entry: TaskDelayReasonRecord
): TaskDelayReasonRow {
  return {
    id: entry.id,
    task_id: taskId,
    category: entry.category,
    detail: entry.detail,
    recorded_by_id: entry.recordedById,
    recorded_by_name: entry.recordedByName,
    recorded_at: toPgTimestamptz(entry.recordedAt) ?? new Date().toISOString(),
  };
}

export function mapRowToDelayReason(row: TaskDelayReasonRow): TaskDelayReasonRecord {
  return {
    id: row.id,
    category: row.category,
    detail: row.detail,
    recordedById: row.recorded_by_id,
    recordedByName: row.recorded_by_name,
    recordedAt: fromPgTimestamptz(row.recorded_at) ?? '',
  };
}

export function mapWorkEvidenceToRow(
  taskId: string,
  entry: TaskWorkEvidenceRecord
): TaskWorkEvidenceRow {
  return {
    id: entry.id,
    task_id: taskId,
    label: entry.label,
    reference: entry.reference,
    submitted_by_id: entry.submittedById,
    submitted_by_name: entry.submittedByName,
    submitted_at: toPgTimestamptz(entry.submittedAt) ?? new Date().toISOString(),
  };
}

export function mapRowToWorkEvidence(row: TaskWorkEvidenceRow): TaskWorkEvidenceRecord {
  return {
    id: row.id,
    label: row.label,
    reference: row.reference,
    submittedById: row.submitted_by_id,
    submittedByName: row.submitted_by_name,
    submittedAt: fromPgTimestamptz(row.submitted_at) ?? '',
  };
}

export function mapManagementNoteToRow(
  taskId: string,
  entry: TaskManagementNoteRecord
): TaskManagementNoteRow {
  return {
    id: entry.id,
    task_id: taskId,
    body: entry.body,
    author_id: entry.authorId,
    author_name: entry.authorName,
    created_at: toPgTimestamptz(entry.createdAt) ?? new Date().toISOString(),
  };
}

export function mapRowToManagementNote(row: TaskManagementNoteRow): TaskManagementNoteRecord {
  return {
    id: row.id,
    body: row.body,
    authorId: row.author_id,
    authorName: row.author_name,
    createdAt: fromPgTimestamptz(row.created_at) ?? '',
  };
}

export function mapRowToAttachment(row: TaskAttachmentDbRow): TaskAttachmentRecord {
  const isDrive = row.storage_provider === 'google_drive' || Boolean(row.drive_file_id);
  return {
    id: row.id,
    name: row.name,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    uploadedById: row.uploaded_by_id,
    uploadedByName: row.uploaded_by_name,
    uploadedAt: fromPgTimestamptz(row.uploaded_at) ?? '',
    storageKind: isDrive ? 'google_drive' : 'supabase',
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    ...(row.drive_file_id ? { driveFileId: row.drive_file_id } : {}),
    ...(row.drive_folder_id ? { driveFolderId: row.drive_folder_id } : {}),
    ...(row.drive_folder_path ? { driveFolderPath: row.drive_folder_path } : {}),
    ...(row.drive_web_view_link ? { driveWebViewLink: row.drive_web_view_link } : {}),
    previewNote: isDrive
      ? `Stored securely in Google Drive (${row.drive_folder_path ?? row.storage_path}).`
      : 'Stored securely in Supabase private Storage (`task-attachments`).',
  };
}

export function mapCommentToRow(comment: TaskCommentRecord): TaskCommentRow {
  return {
    id: comment.id,
    task_id: comment.taskId,
    author_id: comment.authorId,
    author_name: comment.authorName,
    body: comment.body,
    parent_comment_id: comment.parentCommentId ?? null,
    mentioned_employee_ids: [...(comment.mentionedEmployeeIds ?? [])],
    attachment_refs: [...(comment.attachmentRefs ?? [])],
    created_at: toPgTimestamptz(comment.createdAt) ?? new Date().toISOString(),
  };
}

export function mapRowToComment(row: TaskCommentRow): TaskCommentRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    authorId: row.author_id,
    authorName: row.author_name,
    body: row.body,
    createdAt: fromPgTimestamptz(row.created_at) ?? '',
    parentCommentId: row.parent_comment_id ?? undefined,
    mentionedEmployeeIds: row.mentioned_employee_ids?.length
      ? [...row.mentioned_employee_ids]
      : undefined,
    attachmentRefs: row.attachment_refs?.length ? [...row.attachment_refs] : undefined,
  };
}

export function mapActivityLogToRow(log: ActivityLogRecord): ActivityLogRow {
  return {
    id: log.id,
    task_id: log.taskId ?? null,
    actor_id: log.actorId || null,
    actor_name: log.actorName,
    department_id: log.departmentId ?? null,
    action: log.action,
    detail: log.detail,
    timestamp: toPgTimestamptz(log.timestamp) ?? new Date().toISOString(),
  };
}

export function mapRowToActivityLog(row: ActivityLogRow): ActivityLogRecord {
  return {
    id: row.id,
    taskId: row.task_id ?? undefined,
    actorId: row.actor_id ?? '',
    actorName: row.actor_name,
    departmentId: row.department_id ?? undefined,
    action: row.action,
    detail: row.detail,
    timestamp: fromPgTimestamptz(row.timestamp) ?? '',
  };
}
