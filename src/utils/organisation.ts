import type {
  DemoDataset,
  DepartmentRecord,
  DepartmentTransferRecord,
  EmployeeRecord,
  SubDepartmentRecord,
  TaskRecord,
  UserRole,
} from '../types/domain';
import {
  EXACT_30_DEPARTMENTS,
  LEGACY_DEMO_DEPARTMENTS,
  getMasterDepartmentId,
} from '../constants/departmentsMaster';
import type { PermissionKey, PermissionMatrix } from './admin';
import { isTaskOverdue } from './dashboard';
import { normalizeSubDepartmentEntries, toSubDepartmentId } from './foundationSchema';

export interface EmployeeFormInput {
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  departmentId: string;
  subDepartment: string;
  designation: string;
  role: UserRole;
  managerId: string;
  teamLeaderId: string;
  active: boolean;
  transferReason?: string;
}

export type EmployeeFormErrors = Partial<Record<keyof EmployeeFormInput, string>>;

export interface DepartmentFormInput {
  name: string;
  managerId: string;
  subDepartments: string[];
  active: boolean;
}

export type DepartmentFormErrors = Partial<Record<'name' | 'managerId' | 'subDepartments', string>>;

export interface HierarchyNode {
  employee: EmployeeRecord;
  depth: number;
  children: HierarchyNode[];
  isOrphanRoot: boolean;
  hasInactiveManager: boolean;
}

export interface HierarchyStats {
  totalActive: number;
  totalEmployees: number;
  rootCount: number;
  maxDepth: number;
  orphanCount: number;
  inactiveManagerCount: number;
}

export interface EmployeeWorkload {
  total: number;
  open: number;
  completed: number;
  overdue: number;
  underReview: number;
}

export interface DepartmentMetrics {
  totalEmployees: number;
  activeEmployees: number;
  openTasks: number;
  completedTasks: number;
  overdueTasks: number;
}

/**
 * Simulated frontend permission check for Organisation master data edits.
 * NOTE: Not real security enforcement — server-side authorization is required in production.
 */
export function canManageOrganisation(role: UserRole, matrix?: PermissionMatrix): boolean {
  if (matrix) {
    return Boolean(matrix[role]?.manage_organisation);
  }
  return role === 'director' || role === 'super_admin';
}

/**
 * Confirmed E-02 policy: Director holds full employee-account lifecycle
 * control (create, edit, reset access, activate/deactivate) matching Super Admin.
 */
export function canManageEmployeeAccounts(role: UserRole, matrix?: PermissionMatrix): boolean {
  return canManageOrganisation(role, matrix);
}

/**
 * Mirrors RLS department scope: only Director & Super Admin may open or manage
 * every department panel. All other roles remain scoped to their own department.
 */
export function canUserAccessDepartment(
  role: UserRole,
  userDepartmentId: string | undefined,
  targetDepartmentId: string
): boolean {
  if (role === 'director' || role === 'super_admin') {
    return true;
  }
  return Boolean(userDepartmentId && userDepartmentId === targetDepartmentId);
}

/** Counts historical tasks and direct reports preserved when transferring an employee. */
export function getEmployeeTransferImpact(
  dataset: DemoDataset,
  employeeId: string
): {
  totalTasks: number;
  openTasks: number;
  completedTasks: number;
  overdueTasks: number;
  directReports: number;
} {
  let totalTasks = 0;
  let openTasks = 0;
  let completedTasks = 0;
  let overdueTasks = 0;
  const todayIso = new Date().toISOString().slice(0, 10);

  for (const task of dataset.tasks) {
    const involved =
      task.assigneeId === employeeId ||
      task.additionalAssigneeIds.includes(employeeId);
    if (!involved) continue;
    totalTasks += 1;
    if (task.status === 'Completed') {
      completedTasks += 1;
    } else {
      openTasks += 1;
      if (isTaskOverdue(task, todayIso)) {
        overdueTasks += 1;
      }
    }
  }

  const directReports = dataset.employees.filter((e) => e.managerId === employeeId).length;
  return { totalTasks, openTasks, completedTasks, overdueTasks, directReports };
}

export function getSubDepartmentRecords(dept: DepartmentRecord): SubDepartmentRecord[] {
  return normalizeSubDepartmentEntries(
    dept.id,
    dept.subDepartments,
    dept.subDepartmentRecords
  );
}

export function getActiveSubDepartmentNames(dept: DepartmentRecord): string[] {
  return getSubDepartmentRecords(dept)
    .filter((rec) => rec.active)
    .map((rec) => rec.name);
}

export function isSubDepartmentActive(dept: DepartmentRecord, name: string): boolean {
  const key = name.trim().toLowerCase();
  const match = getSubDepartmentRecords(dept).find((r) => r.name.trim().toLowerCase() === key);
  return match ? match.active : true;
}

export function getDepartmentHistoricalRefCount(
  dataset: DemoDataset,
  departmentId: string
): { employees: number; tasks: number; total: number } {
  const employees = dataset.employees.filter((e) => e.departmentId === departmentId).length;
  const tasks = dataset.tasks.filter((t) => t.departmentId === departmentId).length;
  return { employees, tasks, total: employees + tasks };
}

export function getSubDepartmentHistoricalRefCount(
  dataset: DemoDataset,
  departmentId: string,
  subName: string
): { employees: number; tasks: number; total: number } {
  const target = subName.trim().toLowerCase();
  const employees = dataset.employees.filter(
    (e) => e.departmentId === departmentId && (e.subDepartment ?? '').trim().toLowerCase() === target
  ).length;
  const tasks = dataset.tasks.filter(
    (t) => t.departmentId === departmentId && (t.subDepartment ?? '').trim().toLowerCase() === target
  ).length;
  return { employees, tasks, total: employees + tasks };
}

/**
 * Returns departments available in new-task/new-employee dropdowns:
 * active, non-legacy departments, plus `keepDepartmentId` when editing an existing
 * record linked to a restricted or legacy department.
 */
export function getSelectableDepartments(
  departments: DepartmentRecord[],
  keepDepartmentId?: string | null
): DepartmentRecord[] {
  return departments.filter(
    (dept) => (dept.active && !dept.isLegacyDemo) || (keepDepartmentId && dept.id === keepDepartmentId)
  );
}

/**
 * Non-destructively upgrades any stored department list so that:
 * - all existing departments and restricted states are preserved untouched
 * - legacy "Accounts" / "HR" names keep their IDs while upgrading to exact master names if untouched
 * - legacy "Packaing" typo is normalized to "Packaging"
 * - all 30 master departments exist as distinct entries
 * - structured subDepartmentRecords[] exist for every sub-department
 */
export function migrateDepartmentMaster(
  existing: DepartmentRecord[],
  defaultManagerId = 'emp-001'
): DepartmentRecord[] {
  const legacyIdSet = new Set(LEGACY_DEMO_DEPARTMENTS.map((l) => l.id));

  const upgraded: DepartmentRecord[] = existing.map((dept) => {
    let name = dept.name;
    if (dept.id === 'dept-acc' && dept.name === 'Accounts') {
      name = 'ACCOUNTS';
    } else if (dept.id === 'dept-hr' && dept.name === 'HR') {
      name = 'Human Resources (HR)';
    } else if (!dept.sourceRef && dept.id === 'dept-m22' && dept.name.trim().toLowerCase() === 'packaing') {
      name = 'Packaging';
    }
    const subDepartmentRecords = normalizeSubDepartmentEntries(
      dept.id,
      dept.subDepartments,
      dept.subDepartmentRecords
    );
    const mergedSubNames = subDepartmentRecords.map((r) => r.name);
    return {
      ...dept,
      name,
      subDepartments: mergedSubNames,
      subDepartmentRecords,
      isLegacyDemo: dept.isLegacyDemo ?? legacyIdSet.has(dept.id),
    };
  });

  const existingIds = new Set(upgraded.map((d) => d.id));
  const existingNamesLower = new Set(upgraded.map((d) => d.name.trim().toLowerCase()));

  EXACT_30_DEPARTMENTS.forEach((masterName, idx) => {
    const id = getMasterDepartmentId(masterName, idx);
    if (existingIds.has(id) || existingNamesLower.has(masterName.toLowerCase())) {
      return;
    }
    upgraded.push({
      id,
      name: masterName,
      subDepartments: [],
      subDepartmentRecords: [],
      active: true,
      managerId: defaultManagerId,
    });
    existingIds.add(id);
    existingNamesLower.add(masterName.toLowerCase());
  });

  return upgraded;
}

export function generateNextEmployeeId(employees: EmployeeRecord[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    const match = /^emp-(\d+)$/i.exec(emp.id.trim());
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  return `emp-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateNextEmployeeCode(employees: EmployeeRecord[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    const match = /^DEMO-(\d+)$/i.exec(emp.employeeCode.trim());
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  return `DEMO-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateNextDepartmentId(departments: DepartmentRecord[]): string {
  let maxNum = 0;
  for (const dept of departments) {
    const match = /^dept-custom-(\d+)$/i.exec(dept.id.trim());
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  return `dept-custom-${String(maxNum + 1).padStart(2, '0')}`;
}

/**
 * Returns the set of employee IDs that cannot be chosen as manager for `employeeId`
 * (the employee themselves plus every descendant reporting directly or indirectly to them).
 */
export function getInvalidManagerIds(
  employees: EmployeeRecord[],
  employeeId: string
): Set<string> {
  const blocked = new Set<string>([employeeId]);
  const childrenByManager = new Map<string, string[]>();

  for (const emp of employees) {
    if (!emp.managerId) {
      continue;
    }
    const list = childrenByManager.get(emp.managerId) ?? [];
    list.push(emp.id);
    childrenByManager.set(emp.managerId, list);
  }

  const queue = [employeeId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const reports = childrenByManager.get(current) ?? [];
    for (const childId of reports) {
      if (!blocked.has(childId)) {
        blocked.add(childId);
        queue.push(childId);
      }
    }
  }

  return blocked;
}

export function wouldCreateReportingCycle(
  employees: EmployeeRecord[],
  employeeId: string,
  proposedManagerId: string | null
): boolean {
  if (!proposedManagerId) {
    return false;
  }
  return getInvalidManagerIds(employees, employeeId).has(proposedManagerId);
}

export function getDirectReports(
  employees: EmployeeRecord[],
  managerId: string
): EmployeeRecord[] {
  return employees
    .filter((e) => e.managerId === managerId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function validateEmployeeForm(
  input: EmployeeFormInput,
  employees: EmployeeRecord[],
  departments: DepartmentRecord[],
  editingId?: string | null
): EmployeeFormErrors {
  const errors: EmployeeFormErrors = {};
  const code = input.employeeCode.trim();
  const name = input.name.trim();
  const email = input.email.trim();
  const phone = input.phone.trim();
  const designation = input.designation.trim();

  if (!code) {
    errors.employeeCode = 'Employee code is required.';
  } else {
    const duplicate = employees.some(
      (e) => e.id !== editingId && e.employeeCode.trim().toLowerCase() === code.toLowerCase()
    );
    if (duplicate) {
      errors.employeeCode = 'This employee code is already in use.';
    }
  }

  if (!name || name.length < 2) {
    errors.name = 'Enter the employee’s full name (at least 2 characters).';
  }

  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Enter a valid email address.';
    } else {
      const dupEmail = employees.some(
        (e) =>
          e.id !== editingId &&
          Boolean(e.email.trim()) &&
          e.email.trim().toLowerCase() === email.toLowerCase()
      );
      if (dupEmail) {
        errors.email = 'Another employee already uses this email.';
      }
    }
  }

  if (!phone) {
    errors.phone = 'Phone number is required.';
  } else if (!/^[0-9+\-\s]{7,16}$/.test(phone)) {
    errors.phone = 'Enter a valid phone number (7–16 digits).';
  }

  const targetDept = departments.find((d) => d.id === input.departmentId);
  const existingEmp = editingId ? employees.find((e) => e.id === editingId) : undefined;
  const deptChanged = Boolean(existingEmp && existingEmp.departmentId !== input.departmentId);
  const trimmedSub = input.subDepartment.trim();
  const subChanged = Boolean(
    existingEmp &&
      (deptChanged || (existingEmp.subDepartment ?? '').trim() !== trimmedSub)
  );

  if (!input.departmentId || !targetDept) {
    errors.departmentId = 'Select a valid department.';
  } else if (!targetDept.active && (!existingEmp || deptChanged)) {
    errors.departmentId =
      'Restricted departments cannot receive new or transferred employees. Reactivate the department first.';
  } else if (
    trimmedSub &&
    (!existingEmp || subChanged) &&
    !isSubDepartmentActive(targetDept, trimmedSub)
  ) {
    errors.subDepartment =
      'Selected sub-department is restricted and cannot receive new or transferred employees.';
  }

  if (!designation) {
    errors.designation = 'Designation is required.';
  }

  if (input.managerId) {
    const exists = employees.some((e) => e.id === input.managerId);
    if (!exists) {
      errors.managerId = 'Selected reporting manager does not exist.';
    } else if (editingId && wouldCreateReportingCycle(employees, editingId, input.managerId)) {
      errors.managerId = 'This manager would create a circular reporting loop.';
    }
  }

  if (input.teamLeaderId) {
    const exists = employees.some((e) => e.id === input.teamLeaderId);
    if (!exists) {
      errors.teamLeaderId = 'Selected team leader does not exist.';
    } else if (editingId && input.teamLeaderId === editingId) {
      errors.teamLeaderId = 'An employee cannot be their own team leader.';
    }
  }

  return errors;
}

export function normalizeSubDepartments(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const trimmed = raw.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

export function validateDepartmentForm(
  input: DepartmentFormInput,
  departments: DepartmentRecord[],
  employees: EmployeeRecord[],
  editingId?: string | null
): DepartmentFormErrors {
  const errors: DepartmentFormErrors = {};
  const name = input.name.trim();

  if (!name || name.length < 2) {
    errors.name = 'Department name is required (at least 2 characters).';
  } else {
    const duplicate = departments.some(
      (d) => d.id !== editingId && d.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      errors.name = 'A department with this name already exists.';
    }
  }

  if (input.managerId && !employees.some((e) => e.id === input.managerId)) {
    errors.managerId = 'Select a valid department head.';
  }

  const rawTrimmed = input.subDepartments.map((s) => s.trim()).filter(Boolean);
  const lowerSet = new Set(rawTrimmed.map((s) => s.toLowerCase()));
  if (lowerSet.size !== rawTrimmed.length) {
    errors.subDepartments = 'Remove duplicate sub-department names.';
  }

  return errors;
}

export function getEmployeeWorkload(
  tasks: TaskRecord[],
  employeeId: string,
  todayIso: string
): EmployeeWorkload {
  let total = 0;
  let open = 0;
  let completed = 0;
  let overdue = 0;
  let underReview = 0;

  for (const task of tasks) {
    const assigned =
      task.assigneeId === employeeId || task.additionalAssigneeIds.includes(employeeId);
    if (!assigned) {
      continue;
    }
    total += 1;
    if (task.status === 'Completed') {
      completed += 1;
    } else {
      open += 1;
      if (task.status === 'Under Review') {
        underReview += 1;
      }
      if (isTaskOverdue(task, todayIso)) {
        overdue += 1;
      }
    }
  }

  return { total, open, completed, overdue, underReview };
}

export function getDepartmentMetrics(
  department: DepartmentRecord,
  employees: EmployeeRecord[],
  tasks: TaskRecord[],
  todayIso: string
): DepartmentMetrics {
  const deptEmps = employees.filter((e) => e.departmentId === department.id);
  const deptTasks = tasks.filter((t) => t.departmentId === department.id);

  let openTasks = 0;
  let completedTasks = 0;
  let overdueTasks = 0;

  for (const task of deptTasks) {
    if (task.status === 'Completed') {
      completedTasks += 1;
    } else {
      openTasks += 1;
      if (isTaskOverdue(task, todayIso)) {
        overdueTasks += 1;
      }
    }
  }

  return {
    totalEmployees: deptEmps.length,
    activeEmployees: deptEmps.filter((e) => e.active).length,
    openTasks,
    completedTasks,
    overdueTasks,
  };
}

/**
 * Builds a deterministic reporting tree forest from employee records.
 * Guards against broken/missing manager IDs and any unexpected cycle in LocalStorage.
 */
export function buildHierarchyForest(employees: EmployeeRecord[]): HierarchyNode[] {
  const byId = new Map<string, EmployeeRecord>();
  for (const emp of employees) {
    byId.set(emp.id, emp);
  }

  const childrenMap = new Map<string, EmployeeRecord[]>();
  const roots: { emp: EmployeeRecord; isOrphanRoot: boolean }[] = [];

  for (const emp of employees) {
    if (!emp.managerId) {
      roots.push({ emp, isOrphanRoot: false });
      continue;
    }
    const manager = byId.get(emp.managerId);
    if (!manager || manager.id === emp.id) {
      roots.push({ emp, isOrphanRoot: true });
      continue;
    }
    const list = childrenMap.get(emp.managerId) ?? [];
    list.push(emp);
    childrenMap.set(emp.managerId, list);
  }

  const sortByName = (a: EmployeeRecord, b: EmployeeRecord) => a.name.localeCompare(b.name);
  roots.sort((a, b) => sortByName(a.emp, b.emp));
  for (const list of childrenMap.values()) {
    list.sort(sortByName);
  }

  const visited = new Set<string>();

  function buildNode(
    emp: EmployeeRecord,
    depth: number,
    isOrphanRoot: boolean
  ): HierarchyNode {
    visited.add(emp.id);
    const manager = emp.managerId ? byId.get(emp.managerId) : undefined;
    const hasInactiveManager = Boolean(manager && !manager.active && emp.active);

    const children = (childrenMap.get(emp.id) ?? [])
      .filter((child) => !visited.has(child.id))
      .map((child) => buildNode(child, depth + 1, false));

    return {
      employee: emp,
      depth,
      children,
      isOrphanRoot,
      hasInactiveManager,
    };
  }

  const forest: HierarchyNode[] = roots.map((r) => buildNode(r.emp, 0, r.isOrphanRoot));

  // Safety net: promote any nodes caught in a corrupted stored cycle to orphan roots
  for (const emp of [...employees].sort(sortByName)) {
    if (!visited.has(emp.id)) {
      forest.push(buildNode(emp, 0, true));
    }
  }

  return forest;
}

export function getHierarchyStats(employees: EmployeeRecord[]): HierarchyStats {
  const forest = buildHierarchyForest(employees);
  let maxDepth = 0;
  let orphanCount = 0;
  let inactiveManagerCount = 0;

  function walk(node: HierarchyNode) {
    maxDepth = Math.max(maxDepth, node.depth + 1);
    if (node.isOrphanRoot) {
      orphanCount += 1;
    }
    if (node.hasInactiveManager) {
      inactiveManagerCount += 1;
    }
    for (const child of node.children) {
      walk(child);
    }
  }

  for (const root of forest) {
    walk(root);
  }

  return {
    totalEmployees: employees.length,
    totalActive: employees.filter((e) => e.active).length,
    rootCount: forest.length,
    maxDepth,
    orphanCount,
    inactiveManagerCount,
  };
}

export function applyEmployeeSave(
  dataset: DemoDataset,
  input: EmployeeFormInput,
  editingId: string | null | undefined,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; savedId?: string } {
  const errors = validateEmployeeForm(input, dataset.employees, dataset.departments, editingId);
  const firstError = Object.values(errors)[0];
  if (firstError) {
    return { ok: false, error: firstError, dataset };
  }

  const department = dataset.departments.find((d) => d.id === input.departmentId);
  const trimmedSub = input.subDepartment.trim();
  const validSub =
    department && department.subDepartments.includes(trimmedSub) ? trimmedSub : undefined;

  if (editingId) {
    const existing = dataset.employees.find((e) => e.id === editingId);
    if (!existing) {
      return { ok: false, error: 'Employee record not found.', dataset };
    }
    const prevDept = dataset.departments.find((d) => d.id === existing.departmentId);
    const deptChanged = existing.departmentId !== input.departmentId;
    const prevSub = existing.subDepartment?.trim() || undefined;
    const nextSub = validSub || undefined;
    const subChanged = prevSub !== nextSub;
    const isTransfer = deptChanged || subChanged;

    let nextTransferHistory = existing.departmentTransferHistory;
    let nextActivities = dataset.activities;
    let nextNotifications = dataset.notifications;

    if (isTransfer) {
      const impact = getEmployeeTransferImpact(dataset, existing.id);
      const cleanReason = input.transferReason?.trim() || undefined;
      const transferEntry: DepartmentTransferRecord = {
        id: `TRN-${existing.id}-${Date.now()}`,
        employeeId: existing.id,
        fromDepartmentId: existing.departmentId,
        fromDepartmentName: prevDept?.name ?? existing.departmentId,
        fromSubDepartment: prevSub,
        toDepartmentId: input.departmentId,
        toDepartmentName: department?.name ?? input.departmentId,
        toSubDepartment: nextSub,
        reason: cleanReason,
        transferredById: actorId,
        transferredByName: actorName,
        transferredAt: timestamp,
        preservedOpenTasks: impact.openTasks,
        preservedTotalTasks: impact.totalTasks,
      };
      nextTransferHistory = [transferEntry, ...(existing.departmentTransferHistory ?? [])];

      const fromLabel = `${transferEntry.fromDepartmentName}${prevSub ? ` / ${prevSub}` : ''}`;
      const toLabel = `${transferEntry.toDepartmentName}${nextSub ? ` / ${nextSub}` : ''}`;
      nextActivities = [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: input.departmentId,
          action: 'Employee Transferred',
          detail: `Transferred ${input.name.trim()} (${input.employeeCode.trim()}) from ${fromLabel} to ${toLabel}. ${impact.totalTasks} historical task(s) (${impact.openTasks} open) preserved in original department.${
            cleanReason ? ` Reason: ${cleanReason}` : ''
          }`,
          timestamp,
        },
        ...dataset.activities,
      ];
      nextNotifications = [
        {
          id: `NOTIF-TRN-${Date.now()}-${existing.id}`,
          userId: existing.id,
          category: 'Department transfer',
          message: `Department assignment updated: moved from ${fromLabel} to ${toLabel}. Your existing tasks and history remain preserved.`,
          createdAt: timestamp,
          read: false,
        },
        ...dataset.notifications,
      ];
    } else {
      nextActivities = [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: input.departmentId,
          action: 'Employee Updated',
          detail: `Updated profile for ${input.name.trim()} (${input.employeeCode.trim()}).`,
          timestamp,
        },
        ...dataset.activities,
      ];
    }

    const updated: EmployeeRecord = {
      ...existing,
      employeeCode: input.employeeCode.trim(),
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      departmentId: input.departmentId,
      subDepartment: nextSub,
      designation: input.designation.trim(),
      role: input.role,
      managerId: input.managerId || null,
      teamLeaderId: input.teamLeaderId || null,
      active: input.active,
      departmentTransferHistory: nextTransferHistory,
    };

    return {
      ok: true,
      savedId: existing.id,
      dataset: {
        ...dataset,
        employees: dataset.employees.map((e) => (e.id === existing.id ? updated : e)),
        activities: nextActivities,
        notifications: nextNotifications,
      },
    };
  }

  const newId = generateNextEmployeeId(dataset.employees);
  const created: EmployeeRecord = {
    id: newId,
    employeeCode: input.employeeCode.trim(),
    name: input.name.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    departmentId: input.departmentId,
    subDepartment: validSub,
    designation: input.designation.trim(),
    role: input.role,
    managerId: input.managerId || null,
    teamLeaderId: input.teamLeaderId || null,
    active: input.active,
  };

  return {
    ok: true,
    savedId: newId,
    dataset: {
      ...dataset,
      employees: [...dataset.employees, created],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: created.departmentId,
          action: 'Employee Added',
          detail: `Added sample employee ${created.name} (${created.employeeCode}) to ${department?.name ?? 'department'}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function isEmployeeArchived(emp: EmployeeRecord | undefined | null): boolean {
  return Boolean(emp?.archived);
}

export function getAssignableEmployees(employees: EmployeeRecord[]): EmployeeRecord[] {
  return employees.filter((e) => e.active && !e.archived);
}

export function applyEmployeeToggleActive(
  dataset: DemoDataset,
  employeeId: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; nextActive?: boolean } {
  const target = dataset.employees.find((e) => e.id === employeeId);
  if (!target) {
    return { ok: false, error: 'Employee not found.', dataset };
  }
  if (target.archived) {
    return {
      ok: false,
      error: 'Archived employees must be restored before reactivating.',
      dataset,
    };
  }
  const nextActive = !target.active;
  return {
    ok: true,
    nextActive,
    dataset: {
      ...dataset,
      employees: dataset.employees.map((e) =>
        e.id === employeeId ? { ...e, active: nextActive } : e
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.departmentId,
          action: nextActive ? 'Employee Reactivated' : 'Employee Deactivated',
          detail: `${target.name} (${target.employeeCode}) marked ${nextActive ? 'Active' : 'Inactive'}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyEmployeeArchive(
  dataset: DemoDataset,
  employeeId: string,
  reason: string | undefined,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset } {
  const target = dataset.employees.find((e) => e.id === employeeId);
  if (!target) {
    return { ok: false, error: 'Employee not found.', dataset };
  }
  if (target.archived) {
    return { ok: false, error: 'This employee is already archived.', dataset };
  }
  const cleanReason = reason?.trim() || undefined;
  return {
    ok: true,
    dataset: {
      ...dataset,
      employees: dataset.employees.map((e) =>
        e.id === employeeId
          ? {
              ...e,
              active: false,
              archived: true,
              archivedAt: timestamp,
              archivedById: actorId,
              archivedByName: actorName,
              archiveReason: cleanReason,
              restoredAt: undefined,
              restoredByName: undefined,
            }
          : e
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.departmentId,
          action: 'Employee Archived',
          detail: `${target.name} (${target.employeeCode}) archived safely — all tasks, approvals, reports, and activity history preserved.${
            cleanReason ? ` Reason: ${cleanReason}` : ''
          }`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyEmployeeRestore(
  dataset: DemoDataset,
  employeeId: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset } {
  const target = dataset.employees.find((e) => e.id === employeeId);
  if (!target) {
    return { ok: false, error: 'Employee not found.', dataset };
  }
  if (!target.archived) {
    return { ok: false, error: 'This employee is not archived.', dataset };
  }
  return {
    ok: true,
    dataset: {
      ...dataset,
      employees: dataset.employees.map((e) =>
        e.id === employeeId
          ? {
              ...e,
              active: true,
              archived: false,
              restoredAt: timestamp,
              restoredByName: actorName,
            }
          : e
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.departmentId,
          action: 'Employee Restored',
          detail: `${target.name} (${target.employeeCode}) restored from archive and eligible for assignments again.${
            target.archiveReason ? ` Previous archive reason: ${target.archiveReason}` : ''
          }`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyDepartmentSave(
  dataset: DemoDataset,
  input: DepartmentFormInput,
  editingId: string | null | undefined,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; savedId?: string } {
  const errors = validateDepartmentForm(input, dataset.departments, dataset.employees, editingId);
  const firstError = Object.values(errors)[0];
  if (firstError) {
    return { ok: false, error: firstError, dataset };
  }

  const normalizedSubs = normalizeSubDepartments(input.subDepartments);

  if (editingId) {
    const existing = dataset.departments.find((d) => d.id === editingId);
    if (!existing) {
      return { ok: false, error: 'Department not found.', dataset };
    }

    // Add & Restrict Only: preserve every existing sub-department record and its restricted state.
    const existingRecords = getSubDepartmentRecords(existing);
    const mergedRecords = normalizeSubDepartmentEntries(
      existing.id,
      [...existingRecords.map((r) => r.name), ...normalizedSubs],
      existingRecords
    );
    const mergedSubNames = mergedRecords.map((r) => r.name);

    const updated: DepartmentRecord = {
      ...existing,
      name: input.name.trim(),
      managerId: input.managerId,
      subDepartments: mergedSubNames,
      subDepartmentRecords: mergedRecords,
      active: input.active,
    };

    return {
      ok: true,
      savedId: existing.id,
      dataset: {
        ...dataset,
        departments: dataset.departments.map((d) => (d.id === existing.id ? updated : d)),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId,
            actorName,
            departmentId: updated.id,
            action: 'Department Updated',
            detail: `Updated ${updated.name} (${mergedSubNames.length} sub-departments; historical entries preserved).`,
            timestamp,
          },
          ...dataset.activities,
        ],
      },
    };
  }

  const newId = generateNextDepartmentId(dataset.departments);
  const subDepartmentRecords = normalizeSubDepartmentEntries(newId, normalizedSubs);
  const created: DepartmentRecord = {
    id: newId,
    name: input.name.trim(),
    managerId: input.managerId || dataset.employees[0]?.id || '',
    subDepartments: normalizedSubs,
    subDepartmentRecords,
    active: input.active,
  };

  return {
    ok: true,
    savedId: newId,
    dataset: {
      ...dataset,
      departments: [...dataset.departments, created],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: created.id,
          action: 'Department Created',
          detail: `Created department ${created.name}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyDepartmentToggleActive(
  dataset: DemoDataset,
  departmentId: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; nextActive?: boolean } {
  const target = dataset.departments.find((d) => d.id === departmentId);
  if (!target) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  const nextActive = !target.active;
  return {
    ok: true,
    nextActive,
    dataset: {
      ...dataset,
      departments: dataset.departments.map((d) =>
        d.id === departmentId
          ? {
              ...d,
              active: nextActive,
              restrictedAt: nextActive ? undefined : timestamp,
              restrictedById: nextActive ? undefined : actorId,
            }
          : d
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.id,
          action: nextActive ? 'Department Reactivated' : 'Department Restricted',
          detail: `${target.name} marked ${nextActive ? 'Active' : 'Restricted'} — historical tasks, employees, and reports preserved.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applySubDepartmentAdd(
  dataset: DemoDataset,
  departmentId: string,
  name: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; subDepartment?: SubDepartmentRecord } {
  const target = dataset.departments.find((d) => d.id === departmentId);
  if (!target) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  const cleanName = name.trim();
  if (!cleanName || cleanName.length < 2) {
    return { ok: false, error: 'Enter a sub-department name (at least 2 characters).', dataset };
  }
  const records = getSubDepartmentRecords(target);
  if (records.some((r) => r.name.trim().toLowerCase() === cleanName.toLowerCase())) {
    return { ok: false, error: 'A sub-department with this name already exists.', dataset };
  }
  const created: SubDepartmentRecord = {
    id: toSubDepartmentId(target.id, cleanName),
    name: cleanName,
    active: true,
  };
  const nextRecords = [...records, created];
  return {
    ok: true,
    subDepartment: created,
    dataset: {
      ...dataset,
      departments: dataset.departments.map((d) =>
        d.id === departmentId
          ? {
              ...d,
              subDepartments: nextRecords.map((r) => r.name),
              subDepartmentRecords: nextRecords,
            }
          : d
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.id,
          action: 'Sub-Department Added',
          detail: `Added sub-department "${cleanName}" under ${target.name}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applySubDepartmentToggleActive(
  dataset: DemoDataset,
  departmentId: string,
  subDepartmentId: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; nextActive?: boolean } {
  const targetDept = dataset.departments.find((d) => d.id === departmentId);
  if (!targetDept) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  const records = getSubDepartmentRecords(targetDept);
  const targetSub = records.find((r) => r.id === subDepartmentId);
  if (!targetSub) {
    return { ok: false, error: 'Sub-department not found.', dataset };
  }
  const nextActive = !targetSub.active;
  const nextRecords = records.map((r) =>
    r.id === subDepartmentId
      ? {
          ...r,
          active: nextActive,
          restrictedAt: nextActive ? undefined : timestamp,
          restrictedById: nextActive ? undefined : actorId,
        }
      : r
  );
  return {
    ok: true,
    nextActive,
    dataset: {
      ...dataset,
      departments: dataset.departments.map((d) =>
        d.id === departmentId
          ? {
              ...d,
              subDepartments: nextRecords.map((r) => r.name),
              subDepartmentRecords: nextRecords,
            }
          : d
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: targetDept.id,
          action: nextActive ? 'Sub-Department Reactivated' : 'Sub-Department Restricted',
          detail: `Sub-department "${targetSub.name}" under ${targetDept.name} marked ${nextActive ? 'Active' : 'Restricted'} — historical references preserved.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applySubDepartmentRename(
  dataset: DemoDataset,
  departmentId: string,
  subDepartmentId: string,
  newName: string,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset; renamed?: SubDepartmentRecord } {
  const targetDept = dataset.departments.find((d) => d.id === departmentId);
  if (!targetDept) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  const records = getSubDepartmentRecords(targetDept);
  const targetSub = records.find((r) => r.id === subDepartmentId);
  if (!targetSub) {
    return { ok: false, error: 'Sub-department not found.', dataset };
  }
  const cleanName = newName.trim();
  if (!cleanName || cleanName.length < 2) {
    return { ok: false, error: 'Enter a sub-department name (at least 2 characters).', dataset };
  }
  if (
    records.some(
      (r) => r.id !== subDepartmentId && r.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
  ) {
    return { ok: false, error: 'A sub-department with this name already exists.', dataset };
  }
  const oldName = targetSub.name;
  if (oldName === cleanName) {
    return { ok: true, dataset, renamed: targetSub };
  }
  const nextRecords = records.map((r) =>
    r.id === subDepartmentId ? { ...r, name: cleanName } : r
  );
  const oldKey = oldName.trim().toLowerCase();
  const matchesOld = (val?: string) => Boolean(val && val.trim().toLowerCase() === oldKey);

  return {
    ok: true,
    renamed: { ...targetSub, name: cleanName },
    dataset: {
      ...dataset,
      departments: dataset.departments.map((d) =>
        d.id === departmentId
          ? {
              ...d,
              subDepartments: nextRecords.map((r) => r.name),
              subDepartmentRecords: nextRecords,
            }
          : d
      ),
      employees: dataset.employees.map((e) =>
        e.departmentId === departmentId && matchesOld(e.subDepartment)
          ? { ...e, subDepartment: cleanName }
          : e
      ),
      tasks: dataset.tasks.map((t) =>
        t.departmentId === departmentId && matchesOld(t.subDepartment)
          ? { ...t, subDepartment: cleanName }
          : t
      ),
      recurringTemplates: dataset.recurringTemplates.map((r) =>
        r.departmentId === departmentId && matchesOld(r.subDepartment)
          ? { ...r, subDepartment: cleanName }
          : r
      ),
      taskTemplates: dataset.taskTemplates?.map((tpl) =>
        tpl.departmentId === departmentId && matchesOld(tpl.subDepartment)
          ? { ...tpl, subDepartment: cleanName }
          : tpl
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: targetDept.id,
          action: 'Sub-Department Renamed',
          detail: `Renamed sub-department "${oldName}" to "${cleanName}" under ${targetDept.name} — existing employee, task, and template links updated.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyAssignEmployeesToDepartment(
  dataset: DemoDataset,
  departmentId: string,
  employeeIds: string[],
  subDepartment: string | undefined,
  actorId: string,
  actorName: string,
  timestamp: string,
  reason?: string
): { ok: boolean; error?: string; dataset: DemoDataset; assignedCount?: number } {
  const targetDept = dataset.departments.find((d) => d.id === departmentId);
  if (!targetDept) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  if (!targetDept.active) {
    return {
      ok: false,
      error: 'Restricted departments cannot receive new employee assignments. Reactivate the department first.',
      dataset,
    };
  }
  const cleanSub = subDepartment?.trim() || undefined;
  if (cleanSub && !isSubDepartmentActive(targetDept, cleanSub)) {
    return {
      ok: false,
      error: 'Selected sub-department is restricted and cannot receive new assignments.',
      dataset,
    };
  }
  const idSet = new Set(employeeIds.filter(Boolean));
  if (idSet.size === 0) {
    return { ok: false, error: 'Select at least one employee to assign.', dataset };
  }
  const matched = dataset.employees.filter((e) => idSet.has(e.id));
  if (matched.length === 0) {
    return { ok: false, error: 'No matching employees found.', dataset };
  }
  const archivedAttempt = matched.find((e) => e.archived);
  if (archivedAttempt) {
    return {
      ok: false,
      error: `${archivedAttempt.name} is archived and cannot be reassigned until restored.`,
      dataset,
    };
  }

  const deptById = new Map(dataset.departments.map((d) => [d.id, d]));
  const cleanReason = reason?.trim() || undefined;
  const nowMs = Date.now();
  const movedNames: string[] = [];
  const newNotifications = [...dataset.notifications];
  let preservedTotalSum = 0;

  const nextEmployees = dataset.employees.map((e, idx) => {
    if (!idSet.has(e.id)) {
      return e;
    }
    const prevSub = e.subDepartment?.trim() || undefined;
    const isChanged = e.departmentId !== targetDept.id || prevSub !== cleanSub;
    if (!isChanged) {
      return e;
    }
    const prevDeptName = deptById.get(e.departmentId)?.name ?? e.departmentId;
    const impact = getEmployeeTransferImpact(dataset, e.id);
    preservedTotalSum += impact.totalTasks;
    movedNames.push(e.name);

    const transferEntry: DepartmentTransferRecord = {
      id: `TRN-${e.id}-${nowMs + idx}`,
      employeeId: e.id,
      fromDepartmentId: e.departmentId,
      fromDepartmentName: prevDeptName,
      fromSubDepartment: prevSub,
      toDepartmentId: targetDept.id,
      toDepartmentName: targetDept.name,
      toSubDepartment: cleanSub,
      reason: cleanReason,
      transferredById: actorId,
      transferredByName: actorName,
      transferredAt: timestamp,
      preservedOpenTasks: impact.openTasks,
      preservedTotalTasks: impact.totalTasks,
    };

    const fromLabel = `${prevDeptName}${prevSub ? ` / ${prevSub}` : ''}`;
    const toLabel = `${targetDept.name}${cleanSub ? ` / ${cleanSub}` : ''}`;
    newNotifications.unshift({
      id: `NOTIF-TRN-${nowMs + idx}-${e.id}`,
      userId: e.id,
      category: 'Department transfer',
      message: `Department assignment updated: moved from ${fromLabel} to ${toLabel}. Your existing tasks and history remain preserved.`,
      createdAt: timestamp,
      read: false,
    });

    return {
      ...e,
      departmentId: targetDept.id,
      subDepartment: cleanSub,
      departmentTransferHistory: [transferEntry, ...(e.departmentTransferHistory ?? [])],
    };
  });

  if (movedNames.length === 0) {
    return {
      ok: true,
      assignedCount: 0,
      dataset,
    };
  }

  return {
    ok: true,
    assignedCount: movedNames.length,
    dataset: {
      ...dataset,
      employees: nextEmployees,
      notifications: newNotifications,
      activities: [
        {
          id: `ACT-${nowMs}`,
          actorId,
          actorName,
          departmentId: targetDept.id,
          action: 'Employee Transferred',
          detail: `Transferred ${movedNames.length} employee(s) (${movedNames.join(', ')}) to ${targetDept.name}${
            cleanSub ? ` / ${cleanSub}` : ''
          }. ${preservedTotalSum} historical task record(s) preserved.${
            cleanReason ? ` Reason: ${cleanReason}` : ''
          }`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function resolveDepartmentPermission(
  dept: DepartmentRecord | undefined,
  globalMatrix: PermissionMatrix,
  role: UserRole,
  permissionKey: PermissionKey
): boolean {
  const override = dept?.rolePermissionOverrides?.[role]?.[permissionKey];
  if (typeof override === 'boolean') {
    return override;
  }
  return Boolean(globalMatrix[role]?.[permissionKey]);
}

export function applyDepartmentPermissionOverride(
  dataset: DemoDataset,
  departmentId: string,
  role: UserRole,
  permissionKey: PermissionKey,
  allowed: boolean | null,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset } {
  const targetDept = dataset.departments.find((d) => d.id === departmentId);
  if (!targetDept) {
    return { ok: false, error: 'Department not found.', dataset };
  }
  const existingOverrides = { ...(targetDept.rolePermissionOverrides ?? {}) };
  const roleMap = { ...(existingOverrides[role] ?? {}) };
  if (allowed === null) {
    delete roleMap[permissionKey];
  } else {
    roleMap[permissionKey] = allowed;
  }
  if (Object.keys(roleMap).length === 0) {
    delete existingOverrides[role];
  } else {
    existingOverrides[role] = roleMap;
  }
  const hasAny = Object.keys(existingOverrides).length > 0;
  const stateLabel =
    allowed === null ? 'Inherit Global' : allowed ? 'Allowed' : 'Denied';

  return {
    ok: true,
    dataset: {
      ...dataset,
      departments: dataset.departments.map((d) =>
        d.id === departmentId
          ? {
              ...d,
              rolePermissionOverrides: hasAny ? existingOverrides : undefined,
            }
          : d
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: targetDept.id,
          action: 'Department Permission Updated',
          detail: `${targetDept.name}: set "${permissionKey}" for role "${role}" to ${stateLabel}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export function applyReportingUpdate(
  dataset: DemoDataset,
  employeeId: string,
  managerId: string | null,
  teamLeaderId: string | null,
  actorId: string,
  actorName: string,
  timestamp: string
): { ok: boolean; error?: string; dataset: DemoDataset } {
  const target = dataset.employees.find((e) => e.id === employeeId);
  if (!target) {
    return { ok: false, error: 'Employee not found.', dataset };
  }

  if (managerId) {
    if (!dataset.employees.some((e) => e.id === managerId)) {
      return { ok: false, error: 'Selected reporting manager does not exist.', dataset };
    }
    if (wouldCreateReportingCycle(dataset.employees, employeeId, managerId)) {
      return {
        ok: false,
        error: 'Cannot assign this manager because it creates a circular reporting loop.',
        dataset,
      };
    }
  }

  if (teamLeaderId) {
    if (!dataset.employees.some((e) => e.id === teamLeaderId)) {
      return { ok: false, error: 'Selected team leader does not exist.', dataset };
    }
    if (teamLeaderId === employeeId) {
      return { ok: false, error: 'An employee cannot be their own team leader.', dataset };
    }
  }

  const nextManagerName = managerId
    ? dataset.employees.find((e) => e.id === managerId)?.name ?? 'Manager'
    : 'Top-Level (No Manager)';

  return {
    ok: true,
    dataset: {
      ...dataset,
      employees: dataset.employees.map((e) =>
        e.id === employeeId ? { ...e, managerId, teamLeaderId } : e
      ),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: target.departmentId,
          action: 'Reporting Line Updated',
          detail: `${target.name} now reports to ${nextManagerName}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}
