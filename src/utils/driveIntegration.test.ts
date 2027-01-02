import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TaskRecord } from '../types/domain.ts';
import {
  DRIVE_FOLDER_MIME,
  buildDriveItemsFromTaskAttachments,
  canAccessDriveFolder,
  canPreviewDriveItem,
  canUseDriveFunction,
  classifyDriveApiError,
  classifyDriveFileCategory,
  createDefaultDrivePolicy,
  filterDriveItems,
  formatDriveFileSize,
  getEffectiveDrivePermissions,
  isDriveItemVisibleToCaller,
  isValidDriveId,
  isValidShareEmail,
  sanitizeDriveWebUrl,
  validateDriveUploadFile,
  type DrivePolicyConfig,
} from './driveIntegration.ts';

describe('Phase 39 Google Drive integration helpers', () => {
  it('classifies Drive file categories, sizes, preview support, and validates uploads safely', () => {
    assert.equal(classifyDriveFileCategory(DRIVE_FOLDER_MIME, 'HR'), 'folder');
    assert.equal(classifyDriveFileCategory('application/pdf', 'SOP.pdf'), 'pdf');
    assert.equal(
      classifyDriveFileCategory(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Policy.docx'
      ),
      'word'
    );
    assert.equal(
      classifyDriveFileCategory(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Sheet.xlsx'
      ),
      'excel'
    );
    assert.equal(classifyDriveFileCategory('image/png', 'photo.png'), 'image');
    assert.equal(classifyDriveFileCategory('text/plain', 'notes.txt'), 'text');
    assert.equal(formatDriveFileSize(0), '—');
    assert.equal(formatDriveFileSize(512), '512 B');
    assert.equal(formatDriveFileSize(2048), '2.0 KB');
    assert.equal(formatDriveFileSize(2 * 1024 * 1024), '2.00 MB');

    assert.equal(canPreviewDriveItem({ category: 'pdf', webViewLink: null }), true);
    assert.equal(canPreviewDriveItem({ category: 'folder', webViewLink: null }), false);
    assert.equal(canPreviewDriveItem({ category: 'word', webViewLink: 'https://docs.google.com/document/d/abc' }), true);
    assert.equal(canPreviewDriveItem({ category: 'word', webViewLink: null }), false);

    assert.equal(validateDriveUploadFile({ name: 'malware.exe', size: 100, type: 'application/octet-stream' }).valid, false);
    assert.equal(validateDriveUploadFile({ name: 'report.pdf', size: 2048, type: 'application/pdf' }).valid, true);
    assert.equal(validateDriveUploadFile({ name: 'too-big.pdf', size: 30 * 1024 * 1024, type: 'application/pdf' }).valid, false);
  });

  it('sanitizes Drive IDs, sharing emails, and blocks unsafe URLs', () => {
    assert.equal(isValidDriveId('1AbC_dEf-12345'), true);
    assert.equal(isValidDriveId('../secret'), false);
    assert.equal(isValidDriveId('a'), false);

    assert.equal(sanitizeDriveWebUrl('https://drive.google.com/file/d/abc123/view'), 'https://drive.google.com/file/d/abc123/view');
    assert.equal(sanitizeDriveWebUrl('https://docs.google.com/spreadsheets/d/xyz/edit'), 'https://docs.google.com/spreadsheets/d/xyz/edit');
    assert.equal(sanitizeDriveWebUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeDriveWebUrl('https://evil.example.com/phish'), null);

    assert.equal(isValidShareEmail('user@company.com'), true);
    assert.equal(isValidShareEmail('not-an-email'), false);
  });

  it('enforces RBAC, department restrictions, and sensitive folder rules', () => {
    const policy = createDefaultDrivePolicy();
    assert.equal(canUseDriveFunction(policy, 'trash', { role: 'super_admin' }), true);
    assert.equal(canUseDriveFunction(policy, 'view', { role: 'employee' }), false);

    const enabledPolicy: DrivePolicyConfig = {
      ...policy,
      enabled: true,
      allowedDepartmentIds: ['DEPT-OPS', 'DEPT-HR'],
      folderRules: [
        {
          folderId: 'fld-payroll',
          folderName: 'Payroll Confidential',
          departmentId: 'DEPT-HR',
          allowedRoles: ['super_admin', 'director'],
          sensitive: true,
        },
      ],
    };

    const empPerms = getEffectiveDrivePermissions(enabledPolicy, {
      role: 'employee',
      departmentId: 'DEPT-OPS',
    });
    assert.equal(empPerms.view, true);
    assert.equal(empPerms.download, true);
    assert.equal(empPerms.upload, false);
    assert.equal(empPerms.trash, false);
    assert.equal(empPerms.restore, false);
    assert.equal(empPerms.share, false);

    const mgrPerms = getEffectiveDrivePermissions(enabledPolicy, {
      role: 'department_manager',
      departmentId: 'DEPT-OPS',
    });
    assert.equal(mgrPerms.upload, true);
    assert.equal(mgrPerms.createFolder, true);
    assert.equal(mgrPerms.rename, true);
    assert.equal(mgrPerms.move, true);
    assert.equal(mgrPerms.trash, false);

    // Blocked outside allowed departments
    assert.equal(canUseDriveFunction(enabledPolicy, 'view', { role: 'employee', departmentId: 'DEPT-FIN' }), false);

    // Sensitive folder hidden from employee & manager, visible to director & super_admin
    assert.equal(canAccessDriveFolder(enabledPolicy, 'fld-payroll', { role: 'employee', departmentId: 'DEPT-HR' }), false);
    assert.equal(canAccessDriveFolder(enabledPolicy, 'fld-payroll', { role: 'director', departmentId: 'DEPT-HR' }), true);
    assert.equal(
      isDriveItemVisibleToCaller(
        enabledPolicy,
        { id: 'file-1', parentId: 'fld-payroll', departmentId: 'DEPT-HR', category: 'pdf' },
        { role: 'employee', departmentId: 'DEPT-HR' }
      ),
      false
    );
    assert.equal(
      isDriveItemVisibleToCaller(
        enabledPolicy,
        { id: 'file-1', parentId: 'fld-payroll', departmentId: 'DEPT-HR', category: 'pdf' },
        { role: 'super_admin' }
      ),
      true
    );
  });

  it('maps API errors cleanly, builds task attachment overlays, and filters active vs trashed items', () => {
    assert.equal(classifyDriveApiError(401).code, 'auth_expired');
    assert.equal(classifyDriveApiError(403).code, 'permission_denied');
    assert.equal(classifyDriveApiError(429).retryable, true);
    assert.equal(classifyDriveApiError(503).code, 'backend_credentials_missing');

    const tasks = [
      {
        id: 'TSK-101',
        title: 'Audit Report',
        departmentId: 'DEPT-QA',
        dueDate: '2027-01-10',
        attachments: [
          {
            id: 'a1',
            name: 'QA_Checklist.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 4096,
            uploadedAt: '2027-01-02 10:00',
            storageKind: 'local_indexeddb',
          },
        ],
      },
    ] as unknown as TaskRecord[];

    const overlays = buildDriveItemsFromTaskAttachments(tasks, { 'DEPT-QA': 'Quality' });
    assert.equal(overlays.length, 1);
    assert.equal(overlays[0].source, 'task_attachment');
    assert.equal(overlays[0].folderLabel, 'Quality / TSK-101');
    assert.equal(overlays[0].category, 'pdf');

    const allItems = [
      ...overlays,
      {
        ...overlays[0],
        id: 'trash-1',
        name: 'Old_Report.xlsx',
        category: 'excel' as const,
        trashed: true,
      },
    ];
    assert.equal(filterDriveItems(allItems, { includeTrashed: false }).length, 1);
    assert.equal(filterDriveItems(allItems, { includeTrashed: true }).length, 1);
    assert.equal(filterDriveItems(allItems, { query: 'checklist', fileType: 'pdf' }).length, 1);
    assert.equal(filterDriveItems(allItems, { query: 'checklist', fileType: 'image' }).length, 0);
  });
});
