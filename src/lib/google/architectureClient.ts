/**
 * DUSAD TASKPAD — Client Wrapper for Phase 35 Central Google Integration APIs
 *
 * Security invariants:
 *  - Never reads, stores, or accepts Google OAuth tokens or secrets in the browser.
 *  - Always delegates connection status, authorization, retries, and audit logs
 *    to the secured Express backend using existing Firebase/Company session auth.
 *  - Fails gracefully so disconnected Google services never break TASKPAD.
 */

import { getInMemoryCompanyToken } from '../auth/companyAuthClient';
import { auth } from '../firebase/config';
import type { GoogleConnectionStatus, GoogleServiceId } from '../../utils/googleArchitecture';

export interface AvailableGoogleService {
  id: GoogleServiceId;
  name: string;
  enabled: boolean;
  available: boolean;
}

export interface GoogleArchitectureSnapshot {
  ok: boolean;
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
    grantedScopes: string[];
    backendOAuthReady: boolean;
    driveServiceAccountReady: boolean;
    missingEnvKeys: string[];
  };
  summary: {
    totalServices: number;
    connectedCount: number;
    disconnectedCount: number;
    attentionCount: number;
    unavailableCount: number;
    pendingSyncCount: number;
    failedSyncCount: number;
    lastSuccessAt: string | null;
  };
  services: Array<{
    id: GoogleServiceId;
    name: string;
    phase: string;
    category: string;
    enabled: boolean;
    status: GoogleConnectionStatus;
    allowedRoles: string[];
    allowedDepartmentIds: string[];
    requiredScopes: string[];
    grantedScopes: string[];
    workspaceOnly: boolean;
    availabilityNote: string;
    lastCheckedAt: string | null;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  }>;
  syncJobs: Array<{
    id: string;
    idempotencyKey: string;
    serviceId: GoogleServiceId;
    operation: string;
    entityId: string;
    summary: string;
    status: string;
    attempts: number;
    maxAttempts: number;
    nextRetryAt: string | null;
    lastError: string | null;
    actorName: string;
    actorRole: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    eventType: string;
    serviceId?: GoogleServiceId;
    success: boolean;
    summary: string;
    actorName: string;
    actorRole: string;
    createdAt: string;
  }>;
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        return { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` };
      }
    } catch {
      // fall through
    }
  }
  const companyToken = getInMemoryCompanyToken();
  if (companyToken) {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${companyToken}` };
  }
  return null;
}

export async function fetchAvailableGoogleServices(
  departmentId?: string
): Promise<{ ok: boolean; services: AvailableGoogleService[] }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, services: [] };
  try {
    const qs = departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : '';
    const res = await fetch(`/api/google/services/available${qs}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, services: [] };
    const data = (await res.json()) as { ok?: boolean; services?: AvailableGoogleService[] };
    return { ok: Boolean(data.ok), services: Array.isArray(data.services) ? data.services : [] };
  } catch {
    return { ok: false, services: [] };
  }
}

export async function fetchGoogleArchitectureStatus(): Promise<{
  ok: boolean;
  snapshot?: GoogleArchitectureSnapshot;
  message?: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator sign-in required.' };
  try {
    const res = await fetch('/api/google/architecture/status', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as Partial<GoogleArchitectureSnapshot> & {
      message?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.message ?? 'Unable to load Google integration status.' };
    }
    return { ok: true, snapshot: data as GoogleArchitectureSnapshot };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function requestGoogleConnectionTest(serviceId?: GoogleServiceId): Promise<{
  ok: boolean;
  healthy?: boolean;
  state?: GoogleConnectionStatus;
  message: string;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Administrator sign-in required.' };
  try {
    const res = await fetch('/api/google/architecture/test', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ serviceId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { healthy: boolean; state: GoogleConnectionStatus; message: string };
      message?: string;
    };
    if (!res.ok || !data.ok || !data.result) {
      return { ok: false, message: data.message ?? 'Health check failed.' };
    }
    return { ok: true, ...data.result };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function connectCentralGoogle(payload: {
  email?: string;
  mfaVerified: boolean;
  grantedScopes?: string[];
}): Promise<{ ok: boolean; code?: string; message: string; snapshot?: GoogleArchitectureSnapshot }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/architecture/connect', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      message?: string;
      snapshot?: GoogleArchitectureSnapshot;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      code: data.code,
      message: data.message ?? (res.ok ? 'Connected.' : 'Could not connect central Google account.'),
      snapshot: data.snapshot,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function reconnectCentralGoogle(payload: {
  mfaVerified: boolean;
  grantedScopes?: string[];
}): Promise<{ ok: boolean; code?: string; message: string; snapshot?: GoogleArchitectureSnapshot }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/architecture/reconnect', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      message?: string;
      snapshot?: GoogleArchitectureSnapshot;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      code: data.code,
      message: data.message ?? (res.ok ? 'Reconnected.' : 'Could not reconnect central Google account.'),
      snapshot: data.snapshot,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function disconnectGoogle(serviceId?: GoogleServiceId): Promise<{
  ok: boolean;
  message: string;
  snapshot?: GoogleArchitectureSnapshot;
}> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch('/api/google/architecture/disconnect', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ serviceId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      snapshot?: GoogleArchitectureSnapshot;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      message: data.message ?? (res.ok ? 'Disconnected.' : 'Could not disconnect.'),
      snapshot: data.snapshot,
    };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function updateGooglePolicy(
  serviceId: GoogleServiceId,
  patch: {
    enabled?: boolean;
    allowedRoles?: string[];
    allowedDepartmentIds?: string[];
  }
): Promise<{ ok: boolean; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch(`/api/google/architecture/services/${encodeURIComponent(serviceId)}/policy`, {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

export async function retryGoogleJob(jobId: string): Promise<{ ok: boolean; message?: string }> {
  const headers = await getAuthHeaders();
  if (!headers) return { ok: false, message: 'Super Admin sign-in required.' };
  try {
    const res = await fetch(`/api/google/architecture/sync/${encodeURIComponent(jobId)}/retry`, {
      method: 'POST',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    return { ok: Boolean(res.ok && data.ok), message: data.message };
  } catch {
    return { ok: false, message: 'Unable to reach the server.' };
  }
}

