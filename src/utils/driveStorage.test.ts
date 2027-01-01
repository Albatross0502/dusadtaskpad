import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIVE_ROOT_FOLDER_NAME,
  MAX_DRIVE_UPLOAD_BYTES,
  buildDriveFolderPathLabel,
  buildDriveFolderSegments,
  buildDriveObjectName,
  canActorAccessTaskRecord,
  computeActiveStorageProvider,
  escapeDriveQueryLiteral,
  getDriveContentDisposition,
  readDriveEnvConfig,
  sanitizeDriveFilename,
  sanitizeDriveFolderSegment,
  validateDriveUploadMetadata,
} from '../server/driveStorageHelpers';

describe('Google Drive server storage helpers', () => {
  it('sanitizes Drive folder segments and builds predictable folder paths', () => {
    assert.equal(sanitizeDriveFolderSegment('  Accounts / Finance:*? '), 'Accounts Finance');
    assert.equal(sanitizeDriveFolderSegment('...'), 'General');
    assert.deepEqual(buildDriveFolderSegments('Quality Control', 'TSK-105'), [
      'Quality Control',
      'TSK-105',
    ]);
    assert.equal(
      buildDriveFolderPathLabel('Purchase & Stores', 'TSK-209'),
      `${DRIVE_ROOT_FOLDER_NAME}/Purchase & Stores/TSK-209`
    );
  });

  it('escapes backslashes and single quotes for Google Drive v3 search queries', () => {
    assert.equal(
      escapeDriveQueryLiteral(`O'Brien\\Accounts`),
      `O\\'Brien\\\\Accounts`
    );
  });

  it('sanitizes filenames, blocks traversal, and prevents header injection', () => {
    assert.equal(sanitizeDriveFilename('../../secret report (2027).PDF'), 'secret_report_2027_.PDF');
    assert.equal(sanitizeDriveFilename('...'), 'attachment');
    assert.equal(buildDriveObjectName('ATT-77', 'dir/photo 1.jpg'), 'ATT-77-photo_1.jpg');
    assert.equal(
      getDriveContentDisposition('invoice"\r\nX-Injected: evil.pdf', true),
      'attachment; filename="invoice_X-Injected_evil.pdf"'
    );
    assert.equal(
      getDriveContentDisposition('note.txt', false),
      'inline; filename="note.txt"'
    );
  });

  it('reads Drive env config honestly and normalizes escaped PEM newlines', () => {
    const empty = readDriveEnvConfig({});
    assert.equal(empty.configured, false);
    assert.deepEqual(empty.missingKeys, [
      'GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL',
      'GOOGLE_DRIVE_PRIVATE_KEY',
      'GOOGLE_DRIVE_ROOT_FOLDER_ID',
    ]);

    const ready = readDriveEnvConfig({
      GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: 'drive-bot@company.iam.gserviceaccount.com',
      GOOGLE_DRIVE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
      GOOGLE_DRIVE_ROOT_FOLDER_ID: '1abcFolderIdXYZ',
    });
    assert.equal(ready.configured, true);
    assert.equal(ready.missingKeys.length, 0);
    assert.ok(ready.privateKey.includes('\nabc\n'));
  });

  it('computes active storage provider honestly from server configuration', () => {
    assert.equal(
      computeActiveStorageProvider({ driveConfigured: true, supabaseConfigured: true }),
      'google_drive'
    );
    assert.equal(
      computeActiveStorageProvider({ driveConfigured: true, supabaseConfigured: false }),
      'local_preview'
    );
    assert.equal(
      computeActiveStorageProvider({ driveConfigured: false, supabaseConfigured: true }),
      'supabase'
    );
    assert.equal(
      computeActiveStorageProvider({ driveConfigured: false, supabaseConfigured: false }),
      'local_preview'
    );
  });

  it('validates upload metadata, size caps, task IDs, and blocks dangerous extensions', () => {
    assert.equal(
      validateDriveUploadMetadata({
        taskId: 'TSK-101',
        fileName: 'invoice.pdf',
        sizeBytes: 1024,
        mimeType: 'application/pdf',
      }).valid,
      true
    );
    assert.equal(
      validateDriveUploadMetadata({
        taskId: 'TSK-102',
        fileName: 'sheet.xlsx',
        sizeBytes: MAX_DRIVE_UPLOAD_BYTES,
        mimeType: '',
      }).valid,
      true
    );
    assert.equal(
      validateDriveUploadMetadata({
        taskId: 'TSK-103',
        fileName: 'photo.jpg',
        sizeBytes: 4096,
        mimeType: 'image/jpeg',
      }).valid,
      true
    );
    assert.equal(
      validateDriveUploadMetadata({
        taskId: 'TSK-104',
        fileName: 'huge.pdf',
        sizeBytes: MAX_DRIVE_UPLOAD_BYTES + 1,
        mimeType: 'application/pdf',
      }).valid,
      false
    );
    assert.equal(
      validateDriveUploadMetadata({
        taskId: 'TSK-105',
        fileName: 'empty.pdf',
        sizeBytes: 0,
        mimeType: 'application/pdf',
      }).valid,
      false
    );
    assert.equal(
      validateDriveUploadMetadata({
        taskId: '../bad/id',
        fileName: 'ok.pdf',
        sizeBytes: 100,
        mimeType: 'application/pdf',
      }).valid,
      false
    );
    for (const badName of ['xss.svg', 'page.html', 'drop.exe', 'script.js']) {
      assert.equal(
        validateDriveUploadMetadata({
          taskId: 'TSK-106',
          fileName: badName,
          sizeBytes: 512,
          mimeType: '',
        }).valid,
        false,
        `expected ${badName} to be rejected`
      );
    }
  });

  it('enforces least-privilege task attachment access rules mirroring RLS', () => {
    const task = {
      creatorId: 'emp-creator',
      assigneeId: 'emp-assignee',
      reviewerId: 'emp-reviewer',
      departmentId: 'dept-acc',
      additionalAssigneeIds: ['emp-helper'],
    };

    assert.equal(
      canActorAccessTaskRecord({ role: 'super_admin', employeeId: 'emp-admin', departmentId: 'dept-hq', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'director', employeeId: 'emp-dir', departmentId: 'dept-hq', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'employee', employeeId: 'emp-creator', departmentId: 'dept-other', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'employee', employeeId: 'emp-assignee', departmentId: 'dept-other', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'employee', employeeId: 'emp-reviewer', departmentId: 'dept-other', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'employee', employeeId: 'emp-helper', departmentId: 'dept-other', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'department_manager', employeeId: 'emp-mgr', departmentId: 'dept-acc', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'team_leader', employeeId: 'emp-tl', departmentId: 'dept-acc', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'reviewer', employeeId: 'emp-rev2', departmentId: 'dept-acc', task }),
      true
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'department_manager', employeeId: 'emp-mgr2', departmentId: 'dept-sales', task }),
      false
    );
    assert.equal(
      canActorAccessTaskRecord({ role: 'employee', employeeId: 'emp-stranger', departmentId: 'dept-acc', task }),
      false
    );
  });
});
