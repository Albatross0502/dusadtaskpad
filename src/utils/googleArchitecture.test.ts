import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { VerifiedCaller } from '../server/accountStore';
import {
  connectCentralGoogleAccount,
  disconnectCentralGoogleOrService,
  enqueueIdempotentGoogleOperation,
  getAuthorizedServicesForCaller,
  getSafeGoogleArchitectureSnapshot,
  markGoogleSyncJobFailed,
  retryGoogleSyncJob,
  testGoogleConnectionHealth,
  updateGoogleServicePolicy,
} from '../server/googleIntegrationStore';
import {
  CENTRAL_COMPANY_GOOGLE_EMAIL,
  GOOGLE_SERVICE_DEFINITIONS,
  buildGoogleIdempotencyKey,
  canManageGoogleIntegrations,
  canUseGoogleService,
  canViewGoogleIntegrationCenter,
  computeGoogleRetryBackoffMs,
  isServiceAvailableForAccount,
  redactSensitiveFields,
  stripSensitiveKeys,
} from './googleArchitecture';

let tempDir = '';
const prevEnv: Record<string, string | undefined> = {};

const superAdminCaller: VerifiedCaller = {
  kind: 'firebase_super_admin',
  actorId: 'demo-admin',
  actorName: 'Hardik Gautam',
  role: 'super_admin',
  email: CENTRAL_COMPANY_GOOGLE_EMAIL,
};

const employeeCaller: VerifiedCaller = {
  kind: 'company_session',
  actorId: 'EMP-101',
  actorName: 'Aarav Sharma',
  role: 'employee',
  employeeId: 'EMP-101',
  loginId: 'DUSAD101',
};

describe('Phase 35 — Centralized Google Integration Architecture', () => {
  before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dusad-p35-test-'));
    prevEnv.DUSAD_DATA_DIR = process.env.DUSAD_DATA_DIR;
    prevEnv.GOOGLE_OAUTH_CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID;
    prevEnv.GOOGLE_OAUTH_CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    prevEnv.GOOGLE_OAUTH_REFRESH_TOKEN = process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
    process.env.DUSAD_DATA_DIR = tempDir;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
  });

  after(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('registers all 12 planned Google services and flags Workspace-only APIs honestly on consumer Gmail', () => {
    assert.equal(GOOGLE_SERVICE_DEFINITIONS.length, 12);
    const adminSdk = isServiceAvailableForAccount('admin_sdk', CENTRAL_COMPANY_GOOGLE_EMAIL);
    assert.equal(adminSdk.available, false);
    const chat = isServiceAvailableForAccount('chat', CENTRAL_COMPANY_GOOGLE_EMAIL);
    assert.equal(chat.available, false);
    const drive = isServiceAvailableForAccount('drive', CENTRAL_COMPANY_GOOGLE_EMAIL);
    assert.equal(drive.available, true);
    const sheets = isServiceAvailableForAccount('sheets', CENTRAL_COMPANY_GOOGLE_EMAIL);
    assert.equal(sheets.available, true);
  });

  it('blocks non-super_admin from managing integrations, wrong Gmail accounts, and missing MFA', () => {
    assert.equal(canManageGoogleIntegrations('super_admin'), true);
    assert.equal(canManageGoogleIntegrations('director'), false);
    assert.equal(canManageGoogleIntegrations('employee'), false);
    assert.equal(canViewGoogleIntegrationCenter('employee'), false);

    const empConnect = connectCentralGoogleAccount(
      { email: CENTRAL_COMPANY_GOOGLE_EMAIL, mfaVerified: true },
      employeeCaller
    );
    assert.equal(empConnect.ok, false);
    assert.equal(empConnect.status, 403);

    const wrongEmail = connectCentralGoogleAccount(
      { email: 'someone.else@gmail.com', mfaVerified: true },
      superAdminCaller
    );
    assert.equal(wrongEmail.ok, false);
    assert.equal(wrongEmail.status, 403);

    const noMfa = connectCentralGoogleAccount(
      { email: CENTRAL_COMPANY_GOOGLE_EMAIL, mfaVerified: false },
      superAdminCaller
    );
    assert.equal(noMfa.ok, false);
    assert.equal(noMfa.code, 'mfa_required');
  });

  it('never fakes a live connection when backend credentials are missing, and connects cleanly once env exists', () => {
    const missingCreds = connectCentralGoogleAccount(
      { email: CENTRAL_COMPANY_GOOGLE_EMAIL, mfaVerified: true },
      superAdminCaller
    );
    assert.equal(missingCreds.ok, false);
    assert.equal(missingCreds.code, 'backend_credentials_missing');
    assert.equal(getSafeGoogleArchitectureSnapshot().centralAccount.status, 'disconnected');

    process.env.GOOGLE_OAUTH_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'test-client-secret';
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN = 'test-refresh-token';

    const connected = connectCentralGoogleAccount(
      { email: CENTRAL_COMPANY_GOOGLE_EMAIL, mfaVerified: true },
      superAdminCaller
    );
    assert.equal(connected.ok, true);

    const snap = getSafeGoogleArchitectureSnapshot();
    assert.equal(snap.centralAccount.status, 'connected');
    assert.equal(snap.summary.connectedCount, 2); // drive + sheets enabled by default
    const serialized = JSON.stringify(snap);
    assert.doesNotMatch(serialized, /test-client-secret/);
    assert.doesNotMatch(serialized, /test-refresh-token/);
  });

  it('enforces role/department policies and keeps employee available-services free of credentials', () => {
    assert.equal(
      canUseGoogleService({
        role: 'employee',
        departmentId: 'DEPT-OPS',
        serviceEnabled: true,
        allowedRoles: ['super_admin', 'employee'],
        allowedDepartmentIds: ['DEPT-ACCOUNTS'],
      }),
      false
    );

    const policyBlock = updateGoogleServicePolicy('admin_sdk', { enabled: true }, superAdminCaller);
    assert.equal(policyBlock.ok, false);
    assert.equal(policyBlock.status, 400);

    const empServices = getAuthorizedServicesForCaller({ role: 'employee', departmentId: 'DEPT-OPS' });
    assert.equal(empServices.length, 12);
    assert.equal(empServices.find((s) => s.id === 'drive')?.available, true);
    assert.equal(empServices.find((s) => s.id === 'gmail')?.available, false);
    const json = JSON.stringify(empServices);
    assert.doesNotMatch(json, /hardikgautam|scope|token|secret/i);
  });

  it('deduplicates sync operations by idempotencyKey, applies exponential backoff, and supports safe retry', () => {
    const key1 = buildGoogleIdempotencyKey({ serviceId: 'drive', operation: 'upload', entityId: 'TSK-1' });
    const key2 = buildGoogleIdempotencyKey({ serviceId: 'drive', operation: 'upload', entityId: 'tsk-1' });
    assert.equal(key1, key2);
    assert.equal(computeGoogleRetryBackoffMs(1), 5000);
    assert.equal(computeGoogleRetryBackoffMs(2), 10000);
    assert.equal(computeGoogleRetryBackoffMs(20), 600000);

    const unauthorized = enqueueIdempotentGoogleOperation(
      { serviceId: 'gmail', operation: 'read_inbox', entityId: 'REQ-1' },
      employeeCaller
    );
    assert.equal(unauthorized.ok, false);
    assert.equal(unauthorized.status, 403);

    const first = enqueueIdempotentGoogleOperation(
      { serviceId: 'drive', operation: 'upload_file', entityId: 'TSK-101', summary: 'Invoice PDF' },
      employeeCaller
    );
    assert.equal(first.ok, true);
    assert.equal(first.deduplicated, false);
    assert.ok(first.job);

    const dup = enqueueIdempotentGoogleOperation(
      { serviceId: 'drive', operation: 'upload_file', entityId: 'TSK-101', summary: 'Invoice PDF' },
      employeeCaller
    );
    assert.equal(dup.ok, true);
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.job?.id, first.job.id);

    const failed = markGoogleSyncJobFailed(first.job.id, 'Network timeout ya29.secretTokenValue123', superAdminCaller);
    assert.equal(failed.ok, true);
    assert.equal(failed.job?.status, 'failed');
    assert.doesNotMatch(failed.job?.lastError ?? '', /ya29\.secretTokenValue123/);

    const empRetry = retryGoogleSyncJob(first.job.id, employeeCaller);
    assert.equal(empRetry.ok, false);
    assert.equal(empRetry.status, 403);

    const retried = retryGoogleSyncJob(first.job.id, superAdminCaller);
    assert.equal(retried.ok, true);
    assert.equal(retried.job?.status, 'pending');
  });

  it('isolates modular service disconnects and strips sensitive fields from logs', () => {
    const disc = disconnectCentralGoogleOrService('sheets', superAdminCaller);
    assert.equal(disc.ok, true);

    const snap = getSafeGoogleArchitectureSnapshot();
    assert.equal(snap.services.find((s) => s.id === 'sheets')?.status, 'disconnected');
    assert.equal(snap.services.find((s) => s.id === 'drive')?.status, 'connected');

    const health = testGoogleConnectionHealth('drive', superAdminCaller);
    assert.equal(health.ok, true);
    assert.equal(health.result?.healthy, true);

    const stripped = stripSensitiveKeys({
      name: 'ok',
      accessToken: 'ya29.abc',
      clientSecret: 'xyz',
      note: 'Bearer mySecretTokenValue',
    });
    assert.equal('accessToken' in stripped, false);
    assert.equal('clientSecret' in stripped, false);
    assert.equal(redactSensitiveFields('Bearer abc123'), 'Bearer [REDACTED]');
  });
});
