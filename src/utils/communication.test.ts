import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  NOTIFICATION_EVENT_TYPES,
  applyDismissNotification,
  applyMarkAllNotificationsRead,
  applyMarkNotificationRead,
  getDiscussionThreads,
  getNotificationsForScope,
  getUnreadNotificationCount,
  scanAndGenerateDueAlerts,
} from './communication';

const FIXED_TODAY = new Date(2026, 11, 20); // 2026-12-20
const TODAY_ISO = '2026-12-20';
const TIMESTAMP = '2026-12-20 12:00';

test('defines all 11 specification notification event types', () => {
  assert.equal(NOTIFICATION_EVENT_TYPES.length, 11);
  const names = new Set(NOTIFICATION_EVENT_TYPES.map((e) => e.type));
  assert.ok(names.has('Task returned'));
  assert.ok(names.has('Approval pending'));
  assert.ok(names.has('New comment'));
  assert.ok(names.has('Task overdue'));
  assert.ok(names.has('Due soon'));
});

test('ranks discussion threads with comments first and searches comment text', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const threads = getDiscussionThreads(dataset, dataset.tasks, TODAY_ISO, {
    query: '',
    departmentId: 'All',
    mode: 'all',
  });
  assert.equal(threads.length, dataset.tasks.length);
  assert.ok(threads[0].commentCount > 0);
  assert.equal(threads[threads.length - 1].commentCount, 0);

  const hindiMatches = getDiscussionThreads(dataset, dataset.tasks, TODAY_ISO, {
    query: 'लॉट',
    departmentId: 'All',
    mode: 'with_comments',
  });
  assert.equal(hindiMatches.length, 1);
  assert.equal(hindiMatches[0].task.id, 'TSK-106');

  // Newly appended comment must become latestComment even if its timestamp is earlier in the same day
  const updatedDataset = {
    ...dataset,
    comments: [
      ...dataset.comments,
      {
        id: 'CMT-NEW',
        taskId: 'TSK-105',
        authorId: 'emp-001',
        authorName: 'Rajesh Sharma (Demo)',
        body: 'Fresh reply on moisture check',
        createdAt: `${TODAY_ISO} 06:00`,
      },
    ],
  };
  const refreshed = getDiscussionThreads(updatedDataset, updatedDataset.tasks, TODAY_ISO, {
    query: 'TSK-105',
    departmentId: 'All',
    mode: 'with_comments',
  });
  assert.equal(refreshed[0].latestComment?.id, 'CMT-NEW');
});

test('manages unread counts, read toggling, bulk mark read, and dismissal', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const initialDirectorUnread = getUnreadNotificationCount(dataset.notifications, 'emp-001');
  assert.equal(initialDirectorUnread, 1);

  const marked = applyMarkNotificationRead(dataset, 'NTF-2', true);
  assert.equal(getUnreadNotificationCount(marked.notifications, 'emp-001'), 0);

  const bulk = applyMarkAllNotificationsRead(dataset, 'all', 'emp-001');
  assert.equal(bulk.updatedCount, 3);
  assert.equal(getUnreadNotificationCount(bulk.dataset.notifications, 'emp-003'), 0);

  const dismissed = applyDismissNotification(dataset, 'NTF-2');
  assert.equal(dismissed.notifications.some((n) => n.id === 'NTF-2'), false);

  const filteredUnread = getNotificationsForScope(dataset.notifications, 'all', 'emp-001', {
    query: '',
    eventType: 'All',
    readFilter: 'unread',
  });
  assert.equal(filteredUnread.length, 3);
});

test('scans overdue/due-soon/review tasks once without duplicating unread alerts', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  // emp-001 is reviewer for TSK-104 (overdue), TSK-115 (Under Review, already has unread Approval pending)
  const firstScan = scanAndGenerateDueAlerts(
    dataset,
    dataset.tasks,
    'emp-001',
    TODAY_ISO,
    TIMESTAMP
  );
  assert.ok(firstScan.createdCount >= 1);
  assert.ok(
    firstScan.dataset.notifications.some(
      (n) => n.userId === 'emp-001' && n.taskId === 'TSK-104' && n.category === 'Task overdue'
    )
  );

  // Second scan must not duplicate the exact same unread alerts
  const secondScan = scanAndGenerateDueAlerts(
    firstScan.dataset,
    firstScan.dataset.tasks,
    'emp-001',
    TODAY_ISO,
    TIMESTAMP
  );
  assert.equal(secondScan.createdCount, 0);

  // Respecting disabled notification preferences prevents generating that category
  const mutedScan = scanAndGenerateDueAlerts(
    dataset,
    dataset.tasks,
    'emp-001',
    TODAY_ISO,
    TIMESTAMP,
    { 'Task overdue': false, 'Due soon': false, 'Approval pending': false }
  );
  assert.equal(mutedScan.createdCount, 0);
});

test('handles malformed todayIso and dueDate safely without creating NaN-based alerts', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const badTasks = dataset.tasks.map((task) =>
    task.assigneeId === 'emp-001' || task.reviewerId === 'emp-001'
      ? { ...task, dueDate: 'invalid-date', status: 'In Progress' as const }
      : task
  );

  const badTodayScan = scanAndGenerateDueAlerts(
    dataset,
    badTasks,
    'emp-001',
    'not-a-date',
    TIMESTAMP
  );
  assert.equal(badTodayScan.createdCount, 0);

  const badDueScan = scanAndGenerateDueAlerts(
    dataset,
    badTasks,
    'emp-001',
    TODAY_ISO,
    TIMESTAMP
  );
  assert.equal(
    badDueScan.dataset.notifications.some(
      (n) => n.id.startsWith('NTF-SCAN-') && (n.category === 'Due soon' || n.category === 'Task overdue')
    ),
    false
  );
});
