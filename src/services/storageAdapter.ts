/**
 * DUSAD TASKPAD — API-Ready Storage Adapter Boundary
 *
 * Defines a clean persistence interface so future backend phases can swap
 * LocalStorage/IndexedDB for REST/server endpoints without rewriting UI screens.
 * During frontend-only phases, all operations remain strictly browser-local.
 */

import type { ApiResult, DemoDataset } from '../types/domain';
import {
  loadPermissionMatrix,
  loadSystemSettings,
  savePermissionMatrix,
  saveSystemSettings,
  type PermissionMatrix,
  type SystemSettings,
} from '../utils/admin';
import {
  loadNotificationPrefs,
  saveNotificationPrefs,
  type NotificationPrefs,
} from '../utils/communication';
import { loadDatasetFromStorage, saveDatasetToStorage } from '../utils/tasks';

export interface TaskpadStorageAdapter {
  readonly mode: 'local_demo' | 'api';
  loadDataset(): DemoDataset | null;
  saveDataset(dataset: DemoDataset): ApiResult<void>;
  loadPermissions(): PermissionMatrix;
  savePermissions(matrix: PermissionMatrix): ApiResult<void>;
  loadSettings(): SystemSettings;
  saveSettings(settings: SystemSettings): ApiResult<void>;
  loadNotificationPreferences(): NotificationPrefs;
  saveNotificationPreferences(prefs: NotificationPrefs): ApiResult<void>;
}

export const localDemoStorageAdapter: TaskpadStorageAdapter = {
  mode: 'local_demo',

  loadDataset() {
    return loadDatasetFromStorage();
  },

  saveDataset(dataset) {
    const res = saveDatasetToStorage(dataset);
    return {
      ok: res.ok,
      error: res.error,
      mode: 'local_demo',
    };
  },

  loadPermissions() {
    return loadPermissionMatrix();
  },

  savePermissions(matrix) {
    const ok = savePermissionMatrix(matrix);
    return {
      ok,
      error: ok ? undefined : 'Unable to save permission matrix in browser LocalStorage.',
      mode: 'local_demo',
    };
  },

  loadSettings() {
    return loadSystemSettings();
  },

  saveSettings(settings) {
    const ok = saveSystemSettings(settings);
    return {
      ok,
      error: ok ? undefined : 'Unable to save system settings in browser LocalStorage.',
      mode: 'local_demo',
    };
  },

  loadNotificationPreferences() {
    return loadNotificationPrefs();
  },

  saveNotificationPreferences(prefs) {
    saveNotificationPrefs(prefs);
    return {
      ok: true,
      mode: 'local_demo',
    };
  },
};
