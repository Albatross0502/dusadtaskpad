/**
 * DUSAD TASKPAD — Live Supabase Auth & RLS Database Service (Phase 7)
 *
 * All queries execute strictly under the signed-in user's JWT and are
 * enforced server-side by PostgreSQL Row Level Security (`0002_rls_and_storage_policies.sql`).
 */

import type {
  DemoDataset,
  DemoUser,
  DepartmentRecord,
  EmployeeRecord,
  ImportAuditBatchRecord,
  SubDepartmentRecord,
  UserRole,
} from '../../types/domain';
import type { CommittedImportItem, MasterImportPreviewResult } from '../../utils/masterDataImport';
import { getSupabaseClient } from './client';
import {
  mapChecklistItemToRow,
  mapDepartmentToRow,
  mapEmployeeToRow,
  mapRowToDepartment,
  mapRowToEmployee,
  mapTaskToRow,
} from './mappers';
import type {
  DepartmentPermissionRow,
  DepartmentRow,
  EmployeeRow,
  SubDepartmentRow,
} from './types';

export interface SupabaseAuthSignInResult {
  ok: boolean;
  user?: DemoUser;
  employee?: EmployeeRecord;
  mustChangePassword?: boolean;
  code?: 'not_configured' | 'invalid_credentials' | 'unlinked_employee' | 'network_error';
  message?: string;
}

const ROLE_DISPLAY_LABELS: Record<EmployeeRecord['role'], string> = {
  director: 'Director',
  super_admin: 'Super Administrator',
  department_manager: 'Department Manager',
  team_leader: 'Team Leader',
  employee: 'Employee',
  reviewer: 'Authorised Reviewer',
};

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function mapEmployeeToAppUser(employee: EmployeeRecord, departmentName: string): DemoUser {
  return {
    id: employee.id,
    email: employee.email,
    password: '',
    name: employee.name,
    role: employee.role,
    roleLabel: ROLE_DISPLAY_LABELS[employee.role] ?? employee.role,
    department: departmentName,
    designation: employee.designation,
    initials: computeInitials(employee.name),
  };
}

export async function signInWithSupabaseAuth(
  email: string,
  password: string
): Promise<SupabaseAuthSignInResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      code: 'not_configured',
      message: 'Live Supabase connection is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      return {
        ok: false,
        code: 'invalid_credentials',
        message: error?.message ?? 'Invalid Company Login ID or password.',
      };
    }

    const { data: empRow, error: empErr } = await client
      .from('employees')
      .select('*')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    if (empErr) {
      return {
        ok: false,
        code: 'network_error',
        message: `Signed in, but could not load employee profile: ${empErr.message}`,
      };
    }

    if (!empRow) {
      await client.auth.signOut();
      return {
        ok: false,
        code: 'unlinked_employee',
        message:
          'Your Supabase Auth account is active, but no matching row exists in public.employees with auth_user_id linked yet. Ask your Super Admin to link your employee profile.',
      };
    }

    const employee = mapRowToEmployee(empRow as EmployeeRow);
    if (employee.archived || !employee.active) {
      await client.auth.signOut();
      return {
        ok: false,
        code: 'invalid_credentials',
        message: 'This employee account is inactive or archived. Contact HR or Director.',
      };
    }

    let departmentName = employee.departmentId;
    const { data: deptRow } = await client
      .from('departments')
      .select('name')
      .eq('id', employee.departmentId)
      .maybeSingle();
    if (deptRow && typeof deptRow.name === 'string') {
      departmentName = deptRow.name;
    }

    return {
      ok: true,
      user: mapEmployeeToAppUser(employee, departmentName),
      employee,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Unable to reach Supabase Auth.',
    };
  }
}

export async function signOutSupabaseAuth(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // non-fatal during local logout cleanup
  }
}

export async function getActiveSupabaseAuthUser(): Promise<{
  email: string;
  id: string;
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    const u = data.session?.user;
    if (!u) return null;
    return { id: u.id, email: u.email ?? '' };
  } catch {
    return null;
  }
}

export async function restoreSupabaseAuthSession(): Promise<SupabaseAuthSignInResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      code: 'not_configured',
      message: 'Live Supabase connection is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.getSession();
    const user = data.session?.user;
    if (error || !user) {
      return {
        ok: false,
        code: 'invalid_credentials',
        message: 'No active signed-in session.',
      };
    }

    const { data: empRow, error: empErr } = await client
      .from('employees')
      .select('*')
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (empErr || !empRow) {
      await client.auth.signOut();
      return {
        ok: false,
        code: empErr ? 'network_error' : 'unlinked_employee',
        message: empErr
          ? `Could not verify employee profile: ${empErr.message}`
          : 'No active employee profile is linked to this account.',
      };
    }

    const employee = mapRowToEmployee(empRow as EmployeeRow);
    const lockedUntilMs = employee.lockedUntil ? Date.parse(employee.lockedUntil) : NaN;
    const isTemporarilyLocked = !Number.isNaN(lockedUntilMs) && lockedUntilMs > Date.now();
    if (employee.archived || !employee.active || employee.isLocked || isTemporarilyLocked) {
      await client.auth.signOut();
      return {
        ok: false,
        code: 'invalid_credentials',
        message: employee.isLocked || isTemporarilyLocked
          ? 'This account is locked. Contact your administrator.'
          : 'This employee account is inactive or archived.',
      };
    }

    let departmentName = employee.departmentId;
    const { data: deptRow } = await client
      .from('departments')
      .select('name')
      .eq('id', employee.departmentId)
      .maybeSingle();
    if (deptRow && typeof deptRow.name === 'string') {
      departmentName = deptRow.name;
    }

    return {
      ok: true,
      user: mapEmployeeToAppUser(employee, departmentName),
      employee,
      mustChangePassword: Boolean(employee.mustChangePassword),
    };
  } catch (err) {
    return {
      ok: false,
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Unable to verify session.',
    };
  }
}

export interface LiveTableCounts {
  departments: number | null;
  employees: number | null;
  tasks: number | null;
  importBatches: number | null;
  attachmentFiles: number | null;
  attachmentBytes: number | null;
}

export async function fetchLiveSupabaseCounts(): Promise<LiveTableCounts | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const [d, e, t, b, a] = await Promise.all([
      client.from('departments').select('id', { count: 'exact', head: true }),
      client.from('employees').select('id', { count: 'exact', head: true }),
      client.from('tasks').select('id', { count: 'exact', head: true }),
      client.from('import_batches').select('id', { count: 'exact', head: true }),
      client.from('task_attachments').select('size_bytes', { count: 'exact' }),
    ]);

    let attachmentBytes: number | null = null;
    if (!a.error && Array.isArray(a.data)) {
      attachmentBytes = a.data.reduce((sum, row) => {
        const val = Number((row as { size_bytes?: number | string | null }).size_bytes ?? 0);
        return sum + (Number.isFinite(val) && val > 0 ? val : 0);
      }, 0);
    }

    return {
      departments: d.error ? null : (d.count ?? 0),
      employees: e.error ? null : (e.count ?? 0),
      tasks: t.error ? null : (t.count ?? 0),
      importBatches: b.error ? null : (b.count ?? 0),
      attachmentFiles: a.error ? null : (a.count ?? a.data?.length ?? 0),
      attachmentBytes,
    };
  } catch {
    return null;
  }
}

/**
 * Pure, testable hydrator that attaches `sub_departments` and
 * `department_permissions` rows onto their parent `DepartmentRecord`s verbatim.
 */
export function hydrateDepartmentsWithOrgRows(
  deptRows: DepartmentRow[],
  subRows: SubDepartmentRow[],
  permRows: DepartmentPermissionRow[] = []
): DepartmentRecord[] {
  const subsByDept = new Map<string, SubDepartmentRecord[]>();
  for (const sub of subRows) {
    const list = subsByDept.get(sub.department_id) ?? [];
    list.push({
      id: sub.id,
      name: sub.name,
      active: Boolean(sub.active),
      restrictedAt: sub.restricted_at ?? undefined,
      restrictedById: sub.restricted_by_id ?? undefined,
    });
    subsByDept.set(sub.department_id, list);
  }

  const permsByDept = new Map<string, Partial<Record<UserRole, Record<string, boolean>>>>();
  for (const perm of permRows) {
    const existing = permsByDept.get(perm.department_id) ?? {};
    const roleMap = { ...(existing[perm.role] ?? {}) };
    roleMap[perm.permission_key] = Boolean(perm.allowed);
    existing[perm.role] = roleMap;
    permsByDept.set(perm.department_id, existing);
  }

  return deptRows.map((row) => {
    const subRecords = subsByDept.get(row.id) ?? [];
    const base = mapRowToDepartment(
      row,
      subRecords.map((s) => s.name)
    );
    const overrides = permsByDept.get(row.id);
    return {
      ...base,
      subDepartmentRecords: subRecords,
      ...(overrides ? { rolePermissionOverrides: overrides } : {}),
    };
  });
}

/**
 * Pure, non-destructive merge of live Supabase organisation master rows into
 * the local workspace dataset. Live rows win for matching IDs; local-only rows
 * are kept intact so no historical tasks or audit references are ever orphaned.
 */
export function mergeOrgSnapshotIntoDataset(
  dataset: DemoDataset,
  snapshot: {
    departments: DepartmentRecord[];
    employees: EmployeeRecord[];
  }
): DemoDataset {
  const deptMap = new Map<string, DepartmentRecord>();
  for (const dept of dataset.departments) {
    deptMap.set(dept.id, dept);
  }
  for (const liveDept of snapshot.departments) {
    deptMap.set(liveDept.id, liveDept);
  }

  const empMap = new Map<string, EmployeeRecord>();
  for (const emp of dataset.employees) {
    empMap.set(emp.id, emp);
  }
  for (const liveEmp of snapshot.employees) {
    const prev = empMap.get(liveEmp.id);
    empMap.set(liveEmp.id, {
      ...liveEmp,
      restoredByName: liveEmp.restoredByName ?? prev?.restoredByName,
    });
  }

  return {
    ...dataset,
    departments: Array.from(deptMap.values()),
    employees: Array.from(empMap.values()),
  };
}

export async function fetchLiveDepartments(): Promise<DepartmentRecord[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const [deptsRes, subsRes, permsRes] = await Promise.all([
      client.from('departments').select('*').order('name'),
      client.from('sub_departments').select('*').order('name'),
      client.from('department_permissions').select('*'),
    ]);
    if (deptsRes.error || !deptsRes.data) return null;
    return hydrateDepartmentsWithOrgRows(
      deptsRes.data as DepartmentRow[],
      subsRes.error || !subsRes.data ? [] : (subsRes.data as SubDepartmentRow[]),
      permsRes.error || !permsRes.data ? [] : (permsRes.data as DepartmentPermissionRow[])
    );
  } catch {
    return null;
  }
}

export async function fetchLiveEmployees(): Promise<EmployeeRecord[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client.from('employees').select('*').order('name');
    if (error || !data) return null;
    const rows = data as EmployeeRow[];
    const actorNameById = new Map<string, string>();
    for (const row of rows) {
      actorNameById.set(row.id, row.name);
    }
    return rows.map((row) => mapRowToEmployee(row, actorNameById));
  } catch {
    return null;
  }
}

export interface LiveOrgSnapshotResult {
  ok: boolean;
  reason?: 'not_configured' | 'no_session' | 'error';
  departments: DepartmentRecord[];
  employees: EmployeeRecord[];
  error?: string;
}

export async function fetchLiveOrgSnapshot(): Promise<LiveOrgSnapshotResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, reason: 'not_configured', departments: [], employees: [] };
  }
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) {
    return { ok: false, reason: 'no_session', departments: [], employees: [] };
  }
  try {
    const [deptsRes, subsRes, permsRes, empsRes] = await Promise.all([
      client.from('departments').select('*').order('name'),
      client.from('sub_departments').select('*').order('name'),
      client.from('department_permissions').select('*'),
      client.from('employees').select('*').order('name'),
    ]);

    const firstErr = deptsRes.error ?? subsRes.error ?? permsRes.error ?? empsRes.error;
    if (firstErr) {
      return {
        ok: false,
        reason: 'error',
        departments: [],
        employees: [],
        error: firstErr.message,
      };
    }

    const empRows = (empsRes.data ?? []) as EmployeeRow[];
    const actorNameById = new Map<string, string>();
    for (const row of empRows) {
      actorNameById.set(row.id, row.name);
    }

    return {
      ok: true,
      departments: hydrateDepartmentsWithOrgRows(
        (deptsRes.data ?? []) as DepartmentRow[],
        (subsRes.data ?? []) as SubDepartmentRow[],
        (permsRes.data ?? []) as DepartmentPermissionRow[]
      ),
      employees: empRows.map((row) => mapRowToEmployee(row, actorNameById)),
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      departments: [],
      employees: [],
      error: err instanceof Error ? err.message : 'Unable to load organisation records from Supabase.',
    };
  }
}

export interface SupabaseSyncResult {
  synced: boolean;
  reason?: 'not_configured' | 'no_session' | 'error';
  error?: string;
}

export async function syncDepartmentToSupabase(
  dept: DepartmentRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client.from('departments').upsert(mapDepartmentToRow(dept));
    if (error) return { synced: false, reason: 'error', error: error.message };

    const subRecords = dept.subDepartmentRecords ?? [];
    if (subRecords.length > 0) {
      const subRows: SubDepartmentRow[] = subRecords.map((sub) => ({
        id: sub.id,
        department_id: dept.id,
        name: sub.name,
        active: Boolean(sub.active),
        restricted_at: sub.restrictedAt ?? null,
        restricted_by_id: sub.restrictedById ?? null,
        source_ref: dept.sourceRef ?? null,
        source_row_number: dept.sourceRowNumber ?? null,
      }));
      const { error: subErr } = await client.from('sub_departments').upsert(subRows);
      if (subErr) return { synced: false, reason: 'error', error: subErr.message };
    }
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save department to Supabase.',
    };
  }
}

export async function syncSubDepartmentToSupabase(
  departmentId: string,
  sub: SubDepartmentRecord
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const row: SubDepartmentRow = {
      id: sub.id,
      department_id: departmentId,
      name: sub.name,
      active: Boolean(sub.active),
      restricted_at: sub.restrictedAt ?? null,
      restricted_by_id: sub.restrictedById ?? null,
      source_ref: null,
      source_row_number: null,
    };
    const { error } = await client.from('sub_departments').upsert(row);
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save sub-department to Supabase.',
    };
  }
}

export async function syncEmployeeToSupabase(
  emp: EmployeeRecord,
  options?: { restoredById?: string }
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('employees')
      .upsert(mapEmployeeToRow(emp, { restoredById: options?.restoredById }));
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save employee to Supabase.',
    };
  }
}

export async function syncEmployeesBatchToSupabase(
  employees: EmployeeRecord[]
): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  if (employees.length === 0) return { synced: true };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const { error } = await client
      .from('employees')
      .upsert(employees.map((emp) => mapEmployeeToRow(emp)));
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not sync employee updates to Supabase.',
    };
  }
}

export async function syncDepartmentPermissionToSupabase(params: {
  departmentId: string;
  role: UserRole;
  permissionKey: string;
  allowed: boolean;
  updatedById: string;
}): Promise<SupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) return { synced: false, reason: 'not_configured' };
  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) return { synced: false, reason: 'no_session' };
  try {
    const row: DepartmentPermissionRow = {
      department_id: params.departmentId,
      role: params.role,
      permission_key: params.permissionKey,
      allowed: params.allowed,
      updated_by_id: params.updatedById,
    };
    const { error } = await client
      .from('department_permissions')
      .upsert(row, { onConflict: 'department_id,role,permission_key' });
    if (error) return { synced: false, reason: 'error', error: error.message };
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Could not save department permission to Supabase.',
    };
  }
}

export interface ImportBatchDbPayload {
  batchRow: {
    entity_type: 'departments' | 'employees' | 'tasks';
    source_filename: string;
    status: 'committed';
    total_rows: number;
    committed_rows: number;
    inconsistency_count: number;
    inconsistency_report: ImportAuditBatchRecord['issues'];
    uploaded_by_id: string;
    approved_by_id: string;
    approved_at: string;
    committed_at: string;
    notes: string | null;
  };
  recordRows: Array<{
    row_number: number;
    target_table: 'departments' | 'employees' | 'tasks';
    target_record_id: string | null;
    raw_payload: Record<string, string>;
    inconsistencies: MasterImportPreviewResult['issues'];
    disposition: 'approved' | 'skipped_with_approval' | 'error';
  }>;
}

/**
 * Pure, testable builder for `public.import_batches` + `public.import_batch_records`
 * preserving exact verbatim workbook cell values and source row dispositions.
 */
export function buildImportBatchPayload(params: {
  preview: MasterImportPreviewResult;
  batch: ImportAuditBatchRecord;
  committedItems: CommittedImportItem[];
  actorId: string;
  isoTimestamp: string;
}): ImportBatchDbPayload {
  const { preview, batch, committedItems, actorId, isoTimestamp } = params;
  const targetByRow = new Map<number, string>();
  for (const item of committedItems) {
    targetByRow.set(item.rowNumber, item.targetId);
  }

  return {
    batchRow: {
      entity_type: preview.entityType,
      source_filename: preview.sourceFileName,
      status: 'committed',
      total_rows: preview.totalRows,
      committed_rows: committedItems.length,
      inconsistency_count: preview.issues.length,
      inconsistency_report: preview.issues,
      uploaded_by_id: actorId,
      approved_by_id: actorId,
      approved_at: isoTimestamp,
      committed_at: isoTimestamp,
      notes: batch.notes ?? null,
    },
    recordRows: preview.rows.map((row) => {
      const targetId = targetByRow.get(row.rowNumber) ?? null;
      const disposition = row.hasError
        ? 'error'
        : targetId
          ? 'approved'
          : 'skipped_with_approval';
      return {
        row_number: row.rowNumber,
        target_table: preview.entityType,
        target_record_id: targetId,
        raw_payload: { ...row.rawValues },
        inconsistencies: row.issues,
        disposition,
      };
    }),
  };
}

export interface MasterImportSupabaseSyncResult {
  synced: boolean;
  reason?: 'not_configured' | 'demo_local_session' | 'error';
  batchUuid?: string;
  syncedCount?: number;
  error?: string;
}

/**
 * Persists a committed Master Data Import batch and its records to live Supabase
 * strictly under the signed-in user's JWT and PostgreSQL Row Level Security.
 * Returns `{ synced: false, reason: 'demo_local_session' }` honestly when in demo mode.
 */
export async function syncMasterImportBatchToSupabase(params: {
  preview: MasterImportPreviewResult;
  batch: ImportAuditBatchRecord;
  committedItems: CommittedImportItem[];
  actorId: string;
}): Promise<MasterImportSupabaseSyncResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { synced: false, reason: 'not_configured' };
  }

  const activeUser = await getActiveSupabaseAuthUser();
  if (!activeUser) {
    return { synced: false, reason: 'demo_local_session' };
  }

  const isoTimestamp = new Date().toISOString();
  const payload = buildImportBatchPayload({ ...params, isoTimestamp });

  try {
    const { data: batchData, error: batchErr } = await client
      .from('import_batches')
      .insert(payload.batchRow)
      .select('id')
      .single();

    if (batchErr || !batchData?.id) {
      return {
        synced: false,
        reason: 'error',
        error: batchErr?.message ?? 'Could not create Supabase import batch record.',
      };
    }

    const batchUuid = String(batchData.id);
    const { entityType } = params.preview;

    if (entityType === 'departments') {
      const deptRows = params.committedItems
        .filter((it) => Boolean(it.department))
        .map((it) => ({
          ...mapDepartmentToRow(it.department!, params.preview.sourceRef, it.rowNumber),
          source_batch_id: batchUuid,
        }));
      if (deptRows.length > 0) {
        const { error: deptErr } = await client.from('departments').upsert(deptRows);
        if (deptErr) {
          return { synced: false, reason: 'error', batchUuid, error: deptErr.message };
        }
      }

      const subRows = params.committedItems.flatMap((it) => {
        if (!it.department) return [];
        const recs = it.department.subDepartmentRecords ?? [];
        if (recs.length > 0) {
          return recs.map((sub) => ({
            id: sub.id,
            department_id: it.department!.id,
            name: sub.name,
            active: sub.active,
            source_batch_id: batchUuid,
            source_ref: params.preview.sourceRef,
            source_row_number: it.rowNumber,
          }));
        }
        return it.department.subDepartments.map((name, idx) => ({
          id: `${it.department!.id}-sub-${idx + 1}`,
          department_id: it.department!.id,
          name,
          active: true,
          source_batch_id: batchUuid,
          source_ref: params.preview.sourceRef,
          source_row_number: it.rowNumber,
        }));
      });
      if (subRows.length > 0) {
        const { error: subErr } = await client.from('sub_departments').upsert(subRows);
        if (subErr) {
          return { synced: false, reason: 'error', batchUuid, error: subErr.message };
        }
      }
    } else if (entityType === 'employees') {
      const empRows = params.committedItems
        .filter((it) => Boolean(it.employee))
        .map((it) => ({
          ...mapEmployeeToRow(it.employee!, {
            sourceRef: params.preview.sourceRef,
            sourceRowNumber: it.rowNumber,
          }),
          source_batch_id: batchUuid,
        }));
      if (empRows.length > 0) {
        const { error: empErr } = await client.from('employees').upsert(empRows);
        if (empErr) {
          return { synced: false, reason: 'error', batchUuid, error: empErr.message };
        }
      }
    } else {
      const taskRows = params.committedItems
        .filter((it) => Boolean(it.task))
        .map((it) => ({
          ...mapTaskToRow({
            ...it.task!,
            sourceRef: params.preview.sourceRef,
            sourceRowNumber: it.rowNumber,
          }),
          source_batch_id: batchUuid,
        }));
      if (taskRows.length > 0) {
        const { error: taskErr } = await client.from('tasks').upsert(taskRows);
        if (taskErr) {
          return { synced: false, reason: 'error', batchUuid, error: taskErr.message };
        }
      }

      const checklistRows = params.committedItems.flatMap((it) =>
        (it.task?.subtasks ?? []).map((item, idx) => mapChecklistItemToRow(it.task!.id, item, idx))
      );
      if (checklistRows.length > 0) {
        const { error: chkErr } = await client.from('task_checklist_items').upsert(checklistRows);
        if (chkErr) {
          return { synced: false, reason: 'error', batchUuid, error: chkErr.message };
        }
      }
    }

    if (payload.recordRows.length > 0) {
      const recordInsertRows = payload.recordRows.map((r) => ({ ...r, batch_id: batchUuid }));
      const { error: recErr } = await client.from('import_batch_records').insert(recordInsertRows);
      if (recErr) {
        return { synced: false, reason: 'error', batchUuid, error: recErr.message };
      }
    }

    return { synced: true, batchUuid, syncedCount: params.committedItems.length };
  } catch (err) {
    return {
      synced: false,
      reason: 'error',
      error: err instanceof Error ? err.message : 'Unexpected error syncing import batch to Supabase.',
    };
  }
}
