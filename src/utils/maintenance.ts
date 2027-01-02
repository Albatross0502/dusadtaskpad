/**
 * Phase 26 — Maintenance Mode pure helpers.
 *
 * Rules:
 *  - Only Director and Super Administrator can enable/disable or bypass Maintenance Mode.
 *  - Turning Maintenance Mode on/off preserves 100% of company data.
 *  - Records who enabled or disabled Maintenance Mode, plus start and scheduled end times.
 */

import type { UserRole } from '../types/domain';

export const MAINTENANCE_STORAGE_KEY = 'dusad_taskpad_maintenance_v1';

export const DEFAULT_MAINTENANCE_MESSAGE =
  'DUSAD TASKPAD is temporarily undergoing scheduled maintenance. Your work and saved records are safe. Please check back shortly.';

export interface MaintenanceModeState {
  enabled: boolean;
  message: string;
  startedAt: string | null;
  endsAt: string | null;
  updatedBy: string | null;
  updatedById: string | null;
  updatedAt: string | null;
}

export function getDefaultMaintenanceState(): MaintenanceModeState {
  return {
    enabled: false,
    message: DEFAULT_MAINTENANCE_MESSAGE,
    startedAt: null,
    endsAt: null,
    updatedBy: null,
    updatedById: null,
    updatedAt: null,
  };
}

export function canToggleMaintenanceMode(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function canBypassMaintenanceMode(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function isMaintenanceBlockingRole(
  state: MaintenanceModeState,
  role: UserRole
): boolean {
  return state.enabled && !canBypassMaintenanceMode(role);
}

export function sanitizeMaintenanceState(raw: unknown): MaintenanceModeState {
  const defaults = getDefaultMaintenanceState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const message =
    typeof obj.message === 'string' && obj.message.trim()
      ? obj.message.trim().slice(0, 400)
      : defaults.message;
  return {
    enabled: obj.enabled === true,
    message,
    startedAt: typeof obj.startedAt === 'string' && obj.startedAt.trim() ? obj.startedAt : null,
    endsAt: typeof obj.endsAt === 'string' && obj.endsAt.trim() ? obj.endsAt : null,
    updatedBy: typeof obj.updatedBy === 'string' && obj.updatedBy.trim() ? obj.updatedBy : null,
    updatedById:
      typeof obj.updatedById === 'string' && obj.updatedById.trim() ? obj.updatedById : null,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt : null,
  };
}

export function loadMaintenanceState(): MaintenanceModeState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultMaintenanceState();
  }
  try {
    const raw = window.localStorage.getItem(MAINTENANCE_STORAGE_KEY);
    if (!raw) return getDefaultMaintenanceState();
    return sanitizeMaintenanceState(JSON.parse(raw));
  } catch {
    return getDefaultMaintenanceState();
  }
}

export function saveMaintenanceState(state: MaintenanceModeState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MAINTENANCE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore browser quota errors
  }
}

export function getBackgroundJobWarning(pendingJobsCount: number): string | null {
  if (pendingJobsCount <= 0) return null;
  return `${pendingJobsCount} background sync item(s) are still pending. Let running jobs finish or verify the Sync Queue before starting Maintenance Mode.`;
}

export function applyMaintenanceUpdate(
  prev: MaintenanceModeState,
  input: { enabled: boolean; message: string; endsAt?: string | null },
  actor: { id: string; name: string },
  timestamp: string
): MaintenanceModeState {
  const safeMessage = input.message.trim().slice(0, 400) || DEFAULT_MAINTENANCE_MESSAGE;
  const endsAt = input.endsAt && input.endsAt.trim() ? input.endsAt.trim() : null;
  return {
    enabled: input.enabled,
    message: safeMessage,
    startedAt: input.enabled ? (prev.enabled && prev.startedAt ? prev.startedAt : timestamp) : null,
    endsAt: input.enabled ? endsAt : null,
    updatedBy: actor.name,
    updatedById: actor.id,
    updatedAt: timestamp,
  };
}
