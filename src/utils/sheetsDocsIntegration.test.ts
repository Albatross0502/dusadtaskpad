import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDocReplaceRequests,
  canUseSheetsDocsFunction,
  classifySheetsDocsApiError,
  createDefaultSheetsDocsPolicy,
  escapeSheetTabName,
  extractPlainTextFromGoogleDoc,
  filterAndSortSheetRows,
  getEffectiveSheetsDocsPermissions,
  hasConcurrentRevisionConflict,
  isValidA1Range,
  isValidGoogleResourceId,
  sanitizeCellWriteValue,
  sanitizeDocsWebUrl,
  sanitizeWorkspaceTitle,
  type SheetsDocsPolicyConfig,
} from './sheetsDocsIntegration.ts';

describe('Phase 40 Google Sheets & Docs integration helpers', () => {
  it('validates IDs, titles, A1 ranges, URLs, and formula sanitization', () => {
    assert.equal(isValidGoogleResourceId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'), true);
    assert.equal(isValidGoogleResourceId('../../bad'), false);
    assert.equal(sanitizeWorkspaceTitle('  Q1\nReport\t2027  '), 'Q1 Report 2027');

    assert.equal(isValidA1Range('Sheet1!A1:F50'), true);
    assert.equal(isValidA1Range("'Sales Data'!A1:D10"), true);
    assert.equal(isValidA1Range('A1:C20'), true);
    assert.equal(isValidA1Range('DROP TABLE;'), false);
    assert.equal(escapeSheetTabName('Sheet1'), 'Sheet1');
    assert.equal(escapeSheetTabName("Q1's Sales"), "'Q1''s Sales'");

    assert.equal(sanitizeDocsWebUrl('https://docs.google.com/document/d/abc123/edit'), 'https://docs.google.com/document/d/abc123/edit');
    assert.equal(sanitizeDocsWebUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeDocsWebUrl('https://evil.example.com'), null);

    assert.equal(sanitizeCellWriteValue('=SUM(A1:A5)', true), '=SUM(A1:A5)');
    assert.equal(sanitizeCellWriteValue('=SUM(A1:A5)', false), "'=SUM(A1:A5)");
  });

  it('enforces RBAC, department restrictions, and conflict detection', () => {
    const defaults = createDefaultSheetsDocsPolicy();
    assert.equal(canUseSheetsDocsFunction(defaults, 'editSheets', { role: 'super_admin' }), true);
    assert.equal(canUseSheetsDocsFunction(defaults, 'viewSheets', { role: 'employee' }), false);

    const policy: SheetsDocsPolicyConfig = {
      ...defaults,
      enabled: true,
      allowedDepartmentIds: ['DEPT-OPS'],
    };

    const empPerms = getEffectiveSheetsDocsPermissions(policy, {
      role: 'employee',
      departmentId: 'DEPT-OPS',
    });
    assert.equal(empPerms.viewSheets, true);
    assert.equal(empPerms.exportSheets, true);
    assert.equal(empPerms.editSheets, false);
    assert.equal(empPerms.createSheets, false);
    assert.equal(empPerms.editDocs, false);
    assert.equal(empPerms.createDocs, false);

    const mgrPerms = getEffectiveSheetsDocsPermissions(policy, {
      role: 'department_manager',
      departmentId: 'DEPT-OPS',
    });
    assert.equal(mgrPerms.editSheets, true);
    assert.equal(mgrPerms.createDocs, true);

    assert.equal(canUseSheetsDocsFunction(policy, 'viewDocs', { role: 'employee', departmentId: 'DEPT-FIN' }), false);

    assert.equal(
      hasConcurrentRevisionConflict({
        expectedModifiedTime: '2027-01-02T10:00:00.000Z',
        currentModifiedTime: '2027-01-02T10:05:00.000Z',
      }),
      true
    );
    assert.equal(
      hasConcurrentRevisionConflict({
        expectedModifiedTime: '2027-01-02T10:00:00.000Z',
        currentModifiedTime: '2027-01-02T10:00:00.000Z',
      }),
      false
    );

    assert.equal(classifySheetsDocsApiError(409).code, 'sync_conflict');
    assert.equal(classifySheetsDocsApiError(503).code, 'backend_credentials_missing');
  });

  it('filters and sorts spreadsheet rows without mutating originals', () => {
    const rows = [
      ['Milk', '120'],
      ['Butter', '45'],
      ['Ghee', '300'],
    ];
    const filtered = filterAndSortSheetRows(rows, { query: 'e' });
    assert.equal(filtered.length, 2);
    const sortedAsc = filterAndSortSheetRows(rows, { sortColIndex: 1, sortDir: 'asc' });
    assert.equal(sortedAsc[0][0], 'Butter');
    assert.equal(sortedAsc[2][0], 'Ghee');
    assert.equal(rows[0][0], 'Milk');
  });

  it('extracts plain text from Google Docs and builds atomic replace requests', () => {
    const extracted = extractPlainTextFromGoogleDoc({
      body: {
        content: [
          { endIndex: 1 },
          {
            endIndex: 12,
            paragraph: { elements: [{ textRun: { content: 'Line one\n' } }] },
          },
          {
            endIndex: 21,
            paragraph: { elements: [{ textRun: { content: 'Line two\n' } }] },
          },
        ],
      },
    });
    assert.equal(extracted.text, 'Line one\nLine two');
    assert.equal(extracted.endIndex, 21);

    const reqs = buildDocReplaceRequests({ newText: 'Updated body', currentEndIndex: 21 });
    assert.equal(reqs.length, 2);
    assert.deepEqual(reqs[0], { deleteContentRange: { range: { startIndex: 1, endIndex: 20 } } });
    assert.deepEqual(reqs[1], { insertText: { location: { index: 1 }, text: 'Updated body' } });
  });
});
