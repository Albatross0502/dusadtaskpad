/**
 * DUSAD TASKPAD — Phase 39 Google Drive Pure Logic & Security Helpers
 *
 * Keeps file classification, RBAC/folder restrictions, URL/ID sanitization,
 * task-attachment overlay mapping, and filtering completely decoupled and unit-testable.
 */

import type { TaskRecord, UserRole } from '../types/domain.ts';
import {
  ALLOWED_DRIVE_EXTENSIONS,
  ALLOWED_DRIVE_MIME_TYPES,
  BLOCKED_DRIVE_EXTENSIONS,
  MAX_DRIVE_UPLOAD_BYTES,
  getFileExtension,
  sanitizeDriveFilename,
  sanitizeDriveSegment,
  validateDriveUploadFile,
} from '../lib/google/driveHelpers.ts';

export {
  ALLOWED_DRIVE_EXTENSIONS,
  ALLOWED_DRIVE_MIME_TYPES,
  BLOCKED_DRIVE_EXTENSIONS,
  MAX_DRIVE_UPLOAD_BYTES,
  getFileExtension,
  sanitizeDriveFilename,
  sanitizeDriveSegment,
  validateDriveUploadFile,
};

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export type DriveFileCategory = 'folder' | 'pdf' | 'word' | 'excel' | 'image' | 'text' | 'other';

export type DriveFunctionKey =
  | 'view'
  | 'upload'
  | 'download'
  | 'createFolder'
  | 'rename'
  | 'move'
  | 'share'
  | 'trash'
  | 'restore';

export type DriveShareRole = 'reader' | 'commenter';

export interface DriveFolderRule {
  folderId: string;
  folderName: string;
  departmentId?: string;
  allowedRoles: UserRole[];
  sensitive: boolean;
}

export interface DrivePolicyConfig {
  enabled: boolean;
  allowedRoles: UserRole[];
  allowedDepartmentIds: string[];
  managerCanManage: boolean;
  employeeCanUpload: boolean;
  folderRules: DriveFolderRule[];
}

export interface DriveItemRecord {
  id: string;
  name: string;
  mimeType: string;
  category: DriveFileCategory;
  sizeBytes: number;
  parentId: string | null;
  folderLabel: string;
  departmentId?: string;
  modifiedTime: string;
  webViewLink: string | null;
  trashed: boolean;
  source: 'google_drive' | 'task_attachment';
  linkedTaskId?: string;
  sensitive?: boolean;
}

export interface DriveCallerContext {
  role: UserRole;
  departmentId?: string;
}

export function createDefaultDrivePolicy(): DrivePolicyConfig {
  return {
    enabled: false,
    allowedRoles: ['super_admin', 'director', 'department_manager', 'team_leader', 'employee'],
    allowedDepartmentIds: [],
    managerCanManage: true,
    employeeCanUpload: false,
    folderRules: [],
  };
}

export function isValidDriveId(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{3,120}$/.test(String(raw ?? '').trim());
}

/**
 * Only allows official Google Drive / Docs HTTPS links to prevent open redirects
 * or javascript:/data: injection.
 */
export function sanitizeDriveWebUrl(raw: string | null | undefined): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function classifyDriveFileCategory(mimeType: string, fileName = ''): DriveFileCategory {
  const mime = String(mimeType ?? '').toLowerCase();
  const ext = getFileExtension(fileName);
  if (mime === DRIVE_FOLDER_MIME) return 'folder';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    mime === 'application/vnd.google-apps.document' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/msword' ||
    ext === 'doc' ||
    ext === 'docx'
  ) {
    return 'word';
  }
  if (
    mime === 'application/vnd.google-apps.spreadsheet' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv' ||
    ext === 'xls' ||
    ext === 'xlsx' ||
    ext === 'csv'
  ) {
    return 'excel';
  }
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('text/') || ext === 'txt') {
    return 'text';
  }
  return 'other';
}

export function canPreviewDriveItem(item: Pick<DriveItemRecord, 'category' | 'webViewLink'>): boolean {
  if (item.category === 'folder') return false;
  if (item.category === 'pdf' || item.category === 'image' || item.category === 'text') return true;
  return Boolean(item.webViewLink);
}

export function formatDriveFileSize(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe === 0) return '—';
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function isValidShareEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email ?? '').trim());
}

export function canUseDriveFunction(
  policy: DrivePolicyConfig,
  fn: DriveFunctionKey,
  caller: DriveCallerContext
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
    case 'view':
    case 'download':
      return true;
    case 'upload':
      if (isDirector) return true;
      if (isManager) return policy.managerCanManage;
      return caller.role === 'employee' && policy.employeeCanUpload;
    case 'createFolder':
    case 'rename':
    case 'move':
      return isDirector || (isManager && policy.managerCanManage);
    case 'share':
    case 'trash':
    case 'restore':
      return isDirector;
    default:
      return false;
  }
}

export function getEffectiveDrivePermissions(
  policy: DrivePolicyConfig,
  caller: DriveCallerContext
): Record<DriveFunctionKey, boolean> {
  const keys: DriveFunctionKey[] = [
    'view',
    'upload',
    'download',
    'createFolder',
    'rename',
    'move',
    'share',
    'trash',
    'restore',
  ];
  const out = {} as Record<DriveFunctionKey, boolean>;
  for (const key of keys) {
    out[key] = canUseDriveFunction(policy, key, caller);
  }
  return out;
}

export function canAccessDriveFolder(
  policy: DrivePolicyConfig,
  folderId: string | null | undefined,
  caller: DriveCallerContext
): boolean {
  if (caller.role === 'super_admin') return true;
  if (!folderId) return canUseDriveFunction(policy, 'view', caller);
  const rule = policy.folderRules.find((r) => r.folderId === folderId);
  if (!rule) return true;
  if (!rule.allowedRoles.includes(caller.role)) return false;
  if (rule.departmentId && caller.departmentId !== rule.departmentId) return false;
  return true;
}

export function isDriveItemVisibleToCaller(
  policy: DrivePolicyConfig,
  item: Pick<DriveItemRecord, 'id' | 'parentId' | 'departmentId' | 'category'>,
  caller: DriveCallerContext
): boolean {
  if (caller.role === 'super_admin') return true;
  if (item.category === 'folder' && !canAccessDriveFolder(policy, item.id, caller)) {
    return false;
  }
  if (item.parentId && !canAccessDriveFolder(policy, item.parentId, caller)) {
    return false;
  }
  const ownRule = policy.folderRules.find((r) => r.folderId === item.id);
  if (ownRule?.sensitive && !ownRule.allowedRoles.includes(caller.role)) {
    return false;
  }
  if (item.departmentId && caller.role !== 'director') {
    const parentRule = item.parentId
      ? policy.folderRules.find((r) => r.folderId === item.parentId)
      : undefined;
    if (parentRule?.sensitive && caller.departmentId !== item.departmentId) {
      return false;
    }
  }
  return true;
}

export function classifyDriveApiError(
  status: number,
  rawMessage?: string
): { code: string; message: string; retryable: boolean } {
  if (status === 401) {
    return {
      code: 'auth_expired',
      message: 'Google Drive session expired. Super Admin must reconnect the central company account.',
      retryable: false,
    };
  }
  if (status === 403) {
    return {
      code: 'permission_denied',
      message: 'You do not have permission for this Google Drive action or folder.',
      retryable: false,
    };
  }
  if (status === 404) {
    return {
      code: 'not_found',
      message: 'The requested file or folder was not found in Google Drive.',
      retryable: false,
    };
  }
  if (status === 409) {
    return {
      code: 'conflict',
      message: 'A file conflict occurred. Refresh the folder list and try again.',
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      code: 'rate_limited',
      message: 'Google Drive rate limit reached. Please wait a moment and retry.',
      retryable: true,
    };
  }
  if (status === 503) {
    return {
      code: 'backend_credentials_missing',
      message:
        rawMessage ||
        'Google Drive server credentials are not configured yet. Showing TASKPAD task attachments only.',
      retryable: false,
    };
  }
  return {
    code: 'service_error',
    message: 'Google Drive is temporarily unavailable. Existing TASKPAD attachments remain safe.',
    retryable: true,
  };
}

export function filterDriveItems(
  items: readonly DriveItemRecord[],
  opts: {
    query?: string;
    fileType?: DriveFileCategory | 'all';
    includeTrashed?: boolean;
  }
): DriveItemRecord[] {
  const q = String(opts.query ?? '').trim().toLowerCase();
  const typeFilter = opts.fileType ?? 'all';
  const showTrashed = Boolean(opts.includeTrashed);

  return items.filter((item) => {
    if (Boolean(item.trashed) !== showTrashed) return false;
    if (typeFilter !== 'all' && item.category !== typeFilter) return false;
    if (q) {
      const hay = `${item.name} ${item.folderLabel} ${item.linkedTaskId ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Converts existing authorized TASKPAD task attachments into read-only My Files rows
 * so users always see real company attachments even before central Drive OAuth is connected.
 */
export function buildDriveItemsFromTaskAttachments(
  tasks: readonly TaskRecord[],
  departmentNames?: Record<string, string>
): DriveItemRecord[] {
  const rows: DriveItemRecord[] = [];
  for (const task of tasks) {
    const deptLabel = departmentNames?.[task.departmentId] || task.subDepartment || task.departmentId || 'General';
    const attachments = Array.isArray(task.attachments) ? task.attachments : [];
    for (const att of attachments) {
      const safeName = sanitizeDriveFilename(att.name || 'attachment');
      const mimeType = att.mimeType || 'application/octet-stream';
      const driveLink = sanitizeDriveWebUrl(att.driveWebViewLink);
      rows.push({
        id: `att-${task.id}-${att.id}`,
        name: safeName,
        mimeType,
        category: classifyDriveFileCategory(mimeType, safeName),
        sizeBytes: Number(att.sizeBytes) || 0,
        parentId: null,
        folderLabel: `${deptLabel} / ${task.id}`,
        departmentId: task.departmentId,
        modifiedTime: att.uploadedAt || task.dueDate || '',
        webViewLink: driveLink,
        trashed: false,
        source: 'task_attachment',
        linkedTaskId: task.id,
      });
    }
  }
  return rows;
}
