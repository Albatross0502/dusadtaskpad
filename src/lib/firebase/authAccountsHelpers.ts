/**
 * Pure, testable helpers for Phase 5 Firebase Authentication & Employee Accounts.
 * Option A approved by owner: NO plaintext passwords stored anywhere.
 * Google Sheet register tracks only: Employee ID, Employee Name, Login ID,
 * Password Status, and Last Updated (Asia/Kolkata).
 */

import {
  FIELD_LIMITS,
  FIRESTORE_LOGIN_ID_PATTERN,
  USER_ROLES,
  isValidFirestoreId,
} from './validation';

export const AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS = [
  'hardikgautam.2002@gmail.com',
] as const;

export type PasswordStatus = 'temporary' | 'changed_by_employee' | 'reset_pending';

export const PASSWORD_STATUS_LABELS: Record<PasswordStatus, string> = {
  temporary: 'Temporary',
  changed_by_employee: 'Changed by Employee',
  reset_pending: 'Reset Pending',
};

export const EMPLOYEE_REGISTER_HEADERS = [
  'Employee ID',
  'Employee Name',
  'Login ID',
  'Password Status',
  'Last Updated',
] as const;

export interface EmployeeAccountInput {
  id: string;
  employeeCode: string;
  loginId: string;
  name: string;
  departmentId: string;
  subDepartment?: string;
  designation?: string;
  role: string;
  email?: string;
  phone?: string;
  managerId?: string;
  teamLeaderId?: string;
}

export interface ExistingAccountRef {
  id: string;
  employeeCode: string;
  loginId: string;
}

export function isAuthorizedBootstrapAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export function normalizeFirebaseLoginId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function formatAsiaKolkataTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')} IST`;
}

/**
 * Generates a strong 12-character temporary password using Web Crypto randomness.
 * Shown once on screen to the Admin — NEVER persisted to Firestore, Sheets, or logs.
 */
export function generateTemporaryPassword(length = 12): string {
  const safeLen = Math.max(10, Math.min(24, Math.floor(length)));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*';
  const all = upper + lower + digits + symbols;

  const bytes = new Uint8Array(safeLen);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator unavailable in this environment.');
  }

  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < safeLen; i += 1) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle using remaining entropy bytes
  const shuffleBytes = new Uint8Array(chars.length);
  globalThis.crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function validateEmployeeAccountInput(
  input: EmployeeAccountInput,
  existing: ExistingAccountRef[] = []
): { valid: boolean; normalizedLoginId: string; errors: string[] } {
  const errors: string[] = [];
  const normalizedLoginId = normalizeFirebaseLoginId(input.loginId);

  if (!isValidFirestoreId(input.id)) {
    errors.push('Employee ID must be 1-128 characters using letters, numbers, underscores, or hyphens.');
  }
  if (!input.employeeCode.trim() || input.employeeCode.trim().length > FIELD_LIMITS.employeeCode) {
    errors.push(`Employee Code is required (max ${FIELD_LIMITS.employeeCode} characters).`);
  }
  if (
    normalizedLoginId.length < 3 ||
    normalizedLoginId.length > FIELD_LIMITS.loginId ||
    !FIRESTORE_LOGIN_ID_PATTERN.test(normalizedLoginId)
  ) {
    errors.push(`Login ID must be 3-${FIELD_LIMITS.loginId} characters (A-Z, 0-9, underscore, hyphen).`);
  }
  if (!input.name.trim() || input.name.trim().length > FIELD_LIMITS.employeeName) {
    errors.push(`Employee Name is required (max ${FIELD_LIMITS.employeeName} characters).`);
  }
  if (!isValidFirestoreId(input.departmentId)) {
    errors.push('A valid Department ID is required.');
  }
  if (!(USER_ROLES as readonly string[]).includes(input.role)) {
    errors.push('Select one of the 6 approved company roles.');
  }
  if (input.email && input.email.length > FIELD_LIMITS.email) {
    errors.push(`Email cannot exceed ${FIELD_LIMITS.email} characters.`);
  }
  if (input.phone && input.phone.length > FIELD_LIMITS.phone) {
    errors.push(`Phone cannot exceed ${FIELD_LIMITS.phone} characters.`);
  }

  for (const row of existing) {
    if (row.id === input.id) {
      errors.push(`Duplicate Employee ID "${input.id}" already exists.`);
    }
    if (normalizeFirebaseLoginId(row.loginId) === normalizedLoginId) {
      errors.push(`Duplicate Login ID "${normalizedLoginId}" is already assigned.`);
    }
    if (row.employeeCode.trim().toLowerCase() === input.employeeCode.trim().toLowerCase()) {
      errors.push(`Duplicate Employee Code "${input.employeeCode.trim()}" already exists.`);
    }
  }

  return { valid: errors.length === 0, normalizedLoginId, errors };
}

export interface OptionAEmployeeRegisterRow {
  'Employee ID': string;
  'Employee Name': string;
  'Login ID': string;
  'Password Status': string;
  'Last Updated': string;
}

/**
 * Builds the approved Option A Google Sheet row.
 * NEVER includes any password column or plaintext credential.
 */
export function buildEmployeeRegisterRow(
  employee: {
    employeeCode: string;
    name: string;
    loginId: string;
    passwordStatus: PasswordStatus;
  },
  updatedAt: Date = new Date()
): OptionAEmployeeRegisterRow {
  return {
    'Employee ID': employee.employeeCode.trim(),
    'Employee Name': employee.name.trim(),
    'Login ID': normalizeFirebaseLoginId(employee.loginId),
    'Password Status': PASSWORD_STATUS_LABELS[employee.passwordStatus],
    'Last Updated': formatAsiaKolkataTimestamp(updatedAt),
  };
}
