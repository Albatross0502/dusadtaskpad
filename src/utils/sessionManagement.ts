/**
 * Phase 29 — Session Management pure helpers.
 *
 * Rules:
 *  - Only Director and Super Administrator can inspect or terminate other users' sessions.
 *  - Terminated or expired sessions fail `requireAuthenticatedSession` immediately.
 *  - Records every termination and logout-all-devices event with actor, reason, and timestamp.
 *  - Zero passwords, refresh tokens, or API keys are ever stored in this registry.
 */

import type { UserRole } from '../types/domain';

export const SESSION_REGISTRY_KEY = 'dusad_taskpad_sessions_v1';
export const DEFAULT_SESSION_MAX_AGE_MINUTES = 480; // 8 hours

export type SessionStatus = 'active' | 'revoked' | 'expired';

export interface TrackedSessionRecord {
  sessionId: string;
  employeeId: string;
  userId: string;
  employeeName: string;
  role: UserRole;
  deviceLabel: string;
  startedAt: string;
  lastActiveAt: string;
  expiresAt: string;
  status: SessionStatus;
  revokedAt?: string;
  revokedByName?: string;
  revokedReason?: string;
  epoch: number;
}

export interface SessionTerminationEvent {
  id: string;
  scope: 'employee' | 'all_devices';
  targetEmployeeId?: string;
  targetName: string;
  terminatedCount: number;
  actorId: string;
  actorName: string;
  reason: string;
  timestamp: string;
}

export interface SessionRegistryState {
  sessions: TrackedSessionRecord[];
  revokedBeforeEpoch: Record<string, number>;
  terminationEvents: SessionTerminationEvent[];
  maxAgeMinutes: number;
}

export function getDefaultSessionRegistry(): SessionRegistryState {
  return {
    sessions: [],
    revokedBeforeEpoch: {},
    terminationEvents: [],
    maxAgeMinutes: DEFAULT_SESSION_MAX_AGE_MINUTES,
  };
}

export function canManageSessions(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function isSessionExpired(
  session: Pick<TrackedSessionRecord, 'expiresAt'>,
  nowMs: number = Date.now()
): boolean {
  const expMs = Date.parse(session.expiresAt);
  if (!Number.isFinite(expMs)) return true;
  return expMs <= nowMs;
}

export function isSessionValid(
  session: TrackedSessionRecord | undefined | null,
  registry: SessionRegistryState,
  nowMs: number = Date.now()
): { valid: boolean; reason?: string } {
  if (!session) {
    return { valid: false, reason: 'Authentication required. Please sign in.' };
  }
  if (session.status === 'revoked') {
    return {
      valid: false,
      reason: session.revokedReason
        ? `Session terminated: ${session.revokedReason}`
        : 'This session was terminated by an administrator.',
    };
  }
  const minEpoch = registry.revokedBeforeEpoch[session.employeeId] ?? 0;
  if (session.epoch < minEpoch) {
    return {
      valid: false,
      reason: 'This session was revoked from all devices. Please sign in again.',
    };
  }
  if (session.status === 'expired' || isSessionExpired(session, nowMs)) {
    return {
      valid: false,
      reason: 'Your session has expired. Please sign in again.',
    };
  }
  return { valid: true };
}

export function requireAuthenticatedSession(
  session: TrackedSessionRecord | undefined | null,
  registry: SessionRegistryState,
  nowMs: number = Date.now()
): { ok: boolean; error?: string } {
  const check = isSessionValid(session, registry, nowMs);
  if (!check.valid) {
    return { ok: false, error: check.reason ?? 'Unauthorised session.' };
  }
  return { ok: true };
}

export function registerActiveSession(
  registry: SessionRegistryState,
  input: {
    sessionId: string;
    employeeId: string;
    userId: string;
    employeeName: string;
    role: UserRole;
    deviceLabel: string;
    nowMs?: number;
  }
): { registry: SessionRegistryState; session: TrackedSessionRecord } {
  const nowMs = input.nowMs ?? Date.now();
  const startedIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + registry.maxAgeMinutes * 60_000).toISOString();
  const epoch = registry.revokedBeforeEpoch[input.employeeId] ?? 0;

  const existing = registry.sessions.find((s) => s.sessionId === input.sessionId);
  if (existing && existing.status === 'active' && existing.epoch >= epoch && !isSessionExpired(existing, nowMs)) {
    const refreshed: TrackedSessionRecord = {
      ...existing,
      lastActiveAt: startedIso,
      expiresAt: expiresIso,
    };
    return {
      session: refreshed,
      registry: {
        ...registry,
        sessions: registry.sessions.map((s) =>
          s.sessionId === input.sessionId ? refreshed : s
        ),
      },
    };
  }

  const nextSession: TrackedSessionRecord = {
    sessionId: input.sessionId,
    employeeId: input.employeeId,
    userId: input.userId,
    employeeName: input.employeeName,
    role: input.role,
    deviceLabel: input.deviceLabel,
    startedAt: startedIso,
    lastActiveAt: startedIso,
    expiresAt: expiresIso,
    status: 'active',
    epoch,
  };

  return {
    session: nextSession,
    registry: {
      ...registry,
      sessions: [
        nextSession,
        ...registry.sessions.filter((s) => s.sessionId !== input.sessionId),
      ].slice(0, 100),
    },
  };
}

export function terminateEmployeeSessions(
  registry: SessionRegistryState,
  input: {
    targetEmployeeId: string;
    targetName: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    reason?: string;
    nowIso: string;
  }
): {
  ok: boolean;
  error?: string;
  registry: SessionRegistryState;
  terminatedCount: number;
  event?: SessionTerminationEvent;
} {
  if (!canManageSessions(input.actorRole)) {
    return {
      ok: false,
      error: 'Only Director or Super Administrator can terminate employee sessions.',
      registry,
      terminatedCount: 0,
    };
  }
  const cleanReason = input.reason?.trim() || 'Terminated by administrator';
  const nextEpoch = (registry.revokedBeforeEpoch[input.targetEmployeeId] ?? 0) + 1;
  let terminatedCount = 0;

  const nextSessions = registry.sessions.map((s) => {
    if (s.employeeId === input.targetEmployeeId && s.status === 'active') {
      terminatedCount += 1;
      return {
        ...s,
        status: 'revoked' as const,
        revokedAt: input.nowIso,
        revokedByName: input.actorName,
        revokedReason: cleanReason,
      };
    }
    return s;
  });

  const event: SessionTerminationEvent = {
    id: `SES-EVT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    scope: 'employee',
    targetEmployeeId: input.targetEmployeeId,
    targetName: input.targetName,
    terminatedCount,
    actorId: input.actorId,
    actorName: input.actorName,
    reason: cleanReason,
    timestamp: input.nowIso,
  };

  return {
    ok: true,
    terminatedCount,
    event,
    registry: {
      ...registry,
      sessions: nextSessions,
      revokedBeforeEpoch: {
        ...registry.revokedBeforeEpoch,
        [input.targetEmployeeId]: nextEpoch,
      },
      terminationEvents: [event, ...registry.terminationEvents].slice(0, 100),
    },
  };
}

export function logoutAllDevices(
  registry: SessionRegistryState,
  input: {
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    keepSessionId?: string;
    reason?: string;
    nowIso: string;
  }
): {
  ok: boolean;
  error?: string;
  registry: SessionRegistryState;
  terminatedCount: number;
  event?: SessionTerminationEvent;
} {
  if (!canManageSessions(input.actorRole)) {
    return {
      ok: false,
      error: 'Only Director or Super Administrator can log out all devices.',
      registry,
      terminatedCount: 0,
    };
  }
  const cleanReason = input.reason?.trim() || 'Global logout from all devices';
  const nextEpochs: Record<string, number> = { ...registry.revokedBeforeEpoch };
  let terminatedCount = 0;

  const nextSessions = registry.sessions.map((s) => {
    if (s.status !== 'active') return s;
    if (input.keepSessionId && s.sessionId === input.keepSessionId) {
      return s;
    }
    terminatedCount += 1;
    nextEpochs[s.employeeId] = Math.max(nextEpochs[s.employeeId] ?? 0, s.epoch) + 1;
    return {
      ...s,
      status: 'revoked' as const,
      revokedAt: input.nowIso,
      revokedByName: input.actorName,
      revokedReason: cleanReason,
    };
  });

  const event: SessionTerminationEvent = {
    id: `SES-EVT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    scope: 'all_devices',
    targetName: 'All Active Employee Sessions',
    terminatedCount,
    actorId: input.actorId,
    actorName: input.actorName,
    reason: cleanReason,
    timestamp: input.nowIso,
  };

  return {
    ok: true,
    terminatedCount,
    event,
    registry: {
      ...registry,
      sessions: nextSessions,
      revokedBeforeEpoch: nextEpochs,
      terminationEvents: [event, ...registry.terminationEvents].slice(0, 100),
    },
  };
}

export function sanitizeSessionRegistry(raw: unknown): SessionRegistryState {
  const defaults = getDefaultSessionRegistry();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  return {
    sessions: Array.isArray(obj.sessions)
      ? (obj.sessions as TrackedSessionRecord[]).slice(0, 100)
      : [],
    revokedBeforeEpoch:
      obj.revokedBeforeEpoch && typeof obj.revokedBeforeEpoch === 'object' && !Array.isArray(obj.revokedBeforeEpoch)
        ? (obj.revokedBeforeEpoch as Record<string, number>)
        : {},
    terminationEvents: Array.isArray(obj.terminationEvents)
      ? (obj.terminationEvents as SessionTerminationEvent[]).slice(0, 100)
      : [],
    maxAgeMinutes:
      typeof obj.maxAgeMinutes === 'number' &&
      Number.isInteger(obj.maxAgeMinutes) &&
      obj.maxAgeMinutes >= 15 &&
      obj.maxAgeMinutes <= 1440
        ? obj.maxAgeMinutes
        : DEFAULT_SESSION_MAX_AGE_MINUTES,
  };
}

export function loadSessionRegistry(): SessionRegistryState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultSessionRegistry();
  }
  try {
    const raw = window.localStorage.getItem(SESSION_REGISTRY_KEY);
    if (!raw) return getDefaultSessionRegistry();
    return sanitizeSessionRegistry(JSON.parse(raw));
  } catch {
    return getDefaultSessionRegistry();
  }
}

export function saveSessionRegistry(registry: SessionRegistryState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SESSION_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Ignore storage quota errors
  }
}
