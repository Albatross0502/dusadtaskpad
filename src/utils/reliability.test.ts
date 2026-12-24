import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import { getDefaultOperationsState } from './operations';
import {
  buildAppHealthReport,
  buildAutomationMonitorItems,
  buildMigrationReadinessReport,
  detectDuplicateRecords,
  detectTaskEditConflict,
  formatDateWithPreference,
  getDefaultUserPreferences,
  KEYBOARD_SHORTCUTS,
  recordRecentlyViewedTask,
  sanitizeUserPreferences,
  togglePinnedTask,
} from './reliability';

describe('Phase 15 reliability & UX utilities', () => {
  it('sanitizes preferences and handles pinning & recently viewed tasks', () => {
    const clean = sanitizeUserPreferences({
      density: 'compact',
      fontScale: 'large',
      reducedMotion: true,
      highContrastFocus: 'invalid',
      pinnedTaskIds: ['TSK-101', 'TSK-101', '', 'TSK-102'],
      recentTaskIds: ['TSK-103'],
    });
    assert.equal(clean.density, 'compact');
    assert.equal(clean.fontScale, 'large');
    assert.equal(clean.reducedMotion, true);
    assert.equal(clean.highContrastFocus, false);
    assert.deepEqual(clean.pinnedTaskIds, ['TSK-101', 'TSK-102']);

    const toggledOff = togglePinnedTask(clean, 'TSK-101');
    assert.deepEqual(toggledOff.pinnedTaskIds, ['TSK-102']);
    const toggledOn = togglePinnedTask(toggledOff, 'TSK-105');
    assert.deepEqual(toggledOn.pinnedTaskIds, ['TSK-105', 'TSK-102']);

    let recent = getDefaultUserPreferences();
    for (let i = 1; i <= 10; i++) {
      recent = recordRecentlyViewedTask(recent, `TSK-${i}`);
    }
    assert.equal(recent.recentTaskIds.length, 8);
    assert.equal(recent.recentTaskIds[0], 'TSK-10');
    const bumped = recordRecentlyViewedTask(recent, 'TSK-5');
    assert.equal(bumped.recentTaskIds[0], 'TSK-5');
    assert.equal(bumped.recentTaskIds.length, 8);
  });

  it('formats dates cleanly according to display preference', () => {
    assert.equal(formatDateWithPreference('2026-12-24', 'iso', 'en'), '2026-12-24');
    const readable = formatDateWithPreference('2026-12-24', 'readable', 'en');
    assert.ok(readable.includes('2026') && readable.includes('24'));
    assert.equal(formatDateWithPreference('not-a-date', 'readable', 'en'), 'not-a-date');
  });

  it('detects duplicate tasks and duplicate employees accurately', () => {
    const dataset = createDemoDataset(new Date('2026-12-24T09:00:00Z'));
    const clonedTask = { ...dataset.tasks[0], id: 'TSK-DUP-1' };
    const clonedEmp = {
      ...dataset.employees[0],
      id: 'emp-dup-1',
    };
    const issues = detectDuplicateRecords({
      ...dataset,
      tasks: [...dataset.tasks, clonedTask],
      employees: [...dataset.employees, clonedEmp],
    });
    assert.ok(issues.some((i) => i.entityType === 'task' && i.recordIds.includes('TSK-DUP-1')));
    assert.ok(issues.some((i) => i.entityType === 'employee' && i.recordIds.includes('emp-dup-1')));
  });

  it('detects concurrent task edit conflicts and deleted tasks', () => {
    const dataset = createDemoDataset(new Date('2026-12-24T09:00:00Z'));
    const base = { ...dataset.tasks[0], updatedAt: '2026-12-24 10:00' };
    assert.equal(detectTaskEditConflict('2026-12-24 10:00', base).hasConflict, false);
    assert.equal(detectTaskEditConflict('2026-12-24 09:00', base).hasConflict, true);
    assert.equal(detectTaskEditConflict('2026-12-24 10:00', undefined).hasConflict, true);
  });

  it('builds app health, automation monitor, and migration readiness reports', () => {
    const dataset = createDemoDataset(new Date('2026-12-24T09:00:00Z'));
    const ops = getDefaultOperationsState();

    const health = buildAppHealthReport({
      dataset,
      storageSnapshot: {
        supported: true,
        keys: [],
        knownBytes: 50000,
        estimatedQuotaBytes: 5 * 1024 * 1024,
        usagePercent: 1,
      },
      idbSupported: true,
      isOnline: true,
      enKeyCount: 100,
      hiKeyCount: 100,
      failedLoginsCount: 0,
      errorLogCount: 0,
      todayIso: '2026-12-24',
    });
    assert.equal(health.length, 7);
    assert.equal(health.find((h) => h.id === 'health-i18n')?.status, 'ok');

    const automations = buildAutomationMonitorItems(dataset, ops, [
      {
        id: 'esc-1',
        name: 'Test Escalation',
        eventType: 'Task overdue',
        triggerAfterHours: 24,
        targetRole: 'director',
        channels: ['in_app'],
        active: true,
      },
    ]);
    assert.ok(automations.some((a) => a.type === 'recurring'));
    assert.ok(automations.some((a) => a.type === 'workflow_rule'));
    assert.ok(automations.some((a) => a.type === 'escalation'));

    const migration = buildMigrationReadinessReport(dataset);
    assert.equal(migration.length, 4);
    assert.equal(migration.find((m) => m.id === 'mig-status')?.status, 'ready');
    assert.ok(KEYBOARD_SHORTCUTS.length >= 6);
  });
});
