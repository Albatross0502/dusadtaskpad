import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_DRIVE_UPLOAD_BYTES,
  buildAttachmentSoftDeleteNote,
  buildTaskDriveFolderSegments,
  escapeDriveQueryLiteral,
  formatDriveFolderPath,
  sanitizeDriveFilename,
  sanitizeDriveSegment,
  validateDriveUploadFile,
} from '../lib/google/driveHelpers';

describe('google/driveHelpers (Phase 7)', () => {
  it('allows valid office, PDF, CSV, TXT, and image files under 25 MiB', () => {
    const pdf = validateDriveUploadFile({
      name: 'Invoice 2027.pdf',
      size: 250_000,
      type: 'application/pdf',
    });
    assert.equal(pdf.valid, true);
    assert.equal(pdf.resolvedMimeType, 'application/pdf');

    const xlsx = validateDriveUploadFile({
      name: 'Ledger.xlsx',
      size: 120_000,
      type: '',
    });
    assert.equal(xlsx.valid, true);
    assert.equal(
      xlsx.resolvedMimeType,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  });

  it('blocks executable files, active scripts, HTML, and SVG', () => {
    for (const badName of ['setup.exe', 'run.sh', 'script.js', 'phish.html', 'xss.svg', 'macro.bat']) {
      const result = validateDriveUploadFile({ name: badName, size: 1024, type: 'text/plain' });
      assert.equal(result.valid, false, `Expected ${badName} to be blocked`);
      assert.match(result.error ?? '', /blocked/i);
    }
  });

  it('rejects empty files and files exceeding 25 MiB', () => {
    assert.equal(validateDriveUploadFile({ name: 'empty.pdf', size: 0 }).valid, false);
    assert.equal(
      validateDriveUploadFile({ name: 'huge.pdf', size: MAX_DRIVE_UPLOAD_BYTES + 1, type: 'application/pdf' }).valid,
      false
    );
  });

  it('sanitizes folder segments and filenames cleanly', () => {
    assert.deepEqual(buildTaskDriveFolderSegments('Accounts / Finance', 'TSK:101'), [
      'DUSAD TASKPAD',
      'Accounts Finance',
      'TSK 101',
    ]);
    assert.equal(
      formatDriveFolderPath('HR * Admin', 'TASK/99'),
      'DUSAD TASKPAD/HR Admin/TASK 99'
    );
    assert.equal(sanitizeDriveSegment('   ', 'Fallback'), 'Fallback');
    assert.equal(sanitizeDriveFilename('../../secret/report?.pdf'), 'report_.pdf');
  });

  it('escapes Drive query literals safely', () => {
    assert.equal(escapeDriveQueryLiteral("O'Brien \\ Finance"), "O\\'Brien \\\\ Finance");
  });

  it('builds a clear soft-delete audit note preserving recoverability wording', () => {
    const note = buildAttachmentSoftDeleteNote('bill.pdf', 'Hardik', '2027-01-02 10:00 IST');
    assert.match(note, /bill\.pdf/);
    assert.match(note, /Trash/);
    assert.match(note, /recoverable/);
  });
});
