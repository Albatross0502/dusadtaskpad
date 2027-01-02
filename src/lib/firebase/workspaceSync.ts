/**
 * DUSAD TASKPAD — Cloud Firestore Workspace Sync Service
 *
 * Connects verified Firebase Super Admin sessions to Cloud Firestore
 * (`inlaid-summit-g61wv`) using strict rule-compliant payloads matching
 * `firebase-blueprint.json` and `firestore.rules`.
 *
 * Security & Quota Rules:
 *  - Only runs when a verified Firebase Auth user is signed in.
 *  - Uses bounded `limit(...)` queries on every collection read.
 *  - Never stores plaintext passwords or base64 file blobs in Firestore.
 *  - Uses structured `handleFirestoreError(...)` on every Firestore call.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  DepartmentRecord,
  DemoDataset,
  EmployeeRecord,
  TaskRecord,
} from '../../types/domain';
import type { SystemSettings } from '../../utils/admin';
import { auth, db } from './config';
import { OperationType, handleFirestoreError } from './errors';

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 120);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeLoginId(raw: string, fallback: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 40);
  if (cleaned.length >= 3) return cleaned;
  return sanitizeId(fallback, 'EMP').toUpperCase().slice(0, 40).padEnd(3, '0');
}

function clampStr(raw: string | undefined | null, maxLen: number): string {
  return (raw ?? '').trim().slice(0, maxLen);
}

function isValidIsoDate(raw: string | undefined): boolean {
  return Boolean(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw));
}

export function isFirebaseSessionVerified(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

/** Syncs a single Department record to Cloud Firestore. */
export async function syncDepartmentToFirestore(dept: DepartmentRecord): Promise<void> {
  if (!isFirebaseSessionVerified()) return;
  const deptId = sanitizeId(dept.id, 'DEPT');
  const path = `departments/${deptId}`;
  try {
    const ref = doc(db, 'departments', deptId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: clampStr(dept.name, 120) || deptId,
        active: dept.active !== false,
        restricted: Boolean(dept.restrictedAt),
        ...(dept.managerId ? { managerId: sanitizeId(dept.managerId, 'EMP') } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        id: deptId,
        name: clampStr(dept.name, 120) || deptId,
        active: dept.active !== false,
        restricted: Boolean(dept.restrictedAt),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (dept.managerId) payload.managerId = sanitizeId(dept.managerId, 'EMP');
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Syncs a single Employee record (plus isolated private contact subdoc) to Cloud Firestore. */
export async function syncEmployeeToFirestore(emp: EmployeeRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const empId = sanitizeId(emp.id, 'EMP');
  const deptId = sanitizeId(emp.departmentId || 'DEPT-ADMIN', 'DEPT');
  const loginId = sanitizeLoginId(emp.loginId || emp.employeeCode || empId, empId);
  const path = `employees/${empId}`;

  try {
    // Ensure referenced department doc exists before creating employee (required by firestore.rules).
    const deptRef = doc(db, 'departments', deptId);
    const deptSnap = await getDoc(deptRef);
    if (!deptSnap.exists()) {
      await setDoc(deptRef, {
        id: deptId,
        name: deptId,
        active: true,
        restricted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const empRef = doc(db, 'employees', empId);
    const empSnap = await getDoc(empRef);
    const passwordStatus = emp.mustChangePassword ? 'temporary' : 'changed_by_employee';

    if (empSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        employeeCode: clampStr(emp.employeeCode || empId, 40),
        loginId,
        name: clampStr(emp.name, 120) || empId,
        departmentId: deptId,
        role: emp.role,
        active: emp.active !== false,
        archived: Boolean(emp.archived),
        passwordStatus,
        updatedAt: serverTimestamp(),
      };
      if (emp.subDepartment?.trim()) updatePayload.subDepartment = clampStr(emp.subDepartment, 120);
      if (emp.designation?.trim()) updatePayload.designation = clampStr(emp.designation, 120);
      if (emp.managerId?.trim()) updatePayload.managerId = clampStr(emp.managerId, 128);
      if (emp.teamLeaderId?.trim()) updatePayload.teamLeaderId = clampStr(emp.teamLeaderId, 128);
      await updateDoc(empRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id: empId,
        authUid: empId,
        employeeCode: clampStr(emp.employeeCode || empId, 40),
        loginId,
        name: clampStr(emp.name, 120) || empId,
        departmentId: deptId,
        role: emp.role,
        active: emp.active !== false,
        archived: Boolean(emp.archived),
        passwordStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (emp.subDepartment?.trim()) createPayload.subDepartment = clampStr(emp.subDepartment, 120);
      if (emp.designation?.trim()) createPayload.designation = clampStr(emp.designation, 120);
      if (emp.managerId?.trim()) createPayload.managerId = clampStr(emp.managerId, 128);
      if (emp.teamLeaderId?.trim()) createPayload.teamLeaderId = clampStr(emp.teamLeaderId, 128);
      await setDoc(empRef, createPayload);
    }

    // Isolated PII contact subdocument
    const contactRef = doc(db, 'employees', empId, 'private', 'contact');
    const contactSnap = await getDoc(contactRef);
    const contactPayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (emp.email?.trim()) contactPayload.email = clampStr(emp.email, 180);
    if (emp.phone?.trim()) contactPayload.phone = clampStr(emp.phone, 30);

    if (contactSnap.exists()) {
      await updateDoc(contactRef, contactPayload);
    } else {
      await setDoc(contactRef, {
        employeeId: empId,
        authUid: empId,
        ...contactPayload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Syncs a single Task record to Cloud Firestore (no base64 attachments). */
export async function syncTaskToFirestore(task: TaskRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const taskId = sanitizeId(task.id, 'TSK');
  const deptId = sanitizeId(task.departmentId || 'DEPT-ADMIN', 'DEPT');
  const path = `tasks/${taskId}`;

  try {
    const deptRef = doc(db, 'departments', deptId);
    const deptSnap = await getDoc(deptRef);
    if (!deptSnap.exists()) {
      await setDoc(deptRef, {
        id: deptId,
        name: deptId,
        active: true,
        restricted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const taskRef = doc(db, 'tasks', taskId);
    const taskSnap = await getDoc(taskRef);
    const priorityMap: Record<string, 'High' | 'Medium' | 'Low'> = {
      High: 'High',
      Urgent: 'High',
      Medium: 'Medium',
      Low: 'Low',
    };
    const safePriority = priorityMap[task.priority] ?? 'Medium';
    const allowedCategories = ['Daily', 'Weekly', 'Monthly', 'Other'];
    const safeCategory = allowedCategories.includes(task.category) ? task.category : 'Other';
    const allowedStatuses = [
      'Assigned',
      'Not Started',
      'In Progress',
      'Under Review',
      'Changes Requested',
      'On Hold',
      'Closed But Incomplete',
      'Completed',
    ];
    const safeStatus = allowedStatuses.includes(task.status) ? task.status : 'Assigned';

    const mutableFields: Record<string, unknown> = {
      title: clampStr(task.title, 240) || taskId,
      departmentId: deptId,
      assigneeUid: clampStr(task.assigneeId || user.uid, 128),
      category: safeCategory,
      priority: safePriority,
      status: safeStatus,
      progressPercent: Math.max(0, Math.min(100, Number(task.progressPercent ?? 0))),
      archived: Boolean(task.archived || task.archivedAt),
      updatedAt: serverTimestamp(),
    };
    if (task.instructions?.trim()) mutableFields.description = clampStr(task.instructions, 4000);
    if (task.subDepartment?.trim()) mutableFields.subDepartment = clampStr(task.subDepartment, 120);
    if (task.reviewerId?.trim()) mutableFields.reviewerUid = clampStr(task.reviewerId, 128);
    if (isValidIsoDate(task.dueDate)) mutableFields.dueDate = task.dueDate;
    if (task.dueTime?.trim()) mutableFields.dueTime = clampStr(task.dueTime, 16);

    if (taskSnap.exists()) {
      await updateDoc(taskRef, mutableFields);
    } else {
      await setDoc(taskRef, {
        id: taskId,
        creatorUid: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Syncs global system settings to Cloud Firestore. */
export async function syncSystemSettingsToFirestore(
  settings: SystemSettings,
  maintenanceMode = false,
  maintenanceMessage = ''
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = 'systemSettings/global';
  try {
    const ref = doc(db, 'systemSettings', 'global');
    const payload: Record<string, unknown> = {
      companyName: clampStr(settings.companyName, 160) || 'DUSAD AGROFOOD PVT. LTD.',
      timezone: 'Asia/Kolkata',
      defaultLanguage: 'en',
      maintenanceMode: Boolean(maintenanceMode),
      requireReturnReason: Boolean(settings.requireReturnReason),
      allowMultiLevelApproval: Boolean(settings.allowMultiLevelApproval),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    };
    if (maintenanceMessage.trim()) {
      payload.maintenanceMessage = clampStr(maintenanceMessage, 500);
    }
    await setDoc(ref, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Appends a single activity log entry to Cloud Firestore (never logs passwords). */
export async function syncActivityLogToFirestore(entry: {
  id: string;
  action: string;
  departmentId?: string;
  targetId?: string;
  detail?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const logId = sanitizeId(entry.id, 'ACT');
  const path = `activityLogs/${logId}`;
  try {
    const payload: Record<string, unknown> = {
      id: logId,
      actorUid: user.uid,
      action: clampStr(entry.action, 120) || 'workspace_action',
      source: 'website',
      createdAt: serverTimestamp(),
    };
    if (entry.departmentId?.trim()) payload.departmentId = clampStr(entry.departmentId, 128);
    if (entry.targetId?.trim()) payload.targetId = clampStr(entry.targetId, 128);
    if (entry.detail?.trim()) payload.detail = clampStr(entry.detail, 1000);
    await setDoc(doc(db, 'activityLogs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface FirestoreHydrationResult {
  ok: boolean;
  departmentCount: number;
  employeeCount: number;
  taskCount: number;
  departments: Array<{ id: string; name: string; active: boolean; restricted: boolean }>;
  employees: Array<{
    id: string;
    employeeCode: string;
    loginId: string;
    name: string;
    departmentId: string;
    subDepartment?: string;
    designation?: string;
    role: EmployeeRecord['role'];
    active: boolean;
    archived: boolean;
    passwordStatus?: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    description?: string;
    departmentId: string;
    subDepartment?: string;
    assigneeUid: string;
    reviewerUid?: string;
    category: TaskRecord['category'];
    priority: TaskRecord['priority'];
    status: TaskRecord['status'];
    progressPercent: number;
    dueDate?: string;
    dueTime?: string;
    archived: boolean;
  }>;
}

/**
 * Bounded one-time read of live Cloud Firestore workspace collections.
 * Safe when empty: caller keeps existing local dataset intact when counts are 0.
 */
export async function fetchFirestoreWorkspaceSnapshot(): Promise<FirestoreHydrationResult> {
  if (!isFirebaseSessionVerified()) {
    return {
      ok: false,
      departmentCount: 0,
      employeeCount: 0,
      taskCount: 0,
      departments: [],
      employees: [],
      tasks: [],
    };
  }

  try {
    const [deptSnap, empSnap, taskSnap] = await Promise.all([
      getDocs(query(collection(db, 'departments'), limit(100))),
      getDocs(query(collection(db, 'employees'), limit(200))),
      getDocs(query(collection(db, 'tasks'), limit(200))),
    ]);

    const departments = deptSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? d.id),
        active: data.active !== false,
        restricted: Boolean(data.restricted),
      };
    });

    const employees = empSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        employeeCode: String(data.employeeCode ?? d.id),
        loginId: String(data.loginId ?? data.employeeCode ?? d.id),
        name: String(data.name ?? d.id),
        departmentId: String(data.departmentId ?? 'DEPT-ADMIN'),
        subDepartment: typeof data.subDepartment === 'string' ? data.subDepartment : undefined,
        designation: typeof data.designation === 'string' ? data.designation : undefined,
        role: (data.role as EmployeeRecord['role']) ?? 'employee',
        active: data.active !== false,
        archived: Boolean(data.archived),
        passwordStatus: typeof data.passwordStatus === 'string' ? data.passwordStatus : undefined,
      };
    });

    const tasks = taskSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? d.id),
        description: typeof data.description === 'string' ? data.description : undefined,
        departmentId: String(data.departmentId ?? 'DEPT-ADMIN'),
        subDepartment: typeof data.subDepartment === 'string' ? data.subDepartment : undefined,
        assigneeUid: String(data.assigneeUid ?? ''),
        reviewerUid: typeof data.reviewerUid === 'string' ? data.reviewerUid : undefined,
        category: (data.category as TaskRecord['category']) ?? 'Other',
        priority: (data.priority as TaskRecord['priority']) ?? 'Medium',
        status: (data.status as TaskRecord['status']) ?? 'Assigned',
        progressPercent: typeof data.progressPercent === 'number' ? data.progressPercent : 0,
        dueDate: typeof data.dueDate === 'string' ? data.dueDate : undefined,
        dueTime: typeof data.dueTime === 'string' ? data.dueTime : undefined,
        archived: Boolean(data.archived),
      };
    });

    return {
      ok: true,
      departmentCount: departments.length,
      employeeCount: employees.length,
      taskCount: tasks.length,
      departments,
      employees,
      tasks,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'departments/employees/tasks');
  }
}

/** Merges remote Firestore employees into the active dataset without dropping local fields. */
export function mergeFirestoreEmployees(
  dataset: DemoDataset,
  remoteEmployees: FirestoreHydrationResult['employees']
): DemoDataset {
  if (remoteEmployees.length === 0) return dataset;
  const byId = new Map(dataset.employees.map((e) => [e.id, e]));
  for (const r of remoteEmployees) {
    const existing = byId.get(r.id);
    if (existing) {
      byId.set(r.id, {
        ...existing,
        employeeCode: r.employeeCode,
        loginId: r.loginId,
        name: r.name,
        departmentId: r.departmentId,
        subDepartment: r.subDepartment ?? existing.subDepartment,
        designation: r.designation ?? existing.designation,
        role: r.role,
        active: r.active,
        archived: r.archived || undefined,
        mustChangePassword: r.passwordStatus === 'temporary',
      });
    } else {
      byId.set(r.id, {
        id: r.id,
        employeeCode: r.employeeCode,
        loginId: r.loginId,
        name: r.name,
        email: '',
        phone: '',
        departmentId: r.departmentId,
        subDepartment: r.subDepartment,
        designation: r.designation ?? 'Staff',
        role: r.role,
        managerId: null,
        teamLeaderId: null,
        active: r.active,
        archived: r.archived || undefined,
        mustChangePassword: r.passwordStatus === 'temporary',
      });
    }
  }
  return { ...dataset, employees: Array.from(byId.values()) };
}

/** One-time safe batch seed for an empty Firestore database (explicit admin trigger, <=10 docs per collection). */
export async function seedInitialWorkspaceToFirestore(dataset: DemoDataset): Promise<{
  seededDepartments: number;
  seededEmployees: number;
  settingsSeeded: boolean;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Super Admin Gmail sign-in required.');
  }
  const batch = writeBatch(db);
  const depts = dataset.departments.slice(0, 10);
  const emps = dataset.employees.slice(0, 10);
  for (const dept of depts) {
    const id = sanitizeId(dept.id, 'DEPT');
    batch.set(
      doc(db, 'departments', id),
      {
        id,
        name: clampStr(dept.name, 120) || id,
        active: dept.active !== false,
        restricted: Boolean(dept.restrictedAt),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();
  for (const emp of emps) {
    await syncEmployeeToFirestore(emp);
  }
  const settingsRef = doc(db, 'systemSettings', 'global');
  const settingsSnap = await getDoc(settingsRef);
  let settingsSeeded = false;
  if (!settingsSnap.exists()) {
    await setDoc(settingsRef, {
      companyName: 'DUSAD AGROFOOD PVT. LTD.',
      timezone: 'Asia/Kolkata',
      defaultLanguage: 'en',
      maintenanceMode: false,
      requireReturnReason: true,
      allowMultiLevelApproval: true,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    settingsSeeded = true;
  }
  await syncActivityLogToFirestore({
    id: `ACT-SEED-${Date.now()}`,
    action: 'phase4_staging_seed',
    detail: `Seeded ${depts.length} departments and ${emps.length} employees into Cloud Firestore staging.`,
  });
  return { seededDepartments: depts.length, seededEmployees: emps.length, settingsSeeded };
}

/** Syncs a single Sub-Department document matching firestore.rules isValidSubDepartment(). */
export async function syncSubDepartmentToFirestore(input: {
  id: string;
  departmentId: string;
  name: string;
  active: boolean;
}): Promise<void> {
  if (!isFirebaseSessionVerified()) return;
  const subId = sanitizeId(input.id, 'SUB');
  const deptId = sanitizeId(input.departmentId, 'DEPT');
  const path = `subDepartments/${subId}`;
  try {
    const deptRef = doc(db, 'departments', deptId);
    const deptSnap = await getDoc(deptRef);
    if (!deptSnap.exists()) {
      await setDoc(deptRef, {
        id: deptId,
        name: deptId,
        active: true,
        restricted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const ref = doc(db, 'subDepartments', subId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: clampStr(input.name, 120) || subId,
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: subId,
        departmentId: deptId,
        name: clampStr(input.name, 120) || subId,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Syncs a validated HTTPS Linked Document matching firestore.rules isValidLinkedDocument(). */
export async function syncLinkedDocumentToFirestore(input: {
  id: string;
  taskId: string;
  title: string;
  url: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const trimmedUrl = input.url.trim();
  if (!/^https:\/\/.+/i.test(trimmedUrl)) return;
  const docId = sanitizeId(input.id, 'DOC');
  const taskId = sanitizeId(input.taskId, 'TSK');
  const path = `linkedDocuments/${docId}`;
  try {
    await setDoc(doc(db, 'linkedDocuments', docId), {
      id: docId,
      taskId,
      title: clampStr(input.title, 200) || docId,
      url: clampStr(trimmedUrl, 1000),
      addedByUid: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Logs a verified Backup execution metadata record (zero secrets). */
export async function syncBackupRecordToFirestore(input: {
  id: string;
  status: 'completed' | 'failed' | 'verified';
  scope: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const backupId = sanitizeId(input.id, 'BKP');
  const path = `backups/${backupId}`;
  try {
    await setDoc(doc(db, 'backups', backupId), {
      id: backupId,
      status: input.status,
      scope: clampStr(input.scope, 120) || 'workspace',
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Logs a bulk Excel/CSV/Paste import provenance batch (zero secrets). */
export async function syncImportBatchToFirestore(input: {
  id: string;
  entityType: 'departments' | 'employees' | 'tasks' | 'mixed';
  sourceFilename: string;
  status: 'preview' | 'committed' | 'failed';
  rowCount: number;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const batchId = sanitizeId(input.id, 'IMP');
  const path = `importBatches/${batchId}`;
  try {
    await setDoc(doc(db, 'importBatches', batchId), {
      id: batchId,
      entityType: input.entityType,
      sourceFilename: clampStr(input.sourceFilename, 255) || 'import.xlsx',
      status: input.status,
      rowCount: Math.max(0, Math.min(10000, Math.floor(input.rowCount))),
      importedByUid: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface FirestoreStagingProbeResult {
  ok: boolean;
  authenticated: boolean;
  latencyMs: number;
  counts: {
    departments: number;
    employees: number;
    tasks: number;
    activityLogs: number;
    settingsExists: boolean;
  };
  message: string;
}

/**
 * Bounded Phase 4 read probe across core Firestore collections.
 * Honest about auth requirement and never fabricates counts when signed out.
 */
export async function runFirestoreStagingProbe(): Promise<FirestoreStagingProbeResult> {
  const started = performance.now();
  if (!isFirebaseSessionVerified()) {
    return {
      ok: false,
      authenticated: false,
      latencyMs: Math.round(performance.now() - started),
      counts: { departments: 0, employees: 0, tasks: 0, activityLogs: 0, settingsExists: false },
      message: 'Sign in with verified Super Admin Gmail (hardikgautam.2002@gmail.com) to read live Firestore collections.',
    };
  }
  try {
    const [deptSnap, empSnap, taskSnap, logSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'departments'), limit(100))),
      getDocs(query(collection(db, 'employees'), limit(200))),
      getDocs(query(collection(db, 'tasks'), limit(200))),
      getDocs(query(collection(db, 'activityLogs'), limit(50))),
      getDoc(doc(db, 'systemSettings', 'global')),
    ]);
    const latencyMs = Math.round(performance.now() - started);
    return {
      ok: true,
      authenticated: true,
      latencyMs,
      counts: {
        departments: deptSnap.size,
        employees: empSnap.size,
        tasks: taskSnap.size,
        activityLogs: logSnap.size,
        settingsExists: settingsSnap.exists(),
      },
      message: `Live Firestore verified in ${latencyMs} ms.`,
    };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - started);
    const msg = error instanceof Error ? error.message : 'Unable to read live Firestore collections.';
    return {
      ok: false,
      authenticated: true,
      latencyMs,
      counts: { departments: 0, employees: 0, tasks: 0, activityLogs: 0, settingsExists: false },
      message: msg,
    };
  }
}

