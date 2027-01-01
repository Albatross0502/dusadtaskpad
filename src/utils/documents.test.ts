import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  DEFAULT_DEMO_LINKED_DOCUMENTS,
  applyRemoveLinkedDocument,
  applySaveLinkedDocument,
  classifyAttachmentGroup,
  filterLinkedDocuments,
  flattenTaskAttachments,
  isSafeHttpUrl,
  summarizeAttachmentLibrary,
  validateLinkedDocumentInput,
} from './documents';

const FIXED_TODAY = new Date(2026, 11, 20);

test('classifies attachment mime types and extensions cleanly', () => {
  assert.equal(classifyAttachmentGroup('image/png', 'photo.png'), 'Image');
  assert.equal(classifyAttachmentGroup('application/pdf', 'invoice.pdf'), 'PDF');
  assert.equal(classifyAttachmentGroup('text/csv', 'report.csv'), 'Spreadsheet');
  assert.equal(classifyAttachmentGroup('text/plain', 'notes.txt'), 'Document');
  assert.equal(classifyAttachmentGroup('application/octet-stream', 'archive.bin'), 'Other');
});

test('flattens, filters, and summarizes task attachments across authorised tasks', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  dataset.tasks[0] = {
    ...dataset.tasks[0],
    attachments: [
      {
        id: 'ATT-1',
        name: 'gstr-sheet.csv',
        sizeBytes: 2048,
        mimeType: 'text/csv',
        uploadedById: 'emp-007',
        uploadedByName: 'Vikas Gupta (Demo)',
        uploadedAt: '2026-12-20 10:00',
        dataUrl: 'data:text/csv;base64,YSxi',
        storageKind: 'localstorage',
      },
      {
        id: 'ATT-2',
        name: 'ledger-scan.pdf',
        sizeBytes: 600000,
        mimeType: 'application/pdf',
        uploadedById: 'emp-003',
        uploadedByName: 'Amit Kulkarni (Demo)',
        uploadedAt: '2026-12-20 12:00',
        storageKind: 'indexeddb',
      },
    ],
  };

  const all = flattenTaskAttachments(dataset, dataset.tasks, {
    query: '',
    departmentId: 'All',
    fileGroup: 'All',
    storageKind: 'All',
  });
  assert.equal(all.length, 2);
  assert.equal(all[0].attachment.id, 'ATT-2'); // newest first

  const summary = summarizeAttachmentLibrary(all);
  assert.equal(summary.totalFiles, 2);
  assert.equal(summary.totalBytes, 602048);
  assert.equal(summary.localStorageCount, 1);
  assert.equal(summary.indexedDbCount, 1);
  assert.equal(summary.tasksWithFiles, 1);

  const pdfOnly = flattenTaskAttachments(dataset, dataset.tasks, {
    query: 'ledger',
    departmentId: 'dept-acc',
    fileGroup: 'PDF',
    storageKind: 'indexeddb',
  });
  assert.equal(pdfOnly.length, 1);
});

test('validates safe HTTP/HTTPS URLs and manages linked document CRUD', () => {
  assert.equal(isSafeHttpUrl('https://example.com/doc'), true);
  assert.equal(isSafeHttpUrl('http://intranet.local/spec'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('not-a-url'), false);

  const bad = validateLinkedDocumentInput({
    taskId: '',
    title: 'Hi',
    url: 'javascript:alert(1)',
    category: 'Other',
    note: '',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.taskId);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.url);

  const dataset = createDemoDataset(FIXED_TODAY);
  const added = applySaveLinkedDocument(dataset, {
    input: {
      taskId: 'TSK-105',
      title: 'Calibration Log Reference',
      url: 'https://example.com/calibration',
      category: 'Quality Report',
      note: 'Sample reference',
    },
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-20 14:00',
  });
  assert.equal(added.ok, true);
  assert.equal(
    (added.dataset.linkedDocuments ?? []).length,
    DEFAULT_DEMO_LINKED_DOCUMENTS.length + 1
  );

  const updated = applySaveLinkedDocument(added.dataset, {
    editingId: added.docId,
    input: {
      taskId: 'TSK-105',
      title: 'Updated Calibration Log',
      url: 'https://example.com/calibration-v2',
      category: 'Compliance',
      note: '',
    },
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-20 14:15',
  });
  assert.equal(updated.ok, true);
  const filtered = filterLinkedDocuments(
    updated.dataset.linkedDocuments ?? [],
    updated.dataset,
    updated.dataset.tasks,
    { query: 'Updated Calibration', departmentId: 'dept-qty', category: 'Compliance' }
  );
  assert.equal(filtered.length, 1);

  const removed = applyRemoveLinkedDocument(updated.dataset, {
    docId: added.docId!,
    actorId: 'emp-001',
    actorName: 'Rajesh Sharma (Demo)',
    timestamp: '2026-12-20 14:30',
  });
  assert.equal(
    (removed.linkedDocuments ?? []).length,
    DEFAULT_DEMO_LINKED_DOCUMENTS.length
  );
});

test('guards attachment size totals against negative or non-finite values', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  dataset.tasks[0] = {
    ...dataset.tasks[0],
    attachments: [
      {
        id: 'ATT-GOOD',
        name: 'good.txt',
        sizeBytes: 512,
        mimeType: 'text/plain',
        uploadedById: 'emp-001',
        uploadedByName: 'Rajesh Sharma (Demo)',
        uploadedAt: '2026-12-20 10:00',
        storageKind: 'metadata',
      },
      {
        id: 'ATT-BAD-NEG',
        name: 'neg.txt',
        sizeBytes: -200,
        mimeType: 'text/plain',
        uploadedById: 'emp-001',
        uploadedByName: 'Rajesh Sharma (Demo)',
        uploadedAt: '2026-12-20 10:01',
        storageKind: 'metadata',
      },
      {
        id: 'ATT-BAD-NAN',
        name: 'nan.txt',
        sizeBytes: Number.NaN,
        mimeType: 'text/plain',
        uploadedById: 'emp-001',
        uploadedByName: 'Rajesh Sharma (Demo)',
        uploadedAt: '2026-12-20 10:02',
        storageKind: 'metadata',
      },
    ],
  };

  const items = flattenTaskAttachments(dataset, dataset.tasks, {
    query: '',
    departmentId: 'All',
    fileGroup: 'All',
    storageKind: 'All',
  });
  const summary = summarizeAttachmentLibrary(items);
  assert.equal(summary.totalFiles, 3);
  assert.equal(summary.totalBytes, 512);
});

test('handles google_drive attachments in flattening, filtering, driveFileId detection, and summary', () => {
  const dataset = createDemoDataset(FIXED_TODAY);
  dataset.tasks[0] = {
    ...dataset.tasks[0],
    attachments: [
      {
        id: 'ATT-GD-1',
        name: 'audit-pack.pdf',
        sizeBytes: 120000,
        mimeType: 'application/pdf',
        uploadedById: 'emp-001',
        uploadedByName: 'Rajesh Sharma (Demo)',
        uploadedAt: '2026-12-20 15:00',
        storageKind: 'google_drive',
        driveFileId: '1driveFileIdAbc',
        driveFolderPath: 'DUSAD TASKPAD/Accounts/TSK-101',
      },
      {
        id: 'ATT-GD-2',
        name: 'receipt.jpg',
        sizeBytes: 45000,
        mimeType: 'image/jpeg',
        uploadedById: 'emp-001',
        uploadedByName: 'Rajesh Sharma (Demo)',
        uploadedAt: '2026-12-20 15:05',
        // no explicit storageKind — should detect google_drive via driveFileId
        driveFileId: '1driveFileIdXyz',
      },
    ],
  };

  const driveOnly = flattenTaskAttachments(dataset, dataset.tasks, {
    query: '',
    departmentId: 'All',
    fileGroup: 'All',
    storageKind: 'google_drive',
  });
  assert.equal(driveOnly.length, 2);
  assert.equal(driveOnly[0].attachment.id, 'ATT-GD-2');
  assert.equal(driveOnly[0].storageKind, 'google_drive');

  const summary = summarizeAttachmentLibrary(driveOnly);
  assert.equal(summary.googleDriveCount, 2);
  assert.equal(summary.totalBytes, 165000);
});
