/**
 * DUSAD TASKPAD — Phase 40 Google Sheets & Google Docs Pure Logic & Security Helpers
 *
 * Security & data-integrity guarantees:
 *  - Google Sheets is NEVER treated as the primary Firebase database.
 *  - Strict ID / A1-range / URL validation prevents path & query injection.
 *  - Optimistic concurrency conflict detection prevents silent overwrites.
 *  - Role, department, and protected-document rules enforced deterministically.
 */

import type { UserRole } from '../types/domain.ts';

export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
export const PDF_MIME = 'application/pdf';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type SheetsDocsFunctionKey =
  | 'viewSheets'
  | 'exportSheets'
  | 'editSheets'
  | 'createSheets'
  | 'viewDocs'
  | 'exportDocs'
  | 'editDocs'
  | 'createDocs';

export interface SheetsDocsPolicyConfig {
  enabled: boolean;
  allowedRoles: UserRole[];
  allowedDepartmentIds: string[];
  managerCanEdit: boolean;
  employeeCanEdit: boolean;
  allowFormulaEdits: boolean;
  protectedSpreadsheetIds: string[];
  protectedDocumentIds: string[];
}

export interface SheetsDocsCallerContext {
  role: UserRole;
  departmentId?: string;
}

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink: string | null;
  protected?: boolean;
}

export interface DocumentSummary {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink: string | null;
  protected?: boolean;
}

export function createDefaultSheetsDocsPolicy(): SheetsDocsPolicyConfig {
  return {
    enabled: false,
    allowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    allowedDepartmentIds: [],
    managerCanEdit: true,
    employeeCanEdit: false,
    allowFormulaEdits: true,
    protectedSpreadsheetIds: [],
    protectedDocumentIds: [],
  };
}

export function isValidGoogleResourceId(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{3,120}$/.test(String(raw ?? '').trim());
}

export function sanitizeWorkspaceTitle(raw: string, fallback = 'Untitled'): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t\u0000-\u001F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

/**
 * Validates safe A1 notation ranges such as:
 *   Sheet1!A1:F50, 'Q1 Report'!A1:D10, A1:C25, B2
 */
export function isValidA1Range(raw: string): boolean {
  const value = String(raw ?? '').trim();
  if (!value || value.length > 140) return false;
  return /^(?:'[^']{1,80}'!|[A-Za-z0-9_ ]{1,80}!)?\$?[A-Z]{1,3}\$?\d{1,7}(?::\$?[A-Z]{1,3}\$?\d{1,7})?$/.test(
    value
  );
}

export function escapeSheetTabName(tabName: string): string {
  const cleaned = String(tabName ?? 'Sheet1').replace(/'/g, "''").trim() || 'Sheet1';
  return /^[A-Za-z0-9_]+$/.test(cleaned) ? cleaned : `'${cleaned}'`;
}

export function sanitizeDocsWebUrl(raw: string | null | undefined): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'docs.google.com' || host === 'drive.google.com') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeCellWriteValue(raw: string, allowFormulas: boolean): string {
  const value = String(raw ?? '');
  if (!allowFormulas && /^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function hasConcurrentRevisionConflict(params: {
  expectedModifiedTime?: string | null;
  currentModifiedTime?: string | null;
}): boolean {
  const expected = String(params.expectedModifiedTime ?? '').trim();
  const current = String(params.currentModifiedTime ?? '').trim();
  if (!expected || !current) return false;
  return expected !== current;
}

export function canUseSheetsDocsFunction(
  policy: SheetsDocsPolicyConfig,
  fn: SheetsDocsFunctionKey,
  caller: SheetsDocsCallerContext
): boolean {
  if (caller.role === 'super_admin') return true;
  if (!policy.enabled) return false;
  if (!policy.allowedRoles.includes(caller.role)) return false;
  if (policy.allowedDepartmentIds.length > 0) {
    if (!caller.departmentId || !policy.allowedDepartmentIds.includes(caller.departmentId)) {
      return false;
    }
  }

  const isDirector = caller.role === 'director';
  const isManager = caller.role === 'department_manager' || caller.role === 'team_leader';

  switch (fn) {
    case 'viewSheets':
    case 'exportSheets':
    case 'viewDocs':
    case 'exportDocs':
      return true;
    case 'editSheets':
    case 'editDocs':
      if (isDirector) return true;
      if (isManager) return policy.managerCanEdit;
      return caller.role === 'employee' && policy.employeeCanEdit;
    case 'createSheets':
    case 'createDocs':
      return isDirector || (isManager && policy.managerCanEdit);
    default:
      return false;
  }
}

export function getEffectiveSheetsDocsPermissions(
  policy: SheetsDocsPolicyConfig,
  caller: SheetsDocsCallerContext
): Record<SheetsDocsFunctionKey, boolean> {
  const keys: SheetsDocsFunctionKey[] = [
    'viewSheets',
    'exportSheets',
    'editSheets',
    'createSheets',
    'viewDocs',
    'exportDocs',
    'editDocs',
    'createDocs',
  ];
  const out = {} as Record<SheetsDocsFunctionKey, boolean>;
  for (const key of keys) {
    out[key] = canUseSheetsDocsFunction(policy, key, caller);
  }
  return out;
}

export function classifySheetsDocsApiError(
  status: number,
  rawMessage?: string
): { code: string; message: string; retryable: boolean } {
  if (status === 401) {
    return {
      code: 'auth_expired',
      message: 'Google session expired. Super Admin must reconnect the central company account.',
      retryable: false,
    };
  }
  if (status === 403) {
    return {
      code: 'permission_denied',
      message: 'You do not have permission to access or modify this spreadsheet/document.',
      retryable: false,
    };
  }
  if (status === 404) {
    return {
      code: 'not_found',
      message: 'The requested spreadsheet or document was not found in Google Drive.',
      retryable: false,
    };
  }
  if (status === 409) {
    return {
      code: 'sync_conflict',
      message:
        rawMessage ||
        'This file was modified elsewhere since you opened it. Reload the latest version before saving.',
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      code: 'rate_limited',
      message: 'Google API rate limit reached. Please wait a moment and retry.',
      retryable: true,
    };
  }
  if (status === 503) {
    return {
      code: 'backend_credentials_missing',
      message:
        rawMessage ||
        'Google Sheets & Docs server credentials are not configured yet. Firebase remains your active TASKPAD database.',
      retryable: false,
    };
  }
  return {
    code: 'service_error',
    message: 'Google Sheets / Docs is temporarily unavailable. TASKPAD data remains safe in Firebase.',
    retryable: true,
  };
}

/**
 * Pure search, filter, and sort helper for spreadsheet preview tables.
 * Never mutates the original rows array.
 */
export function filterAndSortSheetRows(
  rows: readonly (readonly string[])[],
  opts: {
    query?: string;
    sortColIndex?: number | null;
    sortDir?: 'asc' | 'desc';
  }
): string[][] {
  const q = String(opts.query ?? '').trim().toLowerCase();
  let result = rows.map((row) => [...row]);

  if (q) {
    result = result.filter((row) => row.some((cell) => String(cell ?? '').toLowerCase().includes(q)));
  }

  if (typeof opts.sortColIndex === 'number' && opts.sortColIndex >= 0) {
    const col = opts.sortColIndex;
    const dir = opts.sortDir === 'desc' ? -1 : 1;
    result.sort((a, b) => {
      const av = String(a[col] ?? '');
      const bv = String(b[col] ?? '');
      const an = Number(av);
      const bn = Number(bv);
      if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
        return (an - bn) * dir;
      }
      return av.localeCompare(bv, undefined, { sensitivity: 'base' }) * dir;
    });
  }

  return result;
}

interface GoogleDocElement {
  paragraph?: {
    elements?: Array<{
      textRun?: { content?: string };
    }>;
  };
  endIndex?: number;
}

/**
 * Extracts plain text safely from a Google Docs API v1 body.content structure
 * (zero raw HTML rendering or injection risk).
 */
export function extractPlainTextFromGoogleDoc(doc: {
  body?: { content?: GoogleDocElement[] };
}): { text: string; endIndex: number } {
  const content = Array.isArray(doc?.body?.content) ? doc.body.content : [];
  let text = '';
  let maxEndIndex = 1;
  for (const el of content) {
    if (typeof el.endIndex === 'number' && el.endIndex > maxEndIndex) {
      maxEndIndex = el.endIndex;
    }
    const parts = el.paragraph?.elements ?? [];
    for (const part of parts) {
      if (typeof part.textRun?.content === 'string') {
        text += part.textRun.content;
      }
    }
  }
  return {
    text: text.replace(/\n$/, ''),
    endIndex: maxEndIndex,
  };
}

/**
 * Builds atomic Google Docs batchUpdate requests to replace document body text safely.
 */
export function buildDocReplaceRequests(params: {
  newText: string;
  currentEndIndex: number;
}): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];
  const safeEnd = Math.max(1, Math.floor(params.currentEndIndex));
  if (safeEnd > 2) {
    requests.push({
      deleteContentRange: {
        range: { startIndex: 1, endIndex: safeEnd - 1 },
      },
    });
  }
  if (params.newText.length > 0) {
    requests.push({
      insertText: {
        location: { index: 1 },
        text: params.newText,
      },
    });
  }
  return requests;
}
