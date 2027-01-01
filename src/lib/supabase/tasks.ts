/**
 * DUSAD TASKPAD — Live Supabase Task, Checklist, Comment & Approval Sync (Cutover Phase B)
 *
 * All reads and writes execute strictly under the signed-in user's JWT and are
 * enforced server-side by PostgreSQL Row Level Security (`0002_rls_and_storage_policies.sql`)
 * and column triggers (`enforce_task_privileged_columns`, `prevent_archived_employee_assignment`).
 * Zero DELETE calls are ever issued (`authenticated` has SELECT, INSERT, UPDATE only).
 */

import type {
  ActivityLogRecord,
  ApprovalStageHistoryEntry,
  DemoDataset,
  TaskAttachmentRecord,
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
import { getSupabaseClient } from './client';
import {
  mapActivityLogToRow,
  mapApprovalEntryToRow,
  mapChecklistHistoryEventToRow,
  mapChecklistItemToRow,
  mapClosureEventToRow,
  mapCommentToRow,
  mapDelayReasonToRow,
  mapExtensionRequestToRow,
  mapFieldChangeEventToRow,
  mapHandoverRecordToRow,
  mapManagementNoteToRow,
  mapRowToActivityLog,
  mapRowToApprovalEntry,
  mapRowToAttachment,
  mapRowToChecklistHistoryEvent,
  mapRowToChecklistItem,
  mapRowToClosureEvent,
  mapRowToComment,
  mapRowToDelayReason,
  mapRowToExtensionRequest,
  mapRowToFieldChangeEvent,
  mapRowToHandoverRecord,
  mapRowToManagementNote,
  mapRowToTask,
  mapRowToWorkEvidence,
  mapTaskToRow,
  mapWorkEvidenceToRow,
} from './mappers';
import { getActiveSupabaseAuthUser, type SupabaseSyncResult } from './service';
import type {
  ActivityLogRow,
  TaskAdditionalAssigneeRow,
  TaskApprovalStageHistoryRow,
  TaskAttachmentDbRow,
  TaskChecklistHistoryRow,
  TaskChecklistItemRow,
  TaskClosureHistoryRow,
  TaskCommentRow,
  TaskDelayReasonRow,
  TaskDependencyRow,
  TaskExtensionRequestRow,
  TaskFieldChangeHistoryRow,
  TaskHandoverHistoryRow,
  TaskManagementNoteRow,
  TaskRow,
  TaskWorkEvidenceRow,
} from './types';

export interface TaskHydrationInputs {
  taskRows: TaskRow[];
  additionalAssignees?: TaskAdditionalAssigneeRow[];
  dependencies?: TaskDependencyRow[];
  checklistItems?: TaskChecklistItemRow[];
  checklistHistory?: TaskChecklistHistoryRow[];
  approvalHistory?: TaskApprovalStageHistoryRow[];
  closureHistory?: TaskClosureHistoryRow[];
  fieldChangeHistory?: TaskFieldChangeHistoryRow[];
  extensionRequests?: TaskExtensionRequestRow[];
  handoverHistory?: TaskHandoverHistoryRow[];
  delayReasons?: TaskDelayReasonRow[];
  workEvidence?: TaskWorkEvidenceRow[];
  managementNotes?: TaskManagementNoteRow[];
  attachments?: TaskAttachmentDbRow[];
}

function groupByTaskId<T extends { task_id: string }>(rows: T[] = []): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.task_id) ?? [];
    list.push(row);
    map.set(row.task_id, list);
  }
  return map;
}

/**
 * Pure, testable hydrator that reassembles `TaskRecord[]` from normalized
 * PostgreSQL rows while preserving verbatim text and filtering soft-archived
 * checklist items.
 */
export function hydrateTasksWithChildRows(input: TaskHydrationInputs): TaskRecord[] {
  const addAssignees = groupByTaskId(input.additionalAssignees);
  const deps = groupByTaskId(input.dependencies);
  const checklist = groupByTaskId(input.checklistItems);
  const checklistHist = groupByTaskId(input.checklistHistory);
  const approvals = groupByTaskId(input.approvalHistory);
  const closures = groupByTaskId(input.closureHistory);
  const fieldChanges = groupByTaskId(input.fieldChangeHistory);
  const extensions = groupByTaskId(input.extensionRequests);
  const handovers = groupByTaskId(input.handoverHistory);
  const delays = groupByTaskId(input.delayReasons);
  const evidence = groupByTaskId(input.workEvidence);
  const notes = groupByTaskId(input.managementNotes);
  const attachments = groupByTaskId(input.attachments);

  return input.taskRows.map((row) => {
    const taskId = row.id;
    const activeChecklist = (checklist.get(taskId) ?? [])
      .filter((item) => !item.archived)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(mapRowToChecklistItem);

    return mapRowToTask(row, {
      additionalAssigneeIds: (addAssignees.get(taskId) ?? []).map((r) => r.employee_id),
      dependsOnTaskIds: (deps.get(taskId) ?? []).map((r) => r.depends_on_task_id),
      subtasks: activeChecklist.length > 0 ? activeChecklist : undefined,
      checklistHistory: checklistHist.get(taskId)?.map(mapRowToChecklistHistoryEvent),
      approvalStageHistory: approvals.get(taskId)?.map(mapRowToApprovalEntry),
      closureHistory: closures.get(taskId)?.map(mapRowToClosureEvent),
      editHistory: fieldChanges.get(taskId)?.map(mapRowToFieldChangeEvent),
      extensionRequests: extensions.get(taskId)?.map(mapRowToExtensionRequest),
      handoverHistory: handovers.get(taskId)?.map(mapRowToHandoverRecord),
      delayReasons: delays.get(taskId)?.map(mapRowToDelayReason),
      workEvidence: evidence.get(taskId)?.map(mapRowToWorkEvidence),
      managementNotes: notes.get(taskId)?.map(mapRowToManagementNote),
      attachments: attachments.get(taskId)?.map(mapRowToAttachment),
    });
  });
}

function mergeById<T extends { id: string }>(localItems: T[], liveItems: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) {
    map.set(item.id, item);
  }
  for (const item of liveItems) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

/**
 * Pure, non-destructive merge of live Supabase tasks, comments, and activity logs
 * into the current dataset. Live rows take precedence for matching IDs while
 * local-only records are preserved intact so no historical data is lost.
 */
export function mergeTaskSnapshotIntoDataset(
  dataset: DemoDataset,
  snapshot: {
    tasks: TaskRecord[];
    comments: TaskCommentRecord[];
    activities: ActivityLogRecord[];
  }
): DemoDataset {
  const localTaskById = new Map<string, TaskRecord>();
  for (const t of dataset.tasks) {
    localTaskById.set(t.id, t);
  }

  const mergedTasks = mergeById(
    dataset.tasks,
    snapshot.tasks.map((liveTask) => {
      const prev = localTaskById.get(liveTask.id);
      if (!prev) return liveTask;
      // Preserve any local-only IndexedDB/LocalStorage attachment blobs not yet uploaded to Supabase
      const liveAtts: TaskAttachmentRecord[] = liveTask.attachments ?? [];
      const liveAttIds = new Set(liveAtts.map((a) => a.id));
      const localOnlyAtts = (prev.attachments ?? []).filter(
        (a) =>
          a.storageKind !== 'supabase' &&
          a.storageKind !== 'google_drive' &&
          !liveAttIds.has(a.id)
      );
      const mergedAtts = [...liveAtts, ...localOnlyAtts];
      return {
        ...liveTask,
        attachments: mergedAtts.length > 0 ? mergedAtts : prev.attachments,
        attachmentMeta:
          mergedAtts.length > 0
            ? {
                name: mergedAtts[0].name,
                sizeBytes: mergedAtts[0].sizeBytes,
                mimeType: mergedAtts[0].mimeType,
              }
            : prev.attachmentMeta,
      };
    })
  );

  // Keep newest live items visible first while preserving order consistency
  const mergedComments = mergeById(dataset.comments, snapshot.comments);
  const mergedActivities = mergeById(dataset.activities, snapshot.activities);

  return {
    ...dataset,
    tasks: mergedTasks,
    comments: mergedComments,
    activities: mergedActivities,
  };
}

export interface LiveTaskSnapshotResult {
  ok: boolean;
  reason?: 'not_configured' | 'no_session' | 'error';
  tasks: TaskRecord[];
  comments: TaskCommentRecord[];
  activities: ActivityLogRecord[];
  error?: string;
}

export async function fetchLiveTaskSnapshot(): Promise<LiveTaskSnapshotResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, reason: 'not_configured', tasks: [], comments: [], activities: [] };
  }
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) {
    return { ok: false, reason: 'no_session', tasks: [], comments: [], activities: [] };
  }

  try {
    const tasksRes = await client
      .from('tasks')
      .select('*')
      .order('updated_at', { ascending: false });

    if (tasksRes.error) {
      return {
        ok: false,
        reason: 'error',
        tasks: [],
        comments: [],
        activities: [],
        error: tasksRes.error.message,
      };
    }

    const taskRows = (tasksRes.data ?? []) as TaskRow[];
    const [
      addAssigneesRes,
      depsRes,
      checklistRes,
      checklistHistRes,
      approvalsRes,
      closuresRes,
      fieldChangesRes,
      extensionsRes,
      handoversRes,
      delaysRes,
      evidenceRes,
      notesRes,
      attachmentsRes,
      commentsRes,
      activitiesRes,
    ] = await Promise.all([
      client.from('task_additional_assignees').select('task_id, employee_id'),
      client.from('task_dependencies').select('task_id, depends_on_task_id'),
      client.from('task_checklist_items').select('*').order('sort_order', { ascending: true }),
      client.from('task_checklist_history').select('*').order('created_at', { ascending: false }),
      client.from('task_approval_stage_history').select('*').order('decided_at', { ascending: false }),
      client.from('task_closure_history').select('*').order('created_at', { ascending: false }),
      client.from('task_field_change_history').select('*').order('changed_at', { ascending: false }),
      client.from('task_extension_requests').select('*').order('requested_at', { ascending: false }),
      client.from('task_handover_history').select('*').order('handed_over_at', { ascending: false }),
      client.from('task_delay_reasons').select('*').order('recorded_at', { ascending: false }),
      client.from('task_work_evidence').select('*').order('submitted_at', { ascending: false }),
      client.from('task_management_notes').select('*').order('created_at', { ascending: false }),
      client.from('task_attachments').select('*').order('uploaded_at', { ascending: false }),
      client.from('task_comments').select('*').order('created_at', { ascending: true }),
      client.from('activity_logs').select('*').order('timestamp', { ascending: false }).limit(500),
    ]);

    const warnings = [
      addAssigneesRes.error,
      depsRes.error,
      checklistRes.error,
      checklistHistRes.error,
      approvalsRes.error,
      closuresRes.error,
      fieldChangesRes.error,
      extensionsRes.error,
      handoversRes.error,
      delaysRes.error,
      evidenceRes.error,
      notesRes.error,
      attachmentsRes.error,
      commentsRes.error,
      activitiesRes.error,
    ].filter(Boolean);

    const tasks = hydrateTasksWithChildRows({
      taskRows,
      additionalAssignees: (addAssigneesRes.data ?? []) as TaskAdditionalAssigneeRow[],
      dependencies: (depsRes.data ?? []) as TaskDependencyRow[],
      checklistItems: (checklistRes.data ?? []) as TaskChecklistItemRow[],
      checklistHistory: (checklistHistRes.data ?? []) as TaskChecklistHistoryRow[],
      approvalHistory: (approvalsRes.data ?? []) as TaskApprovalStageHistoryRow[],
      closureHistory: (closuresRes.data ?? []) as TaskClosureHistoryRow[],
      fieldChangeHistory: (fieldChangesRes.data ?? []) as TaskFieldChangeHistoryRow[],
      extensionRequests: (extensionsRes.data ?? []) as TaskExtensionRequestRow[],
      handoverHistory: (handoversRes.data ?? []) as TaskHandoverHistoryRow[],
      delayReasons: (delaysRes.data ?? []) as TaskDelayReasonRow[],
      workEvidence: (evidenceRes.data ?? []) as TaskWorkEvidenceRow[],
      managementNotes: (notesRes.data ?? []) as TaskManagementNoteRow[],
      attachments: (attachmentsRes.data ?? []) as TaskAttachmentDbRow[],
    });

    return {
      ok: true,
      tasks,
      comments: ((commentsRes.data ?? []) as TaskCommentRow[]).map(mapRowToComment),
      activities: ((activitiesRes.data ?? []) as ActivityLogRow[]).map(mapRowToActivityLog),
      error: warnings.length > 0 ? warnings[0]?.message : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      tasks: [],
      comments: [],
      activities: [],
      error: err instanceof Error ? err.message : 'Unable to load tasks from Supabase.',
    };
  }
}

export interface TaskChildSyncExtras {
  approvalEntries?: ApprovalStageHistoryEntry[];
  closureEvents?: TaskClosureEvent[];
  fieldChangeEvents?: TaskFieldChangeEvent[];
  extensionRequests?: TaskExtensionRequest[];
  handoverRecords?: TaskHandoverRecord[];
  delayReasons?: TaskDelayReasonRecord[];
  workEvidence?: TaskWorkEvidenceRecord[];
  managementNotes?: TaskManagementNoteRecord[];
  checklistItems?: TaskSubtaskRecord[];
  checklistHistoryEvents?: TaskChecklistHistoryEvent[];
  archivedChecklistItem?: { item: TaskSubtaskRecord; sortOrder: number };
  activities?: ActivityLogRecord[];
}

export async function syncActivityLogsToSupabase(
  logs: ActivityLogRecord[]
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  if (logs.length === 0) return { synced: true };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('activity_logs')
      .upsert(logs.map(mapActivityLogToRow), { onConflict: 'id', ignoreDuplicates: true });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not record activity log in Supabase.',
    };
  }
}

export async function syncTaskToSupabase(
  task: TaskRecord,
  extras?: TaskChildSyncExtras
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };

  try {
    const { error: taskErr } = await client.from('tasks').upsert(mapTaskToRow(task));
    if (taskErr) {
      return { synced: false, reason: 'error', error: taskErr.message };
    }

    if (task.additionalAssigneeIds.length > 0) {
      const { error } = await client.from('task_additional_assignees').upsert(
        task.additionalAssigneeIds.map((employeeId) => ({
          task_id: task.id,
          employee_id: employeeId,
        })),
        { onConflict: 'task_id,employee_id', ignoreDuplicates: true }
      );
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (task.dependsOnTaskIds && task.dependsOnTaskIds.length > 0) {
      const { error } = await client.from('task_dependencies').upsert(
        task.dependsOnTaskIds.map((depId) => ({
          task_id: task.id,
          depends_on_task_id: depId,
        })),
        { onConflict: 'task_id,depends_on_task_id', ignoreDuplicates: true }
      );
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    const checklistToSync = extras?.checklistItems ?? [];
    if (checklistToSync.length > 0) {
      const { error } = await client
        .from('task_checklist_items')
        .upsert(checklistToSync.map((item, idx) => mapChecklistItemToRow(task.id, item, idx, false)));
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.archivedChecklistItem) {
      const { error } = await client
        .from('task_checklist_items')
        .upsert(
          mapChecklistItemToRow(
            task.id,
            extras.archivedChecklistItem.item,
            extras.archivedChecklistItem.sortOrder,
            true
          )
        );
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.checklistHistoryEvents?.length) {
      const { error } = await client
        .from('task_checklist_history')
        .insert(extras.checklistHistoryEvents.map((ev) => mapChecklistHistoryEventToRow(task.id, ev)));
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.approvalEntries?.length) {
      const { error } = await client
        .from('task_approval_stage_history')
        .upsert(extras.approvalEntries.map((entry) => mapApprovalEntryToRow(task.id, entry)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.closureEvents?.length) {
      const { error } = await client
        .from('task_closure_history')
        .upsert(extras.closureEvents.map((event) => mapClosureEventToRow(task.id, event)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.fieldChangeEvents?.length) {
      const { error } = await client
        .from('task_field_change_history')
        .upsert(extras.fieldChangeEvents.map((event) => mapFieldChangeEventToRow(task.id, event)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.extensionRequests?.length) {
      const { error } = await client
        .from('task_extension_requests')
        .upsert(extras.extensionRequests.map((req) => mapExtensionRequestToRow(task.id, req)));
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.handoverRecords?.length) {
      const { error } = await client
        .from('task_handover_history')
        .upsert(extras.handoverRecords.map((rec) => mapHandoverRecordToRow(task.id, rec)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.delayReasons?.length) {
      const { error } = await client
        .from('task_delay_reasons')
        .upsert(extras.delayReasons.map((entry) => mapDelayReasonToRow(task.id, entry)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.workEvidence?.length) {
      const { error } = await client
        .from('task_work_evidence')
        .upsert(extras.workEvidence.map((entry) => mapWorkEvidenceToRow(task.id, entry)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.managementNotes?.length) {
      const { error } = await client
        .from('task_management_notes')
        .upsert(extras.managementNotes.map((entry) => mapManagementNoteToRow(task.id, entry)), {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      if (error) return { synced: false, reason: 'error', error: error.message };
    }

    if (extras?.activities?.length) {
      const actRes = await syncActivityLogsToSupabase(extras.activities);
      if (!actRes.synced && actRes.reason === 'error') {
        return actRes;
      }
    }

    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save task to Supabase.',
    };
  }
}

export async function syncTasksBatchToSupabase(
  tasks: TaskRecord[],
  activities: ActivityLogRecord[] = []
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  if (tasks.length === 0) return { synced: true };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };

  try {
    const { error } = await client.from('tasks').upsert(tasks.map(mapTaskToRow));
    if (error) return { synced: false, reason: 'error', error: error.message };

    const addAssignees = tasks.flatMap((t) =>
      t.additionalAssigneeIds.map((employeeId) => ({ task_id: t.id, employee_id: employeeId }))
    );
    if (addAssignees.length > 0) {
      await client
        .from('task_additional_assignees')
        .upsert(addAssignees, { onConflict: 'task_id,employee_id', ignoreDuplicates: true });
    }

    const deps = tasks.flatMap((t) =>
      (t.dependsOnTaskIds ?? []).map((depId) => ({ task_id: t.id, depends_on_task_id: depId }))
    );
    if (deps.length > 0) {
      await client
        .from('task_dependencies')
        .upsert(deps, { onConflict: 'task_id,depends_on_task_id', ignoreDuplicates: true });
    }

    const checklists = tasks.flatMap((t) =>
      (t.subtasks ?? []).map((item, idx) => mapChecklistItemToRow(t.id, item, idx, false))
    );
    if (checklists.length > 0) {
      const { error: chkErr } = await client.from('task_checklist_items').upsert(checklists);
      if (chkErr) return { synced: false, reason: 'error', error: chkErr.message };
    }

    if (activities.length > 0) {
      const actRes = await syncActivityLogsToSupabase(activities);
      if (!actRes.synced && actRes.reason === 'error') return actRes;
    }

    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not sync tasks batch to Supabase.',
    };
  }
}

export async function syncCommentToSupabase(
  comment: TaskCommentRecord,
  activity?: ActivityLogRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };

  try {
    const { error } = await client
      .from('task_comments')
      .upsert(mapCommentToRow(comment), { onConflict: 'id', ignoreDuplicates: true });
    if (error) return { synced: false, reason: 'error', error: error.message };

    if (activity) {
      const actRes = await syncActivityLogsToSupabase([activity]);
      if (!actRes.synced && actRes.reason === 'error') return actRes;
    }

    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not post comment to Supabase.',
    };
  }
}

export async function syncTaskDependencyToSupabase(
  taskId: string,
  dependsOnTaskId: string
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('task_dependencies')
      .upsert(
        { task_id: taskId, depends_on_task_id: dependsOnTaskId },
        { onConflict: 'task_id,depends_on_task_id', ignoreDuplicates: true }
      );
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save task dependency to Supabase.',
    };
  }
}
