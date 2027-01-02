/**
 * Phase 32 — Future Expansion and Multi-Branch Support.
 *
 * Design principles:
 *  - Zero redesign required: `branchId` is optional on departments, employees,
 *    and tasks, defaulting safely to `DEFAULT_HQ_BRANCH.id` (`br-hq`).
 *  - Targets 150 active employees initially and scales cleanly to 500+
 *    employees and 1,000 tasks/day across multiple branches.
 *  - Cross-branch administration is restricted to `director` and `super_admin`.
 *  - Branch-scoped roles stay strictly isolated to their assigned branch.
 *  - Employee IDs, Employee Codes, Login IDs, and Task IDs remain globally
 *    unique across the entire organisation.
 */

import type {
  DepartmentRecord,
  EmployeeRecord,
  TaskRecord,
  UserRole,
} from '../types/domain';
import { normalizeUniqueKey } from './dataValidation';

export const BRANCH_STORAGE_KEY = 'dusad_taskpad_branches_v1';

export const CAPACITY_TARGETS = {
  initialEmployees: 150,
  futureEmployees: 500,
  dailyTasks: 1000,
  activeDepartments: 32,
} as const;

export interface BranchRecord {
  id: string;
  code: string;
  name: string;
  city: string;
  active: boolean;
  isPrimary: boolean;
  createdAt: string;
}

export const DEFAULT_HQ_BRANCH: BranchRecord = {
  id: 'br-hq',
  code: 'HQ',
  name: 'Head Office & Main Plant',
  city: 'Primary Location',
  active: true,
  isPrimary: true,
  createdAt: '2026-01-01',
};

export function resolveEntityBranchId(branchId?: string | null): string {
  const trimmed = (branchId ?? '').trim();
  return trimmed || DEFAULT_HQ_BRANCH.id;
}

export function canAdministerCrossBranch(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function canAccessBranchData(
  role: UserRole,
  userBranchId: string | null | undefined,
  targetBranchId: string | null | undefined
): boolean {
  if (canAdministerCrossBranch(role)) {
    return true;
  }
  return resolveEntityBranchId(userBranchId) === resolveEntityBranchId(targetBranchId);
}

export function filterDepartmentsByBranch(
  departments: DepartmentRecord[],
  role: UserRole,
  userBranchId?: string | null,
  selectedBranchId?: string | 'all'
): DepartmentRecord[] {
  const crossBranch = canAdministerCrossBranch(role);
  return departments.filter((dept) => {
    const bId = resolveEntityBranchId(dept.branchId);
    if (!crossBranch && bId !== resolveEntityBranchId(userBranchId)) return false;
    if (selectedBranchId && selectedBranchId !== 'all' && bId !== selectedBranchId) return false;
    return true;
  });
}

export function filterEmployeesByBranch(
  employees: EmployeeRecord[],
  role: UserRole,
  userBranchId?: string | null,
  selectedBranchId?: string | 'all'
): EmployeeRecord[] {
  const crossBranch = canAdministerCrossBranch(role);
  return employees.filter((emp) => {
    const bId = resolveEntityBranchId(emp.branchId);
    if (!crossBranch && bId !== resolveEntityBranchId(userBranchId)) return false;
    if (selectedBranchId && selectedBranchId !== 'all' && bId !== selectedBranchId) return false;
    return true;
  });
}

export function filterTasksByBranch(
  tasks: TaskRecord[],
  role: UserRole,
  userBranchId?: string | null,
  selectedBranchId?: string | 'all'
): TaskRecord[] {
  const crossBranch = canAdministerCrossBranch(role);
  return tasks.filter((task) => {
    const bId = resolveEntityBranchId(task.branchId);
    if (!crossBranch && bId !== resolveEntityBranchId(userBranchId)) return false;
    if (selectedBranchId && selectedBranchId !== 'all' && bId !== selectedBranchId) return false;
    return true;
  });
}

export function validateBranchRecord(
  input: { code: string; name: string; city: string },
  existing: BranchRecord[]
): { valid: boolean; error?: string } {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const city = input.city.trim();

  if (!code || !/^[A-Z0-9_-]{2,16}$/.test(code)) {
    return {
      valid: false,
      error: 'Branch code must be 2–16 characters (letters, numbers, "_" or "-").',
    };
  }
  if (existing.some((b) => b.code.trim().toUpperCase() === code)) {
    return {
      valid: false,
      error: `Branch code "${code}" already exists. Branch codes must be unique.`,
    };
  }
  if (name.length < 3) {
    return { valid: false, error: 'Branch name must be at least 3 characters.' };
  }
  if (city.length < 2) {
    return { valid: false, error: 'Branch location/city is required.' };
  }
  return { valid: true };
}

export interface BranchSummaryReport {
  branchId: string;
  code: string;
  name: string;
  city: string;
  active: boolean;
  isPrimary: boolean;
  departmentCount: number;
  employeeCount: number;
  openTaskCount: number;
  completedTaskCount: number;
  closedIncompleteCount: number;
}

export function buildBranchSummaryReports(
  branches: BranchRecord[],
  departments: DepartmentRecord[],
  employees: EmployeeRecord[],
  tasks: TaskRecord[]
): BranchSummaryReport[] {
  const deptByBranch = new Map<string, number>();
  const empByBranch = new Map<string, number>();
  const openByBranch = new Map<string, number>();
  const completedByBranch = new Map<string, number>();
  const closedIncByBranch = new Map<string, number>();

  for (const d of departments) {
    const b = resolveEntityBranchId(d.branchId);
    deptByBranch.set(b, (deptByBranch.get(b) ?? 0) + 1);
  }
  for (const e of employees) {
    if (e.archived) continue;
    const b = resolveEntityBranchId(e.branchId);
    empByBranch.set(b, (empByBranch.get(b) ?? 0) + 1);
  }
  for (const t of tasks) {
    const b = resolveEntityBranchId(t.branchId);
    if (t.status === 'Closed But Incomplete' || t.closedIncomplete) {
      closedIncByBranch.set(b, (closedIncByBranch.get(b) ?? 0) + 1);
    } else if (t.status === 'Completed') {
      completedByBranch.set(b, (completedByBranch.get(b) ?? 0) + 1);
    } else {
      openByBranch.set(b, (openByBranch.get(b) ?? 0) + 1);
    }
  }

  return branches.map((br) => ({
    branchId: br.id,
    code: br.code,
    name: br.name,
    city: br.city,
    active: br.active,
    isPrimary: br.isPrimary,
    departmentCount: deptByBranch.get(br.id) ?? 0,
    employeeCount: empByBranch.get(br.id) ?? 0,
    openTaskCount: openByBranch.get(br.id) ?? 0,
    completedTaskCount: completedByBranch.get(br.id) ?? 0,
    closedIncompleteCount: closedIncByBranch.get(br.id) ?? 0,
  }));
}

export function validateOrgWideUniquenessAcrossBranches(
  employees: EmployeeRecord[],
  tasks: TaskRecord[]
): {
  unique: boolean;
  duplicateEmployeeIds: string[];
  duplicateEmployeeCodes: string[];
  duplicateLoginIds: string[];
  duplicateTaskIds: string[];
} {
  const seenEmpIds = new Set<string>();
  const seenEmpCodes = new Set<string>();
  const seenLoginIds = new Set<string>();
  const seenTaskIds = new Set<string>();
  const dupEmpIds: string[] = [];
  const dupEmpCodes: string[] = [];
  const dupLoginIds: string[] = [];
  const dupTaskIds: string[] = [];

  for (const e of employees) {
    const idKey = normalizeUniqueKey(e.id);
    if (seenEmpIds.has(idKey)) dupEmpIds.push(e.id);
    seenEmpIds.add(idKey);

    const codeKey = normalizeUniqueKey(e.employeeCode);
    if (codeKey && seenEmpCodes.has(codeKey)) dupEmpCodes.push(e.employeeCode);
    if (codeKey) seenEmpCodes.add(codeKey);

    const loginKey = normalizeUniqueKey(e.loginId);
    if (loginKey && seenLoginIds.has(loginKey)) dupLoginIds.push(e.loginId!);
    if (loginKey) seenLoginIds.add(loginKey);
  }

  for (const t of tasks) {
    const idKey = normalizeUniqueKey(t.id);
    if (seenTaskIds.has(idKey)) dupTaskIds.push(t.id);
    seenTaskIds.add(idKey);
  }

  return {
    unique:
      dupEmpIds.length === 0 &&
      dupEmpCodes.length === 0 &&
      dupLoginIds.length === 0 &&
      dupTaskIds.length === 0,
    duplicateEmployeeIds: dupEmpIds,
    duplicateEmployeeCodes: dupEmpCodes,
    duplicateLoginIds: dupLoginIds,
    duplicateTaskIds: dupTaskIds,
  };
}

export function loadBranches(): BranchRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [DEFAULT_HQ_BRANCH];
    }
    const raw = window.localStorage.getItem(BRANCH_STORAGE_KEY);
    if (!raw) return [DEFAULT_HQ_BRANCH];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [DEFAULT_HQ_BRANCH];
    const hasHq = parsed.some((b: BranchRecord) => b?.id === DEFAULT_HQ_BRANCH.id);
    return hasHq ? parsed : [DEFAULT_HQ_BRANCH, ...parsed];
  } catch {
    return [DEFAULT_HQ_BRANCH];
  }
}

export function saveBranches(branches: BranchRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(BRANCH_STORAGE_KEY, JSON.stringify(branches));
  } catch {
    // Ignore storage quota errors cleanly in browser demo mode
  }
}
