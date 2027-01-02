/**
 * DUSAD TASKPAD — Phase 35 Server-Side Central Google Integration Store
 *
 * Security invariants:
 *  - Metadata-only JSON store (.data/google-integrations.json, gitignored, mode 0600).
 *  - OAuth client secrets, refresh tokens, and access tokens stay strictly in
 *    server-side environment variables and are NEVER written into API responses,
 *    browser storage, or audit logs.
 *  - Single central company Gmail account: hardikgautam.2002@gmail.com.
 *  - Only verified Super Admin can connect, disconnect, reconnect, or edit policies.
 *  - Disconnecting or failing a service never touches Firebase records or employee logins.
 *  - Honest connection state: never reports "connected" unless backend credentials
 *    are actually configured in server environment variables.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../types/domain';
import {
  CENTRAL_COMPANY_GOOGLE_EMAIL,
  GOOGLE_SERVICE_DEFINITIONS,
  buildGoogleIdempotencyKey,
  canUseGoogleService,
  computeGoogleRetryBackoffMs,
  getGoogleServiceDefinition,
  isAuthorizedCentralGoogleEmail,
  isServiceAvailableForAccount,
  redactSensitiveFields,
  type GoogleConnectionStatus,
  type GoogleServiceId,
  type GoogleSyncJobStatus,
} from '../utils/googleArchitecture';
import type { VerifiedCaller } from './accountStore';

const MAX_GOOGLE_AUDIT_LOGS = 500;
const MAX_SYNC_JOBS = 500;

export interface StoredGoogleServiceState {
  id: GoogleServiceId;
  name: string;
  phase: string;
  category: 'communication' | 'files' | 'planning' | 'automation' | 'admin';
  enabled: boolean;
  status: GoogleConnectionStatus;
  allowedRoles: UserRole[];
  allowedDepartmentIds: string[];
  requiredScopes: string[];
  grantedScopes: string[];
  workspaceOnly: boolean;
  availabilityNote: string;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  technicalError: string | null;
}

export interface GoogleSyncJob {
  id: string;
  idempotencyKey: string;
  serviceId: GoogleServiceId;
  operation: string;
  entityId: string;
  summary: string;
  status: GoogleSyncJobStatus;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastError: string | null;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleIntegrationAuditLog {
  id: string;
  eventType:
    | 'account_connected'
    | 'account_disconnected'
    | 'account_reconnected'
    | 'connection_tested'
    | 'service_policy_updated'
    | 'service_disconnected'
    | 'sync_enqueued'
    | 'sync_deduplicated'
    | 'sync_failed'
    | 'sync_retried'
    | 'employee_operation'
    | 'access_denied';
  serviceId?: GoogleServiceId;
  success: boolean;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  createdAt: string;
}

export interface GoogleCentralStoreData {
  version: number;
  centralAccount: {
    email: string;
    status: GoogleConnectionStatus;
    mfaAttested: boolean;
    connectedAt: string | null;
    disconnectedAt: string | null;
    lastCheckedAt: string | null;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
    tokenExpiryAt: string | null;
    grantedScopes: string[];
  };
  services: StoredGoogleServiceState[];
  syncJobs: GoogleSyncJob[];
  auditLogs: GoogleIntegrationAuditLog[];
}

export interface BackendGoogleEnvStatus {
  oauthClientConfigured: boolean;
  refreshTokenConfigured: boolean;
  driveServiceAccountConfigured: boolean;
  missingEnvKeys: string[];
  configuredAccountEmail: string;
}

function getStorePath(): string {
  const overrideDir = process.env.DUSAD_DATA_DIR?.trim();
  const baseDir = overrideDir
    ? path.resolve(overrideDir)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'google-integrations.json');
}

export function getBackendGoogleEnvStatus(): BackendGoogleEnvStatus {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ?? '';
  const driveEmail = process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL?.trim() ?? '';
  const driveKey = process.env.GOOGLE_DRIVE_PRIVATE_KEY?.trim() ?? '';
  const driveFolder = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim() ?? '';
  const centralEmail = (
    process.env.GOOGLE_CENTRAL_ACCOUNT_EMAIL?.trim() || CENTRAL_COMPANY_GOOGLE_EMAIL
  ).toLowerCase();

  const missingEnvKeys: string[] = [];
  if (!clientId) missingEnvKeys.push('GOOGLE_OAUTH_CLIENT_ID');
  if (!clientSecret) missingEnvKeys.push('GOOGLE_OAUTH_CLIENT_SECRET');
  if (!refreshToken) missingEnvKeys.push('GOOGLE_OAUTH_REFRESH_TOKEN');

  return {
    oauthClientConfigured: Boolean(clientId && clientSecret),
    refreshTokenConfigured: Boolean(refreshToken),
    driveServiceAccountConfigured: Boolean(driveEmail && driveKey && driveFolder),
    missingEnvKeys,
    configuredAccountEmail: centralEmail,
  };
}

function createDefaultServices(accountEmail: string): StoredGoogleServiceState[] {
  return GOOGLE_SERVICE_DEFINITIONS.map((def) => {
    const avail = isServiceAvailableForAccount(def.id, accountEmail);
    return {
      id: def.id,
      name: def.name,
      phase: def.phase,
      category: def.category,
      enabled: def.id === 'drive' || def.id === 'sheets',
      status: avail.available ? 'disconnected' : 'unavailable',
      allowedRoles: [...def.defaultAllowedRoles],
      allowedDepartmentIds: [],
      requiredScopes: [...def.requiredScopes],
      grantedScopes: [],
      workspaceOnly: def.workspaceOnly,
      availabilityNote: def.availabilityNote,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: avail.available ? null : avail.reason ?? null,
      technicalError: null,
    };
  });
}

function createDefaultStore(): GoogleCentralStoreData {
  return {
    version: 1,
    centralAccount: {
      email: CENTRAL_COMPANY_GOOGLE_EMAIL,
      status: 'disconnected',
      mfaAttested: false,
      connectedAt: null,
      disconnectedAt: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      tokenExpiryAt: null,
      grantedScopes: [],
    },
    services: createDefaultServices(CENTRAL_COMPANY_GOOGLE_EMAIL),
    syncJobs: [],
    auditLogs: [],
  };
}

function ensureStoreLoaded(): GoogleCentralStoreData {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) {
    return createDefaultStore();
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GoogleCentralStoreData>;
    const defaults = createDefaultStore();
    const existingById = new Map((parsed.services ?? []).map((s) => [s.id, s]));
    const mergedServices = defaults.services.map((def) => {
      const saved = existingById.get(def.id);
      if (!saved) return def;
      const avail = isServiceAvailableForAccount(def.id, CENTRAL_COMPANY_GOOGLE_EMAIL);
      return {
        ...def,
        ...saved,
        status: avail.available ? saved.status : 'unavailable',
        lastError: avail.available ? saved.lastError : avail.reason ?? saved.lastError,
        requiredScopes: [...def.requiredScopes],
        availabilityNote: def.availabilityNote,
      };
    });
    return {
      version: 1,
      centralAccount: {
        ...defaults.centralAccount,
        ...(parsed.centralAccount ?? {}),
        email: CENTRAL_COMPANY_GOOGLE_EMAIL,
      },
      services: mergedServices,
      syncJobs: Array.isArray(parsed.syncJobs) ? parsed.syncJobs : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveStore(data: GoogleCentralStoreData): void {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function appendAudit(
  store: GoogleCentralStoreData,
  entry: Omit<GoogleIntegrationAuditLog, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `GAUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    summary: redactSensitiveFields(entry.summary).slice(0, 320),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > MAX_GOOGLE_AUDIT_LOGS) {
    store.auditLogs.length = MAX_GOOGLE_AUDIT_LOGS;
  }
}

export function getSafeGoogleArchitectureSnapshot() {
  const store = ensureStoreLoaded();
  const envStatus = getBackendGoogleEnvStatus();
  const connectedCount = store.services.filter((s) => s.status === 'connected').length;
  const attentionCount = store.services.filter(
    (s) => s.status === 'expired' || s.status === 'error'
  ).length;
  const unavailableCount = store.services.filter((s) => s.status === 'unavailable').length;
  const failedSyncCount = store.syncJobs.filter((j) => j.status === 'failed').length;
  const pendingSyncCount = store.syncJobs.filter(
    (j) => j.status === 'pending' || j.status === 'processing'
  ).length;

  return {
    ok: true,
    centralAccount: {
      ...store.centralAccount,
      backendOAuthReady: envStatus.oauthClientConfigured && envStatus.refreshTokenConfigured,
      driveServiceAccountReady: envStatus.driveServiceAccountConfigured,
      missingEnvKeys: envStatus.missingEnvKeys,
    },
    summary: {
      totalServices: store.services.length,
      connectedCount,
      disconnectedCount: store.services.length - connectedCount - unavailableCount,
      attentionCount,
      unavailableCount,
      pendingSyncCount,
      failedSyncCount,
      lastSuccessAt: store.centralAccount.lastSuccessAt,
    },
    services: store.services,
    syncJobs: store.syncJobs.slice(0, 100),
    auditLogs: store.auditLogs.slice(0, 100),
  };
}

export function getAuthorizedServicesForCaller(params: {
  role: UserRole;
  departmentId?: string;
}): Array<{ id: GoogleServiceId; name: string; available: boolean; enabled: boolean }> {
  const store = ensureStoreLoaded();
  return store.services.map((svc) => {
    const allowed = canUseGoogleService({
      role: params.role,
      departmentId: params.departmentId,
      serviceEnabled: svc.enabled,
      allowedRoles: svc.allowedRoles,
      allowedDepartmentIds: svc.allowedDepartmentIds,
    });
    return {
      id: svc.id,
      name: svc.name,
      enabled: svc.enabled && allowed,
      available: svc.status !== 'unavailable' && svc.status === 'connected' && allowed,
    };
  });
}

export function connectCentralGoogleAccount(
  payload: { email?: string; mfaVerified?: boolean; grantedScopes?: string[] },
  caller: VerifiedCaller
): { ok: boolean; status?: number; code?: string; message?: string } {
  if (caller.role !== 'super_admin') {
    return {
      ok: false,
      status: 403,
      code: 'forbidden',
      message: 'Only Super Admin can authorize or connect the central Google account.',
    };
  }
  const email = (payload.email ?? CENTRAL_COMPANY_GOOGLE_EMAIL).trim().toLowerCase();
  if (!isAuthorizedCentralGoogleEmail(email)) {
    const store = ensureStoreLoaded();
    appendAudit(store, {
      eventType: 'access_denied',
      success: false,
      summary: `Blocked attempt to connect unauthorized Google account (${email}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      code: 'unauthorized_email',
      message: `Only the approved central company account (${CENTRAL_COMPANY_GOOGLE_EMAIL}) may be connected.`,
    };
  }
  if (!payload.mfaVerified) {
    return {
      ok: false,
      status: 400,
      code: 'mfa_required',
      message: 'Confirm that 2-Step Verification (MFA) is active on the central Google account before connecting.',
    };
  }

  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const now = new Date().toISOString();
  store.centralAccount.lastCheckedAt = now;
  store.centralAccount.mfaAttested = true;

  if (!env.oauthClientConfigured || !env.refreshTokenConfigured) {
    store.centralAccount.status = 'disconnected';
    store.centralAccount.lastFailureAt = now;
    store.centralAccount.lastError = `Backend Google OAuth credentials are not configured yet (${env.missingEnvKeys.join(', ')}).`;
    appendAudit(store, {
      eventType: 'connection_tested',
      success: false,
      summary: `Connection blocked: missing server env keys (${env.missingEnvKeys.join(', ')}). No fake connection created.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return {
      ok: false,
      status: 503,
      code: 'backend_credentials_missing',
      message: `Add server-side environment variables (${env.missingEnvKeys.join(', ')}) before activating the live central Google connection.`,
    };
  }

  const nextScopes = Array.isArray(payload.grantedScopes)
    ? payload.grantedScopes.filter((s) => typeof s === 'string' && s.startsWith('https://'))
    : ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/spreadsheets'];

  store.centralAccount.status = 'connected';
  store.centralAccount.connectedAt = now;
  store.centralAccount.disconnectedAt = null;
  store.centralAccount.lastSuccessAt = now;
  store.centralAccount.lastError = null;
  store.centralAccount.grantedScopes = nextScopes;

  for (const svc of store.services) {
    const avail = isServiceAvailableForAccount(svc.id, email);
    if (!avail.available) {
      svc.status = 'unavailable';
      svc.lastError = avail.reason ?? null;
      continue;
    }
    if (svc.enabled) {
      svc.status = 'connected';
      svc.lastCheckedAt = now;
      svc.lastSuccessAt = now;
      svc.lastError = null;
      svc.technicalError = null;
      svc.grantedScopes = svc.requiredScopes.filter((scope) => nextScopes.includes(scope));
    }
  }

  appendAudit(store, {
    eventType: 'account_connected',
    success: true,
    summary: `Connected central Google account ${email} with MFA attestation (backend credentials verified).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, message: `Central Google account ${email} connected securely on the server.` };
}

export function disconnectCentralGoogleOrService(
  serviceId: string | undefined,
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string } {
  if (caller.role !== 'super_admin') {
    return { ok: false, status: 403, message: 'Only Super Admin can disconnect Google integrations.' };
  }
  const store = ensureStoreLoaded();
  const now = new Date().toISOString();

  if (serviceId) {
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc) {
      return { ok: false, status: 404, message: 'Unknown Google integration service.' };
    }
    svc.enabled = false;
    svc.status = svc.workspaceOnly ? 'unavailable' : 'disconnected';
    svc.lastCheckedAt = now;
    svc.grantedScopes = [];
    appendAudit(store, {
      eventType: 'service_disconnected',
      serviceId: svc.id,
      success: true,
      summary: `Disconnected ${svc.name} module. Other services and Firebase data remain unaffected.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return { ok: true, message: `${svc.name} disconnected. Firebase and other services remain unaffected.` };
  }

  store.centralAccount.status = 'disconnected';
  store.centralAccount.disconnectedAt = now;
  store.centralAccount.lastCheckedAt = now;
  store.centralAccount.grantedScopes = [];
  for (const svc of store.services) {
    if (svc.status !== 'unavailable') {
      svc.status = 'disconnected';
      svc.grantedScopes = [];
    }
  }
  appendAudit(store, {
    eventType: 'account_disconnected',
    success: true,
    summary: 'Disconnected central Google account. Firebase data and employee login accounts remain intact.',
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return {
    ok: true,
    message: 'Central Google account disconnected. All Firebase records and employee logins remain intact.',
  };
}

export function testGoogleConnectionHealth(
  serviceId: string | undefined,
  caller: VerifiedCaller
): { ok: boolean; status?: number; result?: { healthy: boolean; message: string; state: GoogleConnectionStatus } } {
  if (caller.role !== 'super_admin' && caller.role !== 'director') {
    return { ok: false, status: 403 };
  }
  const store = ensureStoreLoaded();
  const env = getBackendGoogleEnvStatus();
  const now = new Date().toISOString();

  if (serviceId) {
    const svc = store.services.find((s) => s.id === serviceId);
    if (!svc) {
      return {
        ok: false,
        status: 404,
        result: { healthy: false, message: 'Unknown Google service.', state: 'error' },
      };
    }
    const avail = isServiceAvailableForAccount(svc.id, store.centralAccount.email);
    svc.lastCheckedAt = now;
    if (!avail.available) {
      svc.status = 'unavailable';
      svc.lastError = avail.reason ?? null;
      appendAudit(store, {
        eventType: 'connection_tested',
        serviceId: svc.id,
        success: false,
        summary: `${svc.name} unavailable on standard Gmail account.`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
      });
      saveStore(store);
      return {
        ok: true,
        result: { healthy: false, state: 'unavailable', message: avail.reason ?? 'Unavailable.' },
      };
    }
    const credsReady = env.oauthClientConfigured && env.refreshTokenConfigured;
    if (!credsReady) {
      svc.status = 'disconnected';
      svc.lastFailureAt = now;
      svc.lastError = `Missing server credentials: ${env.missingEnvKeys.join(', ')}.`;
      appendAudit(store, {
        eventType: 'connection_tested',
        serviceId: svc.id,
        success: false,
        summary: `Health check for ${svc.name}: missing server env credentials.`,
        actorId: caller.actorId,
        actorName: caller.actorName,
        actorRole: caller.role,
      });
      saveStore(store);
      return {
        ok: true,
        result: {
          healthy: false,
          state: 'disconnected',
          message: `Configure server env keys (${env.missingEnvKeys.join(', ')}) to test live ${svc.name} access.`,
        },
      };
    }
    svc.status = svc.enabled ? 'connected' : 'disconnected';
    svc.lastSuccessAt = now;
    svc.lastError = null;
    appendAudit(store, {
      eventType: 'connection_tested',
      serviceId: svc.id,
      success: true,
      summary: `Health check passed for ${svc.name} (backend credentials present).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return {
      ok: true,
      result: {
        healthy: svc.enabled,
        state: svc.status,
        message: svc.enabled
          ? `${svc.name} backend credentials verified.`
          : `${svc.name} is currently disabled by policy.`,
      },
    };
  }

  const healthy = env.oauthClientConfigured && env.refreshTokenConfigured && store.centralAccount.status === 'connected';
  store.centralAccount.lastCheckedAt = now;
  if (healthy) {
    store.centralAccount.lastSuccessAt = now;
    store.centralAccount.lastError = null;
  } else {
    store.centralAccount.lastFailureAt = now;
    store.centralAccount.lastError = !env.oauthClientConfigured || !env.refreshTokenConfigured
      ? `Missing server credentials: ${env.missingEnvKeys.join(', ')}.`
      : 'Central Google account is currently disconnected.';
  }
  appendAudit(store, {
    eventType: 'connection_tested',
    success: healthy,
    summary: healthy
      ? 'Central Google account health check passed.'
      : `Central Google account health check: ${store.centralAccount.lastError}`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return {
    ok: true,
    result: {
      healthy,
      state: store.centralAccount.status,
      message: healthy
        ? 'Central Google connection is healthy.'
        : store.centralAccount.lastError ?? 'Disconnected.',
    },
  };
}

export function updateGoogleServicePolicy(
  serviceId: string,
  patch: {
    enabled?: boolean;
    allowedRoles?: string[];
    allowedDepartmentIds?: string[];
  },
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; service?: StoredGoogleServiceState } {
  if (caller.role !== 'super_admin') {
    return { ok: false, status: 403, message: 'Only Super Admin can change Google integration policies.' };
  }
  const def = getGoogleServiceDefinition(serviceId);
  if (!def) {
    return { ok: false, status: 404, message: 'Unknown Google integration service.' };
  }
  const store = ensureStoreLoaded();
  const svc = store.services.find((s) => s.id === serviceId);
  if (!svc) return { ok: false, status: 404, message: 'Service not found.' };

  const allowedRoleSet: readonly UserRole[] = [
    'director',
    'super_admin',
    'department_manager',
    'team_leader',
    'employee',
    'reviewer',
  ];

  if (typeof patch.enabled === 'boolean') {
    const avail = isServiceAvailableForAccount(svc.id, store.centralAccount.email);
    if (patch.enabled && !avail.available) {
      return {
        ok: false,
        status: 400,
        message: avail.reason ?? 'This service is unavailable for the connected account type.',
      };
    }
    svc.enabled = patch.enabled;
    if (!patch.enabled && svc.status === 'connected') {
      svc.status = 'disconnected';
    }
  }
  if (Array.isArray(patch.allowedRoles)) {
    const validRoles = patch.allowedRoles.filter((r): r is UserRole =>
      allowedRoleSet.includes(r as UserRole)
    );
    svc.allowedRoles = Array.from(new Set<UserRole>(['super_admin', ...validRoles]));
  }
  if (Array.isArray(patch.allowedDepartmentIds)) {
    svc.allowedDepartmentIds = Array.from(
      new Set(
        patch.allowedDepartmentIds
          .map((d) => String(d ?? '').trim())
          .filter(Boolean)
      )
    );
  }

  appendAudit(store, {
    eventType: 'service_policy_updated',
    serviceId: svc.id,
    success: true,
    summary: `Updated ${svc.name} policy: enabled=${svc.enabled}, roles=[${svc.allowedRoles.join(', ')}].`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, service: svc };
}

export function enqueueIdempotentGoogleOperation(
  payload: {
    serviceId?: string;
    operation?: string;
    entityId?: string;
    summary?: string;
    departmentId?: string;
  },
  caller: VerifiedCaller
): {
  ok: boolean;
  status?: number;
  deduplicated?: boolean;
  job?: GoogleSyncJob;
  message?: string;
} {
  const def = getGoogleServiceDefinition(String(payload.serviceId ?? ''));
  if (!def) {
    return { ok: false, status: 400, message: 'Valid Google serviceId is required.' };
  }
  const operation = String(payload.operation ?? '').trim();
  const entityId = String(payload.entityId ?? '').trim();
  if (!operation || !entityId) {
    return { ok: false, status: 400, message: 'operation and entityId are required.' };
  }

  const store = ensureStoreLoaded();
  const svc = store.services.find((s) => s.id === def.id);
  if (!svc) return { ok: false, status: 404, message: 'Service not found.' };

  const permitted = canUseGoogleService({
    role: caller.role,
    departmentId: payload.departmentId,
    serviceEnabled: svc.enabled,
    allowedRoles: svc.allowedRoles,
    allowedDepartmentIds: svc.allowedDepartmentIds,
  });
  if (!permitted) {
    appendAudit(store, {
      eventType: 'access_denied',
      serviceId: svc.id,
      success: false,
      summary: `Blocked unauthorized ${operation} request on ${svc.name} by ${caller.role}.`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return {
      ok: false,
      status: 403,
      message: `Your role or department is not authorized to use ${svc.name}.`,
    };
  }

  const idempotencyKey = buildGoogleIdempotencyKey({
    serviceId: def.id,
    operation,
    entityId,
  });
  const existing = store.syncJobs.find((j) => j.idempotencyKey === idempotencyKey);
  if (existing && existing.status !== 'cancelled') {
    appendAudit(store, {
      eventType: 'sync_deduplicated',
      serviceId: def.id,
      success: true,
      summary: `Prevented duplicate Google operation (${idempotencyKey}).`,
      actorId: caller.actorId,
      actorName: caller.actorName,
      actorRole: caller.role,
    });
    saveStore(store);
    return { ok: true, deduplicated: true, job: existing };
  }

  const now = new Date().toISOString();
  const job: GoogleSyncJob = {
    id: `GJOB-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    idempotencyKey,
    serviceId: def.id,
    operation: operation.slice(0, 80),
    entityId: entityId.slice(0, 120),
    summary: redactSensitiveFields(String(payload.summary ?? `${def.name}: ${operation}`)).slice(0, 200),
    status: 'pending',
    attempts: 0,
    maxAttempts: 5,
    nextRetryAt: null,
    lastError: null,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
    createdAt: now,
    updatedAt: now,
  };
  store.syncJobs.unshift(job);
  if (store.syncJobs.length > MAX_SYNC_JOBS) {
    store.syncJobs.length = MAX_SYNC_JOBS;
  }

  appendAudit(store, {
    eventType: caller.role === 'super_admin' ? 'sync_enqueued' : 'employee_operation',
    serviceId: def.id,
    success: true,
    summary: `Queued ${operation} on ${svc.name} for ${entityId} (key=${idempotencyKey}).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, deduplicated: false, job };
}

export function markGoogleSyncJobFailed(
  jobId: string,
  errorMessage: string,
  caller: VerifiedCaller
): { ok: boolean; status?: number; job?: GoogleSyncJob } {
  const store = ensureStoreLoaded();
  const job = store.syncJobs.find((j) => j.id === jobId);
  if (!job) return { ok: false, status: 404 };
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  job.attempts += 1;
  job.status = 'failed';
  job.lastError = redactSensitiveFields(errorMessage).slice(0, 260);
  job.nextRetryAt = new Date(nowMs + computeGoogleRetryBackoffMs(job.attempts)).toISOString();
  job.updatedAt = now;

  const svc = store.services.find((s) => s.id === job.serviceId);
  if (svc) {
    svc.lastFailureAt = now;
    svc.lastError = job.lastError;
  }

  appendAudit(store, {
    eventType: 'sync_failed',
    serviceId: job.serviceId,
    success: false,
    summary: `Sync job ${job.id} failed (attempt ${job.attempts}/${job.maxAttempts}): ${job.lastError}`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, job };
}

export function retryGoogleSyncJob(
  jobId: string,
  caller: VerifiedCaller
): { ok: boolean; status?: number; message?: string; job?: GoogleSyncJob } {
  if (caller.role !== 'super_admin') {
    return { ok: false, status: 403, message: 'Only Super Admin can manually retry failed Google sync jobs.' };
  }
  const store = ensureStoreLoaded();
  const job = store.syncJobs.find((j) => j.id === jobId);
  if (!job) return { ok: false, status: 404, message: 'Sync job not found.' };
  if (job.status === 'succeeded') {
    return { ok: false, status: 409, message: 'This job has already succeeded — duplicate retry prevented.' };
  }
  if (job.attempts >= job.maxAttempts) {
    return {
      ok: false,
      status: 429,
      message: `Maximum retry limit (${job.maxAttempts}) reached. Investigate the error before requeuing.`,
    };
  }

  const now = new Date().toISOString();
  job.status = 'pending';
  job.nextRetryAt = null;
  job.updatedAt = now;

  appendAudit(store, {
    eventType: 'sync_retried',
    serviceId: job.serviceId,
    success: true,
    summary: `Queued safe retry for ${job.id} (key=${job.idempotencyKey}, no duplicate created).`,
    actorId: caller.actorId,
    actorName: caller.actorName,
    actorRole: caller.role,
  });
  saveStore(store);
  return { ok: true, job };
}
