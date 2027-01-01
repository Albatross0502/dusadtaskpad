/**
 * DUSAD TASKPAD — Server-Side Google Drive File Storage Routes
 *
 * Architecture:
 *  - Employees keep signing in with Company Login ID + password (no Gmail needed).
 *  - Google Drive credentials live strictly in server environment variables.
 *  - Actual uploaded bytes go to Google Drive under:
 *      DUSAD TASKPAD / <Department> / <Task ID> / <attachmentId>-<filename>
 *  - Structured file metadata lives in Supabase `public.task_attachments`.
 *  - Every upload/download/soft-delete verifies caller Bearer JWT, active and
 *    unlocked status, and task-level access mirroring `private.can_access_task`.
 */

import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import express, { type Request, type Response, type Router } from 'express';
import { parseBearerToken } from './companyAuthHelpers.ts';
import {
  DRIVE_FILE_SCOPE,
  DRIVE_ROOT_FOLDER_NAME,
  MAX_DRIVE_UPLOAD_BYTES,
  buildDriveFolderPathLabel,
  buildDriveFolderSegments,
  buildDriveObjectName,
  canActorAccessTaskRecord,
  computeActiveStorageProvider,
  escapeDriveQueryLiteral,
  getDriveContentDisposition,
  readDriveEnvConfig,
  validateDriveUploadMetadata,
  type DriveEnvConfig,
} from './driveStorageHelpers.ts';
import { isAccountBlockedFromLogin } from '../utils/companyAuth.ts';
import type { UserRole } from '../types/domain.ts';

interface ServerSupabaseEnv {
  url: string;
  serviceRoleKey: string;
}

interface AuthenticatedEmployee {
  id: string;
  name: string;
  role: UserRole;
  departmentId: string;
  active: boolean;
  archived: boolean;
  isLocked: boolean;
  lockedUntil: string | null;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedDriveToken: CachedToken | null = null;
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

function readSupabaseServerEnv(): ServerSupabaseEnv {
  return {
    url: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  };
}

function createSupabaseAdmin(env: ServerSupabaseEnv): SupabaseClient {
  return createClient(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/** Exchanges a short-lived RS256 service-account JWT for a Google Drive access token. */
async function getDriveAccessToken(config: DriveEnvConfig): Promise<string> {
  const nowMs = Date.now();
  if (cachedDriveToken && cachedDriveToken.expiresAtMs - 60_000 > nowMs) {
    return cachedDriveToken.accessToken;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: config.clientEmail,
      scope: DRIVE_FILE_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(config.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenResp.ok) {
    throw new Error('Could not authenticate with Google Drive service account.');
  }
  const data = (await tokenResp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google Drive token response missing access token.');
  }
  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  cachedDriveToken = {
    accessToken: data.access_token,
    expiresAtMs: nowMs + expiresInSec * 1000,
  };
  return data.access_token;
}

async function ensureDriveSubfolder(
  accessToken: string,
  parentId: string,
  folderName: string
): Promise<string> {
  const escapedName = escapeDriveQueryLiteral(folderName);
  const escapedParent = escapeDriveQueryLiteral(parentId);
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and '${escapedParent}' in parents and trashed=false`;
  const searchParams = new URLSearchParams({
    q,
    fields: 'files(id,name)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const searchRes = await fetch(`${DRIVE_API_BASE}/files?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchRes.ok) {
    throw new Error('Failed to check Google Drive folder structure.');
  }
  const found = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  const existingId = found.files?.[0]?.id;
  if (existingId) {
    return existingId;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true&fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  if (!createRes.ok) {
    throw new Error('Failed to create Google Drive folder.');
  }
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive did not return a folder ID.');
  }
  return created.id;
}

async function uploadMultipartToDrive(params: {
  accessToken: string;
  folderId: string;
  objectName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ id: string; webViewLink?: string }> {
  const boundary = `dusad_${crypto.randomBytes(12).toString('hex')}`;
  const metadataJson = JSON.stringify({
    name: params.objectName,
    parents: [params.folderId],
  });

  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadataJson}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${params.mimeType}\r\n\r\n`,
    'utf8'
  );
  const closing = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([preamble, params.buffer, closing]);

  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.byteLength),
      },
      body,
    }
  );
  if (!uploadRes.ok) {
    throw new Error('Google Drive rejected the file upload.');
  }
  const uploaded = (await uploadRes.json()) as { id?: string; webViewLink?: string };
  if (!uploaded.id) {
    throw new Error('Google Drive did not return a file ID.');
  }
  return {
    id: uploaded.id,
    webViewLink:
      typeof uploaded.webViewLink === 'string' && uploaded.webViewLink.startsWith('https://')
        ? uploaded.webViewLink
        : undefined,
  };
}

async function trashDriveFileBestEffort(accessToken: string, fileId: string): Promise<void> {
  try {
    await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    });
  } catch {
    // Best-effort cleanup only
  }
}

async function authenticateCaller(
  req: Request,
  res: Response
): Promise<{ admin: SupabaseClient; actor: AuthenticatedEmployee; driveConfig: DriveEnvConfig } | null> {
  const sbEnv = readSupabaseServerEnv();
  if (!sbEnv.url || !sbEnv.serviceRoleKey) {
    res.status(503).json({
      ok: false,
      code: 'server_not_configured',
      message: 'Supabase server authentication is not configured.',
    });
    return null;
  }

  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ ok: false, message: 'Sign-in session required.' });
    return null;
  }

  const admin = createSupabaseAdmin(sbEnv);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData?.user?.id) {
    res.status(401).json({ ok: false, message: 'Your session has expired. Please sign in again.' });
    return null;
  }

  const { data: empRow, error: empErr } = await admin
    .from('employees')
    .select('id, name, role, department_id, active, archived, is_locked, locked_until')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();

  if (empErr || !empRow) {
    res.status(403).json({ ok: false, message: 'No active employee profile found for this session.' });
    return null;
  }

  const blocked = isAccountBlockedFromLogin({
    active: Boolean(empRow.active),
    archived: Boolean(empRow.archived),
    isLocked: Boolean(empRow.is_locked),
    lockedUntil: (empRow.locked_until as string | null) ?? null,
  });
  if (blocked.blocked) {
    res.status(403).json({ ok: false, message: blocked.message ?? 'Account access is blocked.' });
    return null;
  }

  return {
    admin,
    actor: {
      id: String(empRow.id),
      name: String(empRow.name),
      role: empRow.role as UserRole,
      departmentId: String(empRow.department_id),
      active: Boolean(empRow.active),
      archived: Boolean(empRow.archived),
      isLocked: Boolean(empRow.is_locked),
      lockedUntil: (empRow.locked_until as string | null) ?? null,
    },
    driveConfig: readDriveEnvConfig(),
  };
}

async function loadTaskAccessContext(admin: SupabaseClient, taskId: string) {
  const { data: taskRow } = await admin
    .from('tasks')
    .select('id, creator_id, assignee_id, reviewer_id, department_id')
    .eq('id', taskId)
    .maybeSingle();
  if (!taskRow) return null;

  const { data: extraAssignees } = await admin
    .from('task_additional_assignees')
    .select('employee_id')
    .eq('task_id', taskId);

  const { data: deptRow } = await admin
    .from('departments')
    .select('name')
    .eq('id', String(taskRow.department_id))
    .maybeSingle();

  return {
    id: String(taskRow.id),
    creatorId: String(taskRow.creator_id),
    assigneeId: String(taskRow.assignee_id),
    reviewerId: (taskRow.reviewer_id as string | null) ?? null,
    departmentId: String(taskRow.department_id),
    departmentName:
      deptRow && typeof deptRow.name === 'string' && deptRow.name.trim()
        ? deptRow.name.trim()
        : String(taskRow.department_id),
    additionalAssigneeIds: Array.isArray(extraAssignees)
      ? extraAssignees.map((r) => String((r as { employee_id: string }).employee_id))
      : [],
  };
}

function decodeHeaderValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export function createDriveStorageRouter(): Router {
  const router = express.Router();

  // ---------------------------------------------------------------------------
  // 1. Public Storage Configuration Status (zero secrets or env values exposed)
  // ---------------------------------------------------------------------------
  router.get('/storage/status', (_req: Request, res: Response) => {
    const sbEnv = readSupabaseServerEnv();
    const drive = readDriveEnvConfig();
    const supabaseConfigured = Boolean(sbEnv.url && sbEnv.serviceRoleKey);
    const activeProvider = computeActiveStorageProvider({
      driveConfigured: drive.configured,
      supabaseConfigured,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      supabaseConfigured,
      driveConfigured: drive.configured,
      rootFolderConfigured: Boolean(drive.rootFolderId),
      activeProvider,
      missingDriveConfig: drive.missingKeys,
      maxFileSizeBytes: MAX_DRIVE_UPLOAD_BYTES,
      folderPattern: `${DRIVE_ROOT_FOLDER_NAME}/<Department>/<Task ID>`,
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Admin-Only Live Google Drive Connectivity Check
  // ---------------------------------------------------------------------------
  router.get('/storage/drive/health', async (req: Request, res: Response) => {
    const ctx = await authenticateCaller(req, res);
    if (!ctx) return;
    if (ctx.actor.role !== 'director' && ctx.actor.role !== 'super_admin') {
      res.status(403).json({ ok: false, message: 'Administrator access required.' });
      return;
    }
    if (!ctx.driveConfig.configured) {
      res.status(503).json({
        ok: false,
        code: 'drive_not_configured',
        missingDriveConfig: ctx.driveConfig.missingKeys,
        message: 'Google Drive storage is not configured on the server yet.',
      });
      return;
    }

    try {
      const accessToken = await getDriveAccessToken(ctx.driveConfig);
      const folderResp = await fetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(ctx.driveConfig.rootFolderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!folderResp.ok) {
        res.status(502).json({
          ok: false,
          message: 'Connected to Google, but could not access the configured Drive root folder.',
        });
        return;
      }
      const meta = (await folderResp.json()) as { name?: string; mimeType?: string; trashed?: boolean };
      if (meta.trashed || meta.mimeType !== 'application/vnd.google-apps.folder') {
        res.status(400).json({
          ok: false,
          message: 'Configured GOOGLE_DRIVE_ROOT_FOLDER_ID is not an active Google Drive folder.',
        });
        return;
      }
      res.status(200).json({
        ok: true,
        reachable: true,
        rootFolderName: meta.name ?? DRIVE_ROOT_FOLDER_NAME,
      });
    } catch {
      res.status(502).json({
        ok: false,
        reachable: false,
        message: 'Unable to authenticate with Google Drive. Verify service account credentials.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Authenticated Binary Upload -> Google Drive + Supabase Metadata
  // ---------------------------------------------------------------------------
  router.post(
    '/storage/drive/upload',
    express.raw({ limit: '26mb', type: '*/*' }),
    async (req: Request, res: Response) => {
      const ctx = await authenticateCaller(req, res);
      if (!ctx) return;
      if (!ctx.driveConfig.configured) {
        res.status(503).json({
          ok: false,
          code: 'drive_not_configured',
          message: 'Google Drive storage is not configured on the server yet.',
        });
        return;
      }

      const taskId = decodeHeaderValue(req.headers['x-task-id']);
      const rawFileName = decodeHeaderValue(req.headers['x-file-name']);
      const rawMime = decodeHeaderValue(req.headers['x-file-mime']) || String(req.headers['content-type'] ?? '');
      const fileBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

      const validation = validateDriveUploadMetadata({
        taskId,
        fileName: rawFileName,
        sizeBytes: fileBuffer.byteLength,
        mimeType: rawMime,
      });
      if (!validation.valid) {
        res.status(400).json({ ok: false, message: validation.error });
        return;
      }

      const taskCtx = await loadTaskAccessContext(ctx.admin, taskId);
      if (!taskCtx) {
        res.status(404).json({ ok: false, message: 'Task not found in Supabase.' });
        return;
      }

      if (
        !canActorAccessTaskRecord({
          role: ctx.actor.role,
          employeeId: ctx.actor.id,
          departmentId: ctx.actor.departmentId,
          task: taskCtx,
        })
      ) {
        res.status(403).json({ ok: false, message: 'You do not have permission to attach files to this task.' });
        return;
      }

      const attId = `ATT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const [deptSegment, taskSegment] = buildDriveFolderSegments(taskCtx.departmentName, taskCtx.id);
      const folderPathLabel = buildDriveFolderPathLabel(taskCtx.departmentName, taskCtx.id);
      const objectName = buildDriveObjectName(attId, validation.sanitizedFileName);

      let accessToken = '';
      let uploadedDriveId = '';
      try {
        accessToken = await getDriveAccessToken(ctx.driveConfig);
        const deptFolderId = await ensureDriveSubfolder(
          accessToken,
          ctx.driveConfig.rootFolderId,
          deptSegment
        );
        const taskFolderId = await ensureDriveSubfolder(accessToken, deptFolderId, taskSegment);
        const uploaded = await uploadMultipartToDrive({
          accessToken,
          folderId: taskFolderId,
          objectName,
          mimeType: validation.mimeType,
          buffer: fileBuffer,
        });
        uploadedDriveId = uploaded.id;

        const nowIso = new Date().toISOString();
        const { error: metaErr } = await ctx.admin.from('task_attachments').insert({
          id: attId,
          task_id: taskCtx.id,
          name: rawFileName || validation.sanitizedFileName,
          size_bytes: fileBuffer.byteLength,
          mime_type: validation.mimeType,
          storage_bucket: 'google-drive',
          storage_path: `${folderPathLabel}/${objectName}`,
          storage_provider: 'google_drive',
          drive_file_id: uploaded.id,
          drive_folder_id: taskFolderId,
          drive_folder_path: folderPathLabel,
          drive_web_view_link: uploaded.webViewLink ?? null,
          uploaded_by_id: ctx.actor.id,
          uploaded_by_name: ctx.actor.name,
          uploaded_at: nowIso,
        });

        if (metaErr) {
          await trashDriveFileBestEffort(accessToken, uploaded.id);
          res.status(500).json({
            ok: false,
            message: 'Uploaded file was rolled back because saving metadata failed. Confirm migration 0007 is applied.',
          });
          return;
        }

        res.status(201).json({
          ok: true,
          attachment: {
            id: attId,
            name: rawFileName || validation.sanitizedFileName,
            sizeBytes: fileBuffer.byteLength,
            mimeType: validation.mimeType,
            uploadedById: ctx.actor.id,
            uploadedByName: ctx.actor.name,
            uploadedAt: nowIso.replace('T', ' ').slice(0, 16),
            storageKind: 'google_drive',
            storageBucket: 'google-drive',
            storagePath: `${folderPathLabel}/${objectName}`,
            driveFileId: uploaded.id,
            driveFolderId: taskFolderId,
            driveFolderPath: folderPathLabel,
            driveWebViewLink: uploaded.webViewLink,
            previewNote: `Stored securely in Google Drive (${folderPathLabel}).`,
          },
        });
      } catch {
        if (accessToken && uploadedDriveId) {
          await trashDriveFileBestEffort(accessToken, uploadedDriveId);
        }
        res.status(502).json({
          ok: false,
          message: 'Unable to upload file to Google Drive right now. Please try again.',
        });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 4. Authenticated Proxy Download / Preview from Google Drive
  // ---------------------------------------------------------------------------
  router.get('/storage/drive/files/:fileId', async (req: Request, res: Response) => {
    const ctx = await authenticateCaller(req, res);
    if (!ctx) return;
    if (!ctx.driveConfig.configured) {
      res.status(503).json({
        ok: false,
        code: 'drive_not_configured',
        message: 'Google Drive storage is not configured on the server yet.',
      });
      return;
    }

    const fileId = String(req.params.fileId ?? '').trim();
    if (!fileId || !/^[A-Za-z0-9_-]{5,128}$/.test(fileId)) {
      res.status(400).json({ ok: false, message: 'Invalid file identifier.' });
      return;
    }

    const { data: metaRow } = await ctx.admin
      .from('task_attachments')
      .select('id, task_id, name, mime_type, drive_file_id, deleted_at')
      .eq('drive_file_id', fileId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!metaRow) {
      res.status(404).json({ ok: false, message: 'Attachment not found.' });
      return;
    }

    const taskCtx = await loadTaskAccessContext(ctx.admin, String(metaRow.task_id));
    if (
      !taskCtx ||
      !canActorAccessTaskRecord({
        role: ctx.actor.role,
        employeeId: ctx.actor.id,
        departmentId: ctx.actor.departmentId,
        task: taskCtx,
      })
    ) {
      res.status(403).json({ ok: false, message: 'You do not have permission to view this file.' });
      return;
    }

    try {
      const accessToken = await getDriveAccessToken(ctx.driveConfig);
      const fileResp = await fetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!fileResp.ok) {
        res.status(502).json({ ok: false, message: 'Unable to fetch file from Google Drive.' });
        return;
      }

      const asDownload = req.query.download === '1';
      const bytes = Buffer.from(await fileResp.arrayBuffer());
      res.setHeader('Content-Type', String(metaRow.mime_type || 'application/octet-stream'));
      res.setHeader('Content-Disposition', getDriveContentDisposition(String(metaRow.name), asDownload));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200).send(bytes);
    } catch {
      res.status(502).json({ ok: false, message: 'Unable to retrieve file from Google Drive.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Soft-Delete / Archive Attachment Reference (preserves Drive audit copy)
  // ---------------------------------------------------------------------------
  router.delete('/storage/drive/files/:fileId', async (req: Request, res: Response) => {
    const ctx = await authenticateCaller(req, res);
    if (!ctx) return;

    const fileId = String(req.params.fileId ?? '').trim();
    if (!fileId || !/^[A-Za-z0-9_-]{5,128}$/.test(fileId)) {
      res.status(400).json({ ok: false, message: 'Invalid file identifier.' });
      return;
    }

    const { data: metaRow } = await ctx.admin
      .from('task_attachments')
      .select('id, task_id, name, uploaded_by_id, deleted_at')
      .eq('drive_file_id', fileId)
      .maybeSingle();

    if (!metaRow || metaRow.deleted_at) {
      res.status(404).json({ ok: false, message: 'Attachment not found.' });
      return;
    }

    const isAdminOrDirector = ctx.actor.role === 'director' || ctx.actor.role === 'super_admin';
    if (!isAdminOrDirector && String(metaRow.uploaded_by_id) !== ctx.actor.id) {
      res.status(403).json({
        ok: false,
        message: 'Only the uploader or an administrator can remove this attachment.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await ctx.admin
      .from('task_attachments')
      .update({
        deleted_at: nowIso,
        deleted_by_id: ctx.actor.id,
      })
      .eq('id', String(metaRow.id));

    if (updateErr) {
      res.status(500).json({ ok: false, message: 'Could not archive attachment metadata.' });
      return;
    }

    res.status(200).json({
      ok: true,
      preservedInDrive: true,
      message: 'Attachment reference removed from the task. Original file is preserved in Google Drive.',
    });
  });

  return router;
}
