/**
 * Real Google Drive REST API v3 client for DUSAD TASKPAD (Phase 7).
 * Uses the least-privilege `drive.file` scope from `workspaceAuth.ts`
 * (strictly in-memory token, never touches Gmail or browser storage).
 *
 * Security invariants:
 * - Soft-delete ONLY: `trashDriveFile` sets `{ trashed: true }` (never permanent DELETE).
 * - Folder paths sanitized & Drive query literals escaped.
 * - Plain-language errors for HTTP 401/403/404/429.
 */

import {
  buildTaskDriveFolderSegments,
  escapeDriveQueryLiteral,
  validateDriveUploadFile,
} from './driveHelpers';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  webViewLink?: string;
  modifiedTime?: string;
  parents?: string[];
}

export interface DriveUploadResult {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string;
  folderPath: string;
  webViewLink?: string;
}

async function assertDriveOk(res: Response, actionLabel: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) {
    throw new Error('Google session expired. Please reconnect your Google account.');
  }
  if (res.status === 403) {
    throw new Error('Google Drive permission denied. Make sure you are signed in as hardikgautam.2002@gmail.com.');
  }
  if (res.status === 404) {
    throw new Error('The requested file or folder was not found in Google Drive (it may have been moved or trashed).');
  }
  if (res.status === 429) {
    throw new Error('Google Drive rate limit reached. Please wait a minute and retry.');
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    // ignore parse failure
  }
  throw new Error(`${actionLabel} failed (HTTP ${res.status})${detail ? `: ${detail}` : '.'}`);
}

export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const safeName = escapeDriveQueryLiteral(folderName);
  const parts = [
    `mimeType = '${FOLDER_MIME}'`,
    `name = '${safeName}'`,
    'trashed = false',
  ];
  if (parentId) {
    parts.push(`'${escapeDriveQueryLiteral(parentId)}' in parents`);
  }
  const q = encodeURIComponent(parts.join(' and '));
  const searchRes = await fetch(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await assertDriveOk(searchRes, 'Checking Drive folder');
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files?.[0]?.id) {
    return searchData.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  await assertDriveOk(createRes, 'Creating Drive folder');
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function ensureTaskDriveFolderPath(
  accessToken: string,
  departmentName: string,
  taskId: string
): Promise<{ folderId: string; folderPath: string }> {
  const segments = buildTaskDriveFolderSegments(departmentName, taskId);
  let parentId: string | undefined;
  for (const segment of segments) {
    parentId = await findOrCreateDriveFolder(accessToken, segment, parentId);
  }
  return {
    folderId: parentId!,
    folderPath: segments.join('/'),
  };
}

export async function uploadFileToDrive(
  accessToken: string,
  params: {
    file: File;
    departmentName: string;
    taskId: string;
  }
): Promise<DriveUploadResult> {
  const validation = validateDriveUploadFile(params.file);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'File failed validation.');
  }

  const { folderId, folderPath } = await ensureTaskDriveFolderPath(
    accessToken,
    params.departmentName,
    params.taskId
  );

  const metadata = {
    name: validation.sanitizedFileName,
    mimeType: validation.resolvedMimeType,
    parents: [folderId],
  };

  const boundary = `dusad_taskpad_${Date.now().toString(36)}`;
  const fileBytes = await params.file.arrayBuffer();
  const encoder = new TextEncoder();
  const preamble = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${validation.resolvedMimeType}\r\n\r\n`
  );
  const closing = encoder.encode(`\r\n--${boundary}--`);

  const body = new Blob([preamble, fileBytes, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  await assertDriveOk(res, 'Uploading file to Google Drive');
  const uploaded = (await res.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    webViewLink?: string;
  };

  return {
    fileId: uploaded.id,
    name: uploaded.name || validation.sanitizedFileName,
    mimeType: uploaded.mimeType || validation.resolvedMimeType,
    sizeBytes: Number(uploaded.size ?? params.file.size) || params.file.size,
    folderId,
    folderPath,
    webViewLink: uploaded.webViewLink,
  };
}

/**
 * Soft-deletes a Google Drive file by moving it to Trash (`trashed: true`).
 * Never permanently deletes company documents.
 */
export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<{ ok: boolean; fileId: string }> {
  const safeId = encodeURIComponent(fileId.trim());
  const res = await fetch(`${DRIVE_API_BASE}/files/${safeId}?fields=id,trashed`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  await assertDriveOk(res, 'Moving file to Google Drive Trash');
  return { ok: true, fileId: fileId.trim() };
}

export async function listAppManagedDriveFiles(
  accessToken: string,
  pageSize = 25
): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(`trashed = false and mimeType != '${FOLDER_MIME}'`);
  const safeSize = Math.max(1, Math.min(100, Math.floor(pageSize)));
  const res = await fetch(
    `${DRIVE_API_BASE}/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=${safeSize}&fields=files(id,name,mimeType,size,webViewLink,modifiedTime,parents)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await assertDriveOk(res, 'Listing Google Drive files');
  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      webViewLink?: string;
      modifiedTime?: string;
      parents?: string[];
    }>;
  };
  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes: Number(f.size ?? 0) || 0,
    webViewLink: f.webViewLink,
    modifiedTime: f.modifiedTime,
    parents: f.parents,
  }));
}
