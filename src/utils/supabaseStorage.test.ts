import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SUPABASE_ATTACHMENT_BYTES,
  buildTaskAttachmentStoragePath,
  resolveAttachmentMimeType,
  sanitizeStorageFilename,
  validateSupabaseAttachment,
} from '../lib/supabase/storage';

describe('Supabase task-attachments Storage helper', () => {
  it('sanitizes unsafe filenames and prevents path traversal', () => {
    assert.equal(sanitizeStorageFilename('../../invoice 2027 (final).PDF'), 'invoice_2027_final_.PDF');
    assert.equal(sanitizeStorageFilename('...'), 'attachment');
    assert.equal(
      buildTaskAttachmentStoragePath('TSK-101', 'ATT-42', 'site/photo 1.jpg'),
      'TSK-101/ATT-42-photo_1.jpg'
    );
  });

  it('resolves allowed MIME types with extension fallback', () => {
    assert.equal(resolveAttachmentMimeType('report.xlsx', ''), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.equal(resolveAttachmentMimeType('photo.JPG', ''), 'image/jpeg');
    assert.equal(resolveAttachmentMimeType('doc.pdf', 'application/pdf'), 'application/pdf');
    assert.equal(resolveAttachmentMimeType('sheet.csv', 'text/csv'), 'text/csv');
  });

  it('validates allowed types and enforces 25 MiB limit strictly', () => {
    assert.equal(validateSupabaseAttachment({ name: 'gate-pass.jpg', size: 1024, type: 'image/jpeg' }).valid, true);
    assert.equal(validateSupabaseAttachment({ name: 'audit.pdf', size: MAX_SUPABASE_ATTACHMENT_BYTES, type: 'application/pdf' }).valid, true);
    assert.equal(validateSupabaseAttachment({ name: 'huge.pdf', size: MAX_SUPABASE_ATTACHMENT_BYTES + 1, type: 'application/pdf' }).valid, false);
    assert.equal(validateSupabaseAttachment({ name: 'empty.png', size: 0, type: 'image/png' }).valid, false);
    // Reject potentially dangerous types such as HTML, SVG, JS, EXE
    assert.equal(validateSupabaseAttachment({ name: 'xss.svg', size: 500, type: 'image/svg+xml' }).valid, false);
    assert.equal(validateSupabaseAttachment({ name: 'page.html', size: 500, type: 'text/html' }).valid, false);
    assert.equal(validateSupabaseAttachment({ name: 'run.exe', size: 500, type: 'application/x-msdownload' }).valid, false);
  });
});
