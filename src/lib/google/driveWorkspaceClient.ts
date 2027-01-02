/**
 * DUSAD TASKPAD — Phase 39 Browser Client for Backend Google Drive Proxy
 *
 * Security:
 *  - Calls only TASKPAD's server-side /api/google/drive/* routes using the
 *    existing in-memory company session token.
 *  - Zero Google OAuth tokens, refresh tokens, or secrets ever enter the browser.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import type {
  DriveFunctionKey,
  DriveItemRecord,
  DrivePolicyConfig,
  DriveShareRole,
} from '../../utils/driveIntegration';

export interface DriveAuditLogItem {
  id: string;
  eventType: string;
  fileId?: string;
  success: boolean;
  summary: string;
  actorName: string;
  actorRole: string;
  departmentId?: string;
  createdAt: string;
}

export interface DriveStatusResponse {
  ok: boolean;
  configured: boolean;
  accountEmail?: string;
  missingEnvKeys?: string[];
  maxUploadBytes?: number;
  syncStatus?: {
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  };
  effectivePermissions: Record<DriveFunctionKey, boolean>;
  policy?: DrivePolicyConfig;
  message?: string;
}

function getHeaders(): Record<string, string> {
  const token = getInMemoryCompanyToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchDriveStatus(): Promise<DriveStatusResponse> {
  const res = await fetch('/api/google/drive/status', { headers: getHeaders() });
  return (await res.json()) as DriveStatusResponse;
}

export async function saveDrivePolicyApi(
  policy: Partial<DrivePolicyConfig>
): Promise<{ ok: boolean; policy?: DrivePolicyConfig; message?: string }> {
  const res = await fetch('/api/google/drive/policy', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(policy),
  });
  return (await res.json()) as { ok: boolean; policy?: DrivePolicyConfig; message?: string };
}

export async function fetchDriveAuditLogs(): Promise<{
  ok: boolean;
  logs?: DriveAuditLogItem[];
  message?: string;
}> {
  const res = await fetch('/api/google/drive/audit', { headers: getHeaders() });
  return (await res.json()) as { ok: boolean; logs?: DriveAuditLogItem[]; message?: string };
}

export async function fetchDriveFilesApi(params?: {
  folderId?: string | null;
  query?: string;
  trashed?: boolean;
}): Promise<{
  ok: boolean;
  items?: DriveItemRecord[];
  syncedAt?: string;
  code?: string;
  message?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.folderId) qs.set('folderId', params.folderId);
  if (params?.query) qs.set('q', params.query);
  if (params?.trashed) qs.set('trashed', 'true');
  const res = await fetch(`/api/google/drive/files?${qs.toString()}`, { headers: getHeaders() });
  return (await res.json()) as {
    ok: boolean;
    items?: DriveItemRecord[];
    syncedAt?: string;
    code?: string;
    message?: string;
  };
}

export async function createDriveFolderApi(payload: {
  name: string;
  parentId?: string | null;
}): Promise<{ ok: boolean; item?: DriveItemRecord; message?: string }> {
  const res = await fetch('/api/google/drive/folders', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; item?: DriveItemRecord; message?: string };
}

export async function uploadDriveFileApi(payload: {
  fileName: string;
  mimeType: string;
  base64Content: string;
  parentId?: string | null;
}): Promise<{ ok: boolean; item?: DriveItemRecord; message?: string }> {
  const res = await fetch('/api/google/drive/upload', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; item?: DriveItemRecord; message?: string };
}

export async function downloadDriveFileApi(fileId: string, fallbackName: string): Promise<{ ok: boolean; message?: string }> {
  const token = getInMemoryCompanyToken();
  const res = await fetch(`/api/google/drive/files/${encodeURIComponent(fileId)}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    return { ok: false, message: data.message ?? 'Download failed.' };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { ok: true };
}

export async function updateDriveFileApi(
  fileId: string,
  payload: { name?: string; targetParentId?: string | null }
): Promise<{ ok: boolean; item?: DriveItemRecord; message?: string }> {
  const res = await fetch(`/api/google/drive/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; item?: DriveItemRecord; message?: string };
}

export async function shareDriveFileApi(
  fileId: string,
  payload: { email: string; role: DriveShareRole }
): Promise<{ ok: boolean; sharedWith?: string; role?: DriveShareRole; message?: string }> {
  const res = await fetch(`/api/google/drive/files/${encodeURIComponent(fileId)}/share`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  return (await res.json()) as {
    ok: boolean;
    sharedWith?: string;
    role?: DriveShareRole;
    message?: string;
  };
}

export async function trashDriveFileApi(fileId: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(`/api/google/drive/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: getHeaders(),
  });
  return (await res.json()) as { ok: boolean; message?: string };
}

export async function restoreDriveFileApi(fileId: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(`/api/google/drive/files/${encodeURIComponent(fileId)}/restore`, {
    method: 'POST',
    headers: getHeaders(),
  });
  return (await res.json()) as { ok: boolean; message?: string };
}
