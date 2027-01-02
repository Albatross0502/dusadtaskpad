/**
 * Phase 8 — Controlled Two-Way Synchronisation & Deletion Rules Engine.
 *
 * Security & Integrity Invariants:
 * 1. Website -> Sheets uses idempotent event keys (zero duplicate writes on retry).
 * 2. Option A strictly enforced: ZERO plaintext passwords ever enter queue payloads.
 * 3. Sheets -> Website NEVER mutates critical fields automatically:
 *    - Only explicitly allowed field (`Employee Name`) can be proposed for import.
 *    - NEVER changes role, permissions, department, active status, loginId, or Super Admin access.
 *    - Rejects unknown/invalid Employee IDs.
 *    - Requires explicit Admin preview + approval before applying any change.
 * 4. Deletion Rules:
 *    - Deleting a Google Sheet row NEVER deletes a database account.
 *    - Deleting a Google Sheet column NEVER deletes Firestore fields.
 *    - Deleting the Google Sheet NEVER deletes Firestore records.
 *    - Website deletion uses soft-archival & restoration only.
 */

import {
  formatAsiaKolkataTimestamp,
  type PasswordStatus,
} from '../firebase/authAccountsHelpers';
import { computeRetryDelayMs, validateRegisterHeaders } from './sheetsHelpers';

export const SYNC_QUEUE_STORAGE_KEY = 'dusad_taskpad_sync_queue_v1';
export const MAX_SYNC_ATTEMPTS = 5;

export type SyncEventType =
  | 'employee_created'
  | 'employee_updated'
  | 'password_status_updated'
  | 'employee_archived'
  | 'employee_restored'
  | 'task_report_updated';

export type SyncQueueStatus = 'pending' | 'processing' | 'synced' | 'failed' | 'skipped';

export interface SyncQueueItem {
  id: string;
  idempotencyKey: string;
  eventType: SyncEventType;
  entityId: string;
  entityLabel: string;
  /** Option A summary metadata — NEVER contains passwords or tokens. */
  passwordStatus?: PasswordStatus;
  createdAtIst: string;
  updatedAtIst: string;
  status: SyncQueueStatus;
  attempts: number;
  maxAttempts: number;
  nextRetryAtMs?: number;
  lastError?: string;
}

export const DELETION_POLICY_RULES = [
  {
    id: 'sheet-row-delete',
    title: 'Deleting a Google Sheet row',
    rule: 'Never deletes the employee account or task history in the database. Flagged as a discrepancy for Admin review.',
  },
  {
    id: 'sheet-col-delete',
    title: 'Deleting a Google Sheet column',
    rule: 'Never deletes Firestore fields. Import is blocked until all 5 approved Option A columns are restored.',
  },
  {
    id: 'sheet-file-delete',
    title: 'Deleting the entire spreadsheet',
    rule: 'Never deletes Firestore records. Admin can link or create a fresh mirror register anytime.',
  },
  {
    id: 'website-archive',
    title: 'Archiving an employee on the website',
    rule: 'Soft-delete only — preserves tasks, approvals, and audit logs. Supports full restoration.',
  },
] as const;

export const ALLOWED_IMPORT_FIELDS = ['Employee Name'] as const;
export const BLOCKED_IMPORT_FIELDS = [
  'Role',
  'Super Admin / Director access',
  'Permissions',
  'Department',
  'Account Status (active/archived)',
  'Login ID',
  'Password / credentials',
] as const;

export interface DatabaseEmployeeRef {
  id: string;
  employeeCode: string;
  name: string;
  loginId: string;
  role: string;
  active: boolean;
}

export interface SheetImportProposedChange {
  rowNumber: number;
  employeeId: string;
  databaseEmployeeRecordId: string;
  field: 'Employee Name';
  currentValue: string;
  proposedValue: string;
}

export interface SheetImportRejectedRow {
  rowNumber: number;
  employeeId: string;
  reason: string;
}

export interface SheetMissingEmployeeWarning {
  employeeId: string;
  name: string;
  willDeleteFromDatabase: false;
  note: string;
}

export interface SheetsToWebsiteImportPlan {
  headerValid: boolean;
  headerError?: string;
  blockedExtraColumns: string[];
  proposedChanges: SheetImportProposedChange[];
  rejectedRows: SheetImportRejectedRow[];
  duplicateIdsInSheet: string[];
  missingFromSheet: SheetMissingEmployeeWarning[];
  unchangedCount: number;
}

export function buildIdempotencyKey(
  eventType: SyncEventType,
  entityId: string,
  versionStamp: string
): string {
  const cleanType = eventType.trim();
  const cleanEntity = entityId.trim().toUpperCase();
  const cleanStamp = versionStamp.trim();
  return `${cleanType}:${cleanEntity}:${cleanStamp}`;
}

export function enqueueSyncEvent(
  queue: SyncQueueItem[],
  input: {
    eventType: SyncEventType;
    entityId: string;
    entityLabel: string;
    passwordStatus?: PasswordStatus;
    versionStamp?: string;
    now?: Date;
  }
): { queue: SyncQueueItem[]; deduplicated: boolean; item: SyncQueueItem } {
  const now = input.now ?? new Date();
  const stamp = input.versionStamp ?? formatAsiaKolkataTimestamp(now).slice(0, 16);
  const key = buildIdempotencyKey(input.eventType, input.entityId, stamp);
  const existing = queue.find((item) => item.idempotencyKey === key);
  if (existing) {
    return { queue, deduplicated: true, item: existing };
  }
  const nowIst = formatAsiaKolkataTimestamp(now);
  const item: SyncQueueItem = {
    id: `sync-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey: key,
    eventType: input.eventType,
    entityId: input.entityId.trim(),
    entityLabel: input.entityLabel.trim() || input.entityId.trim(),
    ...(input.passwordStatus ? { passwordStatus: input.passwordStatus } : {}),
    createdAtIst: nowIst,
    updatedAtIst: nowIst,
    status: 'pending',
    attempts: 0,
    maxAttempts: MAX_SYNC_ATTEMPTS,
  };
  return {
    queue: [item, ...queue].slice(0, 200),
    deduplicated: false,
    item,
  };
}

export function markSyncItemFailed(
  queue: SyncQueueItem[],
  itemId: string,
  errorMessage: string,
  now: Date = new Date()
): SyncQueueItem[] {
  const nowIst = formatAsiaKolkataTimestamp(now);
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    const attempts = item.attempts + 1;
    const delayMs = computeRetryDelayMs(attempts);
    return {
      ...item,
      attempts,
      status: 'failed',
      lastError: errorMessage.trim() || 'Sync request failed.',
      nextRetryAtMs: now.getTime() + delayMs,
      updatedAtIst: nowIst,
    };
  });
}

export function markSyncItemSynced(
  queue: SyncQueueItem[],
  itemId: string,
  now: Date = new Date()
): SyncQueueItem[] {
  const nowIst = formatAsiaKolkataTimestamp(now);
  return queue.map((item) =>
    item.id === itemId
      ? {
          ...item,
          status: 'synced',
          lastError: undefined,
          nextRetryAtMs: undefined,
          updatedAtIst: nowIst,
        }
      : item
  );
}

export function resetFailedItemForRetry(
  queue: SyncQueueItem[],
  itemId: string,
  now: Date = new Date()
): SyncQueueItem[] {
  const nowIst = formatAsiaKolkataTimestamp(now);
  return queue.map((item) =>
    item.id === itemId && item.status === 'failed'
      ? {
          ...item,
          status: 'pending',
          nextRetryAtMs: undefined,
          updatedAtIst: nowIst,
        }
      : item
  );
}

export function clearSyncedQueueItems(queue: SyncQueueItem[]): SyncQueueItem[] {
  return queue.filter((item) => item.status !== 'synced');
}

export function summarizeSyncQueue(queue: SyncQueueItem[]) {
  let pending = 0;
  let failed = 0;
  let synced = 0;
  let processing = 0;
  for (const item of queue) {
    if (item.status === 'pending') pending += 1;
    else if (item.status === 'failed') failed += 1;
    else if (item.status === 'synced') synced += 1;
    else if (item.status === 'processing') processing += 1;
  }
  return { total: queue.length, pending, processing, failed, synced };
}

/**
 * Parses pasted TSV (Google Sheets copy/paste) or CSV text into row arrays.
 * Supports quoted values containing commas.
 */
export function parseDelimitedSheetText(raw: string): string[][] {
  const lines = String(raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  return lines.map((line) => {
    if (delimiter === '\t') {
      return line.split('\t').map((cell) => cell.trim());
    }
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

/**
 * Plans a safe, preview-first Sheets -> Website import.
 * Strictly blocks unauthorized columns, unknown IDs, and automatic deletions.
 */
export function planSheetsToWebsiteImport(
  sheetRows: string[][],
  employees: DatabaseEmployeeRef[]
): SheetsToWebsiteImportPlan {
  if (sheetRows.length === 0) {
    return {
      headerValid: false,
      headerError: 'Paste or load at least the header row and employee rows.',
      blockedExtraColumns: [],
      proposedChanges: [],
      rejectedRows: [],
      duplicateIdsInSheet: [],
      missingFromSheet: [],
      unchangedCount: 0,
    };
  }

  const headerRow = sheetRows[0] ?? [];
  const headerCheck = validateRegisterHeaders(headerRow);
  const blockedExtraColumns = headerRow
    .slice(5)
    .map((h) => h.trim())
    .filter(Boolean);

  if (!headerCheck.valid) {
    return {
      headerValid: false,
      headerError:
        headerCheck.error ??
        'Spreadsheet columns must exactly match the 5 approved Option A columns.',
      blockedExtraColumns,
      proposedChanges: [],
      rejectedRows: [],
      duplicateIdsInSheet: [],
      missingFromSheet: [],
      unchangedCount: 0,
    };
  }

  const empByCode = new Map<string, DatabaseEmployeeRef>();
  for (const emp of employees) {
    const code = (emp.employeeCode || emp.id).trim().toUpperCase();
    empByCode.set(code, emp);
  }

  const seenCodes = new Set<string>();
  const duplicateIdsInSheet = new Set<string>();
  const proposedChanges: SheetImportProposedChange[] = [];
  const rejectedRows: SheetImportRejectedRow[] = [];
  let unchangedCount = 0;

  for (let i = 1; i < sheetRows.length; i += 1) {
    const row = sheetRows[i] ?? [];
    const rowNumber = i + 1;
    const rawId = String(row[0] ?? '').replace(/^'/, '').trim();
    const rawName = String(row[1] ?? '').replace(/^'/, '').trim();
    const normalizedId = rawId.toUpperCase();

    if (!rawId) {
      rejectedRows.push({
        rowNumber,
        employeeId: '(blank)',
        reason: 'Missing Employee ID — skipped.',
      });
      continue;
    }

    if (seenCodes.has(normalizedId)) {
      duplicateIdsInSheet.add(rawId);
      rejectedRows.push({
        rowNumber,
        employeeId: rawId,
        reason: 'Duplicate Employee ID in sheet — skipped without deleting.',
      });
      continue;
    }
    seenCodes.add(normalizedId);

    const matched = empByCode.get(normalizedId);
    if (!matched) {
      rejectedRows.push({
        rowNumber,
        employeeId: rawId,
        reason: 'Unknown Employee ID — spreadsheet edits cannot create new accounts.',
      });
      continue;
    }

    if (!rawName || rawName.length > 120) {
      rejectedRows.push({
        rowNumber,
        employeeId: rawId,
        reason: 'Employee Name is blank or exceeds 120 characters.',
      });
      continue;
    }

    if (rawName === matched.name.trim()) {
      unchangedCount += 1;
      continue;
    }

    proposedChanges.push({
      rowNumber,
      employeeId: matched.employeeCode || matched.id,
      databaseEmployeeRecordId: matched.id,
      field: 'Employee Name',
      currentValue: matched.name,
      proposedValue: rawName,
    });
  }

  const missingFromSheet: SheetMissingEmployeeWarning[] = [];
  for (const emp of employees) {
    const code = (emp.employeeCode || emp.id).trim().toUpperCase();
    if (!seenCodes.has(code)) {
      missingFromSheet.push({
        employeeId: emp.employeeCode || emp.id,
        name: emp.name,
        willDeleteFromDatabase: false,
        note: 'Missing from sheet — preserved in database (deletion rule enforced).',
      });
    }
  }

  return {
    headerValid: true,
    blockedExtraColumns,
    proposedChanges,
    rejectedRows,
    duplicateIdsInSheet: [...duplicateIdsInSheet],
    missingFromSheet,
    unchangedCount,
  };
}

export function loadSyncQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SyncQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(queue: SyncQueueItem[]): void {
  try {
    localStorage.setItem(SYNC_QUEUE_STORAGE_KEY, JSON.stringify(queue.slice(0, 200)));
  } catch {
    // ignore quota errors
  }
}
