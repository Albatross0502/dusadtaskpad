/**
 * DUSAD TASKPAD — Direct Private Supabase Storage Helper (`task-attachments`)
 *
 * Mirrors bucket rules from `supabase/migrations/0002_rls_and_storage_policies.sql`:
 *  - Bucket: `task-attachments` (private, `public = false`)
 *  - Path convention: `<task_id>/<attachment_id>-<sanitized_filename>`
 *  - Max size: 25 MiB (26,214,400 bytes)
 *  - Allowed MIME types: PDF, PNG, JPEG, WebP, CSV, TXT, XLS/XLSX, DOC/DOCX
 *
 * When a user is NOT signed into a real Supabase Auth session (demo transition
 * mode), files fall back seamlessly to browser LocalStorage (<= 350 KB) or
 * IndexedDB (<= 5 MB) with zero failing anonymous network requests.
 */

import type { TaskAttachmentRecord } from '../../types/domain';
import { MAX_INDEXEDDB_ATTACHMENT_BYTES, getFileBlob, saveFileBlob } from '../../utils/fileStore';
import { MAX_INLINE_ATTACHMENT_BYTES, formatFileSize } from '../../utils/taskWorkspace';
import { getSupabaseClient } from './client';
import { getActiveSupabaseAuthUser } from './service';

export const TASK_ATTACHMENTS_BUCKET = 'task-attachments';
export const MAX_SUPABASE_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MiB

export interface StorageStatusResponse {
  ok: boolean;
  supabaseConfigured: boolean;
  driveConfigured: boolean;
  rootFolderConfigured: boolean;
  activeProvider: 'google_drive' | 'supabase' | 'local_preview';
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

async function getSupabaseBearerToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Fetches honest live storage provider status from the server (never exposes secrets). */
export async function fetchStorageStatus(): Promise<StorageStatusResponse> {
  try {
    const res = await fetch('/api/storage/status', { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      return {
        ok: false,
        supabaseConfigured: false,
        driveConfigured: false,
        rootFolderConfigured: false,
        activeProvider: 'local_preview',
        missingDriveConfig: [
          'GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL',
          'GOOGLE_DRIVE_PRIVATE_KEY',
          'GOOGLE_DRIVE_ROOT_FOLDER_ID',
        ],
        maxFileSizeBytes: MAX_SUPABASE_ATTACHMENT_BYTES,
        folderPattern: 'DUSAD TASKPAD/<Department>/<Task ID>',
      };
    }
    const data = (await res.json()) as Partial<StorageStatusResponse>;
    return {
      ok: Boolean(data.ok),
      supabaseConfigured: Boolean(data.supabaseConfigured),
      driveConfigured: Boolean(data.driveConfigured),
      rootFolderConfigured: Boolean(data.rootFolderConfigured),
      activeProvider:
        data.activeProvider === 'google_drive' || data.activeProvider === 'supabase'
          ? data.activeProvider
          : 'local_preview',
      missingDriveConfig: Array.isArray(data.missingDriveConfig) ? data.missingDriveConfig : [],
      maxFileSizeBytes:
        typeof data.maxFileSizeBytes === 'number'
          ? data.maxFileSizeBytes
          : MAX_SUPABASE_ATTACHMENT_BYTES,
      folderPattern:
        typeof data.folderPattern === 'string'
          ? data.folderPattern
          : 'DUSAD TASKPAD/<Department>/<Task ID>',
    };
  } catch {
    return {
      ok: false,
      supabaseConfigured: false,
      driveConfigured: false,
      rootFolderConfigured: false,
      activeProvider: 'local_preview',
      missingDriveConfig: [
        'GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL',
        'GOOGLE_DRIVE_PRIVATE_KEY',
        'GOOGLE_DRIVE_ROOT_FOLDER_ID',
      ],
      maxFileSizeBytes: MAX_SUPABASE_ATTACHMENT_BYTES,
      folderPattern: 'DUSAD TASKPAD/<Department>/<Task ID>',
    };
  }
}

/** Admin-only live connectivity check against Google Drive root folder. */
export async function checkDriveConnectionHealth(): Promise<DriveHealthResponse> {
  const token = await getSupabaseBearerToken();
  if (!token) {
    return { ok: false, message: 'Sign in with an administrator account to test Google Drive.' };
  }
  try {
    const res = await fetch('/api/storage/drive/health', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as DriveHealthResponse;
    return {
      ok: Boolean(res.ok && data.ok),
      reachable: data.reachable,
      rootFolderName: data.rootFolderName,
      message: data.message,
    };
  } catch {
    return { ok: false, message: 'Unable to reach storage health endpoint.' };
  }
}

/** Fetches a Google Drive attachment through the authenticated server proxy as a Blob URL. */
export async function fetchDriveFileObjectUrl(
  driveFileId: string
): Promise<{ url?: string; error?: string }> {
  const token = await getSupabaseBearerToken();
  if (!token) {
    return { error: 'Sign in required to access Google Drive files.' };
  }
  try {
    const res = await fetch(`/api/storage/drive/files/${encodeURIComponent(driveFileId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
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

/** Soft-deletes a Google Drive attachment reference in Supabase (preserves Drive copy). */
export async function softDeleteDriveAttachment(
  driveFileId: string
): Promise<{ ok: boolean; message?: string }> {
  const token = await getSupabaseBearerToken();
  if (!token) {
    return { ok: false, message: 'Sign in required to remove cloud attachments.' };
  }
  try {
    const res = await fetch(`/api/storage/drive/files/${encodeURIComponent(driveFileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to remove attachment metadata.' };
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

/**
 * Strips path separators and unsafe characters while keeping a clean readable filename.
 */
export function sanitizeStorageFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  if (!cleaned) return 'attachment';
  return cleaned.slice(0, 120);
}

/**
 * Builds the RLS-compatible object path: `<task_id>/<attachment_id>-<sanitized_filename>`.
 */
export function buildTaskAttachmentStoragePath(
  taskId: string,
  attachmentId: string,
  filename: string
): string {
  const safeTask = taskId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'task';
  const safeAtt = attachmentId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'att';
  return `${safeTask}/${safeAtt}-${sanitizeStorageFilename(filename)}`;
}

/**
 * Resolves a safe MIME type using browser MIME first and file extension fallback.
 */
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

/**
 * Pure validator matching the live Supabase `task-attachments` bucket constraints.
 */
export function validateSupabaseAttachment(file: {
  name: string;
  size: number;
  type: string;
}): AttachmentValidationResult {
  const mimeType = resolveAttachmentMimeType(file.name, file.type);

  if (file.size <= 0) {
    return { valid: false, mimeType, error: 'Selected file is empty.' };
  }

  if (file.size > MAX_SUPABASE_ATTACHMENT_BYTES) {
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
        previewNote:
          extraNote ?? 'Stored locally in browser IndexedDB on this device.',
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
    )} browser demo cap).`,
  };
}

export interface UploadTaskAttachmentResult {
  attachment?: TaskAttachmentRecord;
  uploadedToCloud: boolean;
  notice?: string;
  error?: string;
}

/**
 * Directly uploads an image or document to Supabase private `task-attachments`
 * Storage when signed in via Supabase Auth, and inserts its metadata row into
 * `public.task_attachments`. Falls back cleanly to local browser storage when
 * in demo mode or when attaching to a local-only demo task not yet in Supabase.
 */
export async function uploadTaskAttachmentFile(params: {
  file: File;
  taskId: string;
  actorId: string;
  actorName: string;
  timestamp: string;
}): Promise<UploadTaskAttachmentResult> {
  const { file, taskId, actorId, actorName, timestamp } = params;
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

  const client = getSupabaseClient();
  const activeUser = client ? await getActiveSupabaseAuthUser() : null;

  if (!client || !activeUser) {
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

  const validation = validateSupabaseAttachment({
    name: file.name,
    size: file.size,
    type: file.type || '',
  });
  if (!validation.valid) {
    return { uploadedToCloud: false, error: validation.error };
  }

  // Verify the parent task exists in live Supabase before uploading binary
  const { data: taskRow, error: taskCheckErr } = await client
    .from('tasks')
    .select('id')
    .eq('id', taskId)
    .maybeSingle();

  if (taskCheckErr || !taskRow) {
    try {
      const localRecord = await saveAttachmentLocally(
        file,
        { ...baseAttachment, mimeType: validation.mimeType },
        'Saved on this device only (this task is not yet synced to Supabase).'
      );
      return {
        attachment: localRecord,
        uploadedToCloud: false,
        notice: 'Saved on this device — this task does not exist in Supabase yet.',
      };
    } catch (err) {
      return {
        uploadedToCloud: false,
        error: err instanceof Error ? err.message : 'Could not save file locally.',
      };
    }
  }

  const storageStatus = await fetchStorageStatus();
  if (storageStatus.driveConfigured) {
    const bearerToken = await getSupabaseBearerToken();
    if (bearerToken) {
      try {
        const resp = await fetch('/api/storage/drive/upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': validation.mimeType,
            'x-task-id': encodeURIComponent(taskId),
            'x-file-name': encodeURIComponent(file.name),
            'x-file-mime': encodeURIComponent(validation.mimeType),
          },
          body: file,
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          attachment?: TaskAttachmentRecord;
          message?: string;
        };
        if (!resp.ok || !data.ok || !data.attachment) {
          return {
            uploadedToCloud: false,
            error: data.message ?? 'Google Drive upload failed.',
          };
        }
        return {
          uploadedToCloud: true,
          attachment: data.attachment,
          notice: `Uploaded securely to Google Drive (${data.attachment.driveFolderPath ?? 'DUSAD TASKPAD'}).`,
        };
      } catch {
        return {
          uploadedToCloud: false,
          error: 'Unable to reach Google Drive upload service. Please retry.',
        };
      }
    }
  }

  const storagePath = buildTaskAttachmentStoragePath(taskId, attId, file.name);
  const { error: uploadErr } = await client.storage
    .from(TASK_ATTACHMENTS_BUCKET)
    .upload(storagePath, file, {
      contentType: validation.mimeType,
      upsert: false,
    });

  if (uploadErr) {
    return {
      uploadedToCloud: false,
      error: `Upload failed: ${uploadErr.message}`,
    };
  }

  const { error: metaErr } = await client.from('task_attachments').insert({
    id: attId,
    task_id: taskId,
    name: file.name,
    size_bytes: file.size,
    mime_type: validation.mimeType,
    storage_bucket: TASK_ATTACHMENTS_BUCKET,
    storage_path: storagePath,
    uploaded_by_id: actorId,
    uploaded_by_name: actorName,
  });

  if (metaErr) {
    // Best-effort cleanup to avoid leaving orphaned objects in private Storage
    await client.storage.from(TASK_ATTACHMENTS_BUCKET).remove([storagePath]).catch(() => undefined);
    return {
      uploadedToCloud: false,
      error: `File upload was rolled back because saving attachment details failed: ${metaErr.message}`,
    };
  }

  return {
    uploadedToCloud: true,
    attachment: {
      ...baseAttachment,
      mimeType: validation.mimeType,
      storageKind: 'supabase',
      storageBucket: TASK_ATTACHMENTS_BUCKET,
      storagePath,
      previewNote: 'Stored securely in Supabase private Storage (`task-attachments`).',
    },
  };
}

/**
 * Generates a short-lived private signed URL (default 5 min) strictly enforced by RLS.
 */
export async function getTaskAttachmentSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<{ url?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { error: 'Supabase Storage is not configured.' };
  }
  const { data, error } = await client.storage
    .from(TASK_ATTACHMENTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return { error: error?.message ?? 'Could not create private download link.' };
  }
  return { url: data.signedUrl };
}

/**
 * Downloads any attachment (Supabase private signed URL, LocalStorage Data URL, or IndexedDB blob).
 */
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

  if (attachment.storageKind === 'supabase' && attachment.storagePath) {
    const signed = await getTaskAttachmentSignedUrl(attachment.storagePath, 120);
    if (!signed.url) {
      return { ok: false, error: signed.error ?? 'Could not access private file.' };
    }
    const link = document.createElement('a');
    link.href = signed.url;
    link.download = attachment.name;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
