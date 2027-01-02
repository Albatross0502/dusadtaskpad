/**
 * Pure, testable helpers for Phase 7 Google Drive integration.
 * Enforces:
 * - 25 MiB max file size
 * - Strict MIME / extension allowlist with hard block on executables & active scripts
 * - Safe folder path sanitization: DUSAD TASKPAD / <Department> / <Task ID>
 * - Drive query literal escaping (prevents query injection)
 * - Soft-delete audit metadata (never permanently deletes user files)
 */

export const MAX_DRIVE_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB
export const DRIVE_ROOT_FOLDER_NAME = 'DUSAD TASKPAD';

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

export const ALLOWED_DRIVE_EXTENSIONS: readonly string[] = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'csv',
  'txt',
  'xlsx',
  'xls',
  'docx',
  'doc',
];

export const BLOCKED_DRIVE_EXTENSIONS: readonly string[] = [
  'exe',
  'msi',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'vbs',
  'js',
  'mjs',
  'cjs',
  'ts',
  'html',
  'htm',
  'svg',
  'php',
  'py',
  'rb',
  'jar',
  'apk',
  'dll',
  'scr',
  'com',
];

const EXTENSION_MIME_MAP: Record<string, string> = {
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

export interface DriveFileValidationResult {
  valid: boolean;
  resolvedMimeType: string;
  sanitizedFileName: string;
  error?: string;
}

export function getFileExtension(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).trim().toLowerCase();
}

export function sanitizeDriveSegment(raw: string, fallback = 'General'): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function sanitizeDriveFilename(raw: string): string {
  const base = String(raw ?? '').split(/[/\\]/).pop() ?? 'attachment';
  const cleaned = base
    .replace(/[\r\n\t:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'attachment';
}

export function buildTaskDriveFolderSegments(
  departmentName: string,
  taskId: string
): [string, string, string] {
  return [
    DRIVE_ROOT_FOLDER_NAME,
    sanitizeDriveSegment(departmentName, 'General'),
    sanitizeDriveSegment(taskId, 'Unassigned-Task'),
  ];
}

export function formatDriveFolderPath(departmentName: string, taskId: string): string {
  return buildTaskDriveFolderSegments(departmentName, taskId).join('/');
}

/** Escapes backslashes and single quotes for Google Drive v3 `q` filter strings. */
export function escapeDriveQueryLiteral(value: string): string {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function validateDriveUploadFile(file: {
  name: string;
  size: number;
  type?: string;
}): DriveFileValidationResult {
  const sanitizedFileName = sanitizeDriveFilename(file.name);
  const ext = getFileExtension(sanitizedFileName);

  if (!file.name.trim()) {
    return { valid: false, resolvedMimeType: '', sanitizedFileName, error: 'File name is missing.' };
  }
  if (file.size <= 0) {
    return { valid: false, resolvedMimeType: '', sanitizedFileName, error: 'Empty files cannot be uploaded.' };
  }
  if (file.size > MAX_DRIVE_UPLOAD_BYTES) {
    return {
      valid: false,
      resolvedMimeType: '',
      sanitizedFileName,
      error: 'File exceeds the 25 MiB upload limit. Please compress or split it first.',
    };
  }
  if (ext && (BLOCKED_DRIVE_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      valid: false,
      resolvedMimeType: '',
      sanitizedFileName,
      error: `".${ext}" files are blocked for security. Upload PDF, images, CSV, TXT, Word, or Excel files.`,
    };
  }

  const rawMime = (file.type ?? '').trim().toLowerCase();
  const mappedMime = ext ? EXTENSION_MIME_MAP[ext] ?? '' : '';
  const resolvedMimeType =
    rawMime && (ALLOWED_DRIVE_MIME_TYPES as readonly string[]).includes(rawMime)
      ? rawMime
      : mappedMime;

  if (!resolvedMimeType || (ext && !(ALLOWED_DRIVE_EXTENSIONS as readonly string[]).includes(ext))) {
    return {
      valid: false,
      resolvedMimeType: '',
      sanitizedFileName,
      error: 'Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, CSV, TXT, XLS, XLSX, DOC, DOCX.',
    };
  }

  return {
    valid: true,
    resolvedMimeType,
    sanitizedFileName,
  };
}

export function buildAttachmentSoftDeleteNote(
  fileName: string,
  actorName: string,
  timestamp: string
): string {
  return `Moved "${sanitizeDriveFilename(fileName)}" to Trash by ${actorName || 'Admin'} at ${timestamp}. Original file remains recoverable from Google Drive Trash.`;
}
