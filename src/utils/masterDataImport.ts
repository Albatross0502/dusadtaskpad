/**
 * DUSAD TASKPAD — Prod Phase 5: Lossless Master Data Import & Preservation Engine
 *
 * Strictly enforces Section 3 Data Preservation Rules:
 *  - Preserves original cell values verbatim (never trims, rewrites, or auto-corrects spelling).
 *  - Never merges or silently discards duplicate-looking records.
 *  - Reports duplicates, spelling inconsistencies, and missing links separately for review.
 *  - Maintains original source reference (`sourceRef`) and 1-based row number (`sourceRowNumber`).
 *  - Produces an immutable preview before committing approved records only.
 *  - Appends a permanent `ImportAuditBatchRecord` to `dataset.importAuditHistory`.
 */

import type {
  DemoDataset,
  DepartmentRecord,
  EmployeeRecord,
  ImportAuditBatchRecord,
  ImportEntityType,
  ImportIssueRecord,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UserRole,
} from '../types/domain';
import { isValidIsoDate } from './dashboard';
import { generateNextDepartmentId, generateNextEmployeeId } from './organisation';
import { generateNextTaskNumber } from './tasks';
import { parseDelimitedText } from './taskImport';

export interface VerbatimParsedTable {
  headers: string[];
  rows: string[][];
}

export interface MasterImportPreviewRow {
  rowNumber: number; // 1-based original data row number (excluding header)
  rawValues: Record<string, string>;
  issues: ImportIssueRecord[];
  hasError: boolean;
  hasWarning: boolean;
  hasDuplicate: boolean;
  selectedByDefault: boolean;
  previewDepartment?: DepartmentRecord;
  previewEmployee?: EmployeeRecord;
  previewTask?: TaskRecord;
}

export interface MasterImportPreviewResult {
  batchPreviewId: string;
  sourceFileName: string;
  sourceRef: string;
  entityType: ImportEntityType;
  headers: string[];
  rows: MasterImportPreviewRow[];
  issues: ImportIssueRecord[];
  totalRows: number;
  readyCount: number;
  warningCount: number;
  duplicateCount: number;
  errorCount: number;
}

/**
 * RFC-4180 CSV parser that preserves EXACT raw cell contents verbatim
 * (no automatic trimming, spell-correction, or rewriting).
 */
export function parseCsvVerbatim(input: string): VerbatimParsedTable {
  const clean = input.replace(/^\uFEFF/, '');
  const rawRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((c) => c !== '')) rawRows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((c) => c !== '')) rawRows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((c) => c !== '')) rawRows.push(row);

  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }
  const headers = rawRows[0].map((h, idx) => (h.trim().length > 0 ? h : `Column ${idx + 1}`));
  const rows = rawRows.slice(1).map((r) =>
    r.length < headers.length
      ? [...r, ...Array<string>(headers.length - r.length).fill('')]
      : r
  );
  return { headers, rows };
}

/**
 * Parses pasted Excel / Google Sheets (TSV), CSV, or semicolon-delimited text
 * while preserving original raw cell values verbatim.
 */
export function parsePastedTableVerbatim(input: string): VerbatimParsedTable {
  return parseDelimitedText(input, { preserveWhitespace: true });
}

function normKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Simple Levenshtein edit distance to flag potential spelling inconsistencies
 * without EVER rewriting or auto-correcting the original value.
 */
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const normalized = headers.map((h) => normKey(h).replace(/[_-]+/g, ' '));
  for (const alias of aliases) {
    const exact = normalized.findIndex((h) => h === alias);
    if (exact !== -1) return exact;
  }
  for (const alias of aliases) {
    if (alias.length < 4) continue;
    const partial = normalized.findIndex((h) => h.includes(alias));
    if (partial !== -1) return partial;
  }
  return -1;
}

function readRawCell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return '';
  return row[idx] ?? '';
}

function findCloseSpellingMatch(rawValue: string, candidates: string[]): string | null {
  const n = normKey(rawValue);
  if (n.length < 4) return null;
  for (const candidate of candidates) {
    const cn = normKey(candidate);
    if (cn === n || cn.length < 4) continue;
    const dist = editDistance(n, cn);
    if (dist > 0 && dist <= 2 && Math.abs(n.length - cn.length) <= 2) {
      return candidate;
    }
  }
  return null;
}

function parseRolePreservingDefault(raw: string): UserRole | null {
  const n = normKey(raw);
  if (!n) return 'employee';
  const map: Record<string, UserRole> = {
    director: 'director',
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
    reviewer: 'reviewer',
    'authorised reviewer': 'reviewer',
    'authorized reviewer': 'reviewer',
    employee: 'employee',
    staff: 'employee',
  };
  return map[n] ?? null;
}

function parseActiveState(raw: string): boolean | null {
  const n = normKey(raw);
  if (!n) return true;
  if (['active', 'yes', 'true', '1', 'enabled', 'y'].includes(n)) return true;
  if (['inactive', 'restricted', 'no', 'false', '0', 'disabled', 'n'].includes(n)) return false;
  return null;
}

function parseCategory(raw: string): TaskCategory | null {
  const n = normKey(raw);
  if (!n) return 'Daily';
  if (n === 'daily' || n === 'दैनिक') return 'Daily';
  if (n === 'weekly' || n === 'साप्ताहिक') return 'Weekly';
  if (n === 'monthly' || n === 'मासिक') return 'Monthly';
  if (n === 'other' || n === 'ad-hoc' || n === 'adhoc' || n === 'अन्य') return 'Other';
  return null;
}

function parsePriority(raw: string): TaskPriority | null {
  const n = normKey(raw);
  if (!n) return 'Medium';
  if (['high', 'urgent', 'critical', 'p1', 'उच्च'].includes(n)) return 'High';
  if (['medium', 'normal', 'moderate', 'p2', 'मध्यम'].includes(n)) return 'Medium';
  if (['low', 'minor', 'p3', 'निम्न'].includes(n)) return 'Low';
  return null;
}

function parseTaskStatus(raw: string): TaskStatus | null {
  const n = normKey(raw);
  if (!n) return 'Assigned';
  const map: Record<string, TaskStatus> = {
    assigned: 'Assigned',
    'not started': 'Not Started',
    open: 'Not Started',
    'in progress': 'In Progress',
    wip: 'In Progress',
    'under review': 'Under Review',
    review: 'Under Review',
    'changes requested': 'Changes Requested',
    returned: 'Changes Requested',
    'on hold': 'On Hold',
    'closed but incomplete': 'Closed But Incomplete',
    completed: 'Completed',
    done: 'Completed',
  };
  return map[n] ?? null;
}

export function buildMasterImportPreview(params: {
  entityType: ImportEntityType;
  sourceFileName: string;
  headers: string[];
  rows: string[][];
  dataset: DemoDataset;
  todayIso: string;
  previewId?: string;
}): MasterImportPreviewResult {
  const { entityType, sourceFileName, headers, rows, dataset, todayIso } = params;
  const batchPreviewId = params.previewId ?? `IMP-${Date.now()}`;
  const sourceRef = `${sourceFileName}#${batchPreviewId}`;

  const previewRows: MasterImportPreviewRow[] = [];
  const allIssues: ImportIssueRecord[] = [];
  const existingDeptNames = dataset.departments.map((d) => d.name);

  let readyCount = 0;
  let warningCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  if (entityType === 'departments') {
    const nameIdx = findColumnIndex(headers, ['department name', 'department', 'dept name', 'name', 'विभाग']);
    const subIdx = findColumnIndex(headers, ['sub departments', 'sub-departments', 'sub department', 'sub-department', 'sub dept', 'उप-विभाग']);
    const statusIdx = findColumnIndex(headers, ['status', 'active', 'state', 'स्थिति']);
    const mgrIdx = findColumnIndex(headers, ['manager', 'head', 'department head', 'dept head']);

    const seenNames = new Set<string>();
    const runningDepts = [...dataset.departments];

    rows.forEach((raw, i) => {
      const rowNumber = i + 1;
      const issues: ImportIssueRecord[] = [];
      const rawValues: Record<string, string> = {};
      headers.forEach((h, cIdx) => {
        rawValues[h] = raw[cIdx] ?? '';
      });

      const rawName = readRawCell(raw, nameIdx);
      const rawSubs = readRawCell(raw, subIdx);
      const rawStatus = readRawCell(raw, statusIdx);
      const rawMgr = readRawCell(raw, mgrIdx);

      if (!rawName.trim()) {
        issues.push({
          rowNumber,
          field: 'Department Name',
          severity: 'error',
          originalValue: rawName,
          message: 'Department name is required.',
        });
      } else {
        if (rawName !== rawName.trim()) {
          issues.push({
            rowNumber,
            field: 'Department Name',
            severity: 'inconsistency',
            originalValue: rawName,
            message: 'Contains leading/trailing spaces — preserved verbatim.',
          });
        }
        const key = normKey(rawName);
        if (dataset.departments.some((d) => normKey(d.name) === key)) {
          issues.push({
            rowNumber,
            field: 'Department Name',
            severity: 'duplicate',
            originalValue: rawName,
            message: 'Matches an existing department name — NOT merged or overwritten automatically.',
          });
        } else if (seenNames.has(key)) {
          issues.push({
            rowNumber,
            field: 'Department Name',
            severity: 'duplicate',
            originalValue: rawName,
            message: 'Duplicate-looking department name within this file — kept separate for review.',
          });
        } else {
          const closeMatch = findCloseSpellingMatch(rawName, existingDeptNames);
          if (closeMatch) {
            issues.push({
              rowNumber,
              field: 'Department Name',
              severity: 'inconsistency',
              originalValue: rawName,
              message: `Close spelling to existing "${closeMatch}" — original spelling preserved without auto-correction.`,
            });
          }
        }
        seenNames.add(key);
      }

      const activeParsed = parseActiveState(rawStatus);
      if (activeParsed === null) {
        issues.push({
          rowNumber,
          field: 'Status',
          severity: 'warning',
          originalValue: rawStatus,
          message: `Unrecognised status "${rawStatus}" — will default to Active if approved.`,
        });
      }

      let managerId = '';
      if (rawMgr.trim()) {
        const matchedMgr = dataset.employees.find(
          (e) =>
            normKey(e.id) === normKey(rawMgr) ||
            normKey(e.employeeCode) === normKey(rawMgr) ||
            normKey(e.email) === normKey(rawMgr) ||
            normKey(e.name) === normKey(rawMgr)
        );
        if (matchedMgr) {
          managerId = matchedMgr.id;
        } else {
          issues.push({
            rowNumber,
            field: 'Department Head',
            severity: 'inconsistency',
            originalValue: rawMgr,
            message: `Manager "${rawMgr}" not found — preserved unassigned for review.`,
          });
        }
      }

      const subList = rawSubs
        ? rawSubs
            .split(/[;|]/)
            .map((s) => s)
            .filter((s) => s.trim().length > 0)
        : [];

      const hasError = issues.some((it) => it.severity === 'error');
      const hasDuplicate = issues.some((it) => it.severity === 'duplicate');
      const hasWarning = issues.some((it) => it.severity === 'warning' || it.severity === 'inconsistency');

      let previewDepartment: DepartmentRecord | undefined;
      if (!hasError) {
        const newId = generateNextDepartmentId(runningDepts);
        previewDepartment = {
          id: newId,
          name: rawName, // VERBATIM
          subDepartments: subList, // VERBATIM
          subDepartmentRecords: subList.map((s, sIdx) => ({
            id: `${newId}-sub-${sIdx + 1}`,
            name: s,
            active: true,
          })),
          active: activeParsed ?? true,
          managerId,
          sourceRef,
          sourceRowNumber: rowNumber,
        };
        runningDepts.push(previewDepartment);
      }

      allIssues.push(...issues);
      if (hasError) errorCount += 1;
      else readyCount += 1;
      if (hasDuplicate) duplicateCount += 1;
      if (hasWarning) warningCount += 1;

      previewRows.push({
        rowNumber,
        rawValues,
        issues,
        hasError,
        hasWarning,
        hasDuplicate,
        selectedByDefault: !hasError && !hasDuplicate,
        previewDepartment,
      });
    });
  } else if (entityType === 'employees') {
    const codeIdx = findColumnIndex(headers, ['employee code', 'emp code', 'code', 'emp id', 'employee id', 'कोड']);
    const nameIdx = findColumnIndex(headers, ['full name', 'employee name', 'name', 'staff name', 'नाम']);
    const emailIdx = findColumnIndex(headers, ['work email', 'email', 'email id', 'e-mail', 'ईमेल']);
    const phoneIdx = findColumnIndex(headers, ['phone number', 'phone', 'mobile', 'contact', 'फोन', 'मोबाइल']);
    const deptIdx = findColumnIndex(headers, ['department', 'dept', 'department name', 'विभाग']);
    const subIdx = findColumnIndex(headers, ['sub department', 'sub-department', 'subdepartment', 'unit', 'उप-विभाग']);
    const desigIdx = findColumnIndex(headers, ['designation', 'job title', 'title', 'position', 'पद']);
    const loginIdx = findColumnIndex(headers, ['login id', 'loginid', 'username', 'user id', 'company login id', 'लॉगिन आईडी']);
    const roleIdx = findColumnIndex(headers, ['role', 'access role', 'रोल']);
    const mgrIdx = findColumnIndex(headers, ['reports to', 'manager', 'reporting manager', 'मैनेजर']);
    const statusIdx = findColumnIndex(headers, ['status', 'active', 'state', 'स्थिति']);

    const seenCodes = new Set<string>();
    const seenLoginIds = new Set<string>();
    const seenEmails = new Set<string>();
    const seenNames = new Set<string>();
    const runningEmps = [...dataset.employees];

    rows.forEach((raw, i) => {
      const rowNumber = i + 1;
      const issues: ImportIssueRecord[] = [];
      const rawValues: Record<string, string> = {};
      headers.forEach((h, cIdx) => {
        rawValues[h] = raw[cIdx] ?? '';
      });

      const rawCode = readRawCell(raw, codeIdx);
      const rawLoginId = readRawCell(raw, loginIdx);
      const rawName = readRawCell(raw, nameIdx);
      const rawEmail = readRawCell(raw, emailIdx);
      const rawPhone = readRawCell(raw, phoneIdx);
      const rawDept = readRawCell(raw, deptIdx);
      const rawSub = readRawCell(raw, subIdx);
      const rawDesig = readRawCell(raw, desigIdx);
      const rawRole = readRawCell(raw, roleIdx);
      const rawMgr = readRawCell(raw, mgrIdx);
      const rawStatus = readRawCell(raw, statusIdx);

      if (!rawName.trim()) {
        issues.push({
          rowNumber,
          field: 'Employee Name',
          severity: 'error',
          originalValue: rawName,
          message: 'Employee name is required.',
        });
      } else {
        if (rawName !== rawName.trim()) {
          issues.push({
            rowNumber,
            field: 'Employee Name',
            severity: 'inconsistency',
            originalValue: rawName,
            message: 'Contains leading/trailing spaces — preserved verbatim.',
          });
        }
        const nameKey = normKey(rawName);
        if (dataset.employees.some((e) => normKey(e.name) === nameKey) || seenNames.has(nameKey)) {
          issues.push({
            rowNumber,
            field: 'Employee Name',
            severity: 'duplicate',
            originalValue: rawName,
            message: 'Duplicate-looking employee name — NOT discarded or merged automatically.',
          });
        }
        seenNames.add(nameKey);
      }

      if (rawEmail.trim()) {
        const emailKey = normKey(rawEmail);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim())) {
          issues.push({
            rowNumber,
            field: 'Email',
            severity: 'inconsistency',
            originalValue: rawEmail,
            message: 'Email format looks irregular — original value preserved.',
          });
        }
        if (dataset.employees.some((e) => normKey(e.email) === emailKey) || seenEmails.has(emailKey)) {
          issues.push({
            rowNumber,
            field: 'Email',
            severity: 'duplicate',
            originalValue: rawEmail,
            message: 'Duplicate-looking email address — flagged for manual review.',
          });
        }
        seenEmails.add(emailKey);
      } else {
        issues.push({
          rowNumber,
          field: 'Email',
          severity: 'warning',
          originalValue: rawEmail,
          message: 'Email is blank — preserved as empty.',
        });
      }

      if (rawCode.trim()) {
        const codeKey = normKey(rawCode);
        if (dataset.employees.some((e) => normKey(e.employeeCode) === codeKey) || seenCodes.has(codeKey)) {
          issues.push({
            rowNumber,
            field: 'Employee Code',
            severity: 'duplicate',
            originalValue: rawCode,
            message: 'Duplicate-looking employee code — flagged separately for review.',
          });
        }
        seenCodes.add(codeKey);
      }

      if (rawLoginId.trim()) {
        const loginKey = normKey(rawLoginId);
        if (
          dataset.employees.some((e) => normKey(e.loginId ?? '') === loginKey) ||
          seenLoginIds.has(loginKey)
        ) {
          issues.push({
            rowNumber,
            field: 'Login ID',
            severity: 'duplicate',
            originalValue: rawLoginId,
            message: 'Duplicate Login ID — flagged separately for review and NOT overwritten.',
          });
        }
        seenLoginIds.add(loginKey);
      }

      let deptId = '';
      if (rawDept.trim()) {
        const exactDept = dataset.departments.find(
          (d) => normKey(d.id) === normKey(rawDept) || normKey(d.name) === normKey(rawDept)
        );
        if (exactDept) {
          deptId = exactDept.id;
        } else {
          const closeMatch = findCloseSpellingMatch(rawDept, existingDeptNames);
          issues.push({
            rowNumber,
            field: 'Department',
            severity: 'inconsistency',
            originalValue: rawDept,
            message: closeMatch
              ? `Department "${rawDept}" differs from "${closeMatch}" — NOT auto-corrected.`
              : `Department "${rawDept}" not found in master list — row flagged for review.`,
          });
        }
      } else {
        issues.push({
          rowNumber,
          field: 'Department',
          severity: 'error',
          originalValue: rawDept,
          message: 'Department is required to link the employee.',
        });
      }

      const roleParsed = parseRolePreservingDefault(rawRole);
      if (roleParsed === null) {
        issues.push({
          rowNumber,
          field: 'Role',
          severity: 'inconsistency',
          originalValue: rawRole,
          message: `Unrecognised role "${rawRole}" — defaults to Employee if approved.`,
        });
      }

      const activeParsed = parseActiveState(rawStatus);
      if (activeParsed === null) {
        issues.push({
          rowNumber,
          field: 'Status',
          severity: 'warning',
          originalValue: rawStatus,
          message: `Unrecognised status "${rawStatus}" — defaults to Active if approved.`,
        });
      }

      let managerId: string | null = null;
      if (rawMgr.trim()) {
        const foundMgr = dataset.employees.find(
          (e) =>
            normKey(e.id) === normKey(rawMgr) ||
            normKey(e.employeeCode) === normKey(rawMgr) ||
            normKey(e.email) === normKey(rawMgr) ||
            normKey(e.name) === normKey(rawMgr)
        );
        if (foundMgr) managerId = foundMgr.id;
        else {
          issues.push({
            rowNumber,
            field: 'Reports To',
            severity: 'inconsistency',
            originalValue: rawMgr,
            message: `Manager "${rawMgr}" not found — left unassigned for review.`,
          });
        }
      }

      const hasError = issues.some((it) => it.severity === 'error');
      const hasDuplicate = issues.some((it) => it.severity === 'duplicate');
      const hasWarning = issues.some((it) => it.severity === 'warning' || it.severity === 'inconsistency');

      let previewEmployee: EmployeeRecord | undefined;
      if (!hasError && deptId) {
        const nextId = generateNextEmployeeId(runningEmps);
        previewEmployee = {
          id: nextId,
          employeeCode: rawCode || nextId.toUpperCase(), // VERBATIM if provided
          loginId: rawLoginId || undefined, // VERBATIM if provided
          name: rawName, // VERBATIM
          email: rawEmail, // VERBATIM
          phone: rawPhone, // VERBATIM
          departmentId: deptId,
          subDepartment: rawSub || undefined, // VERBATIM
          designation: rawDesig || 'Staff Member', // VERBATIM
          role: roleParsed ?? 'employee',
          managerId,
          teamLeaderId: null,
          active: activeParsed ?? true,
          sourceRef,
          sourceRowNumber: rowNumber,
        };
        runningEmps.push(previewEmployee);
      }

      allIssues.push(...issues);
      if (hasError) errorCount += 1;
      else readyCount += 1;
      if (hasDuplicate) duplicateCount += 1;
      if (hasWarning) warningCount += 1;

      previewRows.push({
        rowNumber,
        rawValues,
        issues,
        hasError,
        hasWarning,
        hasDuplicate,
        selectedByDefault: !hasError && !hasDuplicate,
        previewEmployee,
      });
    });
  } else {
    // Tasks
    const titleIdx = findColumnIndex(headers, ['title', 'task title', 'task', 'subject', 'शीर्षक']);
    const descIdx = findColumnIndex(headers, ['instructions', 'description', 'details', 'detail', 'विवरण', 'निर्देश']);
    const deptIdx = findColumnIndex(headers, ['department', 'dept', 'department name', 'विभाग']);
    const subIdx = findColumnIndex(headers, ['sub department', 'sub-department', 'subdepartment', 'उप-विभाग']);
    const assigneeIdx = findColumnIndex(headers, ['assignee', 'assigned to', 'employee', 'owner', 'असाइनी']);
    const categoryIdx = findColumnIndex(headers, ['category', 'cadence', 'श्रेणी']);
    const priorityIdx = findColumnIndex(headers, ['priority', 'urgency', 'प्राथमिकता']);
    const statusIdx = findColumnIndex(headers, ['status', 'state', 'स्थिति']);
    const dueIdx = findColumnIndex(headers, ['due date', 'deadline', 'due', 'अंतिम तिथि']);
    const timeIdx = findColumnIndex(headers, ['due time', 'time', 'समय']);

    let taskOffset = 0;
    const baseTaskNum = generateNextTaskNumber(dataset.tasks);
    const seenKeys = new Set<string>();

    rows.forEach((raw, i) => {
      const rowNumber = i + 1;
      const issues: ImportIssueRecord[] = [];
      const rawValues: Record<string, string> = {};
      headers.forEach((h, cIdx) => {
        rawValues[h] = raw[cIdx] ?? '';
      });

      const rawTitle = readRawCell(raw, titleIdx);
      const rawDesc = readRawCell(raw, descIdx);
      const rawDept = readRawCell(raw, deptIdx);
      const rawSub = readRawCell(raw, subIdx);
      const rawAssignee = readRawCell(raw, assigneeIdx);
      const rawCategory = readRawCell(raw, categoryIdx);
      const rawPriority = readRawCell(raw, priorityIdx);
      const rawStatus = readRawCell(raw, statusIdx);
      const rawDue = readRawCell(raw, dueIdx);
      const rawTime = readRawCell(raw, timeIdx);

      if (!rawTitle.trim()) {
        issues.push({
          rowNumber,
          field: 'Task Title',
          severity: 'error',
          originalValue: rawTitle,
          message: 'Task title is required.',
        });
      }

      let matchedDept = dataset.departments.find(
        (d) => normKey(d.id) === normKey(rawDept) || normKey(d.name) === normKey(rawDept)
      );
      if (rawDept.trim() && !matchedDept) {
        const closeMatch = findCloseSpellingMatch(rawDept, existingDeptNames);
        issues.push({
          rowNumber,
          field: 'Department',
          severity: 'inconsistency',
          originalValue: rawDept,
          message: closeMatch
            ? `Department "${rawDept}" differs from "${closeMatch}" — NOT auto-corrected.`
            : `Department "${rawDept}" not found — will link to first active department only if reviewed.`,
        });
      }

      let matchedEmp = dataset.employees.find(
        (e) =>
          normKey(e.id) === normKey(rawAssignee) ||
          normKey(e.employeeCode) === normKey(rawAssignee) ||
          normKey(e.email) === normKey(rawAssignee) ||
          normKey(e.name) === normKey(rawAssignee)
      );
      if (rawAssignee.trim() && !matchedEmp) {
        issues.push({
          rowNumber,
          field: 'Assignee',
          severity: 'inconsistency',
          originalValue: rawAssignee,
          message: `Assignee "${rawAssignee}" not found in directory.`,
        });
      } else if (matchedEmp?.archived) {
        issues.push({
          rowNumber,
          field: 'Assignee',
          severity: 'inconsistency',
          originalValue: rawAssignee,
          message: `Assignee "${matchedEmp.name}" is archived — historical reference flagged for review.`,
        });
      }

      const categoryParsed = parseCategory(rawCategory);
      if (categoryParsed === null) {
        issues.push({
          rowNumber,
          field: 'Category',
          severity: 'warning',
          originalValue: rawCategory,
          message: `Unrecognised category "${rawCategory}" — defaults to Daily.`,
        });
      }

      const priorityParsed = parsePriority(rawPriority);
      if (priorityParsed === null) {
        issues.push({
          rowNumber,
          field: 'Priority',
          severity: 'warning',
          originalValue: rawPriority,
          message: `Unrecognised priority "${rawPriority}" — defaults to Medium.`,
        });
      }

      const statusParsed = parseTaskStatus(rawStatus);
      if (statusParsed === null) {
        issues.push({
          rowNumber,
          field: 'Status',
          severity: 'warning',
          originalValue: rawStatus,
          message: `Unrecognised status "${rawStatus}" — defaults to Assigned.`,
        });
      }

      let dueDate = todayIso;
      if (rawDue.trim()) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawDue.trim()) && isValidIsoDate(rawDue.trim())) {
          dueDate = rawDue.trim();
        } else {
          issues.push({
            rowNumber,
            field: 'Due Date',
            severity: 'inconsistency',
            originalValue: rawDue,
            message: `Date "${rawDue}" is not YYYY-MM-DD — defaulting to ${todayIso} if approved.`,
          });
        }
      }

      const dupKey = `${normKey(rawTitle)}|${normKey(matchedEmp?.id ?? rawAssignee)}|${dueDate}`;
      if (
        rawTitle.trim() &&
        (seenKeys.has(dupKey) ||
          dataset.tasks.some(
            (t) =>
              `${normKey(t.title)}|${normKey(t.assigneeId)}|${t.dueDate}` === dupKey
          ))
      ) {
        issues.push({
          rowNumber,
          field: 'Task Title',
          severity: 'duplicate',
          originalValue: rawTitle,
          message: 'Duplicate-looking task (same title, assignee & due date) — kept separate for review.',
        });
      }
      if (rawTitle.trim()) seenKeys.add(dupKey);

      const hasError = issues.some((it) => it.severity === 'error');
      const hasDuplicate = issues.some((it) => it.severity === 'duplicate');
      const hasWarning = issues.some((it) => it.severity === 'warning' || it.severity === 'inconsistency');

      const fallbackEmp = matchedEmp ?? dataset.employees[0];
      const fallbackDept =
        matchedDept ??
        dataset.departments.find((d) => d.id === fallbackEmp?.departmentId) ??
        dataset.departments[0];

      let previewTask: TaskRecord | undefined;
      if (!hasError && fallbackDept && fallbackEmp) {
        const dueTime = /^\d{1,2}:\d{2}$/.test(rawTime.trim()) ? rawTime.trim() : '17:00';
        previewTask = {
          id: `TSK-${baseTaskNum + taskOffset}`,
          title: rawTitle, // VERBATIM
          instructions: rawDesc || rawTitle, // VERBATIM
          departmentId: fallbackDept.id,
          subDepartment: rawSub || undefined, // VERBATIM
          category: categoryParsed ?? 'Daily',
          taskType: 'Operational',
          priority: priorityParsed ?? 'Medium',
          status: statusParsed ?? 'Assigned',
          assignmentModel: 'single',
          creatorId: fallbackEmp.id,
          assigneeId: fallbackEmp.id,
          additionalAssigneeIds: [],
          reviewerId: fallbackEmp.managerId ?? fallbackEmp.id,
          approvalChain: ['Department Manager'],
          recurrenceFrequency: 'None',
          requiredEvidence: 'Written Summary',
          attachmentMeta: null,
          startDate: todayIso <= dueDate ? todayIso : dueDate,
          dueDate,
          dueTime,
          verifiedApproved: false,
          progressPercent: statusParsed === 'Completed' ? 100 : 0,
          sourceRef,
          sourceRowNumber: rowNumber,
        };
        taskOffset += 1;
      }

      allIssues.push(...issues);
      if (hasError) errorCount += 1;
      else readyCount += 1;
      if (hasDuplicate) duplicateCount += 1;
      if (hasWarning) warningCount += 1;

      previewRows.push({
        rowNumber,
        rawValues,
        issues,
        hasError,
        hasWarning,
        hasDuplicate,
        selectedByDefault: !hasError && !hasDuplicate,
        previewTask,
      });
    });
  }

  return {
    batchPreviewId,
    sourceFileName,
    sourceRef,
    entityType,
    headers,
    rows: previewRows,
    issues: allIssues,
    totalRows: rows.length,
    readyCount,
    warningCount,
    duplicateCount,
    errorCount,
  };
}

export interface CommittedImportItem {
  rowNumber: number;
  targetId: string;
  department?: DepartmentRecord;
  employee?: EmployeeRecord;
  task?: TaskRecord;
}

export function commitMasterImportBatch(
  dataset: DemoDataset,
  params: {
    preview: MasterImportPreviewResult;
    approvedRowNumbers: number[];
    actorId: string;
    actorName: string;
    timestamp: string;
    notes?: string;
  }
): {
  dataset: DemoDataset;
  batch: ImportAuditBatchRecord;
  committedCount: number;
  committedItems: CommittedImportItem[];
} {
  const { preview, approvedRowNumbers, actorId, actorName, timestamp } = params;
  const approvedSet = new Set(approvedRowNumbers);
  const selectedRows = preview.rows.filter(
    (r) => approvedSet.has(r.rowNumber) && !r.hasError
  );

  let nextDepartments = dataset.departments;
  let nextEmployees = dataset.employees;
  let nextTasks = dataset.tasks;
  let committedCount = 0;
  const committedItems: CommittedImportItem[] = [];

  if (preview.entityType === 'departments') {
    const running = [...dataset.departments];
    for (const row of selectedRows) {
      if (!row.previewDepartment) continue;
      const freshId = generateNextDepartmentId(running);
      const record: DepartmentRecord = {
        ...row.previewDepartment,
        id: freshId,
        subDepartmentRecords: row.previewDepartment.subDepartmentRecords?.map((s, idx) => ({
          ...s,
          id: `${freshId}-sub-${idx + 1}`,
        })),
      };
      running.push(record);
      committedItems.push({ rowNumber: row.rowNumber, targetId: freshId, department: record });
      committedCount += 1;
    }
    nextDepartments = running;
  } else if (preview.entityType === 'employees') {
    const running = [...dataset.employees];
    for (const row of selectedRows) {
      if (!row.previewEmployee) continue;
      const freshId = generateNextEmployeeId(running);
      const record: EmployeeRecord = {
        ...row.previewEmployee,
        id: freshId,
      };
      running.push(record);
      committedItems.push({ rowNumber: row.rowNumber, targetId: freshId, employee: record });
      committedCount += 1;
    }
    nextEmployees = running;
  } else {
    const running = [...dataset.tasks];
    let offset = 0;
    const baseNum = generateNextTaskNumber(running);
    const created: TaskRecord[] = [];
    for (const row of selectedRows) {
      if (!row.previewTask) continue;
      const taskId = `TSK-${baseNum + offset}`;
      const record: TaskRecord = {
        ...row.previewTask,
        id: taskId,
        creatorId: actorId,
        updatedAt: timestamp,
      };
      created.push(record);
      committedItems.push({ rowNumber: row.rowNumber, targetId: taskId, task: record });
      offset += 1;
      committedCount += 1;
    }
    nextTasks = [...created, ...running];
  }

  const batch: ImportAuditBatchRecord = {
    id: preview.batchPreviewId,
    sourceFileName: preview.sourceFileName,
    entityType: preview.entityType,
    importedById: actorId,
    importedByName: actorName,
    importedAt: timestamp,
    totalRows: preview.totalRows,
    committedCount,
    skippedCount: preview.totalRows - committedCount,
    warningCount: preview.warningCount,
    duplicateCount: preview.duplicateCount,
    notes: params.notes?.trim() || undefined,
    issues: preview.issues,
  };

  return {
    committedCount,
    committedItems,
    batch,
    dataset: {
      ...dataset,
      departments: nextDepartments,
      employees: nextEmployees,
      tasks: nextTasks,
      importAuditHistory: [batch, ...(dataset.importAuditHistory ?? [])],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          actorId,
          actorName,
          departmentId: nextDepartments[0]?.id ?? 'dept-dir',
          action: 'Master Data Imported',
          detail: `Imported ${committedCount} of ${preview.totalRows} ${preview.entityType} record(s) from "${preview.sourceFileName}" (${batch.skippedCount} skipped, ${batch.warningCount} warning(s), ${batch.duplicateCount} duplicate-looking flagged). Source ref: ${preview.sourceRef}.`,
          timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

function csvSafeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildMasterTemplateSheet(entityType: ImportEntityType): {
  name: string;
  headers: string[];
  rows: string[][];
} {
  if (entityType === 'departments') {
    return {
      name: 'Departments',
      headers: ['Department Name', 'Sub Departments', 'Status', 'Department Head'],
      rows: [['Logistics & Dispatch', 'Inward;Outward', 'Active', '']],
    };
  }
  if (entityType === 'employees') {
    return {
      name: 'Employees',
      headers: [
        'Employee Code',
        'Full Name',
        'Contact Email (Optional)',
        'Phone Number',
        'Department',
        'Sub Department',
        'Designation',
        'Role',
        'Reports To',
        'Status',
      ],
      rows: [
        [
          'EMP-201',
          'Sample Employee Name',
          '',
          '9800000201',
          'ACCOUNTS',
          'GST',
          'Accounts Officer',
          'Employee',
          'emp-003',
          'Active',
        ],
      ],
    };
  }
  return {
    name: 'Tasks',
    headers: [
      'Title',
      'Instructions',
      'Department',
      'Sub Department',
      'Assignee',
      'Category',
      'Priority',
      'Due Date',
      'Due Time',
      'Status',
    ],
    rows: [
      [
        'Verify monthly stock register',
        'Reconcile raw material register with physical count.',
        'Production',
        '',
        'emp-004',
        'Monthly',
        'Medium',
        '2026-12-31',
        '17:00',
        'Assigned',
      ],
    ],
  };
}

export function buildMasterTemplateCsv(entityType: ImportEntityType): string {
  const sheet = buildMasterTemplateSheet(entityType);
  const rows: string[][] = [sheet.headers, ...sheet.rows];
  return `\uFEFF${rows.map((r) => r.map(csvSafeCell).join(',')).join('\r\n')}`;
}
