import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLoginInputs, authenticateDemoUser } from './auth';
import {
  getVisibleNavGroups,
  findNavItemById,
  getDefaultRouteForRole,
  searchNavigation,
} from './navigation';
import { APP_NAVIGATION } from '../constants/navigation';
import { DEMO_PASSWORD } from '../constants/demoUsers';

test('validateLoginInputs flags missing and invalid fields', () => {
  const empty = validateLoginInputs('', '');
  assert.ok(empty.email);
  assert.ok(empty.password);

  const badEmail = validateLoginInputs('not-an-email', '1234');
  assert.ok(badEmail.email);
  assert.equal(badEmail.password, undefined);

  const shortPassword = validateLoginInputs('director@dusad-demo.local', '12');
  assert.equal(shortPassword.email, undefined);
  assert.ok(shortPassword.password);

  const valid = validateLoginInputs('director@dusad-demo.local', DEMO_PASSWORD);
  assert.deepEqual(valid, {});
});

test('authenticateDemoUser returns demo user or clear error', () => {
  const success = authenticateDemoUser('director@dusad-demo.local', DEMO_PASSWORD);
  assert.ok(success.user);
  assert.equal(success.user?.role, 'director');
  assert.equal(success.error, null);

  const badPass = authenticateDemoUser('director@dusad-demo.local', 'wrongpass');
  assert.equal(badPass.user, null);
  assert.ok(badPass.error?.includes('Incorrect'));

  const unknown = authenticateDemoUser('nobody@example.com', DEMO_PASSWORD);
  assert.equal(unknown.user, null);
  assert.ok(unknown.error?.includes('No demonstration account'));
});

test('getVisibleNavGroups adapts menu visibility per role', () => {
  const directorGroups = getVisibleNavGroups(APP_NAVIGATION, 'director');
  const employeeGroups = getVisibleNavGroups(APP_NAVIGATION, 'employee');

  assert.equal(directorGroups.length, 13);
  assert.ok(directorGroups.some((g) => g.id === 'administration'));
  assert.ok(!employeeGroups.some((g) => g.id === 'administration'));
  assert.ok(!employeeGroups.some((g) => g.id === 'organisation'));
  assert.ok(employeeGroups.some((g) => g.id === 'tasks'));
});

test('getDefaultRouteForRole maps every role to an accessible route', () => {
  const roles = [
    'director',
    'super_admin',
    'department_manager',
    'team_leader',
    'employee',
    'reviewer',
  ] as const;

  for (const role of roles) {
    const route = getDefaultRouteForRole(role);
    const visible = getVisibleNavGroups(APP_NAVIGATION, role);
    const found = findNavItemById(visible, route);
    assert.ok(found, `Default route ${route} should be visible for ${role}`);
  }
});

test('searchNavigation matches labels and descriptions case-insensitively', () => {
  const visible = getVisibleNavGroups(APP_NAVIGATION, 'director');
  const matches = searchNavigation(visible, 'overdue');
  assert.ok(matches.length >= 2);
  assert.ok(matches.some((m) => m.item.id === 'tasks-overdue'));
  assert.ok(matches.some((m) => m.item.id === 'reports-overdue'));
  assert.equal(searchNavigation(visible, '   ').length, 0);
});
