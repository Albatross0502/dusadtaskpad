import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_NAVIGATION } from '../constants/navigation.ts';
import {
  getPrimaryApprovalsId,
  getPrimaryDashboardId,
  getPrimaryTasksId,
  getVisibleGroupsForMenuMode,
  resolveInitialMenuMode,
  toggleMenuMode,
} from './menuMode.ts';

test('resolveInitialMenuMode defaults to simple and honors saved full mode', () => {
  assert.equal(resolveInitialMenuMode(null), 'simple');
  assert.equal(resolveInitialMenuMode(undefined), 'simple');
  assert.equal(resolveInitialMenuMode('simple'), 'simple');
  assert.equal(resolveInitialMenuMode('invalid'), 'simple');
  assert.equal(resolveInitialMenuMode('full'), 'full');
});

test('toggleMenuMode switches cleanly between simple and full', () => {
  assert.equal(toggleMenuMode('simple'), 'full');
  assert.equal(toggleMenuMode('full'), 'simple');
});

test('primary mobile routes adapt cleanly per role', () => {
  assert.equal(getPrimaryDashboardId('director'), 'dashboard-company');
  assert.equal(getPrimaryDashboardId('department_manager'), 'dashboard-department');
  assert.equal(getPrimaryDashboardId('employee'), 'dashboard-my');
  assert.equal(getPrimaryTasksId('director'), 'tasks-all');
  assert.equal(getPrimaryTasksId('employee'), 'tasks-my');
  assert.equal(getPrimaryApprovalsId('director'), 'approvals-pending');
  assert.equal(getPrimaryApprovalsId('employee'), 'approvals-my-reviews');
});

test('getVisibleGroupsForMenuMode trims 13 groups to focused essentials in simple mode', () => {
  const simple = getVisibleGroupsForMenuMode(APP_NAVIGATION, 'simple', 'director', 'dashboard-company');
  const full = getVisibleGroupsForMenuMode(APP_NAVIGATION, 'full', 'director', 'dashboard-company');

  assert.equal(full.length, 13);
  assert.ok(simple.length <= 5, `Expected <=5 groups, got ${simple.length}`);
  const simpleItemCount = simple.reduce((n, g) => n + g.items.length, 0);
  assert.ok(simpleItemCount <= 14, `Expected <=14 items, got ${simpleItemCount}`);
  assert.equal(simple[0].items.length, 1);
  assert.equal(simple[0].items[0].id, 'dashboard-company');
});

test('getVisibleGroupsForMenuMode always retains the currently active route even outside simple defaults', () => {
  const simple = getVisibleGroupsForMenuMode(APP_NAVIGATION, 'simple', 'director', 'activity-audit');
  const hasAudit = simple.some((g) => g.items.some((i) => i.id === 'activity-audit'));
  assert.equal(hasAudit, true);
});
