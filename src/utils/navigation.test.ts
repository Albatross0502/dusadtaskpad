import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_NAVIGATION } from '../constants/navigation';
import {
  buildHistoryState,
  closeTopModalBackCloser,
  formatRouteHash,
  getOpenModalBackCloserCount,
  getVisibleNavGroups,
  hasOpenModalBackClosers,
  isRouteAccessibleForRole,
  parseHistoryState,
  parseRouteHash,
  registerModalBackCloser,
  resetModalBackStackForTests,
  resolveHistoryPopAction,
  shouldPushHistoryEntry,
} from './navigation';

test('formatRouteHash and parseRouteHash round-trip routes, task details, and foundation', () => {
  assert.equal(formatRouteHash('tasks-all'), '#tasks-all');
  assert.deepEqual(parseRouteHash('#tasks-all'), {
    routeId: 'tasks-all',
    taskId: null,
    foundation: false,
  });

  const detailHash = formatRouteHash('tasks-details', { taskId: 'TSK-104' });
  assert.equal(detailHash, '#tasks-details?taskId=TSK-104');
  assert.deepEqual(parseRouteHash(detailHash), {
    routeId: 'tasks-details',
    taskId: 'TSK-104',
    foundation: false,
  });

  assert.equal(formatRouteHash('dashboard-company', { foundation: true }), '#foundation');
  assert.deepEqual(parseRouteHash('#foundation'), {
    routeId: null,
    taskId: null,
    foundation: true,
  });

  assert.deepEqual(parseRouteHash('#/reports-tasks'), {
    routeId: 'reports-tasks',
    taskId: null,
    foundation: false,
  });

  assert.deepEqual(parseRouteHash(''), {
    routeId: null,
    taskId: null,
    foundation: false,
  });

  // Malformed percent encoding should fail safely without throwing
  assert.deepEqual(parseRouteHash('#%E0%A4%A'), {
    routeId: null,
    taskId: null,
    foundation: false,
  });
});

test('buildHistoryState and parseHistoryState validate app-tagged entries', () => {
  const entry = buildHistoryState('tasks-details', 2, { taskId: 'TSK-200' });
  assert.deepEqual(parseHistoryState(entry), {
    app: 'dusad-taskpad',
    routeId: 'tasks-details',
    taskId: 'TSK-200',
    foundation: false,
    index: 2,
  });

  const guardEntry = buildHistoryState('dashboard-my', 1, { modalGuard: true });
  assert.equal(parseHistoryState(guardEntry)?.modalGuard, true);

  assert.equal(parseHistoryState(null), null);
  assert.equal(parseHistoryState({ routeId: 'tasks-all', index: 0 }), null);
  assert.equal(parseHistoryState({ app: 'dusad-taskpad', routeId: '', index: 0 }), null);
});

test('shouldPushHistoryEntry avoids duplicate history entries', () => {
  assert.equal(
    shouldPushHistoryEntry(
      { routeId: 'tasks-all', taskId: null, foundation: false },
      { routeId: 'tasks-all', taskId: null, foundation: false }
    ),
    false
  );

  assert.equal(
    shouldPushHistoryEntry(
      { routeId: 'tasks-all', taskId: null, foundation: false },
      { routeId: 'tasks-details', taskId: 'TSK-101', foundation: false }
    ),
    true
  );

  assert.equal(
    shouldPushHistoryEntry(
      { routeId: 'tasks-details', taskId: 'TSK-101', foundation: false },
      { routeId: 'tasks-details', taskId: 'TSK-102', foundation: false }
    ),
    true
  );

  assert.equal(
    shouldPushHistoryEntry(
      { routeId: 'tasks-details', taskId: 'TSK-101', foundation: false },
      { routeId: 'tasks-details', taskId: 'TSK-101', foundation: false }
    ),
    false
  );

  assert.equal(
    shouldPushHistoryEntry(
      { routeId: 'dashboard-company', taskId: null, foundation: false },
      { routeId: 'dashboard-company', taskId: null, foundation: true }
    ),
    true
  );
});

test('isRouteAccessibleForRole enforces role visibility', () => {
  const employeeGroups = getVisibleNavGroups(APP_NAVIGATION, 'employee');
  assert.equal(isRouteAccessibleForRole(employeeGroups, 'dashboard-my'), true);
  assert.equal(isRouteAccessibleForRole(employeeGroups, 'admin-users'), false);

  const directorGroups = getVisibleNavGroups(APP_NAVIGATION, 'director');
  assert.equal(isRouteAccessibleForRole(directorGroups, 'admin-users'), true);
  assert.equal(isRouteAccessibleForRole(directorGroups, 'dashboard-company'), true);
});

test('resolveHistoryPopAction prioritizes open modals, then unsaved form guard, then role-safe navigation', () => {
  const employeeGroups = getVisibleNavGroups(APP_NAVIGATION, 'employee');

  assert.deepEqual(
    resolveHistoryPopAction({
      hasOpenModal: true,
      currentRouteId: 'tasks-create',
      currentTaskId: null,
      currentFoundation: false,
      taskFormDirty: true,
      target: { routeId: 'tasks-my', taskId: null, foundation: false },
      visibleGroups: employeeGroups,
      fallbackRouteId: 'dashboard-my',
    }),
    { kind: 'close_modal' }
  );

  assert.deepEqual(
    resolveHistoryPopAction({
      hasOpenModal: false,
      currentRouteId: 'tasks-create',
      currentTaskId: null,
      currentFoundation: false,
      taskFormDirty: true,
      target: { routeId: 'tasks-my', taskId: null, foundation: false },
      visibleGroups: employeeGroups,
      fallbackRouteId: 'dashboard-my',
    }),
    {
      kind: 'confirm_unsaved',
      targetRouteId: 'tasks-my',
      targetTaskId: null,
      targetFoundation: false,
    }
  );

  // Restricted route falls back safely to default role route
  assert.deepEqual(
    resolveHistoryPopAction({
      hasOpenModal: false,
      currentRouteId: 'tasks-my',
      currentTaskId: null,
      currentFoundation: false,
      taskFormDirty: false,
      target: { routeId: 'admin-users', taskId: null, foundation: false },
      visibleGroups: employeeGroups,
      fallbackRouteId: 'dashboard-my',
    }),
    {
      kind: 'navigate',
      routeId: 'dashboard-my',
      taskId: null,
      foundation: false,
    }
  );

  assert.deepEqual(
    resolveHistoryPopAction({
      hasOpenModal: false,
      currentRouteId: 'tasks-all',
      currentTaskId: null,
      currentFoundation: false,
      taskFormDirty: false,
      target: { routeId: 'tasks-details', taskId: 'TSK-105', foundation: false },
      visibleGroups: getVisibleNavGroups(APP_NAVIGATION, 'director'),
      fallbackRouteId: 'dashboard-company',
    }),
    {
      kind: 'navigate',
      routeId: 'tasks-details',
      taskId: 'TSK-105',
      foundation: false,
    }
  );
});

test('modal Back-close stack closes topmost modal in LIFO order and cleans up properly', () => {
  resetModalBackStackForTests();
  const closed: string[] = [];

  assert.equal(hasOpenModalBackClosers(), false);
  assert.equal(closeTopModalBackCloser(), false);

  const unsub1 = registerModalBackCloser(() => closed.push('first'));
  const unsub2 = registerModalBackCloser(() => closed.push('second'));

  assert.equal(getOpenModalBackCloserCount(), 2);
  assert.equal(closeTopModalBackCloser(), true);
  assert.deepEqual(closed, ['second']);

  unsub2();
  assert.equal(getOpenModalBackCloserCount(), 1);
  assert.equal(closeTopModalBackCloser(), true);
  assert.deepEqual(closed, ['second', 'first']);

  unsub1();
  assert.equal(hasOpenModalBackClosers(), false);
});
