/**
 * DUSAD TASKPAD — Pure Server-Side Google Drive & Storage Helpers
 *
 * Zero network or Express dependencies so every security, path-sanitization,
 * validation, and access-control rule is unit-testable via `node:test`.
 */

import type { UserRole } from '../types/domain.ts';

export const DRIVE_ROOT_FOLDER_NAME = 'DUSAD TASKPAD';
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const MAX_DRIVE_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB

export const ALLOWED_DRIVE_MIME_TYPES: readonly string[] = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  csv: 'text/csv',
  txt: 'text/plain',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
};

const DANGEROUS_EXTENSIONS = new Set([
  'html',
  'htm',
  'svg',
  'js',
  'mjs',
  'cjs',
  'ts',
  'exe',
  'bat',
  'cmd',
  'sh',
  'ps1',
  'msi',
  'php',
  'jar',
]);

export type StorageProviderMode = 'google_drive' | 'supabase' | 'local_preview';

export interface DriveEnvConfig {
  configured: boolean;
  rootFolderId: string;
  clientEmail: string;
  privateKey: string;
  missingKeys: string[];
}

/** Reads Google Drive service-account configuration from environment safely (never logs values). */
export function readDriveEnvConfig(
  env: Record<string, string | undefined> = process.env
): DriveEnvConfig {
  const rootFolderId = (env.GOOGLE_DRIVE_ROOT_FOLDER_ID ?? '').trim();
  const clientEmail = (env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL ?? '').trim();
  const rawKey = (env.GOOGLE_DRIVE_PRIVATE_KEY ?? '').trim();
  const privateKey = rawKey ? rawKey.replace(/\\n/g, '\n') : '';

  const missingKeys: string[] = [];
  if (!clientEmail) missingKeys.push('GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL');
  if (!privateKey) missingKeys.push('GOOGLE_DRIVE_PRIVATE_KEY');
  if (!rootFolderId) missingKeys.push('GOOGLE_DRIVE_ROOT_FOLDER_ID');

  return {
    configured: missingKeys.length === 0,
    rootFolderId,
    clientEmail,
    privateKey,
    missingKeys,
  };
}

/** Determines the active file-storage provider honestly based on server config. */
export function computeActiveStorageProvider(params: {
  driveConfigured: boolean;
  supabaseConfigured: boolean;
}): StorageProviderMode {
  if (params.driveConfigured && params.supabaseConfigured) {
    return 'google_drive';
  }
  if (params.supabaseConfigured) {
    return 'supabase';
  }
  return 'local_preview';
}

/** Sanitizes a single Google Drive folder name segment (e.g., Department or Task ID). */
export function sanitizeDriveFolderSegment(raw: string, fallback = 'General'): string {
  const cleaned = String(raw ?? '')
    .replace(/[/\\:*?"<>|\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 80);
}

/** Escapes backslashes and single quotes for Google Drive v3 search query literals. */
export function escapeDriveQueryLiteral(raw: string): string {
  return String(raw ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/** Builds the sanitized Drive folder hierarchy: `[Department, Task ID]` under root folder. */
export function buildDriveFolderSegments(departmentName: string, taskId: string): [string, string] {
  return [
    sanitizeDriveFolderSegment(departmentName, 'Unassigned'),
    sanitizeDriveFolderSegment(taskId, 'TASK'),
  ];
}

/** Builds a human-readable folder path label stored in Supabase metadata. */
export function buildDriveFolderPathLabel(departmentName: string, taskId: string): string {
  const [dept, task] = buildDriveFolderSegments(departmentName, taskId);
  return `${DRIVE_ROOT_FOLDER_NAME}/${dept}/${task}`;
}

/** Sanitizes an uploaded filename and prevents path traversal. */
export function sanitizeDriveFilename(filename: string): string {
  const base = String(filename ?? '').split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  if (!cleaned) return 'attachment';
  return cleaned.slice(0, 120);
}

/** Builds the stored Drive object filename: `<attachmentId>-<sanitizedFilename>`. */
export function buildDriveObjectName(attachmentId: string, filename: string): string {
  const safeId = String(attachmentId ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'ATT';
  return `${safeId}-${sanitizeDriveFilename(filename)}`;
}

/** Validates a safe `Content-Disposition` header value (prevents CRLF/quote injection). */
export function getDriveContentDisposition(fileName: string, asDownload: boolean): string {
  const safeName = sanitizeDriveFilename(fileName).replace(/"/g, '_');
  const mode = asDownload ? 'attachment' : 'inline';
  return `${mode}; filename="${safeName}"`;
}

const SAFE_INLINE_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

/**
 * Computes safe response headers for proxied file downloads so legacy or
 * unexpected MIME types (such as HTML/SVG) can never render inline on our origin.
 */
export function resolveSafeDownloadHeaders(
  rawMimeType: string | null | undefined,
  fileName: string,
  requestedDownload: boolean
): { contentType: string; contentDisposition: string } {
  const normalized = String(rawMimeType ?? '').trim().toLowerCase().split(';')[0] ?? '';
  const isAllowed = ALLOWED_DRIVE_MIME_TYPES.includes(normalized);
  const canInline = !requestedDownload && SAFE_INLINE_MIME_TYPES.has(normalized);
  return {
    contentType: isAllowed ? normalized : 'application/octet-stream',
    contentDisposition: getDriveContentDisposition(fileName, !canInline),
  };
}

export interface DriveUploadValidationResult {
  valid: boolean;
  mimeType: string;
  sanitizedFileName: string;
  error?: string;
}

/** Strict server-side upload validator matching Supabase `task-attachments` constraints. */
export function validateDriveUploadMetadata(params: {
  taskId: string;
  fileName: string;
  sizeBytes: number;
  mimeType?: string;
}): DriveUploadValidationResult {
  const safeTaskId = String(params.taskId ?? '').trim();
  const sanitizedFileName = sanitizeDriveFilename(params.fileName);
  const rawMime = String(params.mimeType ?? '').trim().toLowerCase();
  const ext = sanitizedFileName.includes('.')
    ? sanitizedFileName.split('.').pop()?.toLowerCase() ?? ''
    : '';

  if (!safeTaskId || !/^[A-Za-z0-9_-]{1,64}$/.test(safeTaskId)) {
    return {
      valid: false,
      mimeType: rawMime || 'application/octet-stream',
      sanitizedFileName,
      error: 'A valid Task ID is required for file uploads.',
    };
  }

  if (ext && DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      mimeType: rawMime || 'application/octet-stream',
      sanitizedFileName,
      error:
        'Executable, HTML, SVG, and script files are blocked for security. Allowed: PDF, PNG, JPG, WebP, CSV, TXT, Excel, and Word.',
    };
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      valid: false,
      mimeType: rawMime || 'application/octet-stream',
      sanitizedFileName,
      error: 'Uploaded file is empty.',
    };
  }

  if (params.sizeBytes > MAX_DRIVE_UPLOAD_BYTES) {
    return {
      valid: false,
      mimeType: rawMime || 'application/octet-stream',
      sanitizedFileName,
      error: 'File exceeds the 25 MB upload limit.',
    };
  }

  let resolvedMime = rawMime;
  if (!ALLOWED_DRIVE_MIME_TYPES.includes(resolvedMime)) {
    resolvedMime = ext && EXT_TO_MIME[ext] ? EXT_TO_MIME[ext] : '';
  }
  if (!resolvedMime || !ALLOWED_DRIVE_MIME_TYPES.includes(resolvedMime)) {
    return {
      valid: false,
      mimeType: rawMime || 'application/octet-stream',
      sanitizedFileName,
      error:
        'Unsupported file type. Allowed: PNG, JPG, WebP, PDF, CSV, TXT, Excel (.xls/.xlsx), and Word (.doc/.docx).',
    };
  }

  return {
    valid: true,
    mimeType: resolvedMime,
    sanitizedFileName,
  };
}

/**
 * Server-side mirror of `private.can_access_task` RLS rules so Express routes
 * enforce identical least-privilege task attachment access.
 */
export function canActorAccessTaskRecord(params: {
  role: UserRole;
  employeeId: string;
  departmentId: string;
  task: {
    creatorId: string;
    assigneeId: string;
    reviewerId?: string | null;
    departmentId: string;
    additionalAssigneeIds?: readonly string[];
  };
}): boolean {
  if (params.role === 'director' || params.role === 'super_admin') {
    return true;
  }
  const { task, employeeId } = params;
  if (
    task.creatorId === employeeId ||
    task.assigneeId === employeeId ||
    (task.reviewerId && task.reviewerId === employeeId)
  ) {
    return true;
  }
  if (Array.isArray(task.additionalAssigneeIds) && task.additionalAssigneeIds.includes(employeeId)) {
    return true;
  }
  if (
    (params.role === 'department_manager' ||
      params.role === 'team_leader' ||
      params.role === 'reviewer') &&
    task.departmentId === params.departmentId
  ) {
    return true;
  }
  return false;
}
