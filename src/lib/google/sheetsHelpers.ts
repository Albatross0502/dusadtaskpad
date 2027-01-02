/**
 * Pure, testable Google Sheets planning & validation helpers for Phase 6.
 * Option A schema (no plaintext passwords):
 *   Employee ID | Employee Name | Login ID | Password Status | Last Updated
 */

import {
  EMPLOYEE_REGISTER_HEADERS,
  buildEmployeeRegisterRow,
  type PasswordStatus,
} from '../firebase/authAccountsHelpers';

export interface EmployeeSyncSource {
  employeeCode: string;
  name: string;
  loginId: string;
  passwordStatus: PasswordStatus;
}

export interface SheetRowUpdate {
  /** 1-based spreadsheet row number (row 1 is header, data starts at row 2). */
  rowNumber: number;
  employeeId: string;
  values: [string, string, string, string, string];
}

export interface SheetSyncPlan {
  headerValid: boolean;
  headerError?: string;
  updates: SheetRowUpdate[];
  appends: Array<{ employeeId: string; values: [string, string, string, string, string] }>;
  duplicateIdsInSheet: string[];
  unchangedCount: number;
}

export function escapeSheetCell(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function toRegisterTuple(
  employee: EmployeeSyncSource,
  updatedAt: Date
): [string, string, string, string, string] {
  const row = buildEmployeeRegisterRow(employee, updatedAt);
  return [
    escapeSheetCell(row['Employee ID']),
    escapeSheetCell(row['Employee Name']),
    escapeSheetCell(row['Login ID']),
    escapeSheetCell(row['Password Status']),
    escapeSheetCell(row['Last Updated']),
  ];
}

export function validateRegisterHeaders(headerRow: string[] | undefined): {
  valid: boolean;
  error?: string;
} {
  if (!headerRow || headerRow.length === 0) {
    return { valid: false, error: 'Spreadsheet header row is empty.' };
  }
  for (let i = 0; i < EMPLOYEE_REGISTER_HEADERS.length; i += 1) {
    const expected = EMPLOYEE_REGISTER_HEADERS[i];
    const actual = (headerRow[i] ?? '').trim();
    if (actual !== expected) {
      return {
        valid: false,
        error: `Column ${String.fromCharCode(65 + i)} must be "${expected}" (found "${actual || 'blank'}").`,
      };
    }
  }
  return { valid: true };
}

/**
 * Matches employees strictly by permanent Employee ID (never by row position alone).
 * Updates existing rows in place, appends only genuinely new employees, and flags
 * duplicate Employee IDs already present in the sheet without deleting data.
 */
export function planEmployeeSheetSync(
  existingRows: string[][],
  employees: EmployeeSyncSource[],
  updatedAt: Date = new Date()
): SheetSyncPlan {
  if (existingRows.length > 0) {
    const headerCheck = validateRegisterHeaders(existingRows[0]);
    if (!headerCheck.valid) {
      return {
        headerValid: false,
        headerError: headerCheck.error,
        updates: [],
        appends: [],
        duplicateIdsInSheet: [],
        unchangedCount: 0,
      };
    }
  }

  const rowMap = new Map<string, { rowNumber: number; values: string[] }>();
  const duplicateSet = new Set<string>();

  for (let idx = 1; idx < existingRows.length; idx += 1) {
    const row = existingRows[idx] ?? [];
    const empId = String(row[0] ?? '').replace(/^'/, '').trim();
    if (!empId) continue;
    if (rowMap.has(empId)) {
      duplicateSet.add(empId);
      continue;
    }
    rowMap.set(empId, { rowNumber: idx + 1, values: row });
  }

  const updates: SheetRowUpdate[] = [];
  const appends: Array<{ employeeId: string; values: [string, string, string, string, string] }> = [];
  const seenIncoming = new Set<string>();
  let unchangedCount = 0;

  for (const emp of employees) {
    const empId = emp.employeeCode.trim();
    if (!empId || seenIncoming.has(empId)) continue;
    seenIncoming.add(empId);

    const tuple = toRegisterTuple(emp, updatedAt);
    const existing = rowMap.get(empId);
    if (!existing) {
      appends.push({ employeeId: empId, values: tuple });
      continue;
    }

    const coreSame =
      String(existing.values[1] ?? '').replace(/^'/, '') === tuple[1].replace(/^'/, '') &&
      String(existing.values[2] ?? '').replace(/^'/, '') === tuple[2].replace(/^'/, '') &&
      String(existing.values[3] ?? '').replace(/^'/, '') === tuple[3].replace(/^'/, '');

    if (coreSame) {
      unchangedCount += 1;
    } else {
      updates.push({
        rowNumber: existing.rowNumber,
        employeeId: empId,
        values: tuple,
      });
    }
  }

  return {
    headerValid: true,
    updates,
    appends,
    duplicateIdsInSheet: [...duplicateSet],
    unchangedCount,
  };
}

/** Capped exponential backoff for retryable Google Sheets API failures. */
export function computeRetryDelayMs(attempts: number): number {
  const safe = Math.max(1, Math.min(8, Math.floor(attempts)));
  return Math.min(60_000, 1_000 * 2 ** (safe - 1));
}
