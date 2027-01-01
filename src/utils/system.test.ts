import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  getDefaultPermissionMatrix,
  getDefaultSystemSettings,
  PERMISSION_MATRIX_KEY,
  SYSTEM_SETTINGS_KEY,
} from './admin';
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';
import { getDefaultNotificationPrefs } from './communication';
import { LANGUAGE_STORAGE_KEY } from './i18n';
import { OPERATIONS_STORAGE_KEY } from './operations';
import { ERROR_LOG_STORAGE_KEY, FAILED_LOGINS_STORAGE_KEY, USER_PREFS_STORAGE_KEY } from './reliability';
import { DATASET_STORAGE_KEY } from './tasks';
import {
  BACKUP_FORMAT_ID,
  buildSystemBackupPayload,
  estimateByteSize,
  formatBytes,
  getBackupReminderStatus,
  getHelpFaqItems,
  getHelpGuideSections,
  KNOWN_STORAGE_KEYS,
  measureLocalStorageKeys,
  parseAndValidateBackupJson,
  serializeSystemBackup,
  summarizeDatasetCounts,
} from './system';

describe('system utilities (Phase F15)', () => {
  it('formats byte sizes and estimates UTF-8 byte lengths', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(2048), '2.0 KB');
    assert.equal(formatBytes(2 * 1024 * 1024), '2.00 MB');
    assert.ok(estimateByteSize('नमस्ते') > estimateByteSize('hi'));
  });

  it('measures known LocalStorage keys and calculates quota estimate', () => {
    const store = new Map<string, string>([
      [DATASET_STORAGE_KEY, JSON.stringify({ tasks: [1, 2, 3] })],
      [SYSTEM_SETTINGS_KEY, JSON.stringify({ dueSoonWarningDays: 2 })],
      [PERMISSION_MATRIX_KEY, '{}'],
    ]);
    const snapshot = measureLocalStorageKeys({
      getItem: (k: string) => store.get(k) ?? null,
    });
    assert.equal(snapshot.supported, true);
    assert.equal(snapshot.keys.filter((k) => k.present).length, 3);
    assert.ok(snapshot.knownBytes > 0);
    assert.ok(snapshot.usagePercent >= 0 && snapshot.usagePercent <= 100);
  });

  it('summarizes dataset record counts and attachment storage modes', () => {
    const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
    dataset.tasks[0] = {
      ...dataset.tasks[0],
      attachments: [
        {
          id: 'att-local',
          name: 'a.txt',
          sizeBytes: 120,
          mimeType: 'text/plain',
          uploadedById: 'emp-001',
          uploadedByName: 'Rajesh Sharma (Demo)',
          uploadedAt: '2026-12-21 09:00',
          storageKind: 'localstorage',
        },
        {
          id: 'att-idb',
          name: 'b.pdf',
          sizeBytes: 900_000,
          mimeType: 'application/pdf',
          uploadedById: 'emp-001',
          uploadedByName: 'Rajesh Sharma (Demo)',
          uploadedAt: '2026-12-21 09:05',
          storageKind: 'indexeddb',
        },
      ],
    };
    const counts = summarizeDatasetCounts(dataset);
    assert.equal(counts.tasks, dataset.tasks.length);
    assert.equal(counts.employees, dataset.employees.length);
    assert.equal(counts.departments, dataset.departments.length);
    assert.ok(counts.attachmentsTotal >= 2);
    assert.ok(counts.attachmentsIndexedDb >= 1);
    assert.ok(counts.attachmentsLocal >= 1);
  });

  it('round-trips a valid JSON backup and rejects malformed backups', () => {
    const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
    const payload = buildSystemBackupPayload({
      dataset,
      permissionMatrix: getDefaultPermissionMatrix(),
      systemSettings: getDefaultSystemSettings(),
      notificationPrefs: getDefaultNotificationPrefs(),
      exportedAt: '2026-12-21 10:00',
      exportedBy: 'Rajesh Sharma (Demo)',
    });
    const json = serializeSystemBackup(payload);
    const parsed = parseAndValidateBackupJson(json);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.payload.format, BACKUP_FORMAT_ID);
      assert.equal(parsed.payload.dataset.tasks.length, dataset.tasks.length);
      assert.equal(parsed.payload.exportedBy, 'Rajesh Sharma (Demo)');
    }

    assert.equal(parseAndValidateBackupJson('{not-json').ok, false);
    assert.equal(
      parseAndValidateBackupJson(JSON.stringify({ format: 'wrong', schemaVersion: 1 })).ok,
      false
    );
    assert.equal(
      parseAndValidateBackupJson(
        JSON.stringify({ format: BACKUP_FORMAT_ID, schemaVersion: 1, dataset: {} })
      ).ok,
      false
    );
  });

  it('includes honest frontend-only and Category vs Recurrence guidance', () => {
    const sections = getHelpGuideSections();
    const faqs = getHelpFaqItems();
    assert.ok(sections.some((s) => s.id === 'category-vs-recurrence'));
    assert.ok(
      sections.some((s) => s.points.some((p) => p.toLowerCase().includes('no backend server')))
    );
    assert.ok(faqs.some((f) => f.id === 'faq-indexeddb-backup'));
  });

  it('matches Task Attachments and Linked Documents counts for legacy metadata records', () => {
    const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
    dataset.linkedDocuments = undefined;
    dataset.tasks[0] = {
      ...dataset.tasks[0],
      attachments: undefined,
      attachmentMeta: {
        name: 'legacy.pdf',
        sizeBytes: 4096,
        mimeType: 'application/pdf',
      },
    };
    dataset.tasks[1] = {
      ...dataset.tasks[1],
      attachments: [
        {
          id: 'att-no-kind',
          name: 'ref.bin',
          sizeBytes: 1024,
          mimeType: 'application/octet-stream',
          uploadedById: 'emp-001',
          uploadedByName: 'Rajesh Sharma (Demo)',
          uploadedAt: '2026-12-21 10:00',
        },
      ],
    };
    const counts = summarizeDatasetCounts(dataset);
    assert.equal(counts.attachmentsTotal, 2);
    assert.equal(counts.attachmentsMetadata, 2);
    assert.equal(counts.attachmentsLocal, 0);
    assert.equal(counts.linkedDocuments, 3);
  });

  it('sanitizes malformed permissionMatrix, systemSettings, and notificationPrefs on restore', () => {
    const dataset = createDemoDataset(new Date('2026-12-21T09:00:00Z'));
    const raw = JSON.stringify({
      format: BACKUP_FORMAT_ID,
      schemaVersion: 1,
      dataset: {
        departments: dataset.departments,
        employees: dataset.employees,
        tasks: dataset.tasks,
        comments: 'corrupt',
        activities: null,
      },
      permissionMatrix: {
        director: null,
        super_admin: { manage_admin_settings: false, create_tasks: 'yes' },
      },
      systemSettings: {
        companyName: '',
        dueSoonWarningDays: -5,
        defaultTaskDueTime: '99:99',
        requireReturnReason: 'nope',
      },
      notificationPrefs: {
        'Task overdue': 'invalid',
        'Due soon': false,
      },
    });
    const parsed = parseAndValidateBackupJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.payload.dataset.comments, []);
      assert.deepEqual(parsed.payload.dataset.activities, []);
      assert.equal(parsed.payload.permissionMatrix.director.manage_admin_settings, true);
      assert.equal(parsed.payload.permissionMatrix.super_admin.manage_admin_settings, true);
      assert.equal(parsed.payload.permissionMatrix.super_admin.create_tasks, true);
      assert.equal(parsed.payload.systemSettings.dueSoonWarningDays, 2);
      assert.equal(parsed.payload.systemSettings.defaultTaskDueTime, '17:00');
      assert.equal(parsed.payload.systemSettings.requireReturnReason, true);
      assert.equal(parsed.payload.notificationPrefs['Task overdue'], true);
      assert.equal(parsed.payload.notificationPrefs['Due soon'], false);
    }
  });

  it('tracks all 17 dusad_taskpad LocalStorage keys uniquely with EN & HI translations', () => {
    const keys = KNOWN_STORAGE_KEYS.map((k) => k.key);
    assert.equal(keys.length, 17);
    assert.equal(new Set(keys).size, 17);

    const enKeys = en.systemData.keys as Record<string, { label: string; description: string }>;
    const hiKeys = hi.systemData.keys as Record<string, { label: string; description: string }>;
    for (const key of keys) {
      assert.ok(enKeys[key]?.label, `Missing EN label for ${key}`);
      assert.ok(enKeys[key]?.description, `Missing EN description for ${key}`);
      assert.ok(hiKeys[key]?.label, `Missing HI label for ${key}`);
      assert.ok(hiKeys[key]?.description, `Missing HI description for ${key}`);
    }

    const store = new Map<string, string>([
      [OPERATIONS_STORAGE_KEY, '{}'],
      [LANGUAGE_STORAGE_KEY, 'hi'],
      [USER_PREFS_STORAGE_KEY, '{}'],
      [FAILED_LOGINS_STORAGE_KEY, '[]'],
      [ERROR_LOG_STORAGE_KEY, '[]'],
    ]);
    const snapshot = measureLocalStorageKeys({ getItem: (k) => store.get(k) ?? null });
    assert.equal(snapshot.keys.length, 17);
    assert.equal(snapshot.keys.filter((k) => k.present).length, 5);
  });

  it('rejects top-level JSON array payloads cleanly', () => {
    const res = parseAndValidateBackupJson('[{"format":"dusad-taskpad-backup"}]');
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error, 'Backup file must contain a JSON object.');
    }
  });

  it('computes backup reminder status for never, recent, overdue, and malformed timestamps', () => {
    assert.deepEqual(getBackupReminderStatus({ lastExportAt: null }, '2026-12-31'), {
      status: 'never',
      daysSinceBackup: null,
      shouldRemind: true,
    });
    assert.deepEqual(getBackupReminderStatus({ lastExportAt: '2026-12-29 10:00' }, '2026-12-31'), {
      status: 'recent',
      daysSinceBackup: 2,
      shouldRemind: false,
    });
    assert.deepEqual(getBackupReminderStatus({ lastExportAt: '2026-12-20 08:30' }, '2026-12-31'), {
      status: 'overdue',
      daysSinceBackup: 11,
      shouldRemind: true,
    });
    assert.deepEqual(getBackupReminderStatus({ lastExportAt: 'bad-date' }, '2026-12-31'), {
      status: 'never',
      daysSinceBackup: null,
      shouldRemind: true,
    });
  });
});


