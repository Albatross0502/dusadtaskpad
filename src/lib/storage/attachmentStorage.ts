/**
 * DUSAD TASKPAD — Attachment Storage Helper (Google Drive & Local Browser)
 *
 * Supports local browser storage (LocalStorage <= 350 KB, IndexedDB <= 5 MB,
 * metadata fallback) and Google Drive metadata/file references directly.
 */

import type { TaskAttachmentRecord } from '../../types/domain';
import { MAX_INDEXEDDB_ATTACHMENT_BYTES, getFileBlob, saveFileBlob } from '../../utils/fileStore';
import { MAX_INLINE_ATTACHMENT_BYTES, formatFileSize } from '../../utils/taskWorkspace';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MiB

export interface StorageStatusResponse {
  ok: boolean;
  driveConfigured: boolean;
  rootFolderConfigured: boolean;
  activeProvider: 'google_drive' | 'local_preview';
  missingDriveConfig: string[];
  maxFileSizeBytes: number;
  folderPattern: string;
}

export interface DriveHealthResponse {
  ok: boolean;
  reachable?: boolean;
  rootFolderName?: string;
  message?: string;
}

/** Fetches live storage provider status from the server (never exposes secrets). */
export async function fetchStorageStatus(): Promise<StorageStatusResponse> {
  const fallback: StorageStatusResponse = {
    ok: false,
    driveConfigured: false,
    rootFolderConfigured: false,
    activeProvider: 'local_preview',
    missingDriveConfig: [
      'GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL',
      'GOOGLE_DRIVE_PRIVATE_KEY',
      'GOOGLE_DRIVE_ROOT_FOLDER_ID',
    ],
    maxFileSizeBytes: MAX_ATTACHMENT_BYTES,
    folderPattern: 'DUSAD TASKPAD/<Department>/<Task ID>',
  };

  try {
    const res = await fetch('/api/storage/status', { method: 'GET', cache: 'no-store' });
    if (!res.ok) return fallback;
    const data = (await res.json()) as Partial<StorageStatusResponse>;
    return {
      ok: Boolean(data.ok),
      driveConfigured: Boolean(data.driveConfigured),
      rootFolderConfigured: Boolean(data.rootFolderConfigured),
      activeProvider: data.activeProvider === 'google_drive' ? 'google_drive' : 'local_preview',
      missingDriveConfig: Array.isArray(data.missingDriveConfig) ? data.missingDriveConfig : [],
      maxFileSizeBytes:
        typeof data.maxFileSizeBytes === 'number' ? data.maxFileSizeBytes : MAX_ATTACHMENT_BYTES,
      folderPattern:
        typeof data.folderPattern === 'string'
          ? data.folderPattern
          : 'DUSAD TASKPAD/<Department>/<Task ID>',
    };
  } catch {
    return fallback;
  }
}

/** Checks Google Drive connectivity when configured on the server. */
export async function checkDriveConnectionHealth(): Promise<DriveHealthResponse> {
  try {
    const res = await fetch('/api/storage/drive/health', { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, message: 'Google Drive storage proxy is not configured on this server.' };
    }
    const data = (await res.json().catch(() => ({}))) as DriveHealthResponse;
    return {
      ok: Boolean(data.ok),
      reachable: data.reachable,
      rootFolderName: data.rootFolderName,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Unable to reach storage health endpoint.' };
  }
}

/** Fetches a Google Drive attachment through the server proxy as a Blob URL. */
export async function fetchDriveFileObjectUrl(
  driveFileId: string
): Promise<{ url?: string; error?: string }> {
  try {
    const res = await fetch(`/api/storage/drive/files/${encodeURIComponent(driveFileId)}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      return { error: errBody.message ?? 'Could not load file from Google Drive.' };
    }
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob) };
  } catch {
    return { error: 'Unable to reach Google Drive file proxy.' };
  }
}

export const ALLOWED_ATTACHMENT_MIME_TYPES: readonly string[] = [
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

const EXTENSION_TO_MIME: Record<string, string> = {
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

export const ATTACHMENT_ACCEPT_ATTR =
  '.pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.xlsx,.xls,.docx,.doc,image/png,image/jpeg,image/webp,application/pdf';

export const IMAGE_ACCEPT_ATTR = 'image/png,image/jpeg,image/webp';

/** Strips path separators and unsafe characters while keeping a readable filename. */
export function sanitizeStorageFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  if (!cleaned) return 'attachment';
  return cleaned.slice(0, 120);
}

/** Builds a clean relative path: `<task_id>/<attachment_id>-<sanitized_filename>`. */
export function buildTaskAttachmentStoragePath(
  taskId: string,
  attachmentId: string,
  filename: string
): string {
  const safeTask = taskId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'task';
  const safeAtt = attachmentId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'att';
  return `${safeTask}/${safeAtt}-${sanitizeStorageFilename(filename)}`;
}

/** Resolves a safe MIME type using browser MIME first and file extension fallback. */
export function resolveAttachmentMimeType(fileName: string, reportedMime: string): string {
  const normalized = reportedMime.trim().toLowerCase();
  if (ALLOWED_ATTACHMENT_MIME_TYPES.includes(normalized)) {
    return normalized;
  }
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext && EXTENSION_TO_MIME[ext]) {
    return EXTENSION_TO_MIME[ext];
  }
  return normalized || 'application/octet-stream';
}

export interface AttachmentValidationResult {
  valid: boolean;
  mimeType: string;
  error?: string;
}

/** Validates file size and MIME type for task attachments. */
export function validateAttachment(file: {
  name: string;
  size: number;
  type: string;
}): AttachmentValidationResult {
  const mimeType = resolveAttachmentMimeType(file.name, file.type);

  if (file.size <= 0) {
    return { valid: false, mimeType, error: 'Selected file is empty.' };
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      mimeType,
      error: `File exceeds the 25 MB limit (${formatFileSize(file.size)}).`,
    };
  }

  if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(mimeType)) {
    return {
      valid: false,
      mimeType,
      error:
        'Unsupported file type. Allowed: PNG, JPG, WebP, PDF, CSV, TXT, Excel (.xls/.xlsx), and Word (.doc/.docx).',
    };
  }

  return { valid: true, mimeType };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected file in your browser.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected file in your browser.'));
    reader.readAsDataURL(file);
  });
}

async function saveAttachmentLocally(
  file: File,
  baseAttachment: TaskAttachmentRecord,
  extraNote?: string
): Promise<TaskAttachmentRecord> {
  if (file.size <= MAX_INLINE_ATTACHMENT_BYTES) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      ...baseAttachment,
      dataUrl,
      storageKind: 'localstorage',
      previewNote: extraNote,
    };
  }

  if (file.size <= MAX_INDEXEDDB_ATTACHMENT_BYTES) {
    const stored = await saveFileBlob(baseAttachment.id, file, {
      name: file.name,
      mimeType: baseAttachment.mimeType,
      sizeBytes: file.size,
    });
    if (stored.ok) {
      return {
        ...baseAttachment,
        storageKind: 'indexeddb',
        previewNote: extraNote ?? 'Stored locally in browser IndexedDB on this device.',
      };
    }
    return {
      ...baseAttachment,
      storageKind: 'metadata',
      previewNote: `Stored as metadata only (${stored.error ?? 'IndexedDB unavailable'}).`,
    };
  }

  return {
    ...baseAttachment,
    storageKind: 'metadata',
    previewNote: `Stored as metadata only (exceeds ${formatFileSize(
      MAX_INDEXEDDB_ATTACHMENT_BYTES
    )} browser storage cap).`,
  };
}

export interface UploadTaskAttachmentResult {
  attachment?: TaskAttachmentRecord;
  uploadedToCloud: boolean;
  notice?: string;
  error?: string;
}

/** Saves an image or document locally in browser storage (LocalStorage / IndexedDB). */
export async function uploadTaskAttachmentFile(params: {
  file: File;
  taskId: string;
  actorId: string;
  actorName: string;
  timestamp: string;
}): Promise<UploadTaskAttachmentResult> {
  const { file, actorId, actorName, timestamp } = params;
  const attId = `ATT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const resolvedMime = resolveAttachmentMimeType(file.name, file.type || '');

  const baseAttachment: TaskAttachmentRecord = {
    id: attId,
    name: file.name,
    sizeBytes: file.size,
    mimeType: resolvedMime,
    uploadedById: actorId,
    uploadedByName: actorName,
    uploadedAt: timestamp,
  };

  try {
    const localRecord = await saveAttachmentLocally(file, baseAttachment);
    return { attachment: localRecord, uploadedToCloud: false };
  } catch (err) {
    return {
      uploadedToCloud: false,
      error: err instanceof Error ? err.message : 'Could not save the selected file.',
    };
  }
}

/** Downloads any attachment (Google Drive proxy, LocalStorage Data URL, or IndexedDB blob). */
export async function downloadTaskAttachment(
  attachment: TaskAttachmentRecord
): Promise<{ ok: boolean; error?: string }> {
  if (attachment.storageKind === 'google_drive' && attachment.driveFileId) {
    const proxied = await fetchDriveFileObjectUrl(attachment.driveFileId);
    if (!proxied.url) {
      return { ok: false, error: proxied.error ?? 'Could not download file from Google Drive.' };
    }
    const link = document.createElement('a');
    link.href = proxied.url;
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(proxied.url!), 1000);
    return { ok: true };
  }

  if (attachment.dataUrl) {
    const link = document.createElement('a');
    link.href = attachment.dataUrl;
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true };
  }

  if (attachment.storageKind === 'indexeddb') {
    const blob = await getFileBlob(attachment.id);
    if (!blob) {
      return { ok: false, error: 'File blob not found on this browser.' };
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true };
  }

  return { ok: false, error: 'Metadata only — original file is not available.' };
}
