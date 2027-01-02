import type {
  DemoDataset,
  DepartmentRecord,
  EmployeeRecord,
  UserRole,
} from '../types/domain';
import { parseCsvText, type ParsedImportTable } from './taskImport';
import { generateNextEmployeeId, isSubDepartmentActive } from './organisation';

export type EmployeeImportFieldKey =
  | 'employeeCode'
  | 'loginId'
  | 'name'
  | 'email'
  | 'phone'
  | 'department'
  | 'subDepartment'
  | 'designation'
  | 'role'
  | 'manager'
  | 'active';

export const EMPLOYEE_IMPORT_FIELD_KEYS: EmployeeImportFieldKey[] = [
  'employeeCode',
  'loginId',
  'name',
  'email',
  'phone',
  'department',
  'subDepartment',
  'designation',
  'role',
  'manager',
  'active',
];

export type EmployeeImportColumnMapping = Record<EmployeeImportFieldKey, number | null>;

export interface EmployeeImportRowValidation {
  rowIndex: number; // 1-based data row index
  raw: string[];
  errors: string[];
  employee: EmployeeRecord | null;
}

export interface EmployeeImportValidationResult {
  rows: EmployeeImportRowValidation[];
  validEmployees: EmployeeRecord[];
  errorCount: number;
}

const EMPLOYEE_HEADER_ALIASES: Record<EmployeeImportFieldKey, string[]> = {
  employeeCode: ['employee code', 'emp code', 'code', 'id', 'emp id', 'employee id', 'staff id', 'कोड'],
  loginId: ['login id', 'loginid', 'username', 'user id', 'company login id', 'लॉगिन आईडी'],
  name: ['name', 'full name', 'employee name', 'employee', 'staff name', 'नाम'],
  email: [
    'email',
    'work email',
    'contact email',
    'contact email (optional)',
    'email id',
    'mail',
    'e-mail',
    'ईमेल',
  ],
  phone: ['phone', 'mobile', 'phone number', 'contact', 'mobile number', 'number', 'फोन', 'मोबाइल'],
  department: ['department', 'dept', 'department name', 'विभाग'],
  subDepartment: ['sub department', 'sub-department', 'subdepartment', 'sub dept', 'unit', 'उप-विभाग'],
  designation: ['designation', 'title', 'job title', 'position', 'post', 'पद'],
  role: ['role', 'access role', 'permission role', 'रोल'],
  manager: ['manager', 'reports to', 'reporting manager', 'manager email', 'manager code', 'boss', 'मैनेजर'],
  active: ['active', 'status', 'state', 'स्थिति'],
};

const ROLE_ALIASES: Record<string, UserRole> = {
  director: 'director',
  'company director': 'director',
  'super admin': 'super_admin',
  'super administrator': 'super_admin',
  super_admin: 'super_admin',
  admin: 'super_admin',
  administrator: 'super_admin',
  'department manager': 'department_manager',
  department_manager: 'department_manager',
  'dept manager': 'department_manager',
  manager: 'department_manager',
  'team leader': 'team_leader',
  team_leader: 'team_leader',
  'team lead': 'team_leader',
  tl: 'team_leader',
  reviewer: 'reviewer',
  'authorised reviewer': 'reviewer',
  'authorized reviewer': 'reviewer',
  employee: 'employee',
  staff: 'employee',
  user: 'employee',
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function parseEmployeeCsvText(text: string): ParsedImportTable {
  return parseCsvText(text);
}

export function autoMapEmployeeColumns(headers: string[]): EmployeeImportColumnMapping {
  const mapping: EmployeeImportColumnMapping = {
    employeeCode: null,
    loginId: null,
    name: null,
    email: null,
    phone: null,
    department: null,
    subDepartment: null,
    designation: null,
    role: null,
    manager: null,
    active: null,
  };
  const used = new Set<number>();

  for (const field of EMPLOYEE_IMPORT_FIELD_KEYS) {
    const aliases = EMPLOYEE_HEADER_ALIASES[field];
    const matchIdx = headers.findIndex((header, idx) => {
      if (used.has(idx)) return false;
      const norm = normalizeKey(header);
      return aliases.some((alias) => norm === alias);
    });
    if (matchIdx >= 0) {
      mapping[field] = matchIdx;
      used.add(matchIdx);
    }
  }

  // Fallback fuzzy match for remaining fields
  for (const field of EMPLOYEE_IMPORT_FIELD_KEYS) {
    if (mapping[field] !== null) continue;
    const aliases = EMPLOYEE_HEADER_ALIASES[field];
    const matchIdx = headers.findIndex((header, idx) => {
      if (used.has(idx)) return false;
      const norm = normalizeKey(header);
      return aliases.some((alias) => alias.length >= 4 && norm.includes(alias));
    });
    if (matchIdx >= 0) {
      mapping[field] = matchIdx;
      used.add(matchIdx);
    }
  }

  return mapping;
}

function getCell(row: string[], index: number | null): string {
  if (index === null || index < 0 || index >= row.length) return '';
  return (row[index] ?? '').trim();
}

function resolveDepartment(
  rawDept: string,
  departments: DepartmentRecord[]
): DepartmentRecord | undefined {
  const normalized = normalizeKey(rawDept);
  if (!normalized) return undefined;
  return departments.find(
    (d) =>
      d.id.toLowerCase() === normalized ||
      normalizeKey(d.name) === normalized
  );
}

function resolveRole(rawRole: string): UserRole | null {
  if (!rawRole) return 'employee';
  const norm = normalizeKey(rawRole);
  return ROLE_ALIASES[norm] ?? null;
}

function resolveActive(rawActive: string): boolean | null {
  if (!rawActive) return true;
  const norm = normalizeKey(rawActive);
  if (['active', 'yes', 'true', '1', 'enabled', 'y'].includes(norm)) return true;
  if (['inactive', 'no', 'false', '0', 'disabled', 'n', 'restricted'].includes(norm)) return false;
  return null;
}

function generateSequentialCode(existingCodes: Set<string>, startNum: number): { code: string; nextNum: number } {
  let num = startNum;
  let candidate = `EMP-${String(num).padStart(3, '0')}`;
  while (existingCodes.has(candidate.toLowerCase())) {
    num += 1;
    candidate = `EMP-${String(num).padStart(3, '0')}`;
  }
  return { code: candidate, nextNum: num + 1 };
}

export function validateAndBuildEmployeeImportRows(params: {
  rows: string[][];
  mapping: EmployeeImportColumnMapping;
  dataset: DemoDataset;
}): EmployeeImportValidationResult {
  const { rows, mapping, dataset } = params;

  const existingCodes = new Set(dataset.employees.map((e) => e.employeeCode.trim().toLowerCase()));
  const existingLoginIds = new Set(
    dataset.employees
      .map((e) => (e.loginId ?? '').trim().toLowerCase())
      .filter((val) => val.length > 0)
  );
  const existingEmails = new Set(
    dataset.employees
      .map((e) => e.email.trim().toLowerCase())
      .filter((addr) => addr.length > 0)
  );
  const seenCodes = new Set<string>();
  const seenLoginIds = new Set<string>();
  const seenEmails = new Set<string>();

  const maxExistingNumericId = dataset.employees.reduce((max, e) => {
    const match = /^emp-(\d+)$/i.exec(e.id.trim());
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  let nextIdNum = maxExistingNumericId + 1;

  const maxEmpCode = dataset.employees.reduce((max, e) => {
    const match = /^(?:EMP|DEMO)-(\d+)$/i.exec(e.employeeCode.trim());
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  let nextCodeNum = maxEmpCode + 1;

  const empByLookup = new Map<string, EmployeeRecord>();
  for (const emp of dataset.employees) {
    empByLookup.set(emp.id.toLowerCase(), emp);
    empByLookup.set(emp.employeeCode.trim().toLowerCase(), emp);
    if (emp.email.trim()) {
      empByLookup.set(emp.email.trim().toLowerCase(), emp);
    }
    empByLookup.set(normalizeKey(emp.name), emp);
  }

  const results: EmployeeImportRowValidation[] = [];
  const validEmployees: EmployeeRecord[] = [];
  let errorCount = 0;

  rows.forEach((raw, idx) => {
    const errors: string[] = [];
    const name = getCell(raw, mapping.name);
    const email = getCell(raw, mapping.email);
    const phone = getCell(raw, mapping.phone);
    const rawCode = getCell(raw, mapping.employeeCode);
    const rawLoginId = getCell(raw, mapping.loginId);
    const rawDept = getCell(raw, mapping.department);
    const rawSubDept = getCell(raw, mapping.subDepartment);
    const designation = getCell(raw, mapping.designation) || 'Staff Member';
    const rawRole = getCell(raw, mapping.role);
    const rawManager = getCell(raw, mapping.manager);
    const rawActive = getCell(raw, mapping.active);

    if (!name) {
      errors.push('Full name is required.');
    }

    if (email) {
      if (!EMAIL_REGEX.test(email)) {
        errors.push(`Invalid email "${email}".`);
      } else {
        const emailKey = email.toLowerCase();
        if (existingEmails.has(emailKey)) {
          errors.push(`Email "${email}" already exists.`);
        } else if (seenEmails.has(emailKey)) {
          errors.push(`Duplicate email "${email}" in CSV.`);
        }
      }
    }

    const digitsOnly = phone.replace(/[^\d]/g, '');
    if (!phone) {
      errors.push('Phone number is required.');
    } else if (digitsOnly.length < 7) {
      errors.push(`Phone "${phone}" looks too short.`);
    }

    const dept = resolveDepartment(rawDept, dataset.departments);
    if (!rawDept) {
      errors.push('Department is required.');
    } else if (!dept) {
      errors.push(`Department "${rawDept}" not found.`);
    } else if (!dept.active) {
      errors.push(`Department "${dept.name}" is restricted and cannot receive new employees.`);
    } else if (rawSubDept && !isSubDepartmentActive(dept, rawSubDept)) {
      errors.push(`Sub-department "${rawSubDept}" is restricted and cannot receive new employees.`);
    }

    const role = resolveRole(rawRole);
    if (role === null) {
      errors.push(`Unknown role "${rawRole}".`);
    }

    const active = resolveActive(rawActive);
    if (active === null) {
      errors.push(`Invalid status "${rawActive}". Use Active or Inactive.`);
    }

    let employeeCode = rawCode;
    if (employeeCode) {
      const codeKey = employeeCode.toLowerCase();
      if (existingCodes.has(codeKey)) {
        errors.push(`Employee code "${employeeCode}" already exists.`);
      } else if (seenCodes.has(codeKey)) {
        errors.push(`Duplicate employee code "${employeeCode}" in CSV.`);
      }
    }

    if (rawLoginId) {
      const loginKey = rawLoginId.toLowerCase();
      if (existingLoginIds.has(loginKey)) {
        errors.push(`Login ID "${rawLoginId}" already exists.`);
      } else if (seenLoginIds.has(loginKey)) {
        errors.push(`Duplicate Login ID "${rawLoginId}" in CSV.`);
      }
    }

    let managerId: string | null = null;
    if (rawManager) {
      const mgr = empByLookup.get(normalizeKey(rawManager));
      if (mgr) {
        managerId = mgr.id;
      } else {
        errors.push(`Manager "${rawManager}" not found.`);
      }
    }

    if (errors.length > 0 || !dept || role === null || active === null) {
      errorCount += 1;
      results.push({ rowIndex: idx + 1, raw, errors, employee: null });
      return;
    }

    if (!employeeCode) {
      const generated = generateSequentialCode(
        new Set([...existingCodes, ...seenCodes]),
        nextCodeNum
      );
      employeeCode = generated.code;
      nextCodeNum = generated.nextNum;
    }

    const emailKey = email.toLowerCase();
    const codeKey = employeeCode.toLowerCase();
    const loginKey = rawLoginId.toLowerCase();
    if (emailKey) {
      seenEmails.add(emailKey);
    }
    seenCodes.add(codeKey);
    if (loginKey) {
      seenLoginIds.add(loginKey);
    }

    const matchedSub = rawSubDept
      ? dept.subDepartments.find((s) => normalizeKey(s) === normalizeKey(rawSubDept))
      : undefined;

    const newEmployee: EmployeeRecord = {
      id: `emp-${String(nextIdNum++).padStart(3, '0')}`,
      employeeCode,
      loginId: rawLoginId || undefined,
      name,
      email,
      phone,
      departmentId: dept.id,
      subDepartment: matchedSub,
      designation,
      role,
      managerId,
      teamLeaderId: null,
      active,
    };

    empByLookup.set(newEmployee.employeeCode.toLowerCase(), newEmployee);
    if (newEmployee.email) {
      empByLookup.set(newEmployee.email.toLowerCase(), newEmployee);
    }
    empByLookup.set(normalizeKey(newEmployee.name), newEmployee);

    validEmployees.push(newEmployee);
    results.push({ rowIndex: idx + 1, raw, errors: [], employee: newEmployee });
  });

  return { rows: results, validEmployees, errorCount };
}

export function buildSampleEmployeeImportCsv(): string {
  const headers = [
    'Employee Code',
    'Full Name',
    'Contact Email (Optional)',
    'Phone Number',
    'Department',
    'Sub-Department',
    'Designation',
    'Role',
    'Reports To',
    'Status',
  ];
  const sampleRows = [
    [
      'EMP-101',
      'Rohan Mehta',
      'rohan.mehta@dusadagrofood.com',
      '9829000101',
      'ACCOUNTS',
      'GST',
      'GST Executive',
      'Employee',
      'emp-003',
      'Active',
    ],
    [
      'EMP-102',
      'Anita Sharma',
      'anita.sharma@dusadagrofood.com',
      '9829000102',
      'Packaging',
      '',
      'Packaging Supervisor',
      'Team Leader',
      'emp-004',
      'Active',
    ],
  ];
  return [headers, ...sampleRows]
    .map((cols) => cols.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
}

export function applyBulkEmployeeImport(
  dataset: DemoDataset,
  newEmployees: EmployeeRecord[],
  actorId: string,
  actorName: string,
  timestamp: string
): DemoDataset {
  if (newEmployees.length === 0) return dataset;

  // Re-ensure unique IDs and never overwrite existing Employee Codes or Login IDs
  const existingIds = new Set(dataset.employees.map((e) => e.id));
  const existingCodes = new Set(dataset.employees.map((e) => e.employeeCode.trim().toLowerCase()));
  const existingLoginIds = new Set(
    dataset.employees
      .map((e) => (e.loginId ?? '').trim().toLowerCase())
      .filter((v) => v.length > 0)
  );
  const prepared: EmployeeRecord[] = [];
  let running = [...dataset.employees];
  for (const emp of newEmployees) {
    const codeKey = emp.employeeCode.trim().toLowerCase();
    const loginKey = (emp.loginId ?? '').trim().toLowerCase();
    if (existingCodes.has(codeKey) || (loginKey && existingLoginIds.has(loginKey))) {
      continue;
    }
    const id = existingIds.has(emp.id) ? generateNextEmployeeId(running) : emp.id;
    const record: EmployeeRecord = { ...emp, id };
    existingIds.add(id);
    existingCodes.add(codeKey);
    if (loginKey) existingLoginIds.add(loginKey);
    running.push(record);
    prepared.push(record);
  }
  if (prepared.length === 0) return dataset;

  return {
    ...dataset,
    employees: running,
    activities: [
      {
        id: `ACT-${Date.now()}`,
        actorId,
        actorName,
        departmentId: prepared[0].departmentId,
        action: 'Employees Imported',
        detail: `Imported ${prepared.length} employee record(s).`,
        timestamp,
      },
      ...dataset.activities,
    ],
  };
}

export function buildSampleEmployeeImportSheet(): {
  name: string;
  headers: string[];
  rows: string[][];
} {
  return {
    name: 'Employees',
    headers: [
      'Employee Code',
      'Full Name',
      'Contact Email (Optional)',
      'Phone Number',
      'Department',
      'Sub-Department',
      'Designation',
      'Role',
      'Reports To',
      'Status',
    ],
    rows: [
      [
        'EMP-101',
        'Rohan Mehta',
        '',
        '9829000101',
        'ACCOUNTS',
        'GST',
        'GST Executive',
        'Employee',
        'emp-003',
        'Active',
      ],
      [
        'EMP-102',
        'Anita Sharma',
        '',
        '9829000102',
        'Packaging',
        '',
        'Packaging Supervisor',
        'Team Leader',
        'emp-004',
        'Active',
      ],
    ],
  };
}
