import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authenticateCompanyLogin,
  authenticateRequest,
  changeOwnCompanyPassword,
  createCompanyAccount,
  generateNextEmployeeLoginId,
  getAuthPolicy,
  getOwnAccountProfile,
  isAdminCaller,
  listAuditLogs,
  listPublicAccounts,
  recordForgotPasswordRequest,
  resetEmployeePasswordByAdmin,
  revokeEmployeeSessionsByAdmin,
  revokeSessionToken,
  updateAccountAccessByAdmin,
  updateAccountStatusByAdmin,
  updateAuthPolicyByAdmin,
} from './src/server/accountStore';
import {
  connectCentralGoogleAccount,
  disconnectCentralGoogleOrService,
  enqueueIdempotentGoogleOperation,
  getAuthorizedServicesForCaller,
  getSafeGoogleArchitectureSnapshot,
  retryGoogleSyncJob,
  testGoogleConnectionHealth,
  updateGoogleServicePolicy,
} from './src/server/googleIntegrationStore';

import {
  downloadGmailAttachment,
  getGmailNotificationDigest,
  getGmailStatusSnapshot,
  getGmailThreadDetail,
  listGmailAuditLogs,
  listGmailMessages,
  modifyGmailMessage,
  recordEmailToTaskAudit,
  sendGmailMessage,
  updateGmailPolicy,
} from './src/server/gmailService';
import type { GmailAttachmentUpload, GmailFolderId } from './src/utils/gmailIntegration';
import {
  cancelGoogleCalendarEvent,
  createGoogleCalendarEvent,
  getCalendarStatusSnapshot,
  listCalendarAuditLogs,
  listGoogleCalendarEvents,
  updateCalendarPolicy,
  updateGoogleCalendarEvent,
} from './src/server/calendarService';
import type { CalendarEventInput, CalendarPolicyConfig } from './src/utils/calendarIntegration';
import {
  createGoogleDriveFolder,
  downloadGoogleDriveFile,
  getDriveStatusSnapshot,
  listDriveAuditLogs,
  listGoogleDriveFiles,
  setGoogleDriveTrashState,
  shareGoogleDriveFile,
  updateDrivePolicy,
  updateGoogleDriveFile,
  uploadFileToGoogleDrive,
} from './src/server/driveService';
import type { DrivePolicyConfig, DriveShareRole } from './src/utils/driveIntegration';
import {
  createGoogleDocument,
  createGoogleSpreadsheet,
  exportGoogleWorkspaceFile,
  getGoogleDocumentDetail,
  getGoogleSpreadsheetDetail,
  getSheetsDocsStatusSnapshot,
  listGoogleDocuments,
  listGoogleSpreadsheets,
  listSheetsDocsAuditLogs,
  updateGoogleDocumentBody,
  updateGoogleSpreadsheetRange,
  updateSheetsDocsPolicy,
} from './src/server/sheetsDocsService';
import type { SheetsDocsPolicyConfig } from './src/utils/sheetsDocsIntegration';
import {
  createGoogleTask,
  getGoogleTaskLinks,
  getGoogleTasksAuditLogs,
  getGoogleTasksStatus,
  listGoogleTaskLists,
  listGoogleTasks,
  publishApprovedTaskToGoogle,
  retryGoogleTaskLinkSync,
  updateGoogleTask,
  updateGoogleTasksPolicy,
} from './src/server/googleTasksService';
import type {
  GoogleTaskInput,
  GoogleTasksPolicyConfig,
  GoogleTasksStatusFilter,
} from './src/utils/googleTasksIntegration';
import type { TaskRecord } from './src/types/domain';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({ limit: '1mb' });
  const gmailSendJsonParser = express.json({ limit: '15mb' });
  const driveUploadJsonParser = express.json({ limit: '36mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/google/gmail/send') {
      gmailSendJsonParser(req, res, next);
      return;
    }
    if (req.path === '/api/google/drive/upload') {
      driveUploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/auth/config', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: true,
      provider: 'firebase_google',
      superAdminDomain: 'gmail.com',
      companyLoginEnabled: true,
    });
  });

  app.get('/api/auth/policy', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      serverAuthConfigured: true,
      ...getAuthPolicy(),
    });
  });

  app.post('/api/admin/auth/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to update authentication policy.',
      });
      return;
    }
    const result = updateAuthPolicyByAdmin((req.body ?? {}) as Record<string, unknown>, caller);
    res.json({
      ok: result.ok,
      policy: result.policy,
    });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    if (caller.kind === 'firebase_super_admin') {
      res.json({
        ok: true,
        kind: caller.kind,
        employee: null,
        superAdmin: {
          actorId: caller.actorId,
          actorName: caller.actorName,
          email: caller.email,
          role: caller.role,
        },
      });
      return;
    }
    const profile = getOwnAccountProfile(caller);
    if (!profile.ok || !profile.employee) {
      res.status(profile.status ?? 404).json({ ok: false, message: profile.message ?? 'Profile not found.' });
      return;
    }
    res.json({ ok: true, kind: caller.kind, employee: profile.employee });
  });

  app.post('/api/auth/company-login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { loginId?: string; password?: string };
    const result = authenticateCompanyLogin(String(body.loginId ?? ''), String(body.password ?? ''));
    if (!result.ok) {
      res.status(result.status ?? 401).json({
        ok: false,
        code: result.code ?? 'invalid_credentials',
        message: result.message ?? 'Invalid Company Login ID or password.',
      });
      return;
    }
    res.json({
      ok: true,
      session: { access_token: result.sessionToken, expires_at: result.expiresAt },
      employee: result.employee,
      departmentName: result.employee?.departmentName ?? result.employee?.departmentId,
      mustChangePassword: Boolean(result.mustChangePassword),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const match = authHeader ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
    if (match?.[1] && match[1].startsWith('dts.')) {
      revokeSessionToken(match[1]);
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password-request', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { loginId?: string; note?: string };
    const result = recordForgotPasswordRequest(String(body.loginId ?? ''), body.note);
    if (!result.ok) {
      res.status(result.status ?? 403).json({
        ok: false,
        message: result.message ?? 'Password reset requests are disabled.',
      });
      return;
    }
    res.json({
      ok: true,
      message:
        result.message ??
        'If that Company Login ID exists, a password reset request has been logged for your administrator.',
    });
  });

  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required to change your password.' });
      return;
    }
    const body = (req.body ?? {}) as { currentPassword?: string; newPassword?: string };
    const result = changeOwnCompanyPassword(body, caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, mustChangePassword: Boolean(result.mustChangePassword) });
  });

  app.get('/api/admin/accounts/next-id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Authorised administrator sign-in required.' });
      return;
    }
    res.json({ ok: true, nextLoginId: generateNextEmployeeLoginId() });
  });

  app.get('/api/admin/accounts/list', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Authorised administrator sign-in required.' });
      return;
    }
    res.json({ ok: true, accounts: listPublicAccounts() });
  });

  app.post('/api/admin/accounts/create', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Sign in with Super Admin Gmail (hardikgautam.2002@gmail.com) or an admin account to create live Login IDs.',
      });
      return;
    }
    const result = createCompanyAccount((req.body ?? {}) as Record<string, unknown>, caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.status(201).json({ ok: true, employee: result.employee });
  });

  app.post('/api/admin/accounts/reset-password', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Sign in with Super Admin Gmail (hardikgautam.2002@gmail.com) or an admin account to reset passwords.',
      });
      return;
    }
    const result = resetEmployeePasswordByAdmin((req.body ?? {}) as Record<string, unknown>, caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({
      ok: true,
      employee: result.employee,
      sessionsRevoked: result.sessionsRevoked,
      sessionRevocationNote: result.sessionRevocationNote,
    });
  });

  app.post('/api/admin/accounts/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to update account status.',
      });
      return;
    }
    const result = updateAccountStatusByAdmin((req.body ?? {}) as Record<string, unknown>, caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({
      ok: true,
      employee: result.employee,
      sessionsRevoked: result.sessionsRevoked,
      sessionRevocationNote: result.sessionRevocationNote,
    });
  });

  app.post('/api/admin/accounts/update-access', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to update role or department.',
      });
      return;
    }
    const result = updateAccountAccessByAdmin((req.body ?? {}) as Record<string, unknown>, caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, employee: result.employee });
  });

  app.post('/api/admin/accounts/revoke-sessions', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to terminate employee sessions.',
      });
      return;
    }
    const body = (req.body ?? {}) as { employeeId?: string };
    const result = revokeEmployeeSessionsByAdmin(String(body.employeeId ?? ''), caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, revokedCount: result.revokedCount });
  });

  app.get('/api/admin/accounts/audit-logs', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to view login audit logs.',
      });
      return;
    }
    const limit = Number(req.query.limit ?? 60);
    const employeeId =
      typeof req.query.employeeId === 'string' && req.query.employeeId.trim()
        ? req.query.employeeId.trim()
        : undefined;
    res.json({ ok: true, logs: listAuditLogs(limit, employeeId) });
  });

  app.get('/api/storage/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      driveConfigured: Boolean(
        process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL &&
          process.env.GOOGLE_DRIVE_PRIVATE_KEY &&
          process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID
      ),
      rootFolderConfigured: Boolean(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID),
      activeProvider: 'local_preview',
      folderPattern: 'DUSAD TASKPAD/<Department>/<Task ID>',
      maxFileSizeBytes: 25 * 1024 * 1024,
      missingDriveConfig: [
        !process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL ? 'GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL' : null,
        !process.env.GOOGLE_DRIVE_PRIVATE_KEY ? 'GOOGLE_DRIVE_PRIVATE_KEY' : null,
        !process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ? 'GOOGLE_DRIVE_ROOT_FOLDER_ID' : null,
      ].filter(Boolean),
    });
  });

  // ── Phase 35: Centralized Google Integration Architecture (Super Admin controlled) ──

  app.get('/api/google/services/available', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const departmentId =
      typeof req.query.departmentId === 'string' && req.query.departmentId.trim()
        ? req.query.departmentId.trim()
        : undefined;
    res.json({
      ok: true,
      services: getAuthorizedServicesForCaller({ role: caller.role, departmentId }),
    });
  });

  app.get('/api/google/architecture/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Google Integration Center is restricted to Super Admin / Director.',
      });
      return;
    }
    res.json(getSafeGoogleArchitectureSnapshot());
  });

  app.post('/api/google/architecture/connect', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can authorize or connect the central Google account.',
      });
      return;
    }
    const result = connectCentralGoogleAccount(
      (req.body ?? {}) as { email?: string; mfaVerified?: boolean; grantedScopes?: string[] },
      caller
    );
    if (!result.ok) {
      res.status(result.status ?? 400).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({ ok: true, message: result.message, snapshot: getSafeGoogleArchitectureSnapshot() });
  });

  app.post('/api/google/architecture/disconnect', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can disconnect Google integrations.',
      });
      return;
    }
    const body = (req.body ?? {}) as { serviceId?: string };
    const result = disconnectCentralGoogleOrService(
      body.serviceId ? String(body.serviceId).trim() : undefined,
      caller
    );
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, message: result.message, snapshot: getSafeGoogleArchitectureSnapshot() });
  });

  app.post('/api/google/architecture/reconnect', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can reconnect the central Google account.',
      });
      return;
    }
    const body = (req.body ?? {}) as { mfaVerified?: boolean; grantedScopes?: string[] };
    const result = connectCentralGoogleAccount(
      { mfaVerified: Boolean(body.mfaVerified), grantedScopes: body.grantedScopes },
      caller
    );
    if (!result.ok) {
      res.status(result.status ?? 400).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({ ok: true, message: result.message, snapshot: getSafeGoogleArchitectureSnapshot() });
  });

  app.post('/api/google/architecture/test', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({
        ok: false,
        message: 'Authorised administrator sign-in required to test Google connections.',
      });
      return;
    }
    const body = (req.body ?? {}) as { serviceId?: string };
    const out = testGoogleConnectionHealth(
      body.serviceId ? String(body.serviceId).trim() : undefined,
      caller
    );
    if (!out.ok) {
      res.status(out.status ?? 400).json({ ok: false, result: out.result });
      return;
    }
    res.json({ ok: true, result: out.result });
  });

  app.post('/api/google/architecture/services/:serviceId/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can edit Google integration policies.',
      });
      return;
    }
    const result = updateGoogleServicePolicy(
      String(req.params.serviceId ?? ''),
      (req.body ?? {}) as {
        enabled?: boolean;
        allowedRoles?: string[];
        allowedDepartmentIds?: string[];
      },
      caller
    );
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, service: result.service });
  });

  app.post('/api/google/architecture/sync/enqueue', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const result = enqueueIdempotentGoogleOperation(
      (req.body ?? {}) as {
        serviceId?: string;
        operation?: string;
        entityId?: string;
        summary?: string;
        departmentId?: string;
      },
      caller
    );
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.status(result.deduplicated ? 200 : 201).json({
      ok: true,
      deduplicated: Boolean(result.deduplicated),
      job: result.job,
    });
  });

  app.post('/api/google/architecture/sync/:jobId/retry', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can retry failed Google sync jobs.',
      });
      return;
    }
    const result = retryGoogleSyncJob(String(req.params.jobId ?? ''), caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, job: result.job });
  });

  // ── Phase 37: Central Company Gmail Integration (RBAC + Department scoped) ──

  app.get('/api/google/gmail/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    res.json(getGmailStatusSnapshot(caller));
  });

  app.post('/api/google/gmail/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({
        ok: false,
        message: 'Only Super Admin can update company Gmail access permissions.',
      });
      return;
    }
    const result = updateGmailPolicy((req.body ?? {}) as Parameters<typeof updateGmailPolicy>[0], caller);
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, policy: result.policy });
  });

  app.get('/api/google/gmail/audit', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Restricted to Super Admin / Director.' });
      return;
    }
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const out = listGmailAuditLogs(caller, limit);
    if (!out.ok) {
      res.status(out.status ?? 403).json({ ok: false, message: out.message });
      return;
    }
    res.json({ ok: true, logs: out.logs });
  });

  app.get('/api/google/gmail/notifications', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await getGmailNotificationDigest(caller);
    res.json(out);
  });

  app.get('/api/google/gmail/messages', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const validFolders: readonly GmailFolderId[] = [
      'inbox',
      'sent',
      'drafts',
      'starred',
      'unread',
      'archived',
      'trash',
    ];
    const folderRaw = typeof req.query.folder === 'string' ? req.query.folder : 'inbox';
    const folder: GmailFolderId = validFolders.includes(folderRaw as GmailFolderId)
      ? (folderRaw as GmailFolderId)
      : 'inbox';
    const out = await listGmailMessages(
      {
        folder,
        query: typeof req.query.q === 'string' ? req.query.q : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        subject: typeof req.query.subject === 'string' ? req.query.subject : undefined,
        dateAfter: typeof req.query.after === 'string' ? req.query.after : undefined,
        dateBefore: typeof req.query.before === 'string' ? req.query.before : undefined,
        pageToken: typeof req.query.pageToken === 'string' ? req.query.pageToken : undefined,
      },
      caller
    );
    if (!out.ok) {
      res.status(out.status ?? 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/gmail/messages/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await getGmailThreadDetail(String(req.params.id ?? ''), caller);
    if (!out.ok) {
      res.status(out.status ?? 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/gmail/messages/:id/attachments/:attachmentId', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const filenameHint = typeof req.query.filename === 'string' ? req.query.filename : 'attachment';
    const out = await downloadGmailAttachment(
      String(req.params.id ?? ''),
      String(req.params.attachmentId ?? ''),
      filenameHint,
      caller
    );
    if (!out.ok || !('buffer' in out) || !out.buffer) {
      res.status(out.status ?? 400).json({ ok: false, message: 'message' in out ? out.message : 'Download failed.' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.buffer);
  });

  app.post('/api/google/gmail/send', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as {
      mode?: 'compose' | 'reply' | 'forward';
      to?: string;
      cc?: string;
      subject?: string;
      bodyText?: string;
      threadId?: string;
      inReplyTo?: string;
      references?: string;
      attachments?: GmailAttachmentUpload[];
    };
    const out = await sendGmailMessage(body, caller);
    if (!out.ok) {
      res.status(out.status ?? 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/gmail/messages/:id/modify', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const actionRaw = String((req.body ?? {}).action ?? '');
    const allowedActions = ['mark_read', 'mark_unread', 'archive', 'trash'] as const;
    if (!allowedActions.includes(actionRaw as (typeof allowedActions)[number])) {
      res.status(400).json({ ok: false, message: 'Invalid email action.' });
      return;
    }
    const out = await modifyGmailMessage(
      String(req.params.id ?? ''),
      actionRaw as (typeof allowedActions)[number],
      caller
    );
    if (!out.ok) {
      res.status(out.status ?? 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/gmail/messages/:id/to-task', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const subject = String((req.body ?? {}).subject ?? '');
    const out = recordEmailToTaskAudit(String(req.params.id ?? ''), subject, caller);
    if (!out.ok) {
      res.status('status' in out ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  // ── Phase 38: Central Google Calendar Integration (Asia/Kolkata, RBAC, conflict-safe) ──

  app.get('/api/google/calendar/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    res.json(getCalendarStatusSnapshot(caller));
  });

  app.post('/api/google/calendar/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({ ok: false, message: 'Only Super Admin can update Calendar policies.' });
      return;
    }
    const out = updateCalendarPolicy((req.body ?? {}) as Partial<CalendarPolicyConfig>, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/calendar/audit', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Restricted to Super Admin / Director.' });
      return;
    }
    const out = listCalendarAuditLogs(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/calendar/events', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await listGoogleCalendarEvents(
      {
        timeMin: typeof req.query.timeMin === 'string' ? req.query.timeMin : undefined,
        timeMax: typeof req.query.timeMax === 'string' ? req.query.timeMax : undefined,
        query: typeof req.query.q === 'string' ? req.query.q : undefined,
      },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/calendar/events', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await createGoogleCalendarEvent((req.body ?? {}) as CalendarEventInput, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.put('/api/google/calendar/events/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await updateGoogleCalendarEvent(
      String(req.params.id ?? ''),
      (req.body ?? {}) as CalendarEventInput & { expectedEtag?: string | null; expectedUpdatedAt?: string | null },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.delete('/api/google/calendar/events/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await cancelGoogleCalendarEvent(String(req.params.id ?? ''), caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  // -------------------------------------------------------------------------
  // Phase 39: Google Drive Integration Proxy Routes
  // -------------------------------------------------------------------------

  app.get('/api/google/drive/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    res.json(getDriveStatusSnapshot(caller));
  });

  app.post('/api/google/drive/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({ ok: false, message: 'Only Super Admin can update Drive policies.' });
      return;
    }
    const out = updateDrivePolicy((req.body ?? {}) as Partial<DrivePolicyConfig>, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/drive/audit', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Restricted to Super Admin / Director.' });
      return;
    }
    const out = listDriveAuditLogs(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/drive/files', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await listGoogleDriveFiles(
      {
        folderId: typeof req.query.folderId === 'string' ? req.query.folderId : undefined,
        query: typeof req.query.q === 'string' ? req.query.q : undefined,
        trashed: req.query.trashed === 'true',
      },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/drive/folders', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await createGoogleDriveFolder(
      (req.body ?? {}) as { name?: string; parentId?: string | null },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.post('/api/google/drive/upload', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await uploadFileToGoogleDrive(
      (req.body ?? {}) as {
        fileName?: string;
        mimeType?: string;
        base64Content?: string;
        parentId?: string | null;
      },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.get('/api/google/drive/files/:id/download', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await downloadGoogleDriveFile(String(req.params.id ?? ''), caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.setHeader('Content-Type', out.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${out.fileName.replace(/["\\\r\n]/g, '_')}"`
    );
    res.send(out.buffer);
  });

  app.patch('/api/google/drive/files/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await updateGoogleDriveFile(
      String(req.params.id ?? ''),
      (req.body ?? {}) as { name?: string; targetParentId?: string | null },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/drive/files/:id/share', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await shareGoogleDriveFile(
      String(req.params.id ?? ''),
      (req.body ?? {}) as { email?: string; role?: DriveShareRole },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.delete('/api/google/drive/files/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await setGoogleDriveTrashState(String(req.params.id ?? ''), true, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/drive/files/:id/restore', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await setGoogleDriveTrashState(String(req.params.id ?? ''), false, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  // -------------------------------------------------------------------------
  // Phase 40: Google Sheets & Google Docs Integration Proxy Routes
  // -------------------------------------------------------------------------

  app.get('/api/google/workspace-docs/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    res.json(getSheetsDocsStatusSnapshot(caller));
  });

  app.post('/api/google/workspace-docs/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || caller.role !== 'super_admin') {
      res.status(403).json({ ok: false, message: 'Only Super Admin can update Sheets & Docs policies.' });
      return;
    }
    const out = updateSheetsDocsPolicy((req.body ?? {}) as Partial<SheetsDocsPolicyConfig>, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/workspace-docs/audit', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller || !isAdminCaller(caller)) {
      res.status(403).json({ ok: false, message: 'Restricted to Super Admin / Director.' });
      return;
    }
    const out = listSheetsDocsAuditLogs(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/sheets/list', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await listGoogleSpreadsheets(
      typeof req.query.q === 'string' ? req.query.q : undefined,
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/sheets/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await getGoogleSpreadsheetDetail(
      String(req.params.id ?? ''),
      {
        sheetName: typeof req.query.sheet === 'string' ? req.query.sheet : undefined,
        renderOption: req.query.render === 'FORMULA' ? 'FORMULA' : 'FORMATTED_VALUE',
      },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/sheets', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as { title?: string };
    const out = await createGoogleSpreadsheet(String(body.title ?? ''), caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.put('/api/google/sheets/:id/values', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await updateGoogleSpreadsheetRange(
      String(req.params.id ?? ''),
      (req.body ?? {}) as { range?: string; values?: string[][]; expectedModifiedTime?: string | null },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/sheets/:id/export', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'pdf';
    const out = await exportGoogleWorkspaceFile(String(req.params.id ?? ''), 'sheets', format, caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.setHeader('Content-Type', out.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${out.fileName}"`);
    res.send(out.buffer);
  });

  app.get('/api/google/docs/list', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await listGoogleDocuments(
      typeof req.query.q === 'string' ? req.query.q : undefined,
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/docs/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await getGoogleDocumentDetail(String(req.params.id ?? ''), caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/docs', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as { title?: string };
    const out = await createGoogleDocument(String(body.title ?? ''), caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.put('/api/google/docs/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await updateGoogleDocumentBody(
      String(req.params.id ?? ''),
      (req.body ?? {}) as { text?: string; currentEndIndex?: number; expectedModifiedTime?: string | null },
      caller
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/docs/:id/export', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await exportGoogleWorkspaceFile(String(req.params.id ?? ''), 'docs', 'pdf', caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.setHeader('Content-Type', out.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${out.fileName}"`);
    res.send(out.buffer);
  });

  // ── Phase 41: Google Tasks Integration Routes ──────────────────────────────
  app.get('/api/google/tasks/status', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    res.json(getGoogleTasksStatus(caller));
  });

  app.post('/api/google/tasks/policy', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = updateGoogleTasksPolicy(caller, (req.body ?? {}) as Partial<GoogleTasksPolicyConfig>);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/tasks/audit', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = getGoogleTasksAuditLogs(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/tasks/links', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = getGoogleTaskLinks(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 403).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/tasks/lists', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await listGoogleTaskLists(caller);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.get('/api/google/tasks/items', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const listId = String(req.query.listId ?? '');
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const rawStatus = String(req.query.status ?? 'all');
    const statusFilter: GoogleTasksStatusFilter =
      rawStatus === 'pending' || rawStatus === 'completed' ? rawStatus : 'all';
    const out = await listGoogleTasks(caller, { listId, query, statusFilter });
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/tasks/items', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await createGoogleTask(caller, (req.body ?? {}) as Partial<GoogleTaskInput>);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(201).json(out);
  });

  app.patch('/api/google/tasks/items/:id', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await updateGoogleTask(
      caller,
      String(req.params.id ?? ''),
      (req.body ?? {}) as {
        listId?: string;
        title?: string;
        notes?: string;
        dueDate?: string | null;
        status?: 'needsAction' | 'completed';
      }
    );
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.post('/api/google/tasks/publish', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as { listId?: string; task?: Partial<TaskRecord> };
    const out = await publishApprovedTaskToGoogle(caller, body);
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.status(out.alreadyLinked ? 200 : 201).json(out);
  });

  app.post('/api/google/tasks/links/:taskpadTaskId/retry', async (req: Request, res: Response) => {
    const caller = await authenticateRequest(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ ok: false, message: 'Sign in required.' });
      return;
    }
    const out = await retryGoogleTaskLinkSync(caller, String(req.params.taskpadTaskId ?? ''));
    if (!out.ok) {
      res.status(('status' in out && typeof out.status === 'number') ? out.status : 400).json(out);
      return;
    }
    res.json(out);
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, message: 'API route not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // HMR is disabled behind the preview proxy; keep Vite's real client helpers
    // (updateStyle, removeStyle, createHotContext, ErrorOverlay) without opening
    // a WebSocket that gets closed without opening and triggers an unhandled rejection.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR disabled */')
          .replace('setupForwardConsoleHandler(transport, forwardConsole);', '/* console forward disabled */');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`DUSAD TASKPAD server listening at http://${HOST}:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start DUSAD TASKPAD server:', err);
  process.exit(1);
});
