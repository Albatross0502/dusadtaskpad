import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  NOTIFICATION_EVENT_TYPES,
  applyDismissNotification,
  applyMarkAllNotificationsRead,
  applyMarkNotificationRead,
  buildCommentAttachmentRefs,
  detectActiveMentionQuery,
  extractMentionedEmployeeIds,
  filterMentionCandidates,
  getDiscussionThreads,
  getEmployeeMentionHandle,
  getNotificationsForScope,
  getUnreadNotificationCount,
  groupCommentsIntoThreads,
  insertMentionAtCursor,
  parseCommentBodySegments,
  scanAndGenerateDueAlerts,
} from './communication';

const FIXED_TODAY = new Date(2026, 11, 20); // 2026-12-20
const TODAY_ISO = '2026-12-20';
const TIMESTAMP = '2026-12-20 12:00';

test('defines all 18 Phase 13/13A specification notification event types', () => {
  assert.equal(NOTIFICATION_EVENT_TYPES.length, 18);
  const names = new Set(NOTIFICATION_EVENT_TYPES.map((e) => e.type));
  assert.ok(names.has('Task reassigned'));
  assert.ok(names.has('Deadline approaching'));
  assert.ok(names.has('Due today'));
  assert.ok(names.has('Daily pending reminder'));
  assert.ok(names.has('Deadline changed'));
  assert.ok(names.has('Task cancelled'));
  assert.ok(names.has('Task returned'));
  assert.ok(names.has('Approval pending'));
  assert.ok(names.has('New comment'));
  assert.ok(names.has('Task overdue'));
  assert.ok(names.has('Due soon'));
  assert.ok(names.has('Company announcement'));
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
    {
      'Task overdue': false,
      'Due today': false,
      'Due soon': false,
      'Deadline approaching': false,
      'Daily pending reminder': false,
      'Approval pending': false,
    }
  );
  assert.equal(mutedScan.createdCount, 0);
});

test('Phase 11: scans Due today, Deadline approaching (+2..3d), and deduplicated Daily pending reminder', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const syntheticTasks = [
    { ...dataset.tasks[0], id: 'T-TODAY', assigneeId: 'emp-009', additionalAssigneeIds: [], reviewerId: 'emp-001', dueDate: '2026-12-20', status: 'In Progress' as const, closedIncomplete: false },
    { ...dataset.tasks[0], id: 'T-APPR', assigneeId: 'emp-009', additionalAssigneeIds: [], reviewerId: 'emp-001', dueDate: '2026-12-22', status: 'Assigned' as const, closedIncomplete: false },
  ];
  const first = scanAndGenerateDueAlerts(dataset, syntheticTasks, 'emp-009', TODAY_ISO, TIMESTAMP);
  assert.ok(first.dataset.notifications.some((n) => n.taskId === 'T-TODAY' && n.category === 'Due today'));
  assert.ok(first.dataset.notifications.some((n) => n.taskId === 'T-APPR' && n.category === 'Deadline approaching'));
  assert.equal(
    first.dataset.notifications.filter((n) => n.userId === 'emp-009' && n.category === 'Daily pending reminder').length,
    1
  );

  // Repeat scan must not duplicate unread daily digest or task alerts
  const second = scanAndGenerateDueAlerts(first.dataset, syntheticTasks, 'emp-009', TODAY_ISO, TIMESTAMP);
  assert.equal(second.createdCount, 0);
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

test('Phase 10: @mention handle generation, autocomplete detection, filtering, and insertion', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const kavita = dataset.employees.find((e) => e.id === 'emp-006')!;
  assert.equal(getEmployeeMentionHandle(kavita), 'kavita.joshi');

  // Detects active query at start or after whitespace, ignores emails
  assert.deepEqual(detectActiveMentionQuery('@kav', 4), {
    start: 0,
    end: 4,
    query: 'kav',
  });
  assert.deepEqual(detectActiveMentionQuery('Please check @suresh.y', 22), {
    start: 13,
    end: 22,
    query: 'suresh.y',
  });
  assert.equal(detectActiveMentionQuery('email test@dusad.local', 22), null);
  assert.equal(detectActiveMentionQuery('hello world', 11), null);

  const filtered = filterMentionCandidates(dataset.employees, 'kavita', 'emp-001', 5);
  assert.ok(filtered.some((e) => e.id === 'emp-006'));
  assert.equal(
    filterMentionCandidates(dataset.employees, 'kavita', 'emp-006', 5).some(
      (e) => e.id === 'emp-006'
    ),
    false
  );

  // Inserts handle with single trailing space cleanly
  const text = 'Hi @kav please review';
  const range = detectActiveMentionQuery(text, 7)!;
  const inserted = insertMentionAtCursor(text, range, kavita);
  assert.equal(inserted.nextText, 'Hi @kavita.joshi please review');
  assert.equal(inserted.nextCursorPos, 'Hi @kavita.joshi '.length);
});

test('Phase 10: extracts unique mentioned IDs and tokenizes body safely without email false positives', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const body =
    'कृपया @kavita.joshi, और @rajesh.sharma को कॉपी करें। Contact ops@dusad.local or @kavita.joshi!';
  const ids = extractMentionedEmployeeIds(body, dataset.employees);
  assert.deepEqual(ids.sort(), ['emp-001', 'emp-006']);

  const segments = parseCommentBodySegments(body, dataset.employees);
  const mentions = segments.filter((s) => s.type === 'mention');
  assert.equal(mentions.length, 3);
  assert.equal(mentions[0].text, '@kavita.joshi');
  assert.equal(mentions[0].employee?.id, 'emp-006');
  assert.equal(mentions[1].text, '@rajesh.sharma');
  assert.equal(mentions[2].text, '@kavita.joshi');
  // Reconstructing segments reproduces the original string verbatim
  assert.equal(segments.map((s) => s.text).join(''), body);
});

test('Phase 10: groups comments into single-level threads with orphan and cycle guards', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const tsk106Comments = dataset.comments.filter((c) => c.taskId === 'TSK-106');
  const seededThreads = groupCommentsIntoThreads(tsk106Comments);
  assert.ok(seededThreads.some((n) => n.comment.id === 'CMT-1' && n.replies.some((r) => r.id === 'CMT-4')));

  // Multi-level reply collapses under root, orphan stays as root, cycle terminates safely
  const synthetic = [
    { id: 'R1', taskId: 'T', authorId: 'e1', authorName: 'A', body: 'root', createdAt: '2026-12-20 09:00' },
    { id: 'C1', taskId: 'T', authorId: 'e2', authorName: 'B', body: 'reply1', createdAt: '2026-12-20 09:05', parentCommentId: 'R1' },
    { id: 'C2', taskId: 'T', authorId: 'e3', authorName: 'C', body: 'nested', createdAt: '2026-12-20 09:10', parentCommentId: 'C1' },
    { id: 'ORPH', taskId: 'T', authorId: 'e1', authorName: 'A', body: 'orphan', createdAt: '2026-12-20 09:15', parentCommentId: 'MISSING' },
  ];
  const grouped = groupCommentsIntoThreads(synthetic);
  assert.equal(grouped.length, 2);
  assert.deepEqual(
    grouped[0].replies.map((r) => r.id),
    ['C1', 'C2']
  );
  assert.equal(grouped[1].comment.id, 'ORPH');

  const cyclic = [
    { id: 'X', taskId: 'T', authorId: 'e1', authorName: 'A', body: 'x', createdAt: '2026-12-20 09:00', parentCommentId: 'Y' },
    { id: 'Y', taskId: 'T', authorId: 'e2', authorName: 'B', body: 'y', createdAt: '2026-12-20 09:01', parentCommentId: 'X' },
  ];
  // Must terminate without hanging or throwing
  const cyclicResult = groupCommentsIntoThreads(cyclic);
  assert.ok(Array.isArray(cyclicResult));
});

test('Phase 10: builds attachment refs (real + legacy) and thread search matches linked filenames', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  const taskWithLegacy = {
    ...dataset.tasks[0],
    attachments: [],
    attachmentMeta: {
      name: 'batch-qc-report.pdf',
      sizeBytes: 12000,
      mimeType: 'application/pdf',
    },
  };
  const legacyRefs = buildCommentAttachmentRefs(taskWithLegacy, [`ATT-LEGACY-${taskWithLegacy.id}`]);
  assert.deepEqual(legacyRefs, [
    {
      attachmentId: `ATT-LEGACY-${taskWithLegacy.id}`,
      name: 'batch-qc-report.pdf',
      storageKind: 'metadata',
    },
  ]);

  const updatedDataset = {
    ...dataset,
    comments: [
      ...dataset.comments,
      {
        id: 'CMT-FILE-1',
        taskId: 'TSK-106',
        authorId: 'emp-005',
        authorName: 'Suresh Yadav (Demo)',
        body: 'Shared updated evidence.',
        createdAt: `${TODAY_ISO} 13:00`,
        attachmentRefs: [
          {
            attachmentId: 'ATT-99',
            name: 'mustard-oil-coa-lot88.txt',
            storageKind: 'indexeddb' as const,
          },
        ],
      },
    ],
  };
  const matched = getDiscussionThreads(updatedDataset, updatedDataset.tasks, TODAY_ISO, {
    query: 'coa-lot88',
    departmentId: 'All',
    mode: 'with_comments',
  });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].task.id, 'TSK-106');
  assert.ok(matched[0].replyCount >= 1);
});

