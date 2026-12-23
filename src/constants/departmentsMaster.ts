import type { DepartmentRecord } from '../types/domain';
import { normalizeSubDepartmentEntries } from '../utils/foundationSchema';

/**
 * Verbatim 30-department master specified in DUSAD TASKPAD Super Master Prompt §12.
 * Do NOT rename, correct, merge, or remove any supplied name without explicit approval.
 * Notably: "ACCOUNTS", "Admin" vs "Administration", "HR&Admin" vs "Human Resources (HR)",
 * "Dispatch" vs "Dispatch Department", "Packaing" (verbatim spelling), "Saini Ware House",
 * "Sales" vs "Sales & Marketing", and "Store" vs "Warehouse" remain distinct entries.
 */
export const EXACT_30_DEPARTMENTS = [
  'ACCOUNTS',
  'Administration',
  'Admin',
  'Collection',
  'Dispatch',
  'Dispatch Department',
  'Driver',
  'Facility',
  'Factory Administration',
  'Finance',
  'HR&Admin',
  'Human Resources (HR)',
  'IT / Information Technology',
  'Kanta',
  'Logistics',
  'Machine Operator',
  'Maintenance',
  'Marketing',
  'Office Administration',
  'Office Boy',
  'Operation',
  'Packaing',
  'Production',
  'Purchases',
  'Quality',
  'Sales',
  'Sales & Marketing',
  'Saini Ware House',
  'Store',
  'Warehouse',
] as const;

export type ExactMasterDepartmentName = (typeof EXACT_30_DEPARTMENTS)[number];

/**
 * Stable mapping from the 5 matching master names to pre-existing demo dataset IDs
 * so historical tasks, employees, comments, and reports stay linked cleanly.
 */
export const MASTER_DEPT_EXISTING_ID_MAP: Partial<Record<ExactMasterDepartmentName, string>> = {
  ACCOUNTS: 'dept-acc',
  Admin: 'dept-adm',
  Production: 'dept-prd',
  Quality: 'dept-qty',
  'Human Resources (HR)': 'dept-hr',
};

const MASTER_DEPT_DEFAULT_MANAGERS: Partial<Record<string, string>> = {
  'dept-dir': 'emp-001',
  'dept-acc': 'emp-003',
  'dept-adm': 'emp-002',
  'dept-mgt': 'emp-006',
  'dept-prd': 'emp-004',
  'dept-qty': 'emp-005',
  'dept-hr': 'emp-010',
};

export const ACCOUNTS_SEED_SUB_DEPARTMENTS = [
  'GST',
  'TDS',
  'MIS',
  'Sales',
  'Purchase',
  'Audit / Dues',
] as const;

/**
 * Legacy demo departments retained alongside the 30 exact master entries
 * pending user clarification C-02 so existing demo tasks and references stay intact.
 */
export const LEGACY_DEMO_DEPARTMENTS: Array<{
  id: string;
  name: string;
  managerId: string;
}> = [
  { id: 'dept-dir', name: 'Director / Company Management', managerId: 'emp-001' },
  { id: 'dept-mgt', name: 'Management', managerId: 'emp-006' },
];

export function getMasterDepartmentId(name: ExactMasterDepartmentName, index: number): string {
  return (
    MASTER_DEPT_EXISTING_ID_MAP[name] ??
    `dept-m${String(index + 1).padStart(2, '0')}`
  );
}

/**
 * Generates the complete initial department master:
 * all 30 verbatim master entries + 2 retained legacy demo departments (32 total).
 */
export function createMasterDepartmentSeed(defaultManagerId = 'emp-001'): DepartmentRecord[] {
  const masterEntries: DepartmentRecord[] = EXACT_30_DEPARTMENTS.map((name, idx) => {
    const id = getMasterDepartmentId(name, idx);
    const subDepartments =
      id === 'dept-acc' ? [...ACCOUNTS_SEED_SUB_DEPARTMENTS] : [];
    return {
      id,
      name,
      subDepartments,
      subDepartmentRecords: normalizeSubDepartmentEntries(id, subDepartments),
      active: true,
      managerId: MASTER_DEPT_DEFAULT_MANAGERS[id] ?? defaultManagerId,
    };
  });

  const legacyEntries: DepartmentRecord[] = LEGACY_DEMO_DEPARTMENTS.map((legacy) => ({
    id: legacy.id,
    name: legacy.name,
    subDepartments: [],
    subDepartmentRecords: [],
    active: true,
    managerId: legacy.managerId,
    isLegacyDemo: true,
  }));

  // Keep dept-dir first, then the 30 verbatim entries, then dept-mgt
  return [legacyEntries[0], ...masterEntries, legacyEntries[1]];
}
