/**
 * DUSAD TASKPAD — Phase 35 Centralized Google Integration Architecture
 *
 * Pure, framework-agnostic types, registry of all 12 planned Google services,
 * permission checks, idempotency helpers, exponential backoff, and secret
 * redaction shared across the Express backend, React frontend, and Node tests.
 *
 * Architecture guarantees:
 *  - One centrally managed company Google account (hardikgautam.2002@gmail.com).
 *  - Zero OAuth tokens, refresh tokens, client secrets, or private keys ever
 *    cross into frontend code, API responses, or browser storage.
 *  - Modular services: disconnecting or failing one service never affects
 *    Firebase data, employee login, or other Google services.
 *  - Honest availability notes: consumer @gmail.com accounts do NOT support
 *    Google Admin SDK or full enterprise Google Chat administration.
 */

import type { UserRole } from '../types/domain';

export const CENTRAL_COMPANY_GOOGLE_EMAIL = 'hardikgautam.2002@gmail.com';

export type GoogleServiceId =
  | 'gmail'
  | 'calendar'
  | 'drive'
  | 'sheets'
  | 'docs'
  | 'tasks'
  | 'forms'
  | 'meet'
  | 'chat'
  | 'contacts'
  | 'apps_script'
  | 'admin_sdk';

export type GoogleConnectionStatus =
  | 'disconnected'
  | 'connected'
  | 'expired'
  | 'error'
  | 'unavailable';

export type GoogleSyncJobStatus =
  | 'pending'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export interface GoogleServiceDefinition {
  id: GoogleServiceId;
  name: string;
  phase: string;
  category: 'communication' | 'files' | 'planning' | 'automation' | 'admin';
  requiredScopes: readonly string[];
  workspaceOnly: boolean;
  /** Default roles allowed to use authorized features once enabled by Super Admin. */
  defaultAllowedRoles: readonly UserRole[];
  availabilityNote: string;
  description: string;
}

export const GOOGLE_SERVICE_DEFINITIONS: readonly GoogleServiceDefinition[] = [
  {
    id: 'gmail',
    name: 'Gmail (Shared Company Mailbox)',
    phase: 'Phase 37',
    category: 'communication',
    requiredScopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
    ],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director'],
    availabilityNote:
      'Supports the single central company mailbox only — does not provide separate personal Gmail inboxes for individual employees.',
    description: 'Authorized shared company mailbox workflows inside TASKPAD.',
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    phase: 'Phase 38',
    category: 'planning',
    requiredScopes: ['https://www.googleapis.com/auth/calendar.events'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    availabilityNote: 'Available on both standard Gmail and Google Workspace (default timezone: Asia/Kolkata).',
    description: 'Company schedules, meetings, deadlines, and reminders.',
  },
  {
    id: 'drive',
    name: 'Google Drive',
    phase: 'Phase 39',
    category: 'files',
    requiredScopes: ['https://www.googleapis.com/auth/drive.file'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee', 'reviewer'],
    availabilityNote: 'Available on standard Gmail with least-privilege app-created file access (drive.file).',
    description: 'Centralized company document and task attachment storage.',
  },
  {
    id: 'sheets',
    name: 'Google Sheets',
    phase: 'Phase 40',
    category: 'files',
    requiredScopes: ['https://www.googleapis.com/auth/spreadsheets'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'reviewer'],
    availabilityNote: 'Available on standard Gmail; used strictly as a mirror/workspace, never as the primary Firebase database.',
    description: 'Authorized spreadsheets, employee register (Option A), and reporting mirrors.',
  },
  {
    id: 'docs',
    name: 'Google Docs',
    phase: 'Phase 40',
    category: 'files',
    requiredScopes: ['https://www.googleapis.com/auth/documents'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    availabilityNote: 'Available on standard Gmail for documents created or shared with the central account.',
    description: 'Company policy documents, SOPs, and collaborative notes.',
  },
  {
    id: 'tasks',
    name: 'Google Tasks',
    phase: 'Phase 41',
    category: 'planning',
    requiredScopes: ['https://www.googleapis.com/auth/tasks'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    availabilityNote: 'Optional companion list; never replaces official TASKPAD tasks or approvals.',
    description: 'Sync approved TASKPAD reminders into companion Google Tasks lists.',
  },
  {
    id: 'forms',
    name: 'Google Forms',
    phase: 'Phase 42',
    category: 'planning',
    requiredScopes: [
      'https://www.googleapis.com/auth/forms.body.readonly',
      'https://www.googleapis.com/auth/forms.responses.readonly',
    ],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager'],
    availabilityNote: 'Form viewing/responses depend on API access granted to forms owned by the central account.',
    description: 'Leave, complaint, feedback, and material request forms linked to Sheets/tasks.',
  },
  {
    id: 'meet',
    name: 'Google Meet',
    phase: 'Phase 43',
    category: 'communication',
    requiredScopes: ['https://www.googleapis.com/auth/calendar.events'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    availabilityNote: 'Meeting links can be created via Calendar; recording/transcription requires an eligible Workspace plan.',
    description: 'Scheduled meeting links connected to company Calendar and tasks.',
  },
  {
    id: 'chat',
    name: 'Google Chat',
    phase: 'Phase 44',
    category: 'communication',
    requiredScopes: ['https://www.googleapis.com/auth/chat.spaces.readonly'],
    workspaceOnly: true,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager'],
    availabilityNote: 'Requires Google Workspace organization & Chat API enablement; unavailable on ordinary consumer @gmail.com.',
    description: 'Authorized company Chat spaces and notifications.',
  },
  {
    id: 'contacts',
    name: 'Google Contacts',
    phase: 'Phase 44',
    category: 'communication',
    requiredScopes: ['https://www.googleapis.com/auth/contacts.readonly'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin', 'director', 'department_manager'],
    availabilityNote: 'Shows only contacts stored in the central company account, not employees’ personal contacts.',
    description: 'Authorized company vendor and directory contacts.',
  },
  {
    id: 'apps_script',
    name: 'Google Apps Script',
    phase: 'Phase 45',
    category: 'automation',
    requiredScopes: ['https://www.googleapis.com/auth/script.processes'],
    workspaceOnly: false,
    defaultAllowedRoles: ['super_admin'],
    availabilityNote: 'Strictly Super Admin-registered automations only; arbitrary user-submitted scripts are never executed.',
    description: 'Monitored execution and status tracking for approved automations.',
  },
  {
    id: 'admin_sdk',
    name: 'Google Admin SDK',
    phase: 'Phase 45',
    category: 'admin',
    requiredScopes: ['https://www.googleapis.com/auth/admin.directory.user.readonly'],
    workspaceOnly: true,
    defaultAllowedRoles: ['super_admin'],
    availabilityNote: 'Unavailable on consumer @gmail.com. Requires an eligible Google Workspace domain with administrator rights.',
    description: 'Optional Workspace organization directory connector (Super Admin only).',
  },
] as const;

export const GOOGLE_SERVICE_IDS: readonly GoogleServiceId[] = GOOGLE_SERVICE_DEFINITIONS.map(
  (s) => s.id
);

export function getGoogleServiceDefinition(serviceId: string): GoogleServiceDefinition | null {
  return GOOGLE_SERVICE_DEFINITIONS.find((s) => s.id === serviceId) ?? null;
}

export function isConsumerGmailAddress(email: string | null | undefined): boolean {
  const normalized = String(email ?? '').trim().toLowerCase();
  return normalized.endsWith('@gmail.com') || normalized.endsWith('@googlemail.com');
}

export function isAuthorizedCentralGoogleEmail(email: string | null | undefined): boolean {
  return String(email ?? '').trim().toLowerCase() === CENTRAL_COMPANY_GOOGLE_EMAIL;
}

export function isServiceAvailableForAccount(
  serviceId: GoogleServiceId,
  accountEmail: string | null | undefined
): { available: boolean; reason?: string } {
  const def = getGoogleServiceDefinition(serviceId);
  if (!def) {
    return { available: false, reason: 'Unknown Google integration service.' };
  }
  if (def.workspaceOnly && isConsumerGmailAddress(accountEmail)) {
    return {
      available: false,
      reason: `${def.name} requires an eligible Google Workspace organization domain and cannot run on a standard @gmail.com account.`,
    };
  }
  return { available: true };
}

export function canManageGoogleIntegrations(role: UserRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function canViewGoogleIntegrationCenter(role: UserRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'director';
}

export function canUseGoogleService(params: {
  role: UserRole;
  departmentId?: string;
  serviceEnabled: boolean;
  allowedRoles: readonly string[];
  allowedDepartmentIds?: readonly string[];
}): boolean {
  if (!params.serviceEnabled) return false;
  if (params.role === 'super_admin') return true;
  if (!params.allowedRoles.includes(params.role)) return false;
  if (params.allowedDepartmentIds && params.allowedDepartmentIds.length > 0) {
    if (!params.departmentId) return false;
    return params.allowedDepartmentIds.includes(params.departmentId);
  }
  return true;
}

/** Calculates safe exponential backoff delay (5s base, capped at 10 minutes). */
export function computeGoogleRetryBackoffMs(attemptNumber: number): number {
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attemptNumber)));
  return Math.min(10 * 60 * 1000, 5000 * 2 ** (safeAttempt - 1));
}

/** Builds a deterministic idempotency key so retries never duplicate Google records. */
export function buildGoogleIdempotencyKey(params: {
  serviceId: GoogleServiceId;
  operation: string;
  entityId: string;
}): string {
  const svc = params.serviceId.trim().toLowerCase();
  const op = params.operation.trim().toLowerCase().replace(/[^a-z0-9_:-]+/g, '_');
  const entity = params.entityId.trim().toUpperCase().replace(/[^A-Z0-9_:-]+/g, '_');
  return `${svc}:${op}:${entity}`;
}

/** Removes any sensitive credential/token keys from plain objects before logging or returning. */
const SENSITIVE_KEY_PATTERN = /(token|secret|password|private_?key|credential|authorization)/i;

export function redactSensitiveFields(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/ya29\.[A-Za-z0-9\-_]+/g, '[REDACTED_TOKEN]')
    .replace(/1\/\/[A-Za-z0-9\-_]+/g, '[REDACTED_REFRESH_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_KEY]');
}

export function stripSensitiveKeys<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    clean[k] = typeof v === 'string' ? redactSensitiveFields(v) : v;
  }
  return clean;
}
