import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildMasterImportPreview,
  buildMasterTemplateCsv,
  commitMasterImportBatch,
  parseCsvVerbatim,
} from './masterDataImport';
import { normalizeDataset } from './tasks';

const TODAY = '2026-12-31';

test('parseCsvVerbatim preserves original spelling, quotes, and leading/trailing whitespace', () => {
  const csv = '\uFEFFDepartment Name,Sub Departments,Status\r\n"  Ops & Yard  ","Gate 1;Gate 2",Active\r\nPackaing,"Line ""A""",Active\r\n';
  const parsed = parseCsvVerbatim(csv);
  assert.deepEqual(parsed.headers, ['Department Name', 'Sub Departments', 'Status']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], '  Ops & Yard  ');
  assert.equal(parsed.rows[1][0], 'Packaing');
  assert.equal(parsed.rows[1][1], 'Line "A"');
});

test('department preview flags duplicates, spelling inconsistency, whitespace, and errors without rewriting', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const csv = [
    'Department Name,Sub Departments,Status,Department Head',
    'Logistics & Cold Chain,Bay 1;Bay 2,Active,',
    'Packaing,Line 1,Active,',
    'ACCOUNTS,Tax,Active,',
    '  Quality Annex  ,,UnknownState,missing-mgr',
    ',NoName,Active,',
  ].join('\n');

  const parsed = parseCsvVerbatim(csv);
  const preview = buildMasterImportPreview({
    entityType: 'departments',
    sourceFileName: 'master-depts.csv',
    headers: parsed.headers,
    rows: parsed.rows,
    dataset: ds,
    todayIso: TODAY,
    previewId: 'IMP-TEST-DEPT',
  });

  assert.equal(preview.totalRows, 5);
  assert.equal(preview.readyCount, 4);
  assert.equal(preview.errorCount, 1);
  assert.equal(preview.duplicateCount, 1);
  assert.equal(preview.sourceRef, 'master-depts.csv#IMP-TEST-DEPT');

  // Row 1: clean
  assert.equal(preview.rows[0].selectedByDefault, true);
  assert.equal(preview.rows[0].previewDepartment?.name, 'Logistics & Cold Chain');

  // Row 2: Packaing spelling inconsistency MUST NOT auto-correct
  assert.equal(preview.rows[1].previewDepartment?.name, 'Packaing');
  assert.ok(preview.rows[1].issues.some((it) => it.severity === 'inconsistency'));

  // Row 3: duplicate ACCOUNTS unchecked by default and not merged
  assert.equal(preview.rows[2].hasDuplicate, true);
  assert.equal(preview.rows[2].selectedByDefault, false);

  // Row 4: verbatim whitespace preserved
  assert.equal(preview.rows[3].previewDepartment?.name, '  Quality Annex  ');
  assert.ok(preview.rows[3].issues.some((it) => it.field === 'Department Name' && it.severity === 'inconsistency'));
  assert.ok(preview.rows[3].issues.some((it) => it.field === 'Status' && it.severity === 'warning'));
  assert.ok(preview.rows[3].issues.some((it) => it.field === 'Department Head' && it.severity === 'inconsistency'));

  // Row 5: blank name error blocked
  assert.equal(preview.rows[4].hasError, true);
  assert.equal(preview.rows[4].selectedByDefault, false);
  assert.equal(preview.rows[4].previewDepartment, undefined);
});

test('commitMasterImportBatch saves only approved non-error rows with sourceRef and permanent audit history', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const initialDeptCount = ds.departments.length;
  const csv = [
    'Department Name,Sub Departments,Status',
    'Logistics & Cold Chain,Bay 1;Bay 2,Active',
    'Packaing,Line 1,Active',
    'ACCOUNTS,DuplicateRow,Active',
    ',BlankError,Active',
  ].join('\n');

  const parsed = parseCsvVerbatim(csv);
  const preview = buildMasterImportPreview({
    entityType: 'departments',
    sourceFileName: 'depts-q4.csv',
    headers: parsed.headers,
    rows: parsed.rows,
    dataset: ds,
    todayIso: TODAY,
    previewId: 'IMP-BATCH-01',
  });

  // Pass approved row numbers including error row #4 to verify error rows are still refused
  const committed = commitMasterImportBatch(ds, {
    preview,
    approvedRowNumbers: [1, 2, 4],
    actorId: 'emp-001',
    actorName: 'Director User',
    timestamp: `${TODAY} 14:30`,
    notes: 'Approved Q4 master sheet',
  });

  assert.equal(committed.committedCount, 2);
  assert.equal(committed.dataset.departments.length, initialDeptCount + 2);

  const added1 = committed.dataset.departments.find((d) => d.name === 'Logistics & Cold Chain');
  const added2 = committed.dataset.departments.find((d) => d.name === 'Packaing');
  assert.ok(added1);
  assert.ok(added2);
  assert.equal(added1.sourceRef, 'depts-q4.csv#IMP-BATCH-01');
  assert.equal(added1.sourceRowNumber, 1);
  assert.equal(added2.sourceRef, 'depts-q4.csv#IMP-BATCH-01');
  assert.equal(added2.sourceRowNumber, 2);

  assert.equal(committed.dataset.importAuditHistory?.length, 1);
  const batch = committed.dataset.importAuditHistory?.[0];
  assert.equal(batch?.committedCount, 2);
  assert.equal(batch?.skippedCount, 2);
  assert.equal(batch?.duplicateCount, 1);
  assert.equal(batch?.notes, 'Approved Q4 master sheet');
  assert.equal(committed.dataset.activities[0].action, 'Master Data Imported');

  // normalizeDataset preserves importAuditHistory and verbatim spelling across reload
  const normalized = normalizeDataset(committed.dataset);
  assert.ok(normalized);
  assert.equal(normalized.importAuditHistory?.length, 1);
  assert.equal(normalized.importAuditHistory?.[0].id, 'IMP-BATCH-01');
  assert.ok(normalized.departments.some((d) => d.name === 'Packaing' && d.sourceRef === 'depts-q4.csv#IMP-BATCH-01'));
});

test('employee and task previews flag duplicates and inconsistencies verbatim', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const empExisting = ds.employees[0];

  const empPreview = buildMasterImportPreview({
    entityType: 'employees',
    sourceFileName: 'staff.csv',
    headers: ['Employee Code', 'Full Name', 'Work Email', 'Department', 'Role'],
    rows: [
      [empExisting.employeeCode, '  Duplicate Code Staff  ', 'bad-email', 'Packaing', 'MysteryRole'],
      ['EMP-999', 'Brand New Staff', 'new.staff@example.com', 'ACCOUNTS', 'Employee'],
    ],
    dataset: ds,
    todayIso: TODAY,
    previewId: 'IMP-EMP-TEST',
  });

  assert.equal(empPreview.duplicateCount, 1);
  assert.equal(empPreview.rows[0].selectedByDefault, false);
  assert.ok(empPreview.rows[0].issues.some((i) => i.field === 'Department' && i.severity === 'inconsistency'));
  assert.equal(empPreview.rows[1].selectedByDefault, true);
  assert.equal(empPreview.rows[1].previewEmployee?.sourceRef, 'staff.csv#IMP-EMP-TEST');

  const taskExisting = ds.tasks[0];
  const taskPreview = buildMasterImportPreview({
    entityType: 'tasks',
    sourceFileName: 'tasks.csv',
    headers: ['Title', 'Department', 'Assignee', 'Due Date'],
    rows: [
      [taskExisting.title, 'Packaing', taskExisting.assigneeId, taskExisting.dueDate],
      ['  Check Cold Room  ', 'ACCOUNTS', empExisting.id, '31/12/2026'],
    ],
    dataset: ds,
    todayIso: TODAY,
    previewId: 'IMP-TSK-TEST',
  });

  assert.equal(taskPreview.duplicateCount, 1);
  assert.equal(taskPreview.rows[0].hasDuplicate, true);
  assert.equal(taskPreview.rows[1].previewTask?.title, '  Check Cold Room  ');
  assert.ok(taskPreview.rows[1].issues.some((i) => i.field === 'Due Date' && i.severity === 'inconsistency'));
});

test('buildMasterTemplateCsv emits UTF-8 BOM starter templates that round-trip cleanly', () => {
  for (const entity of ['departments', 'employees', 'tasks'] as const) {
    const csv = buildMasterTemplateCsv(entity);
    assert.ok(csv.startsWith('\uFEFF'));
    const parsed = parseCsvVerbatim(csv);
    assert.ok(parsed.headers.length >= 4);
    assert.equal(parsed.rows.length, 1);
  }
});
