import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  buildSampleTaskImportSheet,
  detectPastedDelimiter,
  parseDelimitedText,
  parseXlsxBuffer,
  validateAndBuildImportRows,
  autoMapImportColumns,
} from './taskImport';
import {
  autoMapEmployeeColumns,
  buildSampleEmployeeImportSheet,
  validateAndBuildEmployeeImportRows,
} from './employeeImport';
import {
  buildMasterImportPreview,
  buildMasterTemplateSheet,
  commitMasterImportBatch,
  parsePastedTableVerbatim,
} from './masterDataImport';
import { buildXlsxWorkbook } from './xlsxExport';

const TODAY = '2026-12-31';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

test('detectPastedDelimiter and parseDelimitedText handle Excel TSV, CSV, semicolon, BOM, quotes, and Unicode', () => {
  const tsv =
    '\uFEFFFull Name\tDepartment\tDesignation\r\n"Ramesh\tKumar"\tACCOUNTS\tOfficer\r\n\r\nसीता शर्मा\tProduction\tOperator\r\n';
  assert.equal(detectPastedDelimiter(tsv), '\t');
  const parsedTsv = parseDelimitedText(tsv);
  assert.deepEqual(parsedTsv.headers, ['Full Name', 'Department', 'Designation']);
  assert.equal(parsedTsv.rows.length, 2);
  assert.equal(parsedTsv.rows[0][0], 'Ramesh\tKumar');
  assert.equal(parsedTsv.rows[1][0], 'सीता शर्मा');

  const csv = 'Title,Department,Notes\n"Check ""Line A""",Production,"Ready, verified"\n';
  assert.equal(detectPastedDelimiter(csv), ',');
  const parsedCsv = parseDelimitedText(csv);
  assert.equal(parsedCsv.rows.length, 1);
  assert.equal(parsedCsv.rows[0][0], 'Check "Line A"');
  assert.equal(parsedCsv.rows[0][2], 'Ready, verified');

  const semi = 'Name;Department;Status\nAnita;Quality;Active\n';
  assert.equal(detectPastedDelimiter(semi), ';');
  const parsedSemi = parseDelimitedText(semi);
  assert.deepEqual(parsedSemi.headers, ['Name', 'Department', 'Status']);
  assert.deepEqual(parsedSemi.rows, [['Anita', 'Quality', 'Active']]);

  const empty = parseDelimitedText('   \r\n\t\n');
  assert.deepEqual(empty.headers, []);
  assert.deepEqual(empty.rows, []);
});

test('parsePastedTableVerbatim preserves leading/trailing whitespace and original spelling', () => {
  const pasted = [
    'Department Name\tSub Departments\tStatus',
    '  Ops & Yard  \tGate 1;Gate 2\tActive',
    'Packaing\tLine A\tActive',
  ].join('\n');

  const parsed = parsePastedTableVerbatim(pasted);
  assert.deepEqual(parsed.headers, ['Department Name', 'Sub Departments', 'Status']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], '  Ops & Yard  ');
  assert.equal(parsed.rows[1][0], 'Packaing');
});

test('buildXlsxWorkbook starter templates round-trip through parseXlsxBuffer for all three import tools', async () => {
  for (const entity of ['departments', 'employees', 'tasks'] as const) {
    const sheet = buildMasterTemplateSheet(entity);
    const bytes = buildXlsxWorkbook([sheet]);
    const parsed = await parseXlsxBuffer(toArrayBuffer(bytes), { preserveWhitespace: true });
    assert.deepEqual(parsed.headers, sheet.headers);
    assert.equal(parsed.rows.length, sheet.rows.length);
    assert.equal(parsed.rows[0][0], sheet.rows[0][0]);
  }

  // Verify whitespace preservation inside .xlsx when preserveWhitespace is true
  const wsBytes = buildXlsxWorkbook([
    {
      name: 'Departments',
      headers: ['Department Name', 'Status'],
      rows: [['  Raw Dept  ', 'Active']],
    },
  ]);
  const wsParsed = await parseXlsxBuffer(toArrayBuffer(wsBytes), { preserveWhitespace: true });
  assert.equal(wsParsed.rows[0][0], '  Raw Dept  ');

  // Verify Employee and Task starter sheets round-trip and auto-map cleanly
  const ds = createDemoDataset(new Date(TODAY));
  const empSheet = buildSampleEmployeeImportSheet();
  const empParsed = await parseXlsxBuffer(toArrayBuffer(buildXlsxWorkbook([empSheet])));
  const empMap = autoMapEmployeeColumns(empParsed.headers);
  assert.notEqual(empMap.name, null);
  assert.notEqual(empMap.department, null);
  assert.equal(empParsed.rows.length, empSheet.rows.length);

  const taskSheet = buildSampleTaskImportSheet(ds, TODAY);
  const taskParsed = await parseXlsxBuffer(toArrayBuffer(buildXlsxWorkbook([taskSheet])));
  const taskMap = autoMapImportColumns(taskParsed.headers);
  assert.notEqual(taskMap.title, null);
  assert.notEqual(taskMap.department, null);
  assert.equal(taskParsed.rows.length, taskSheet.rows.length);
});

test('employee import rejects restricted departments and restricted sub-departments', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const accounts = ds.departments.find((d) => d.name.toUpperCase() === 'ACCOUNTS')!;
  const production = ds.departments.find((d) => d.name.toUpperCase() === 'PRODUCTION')!;
  const restrictedSub = 'Night Line Z';

  // Mark ACCOUNTS as restricted (inactive) and add a restricted sub-department to Production
  const patchedDataset = {
    ...ds,
    departments: ds.departments.map((d) => {
      if (d.id === accounts.id) return { ...d, active: false };
      if (d.id === production.id) {
        return {
          ...d,
          subDepartments: [...d.subDepartments, restrictedSub],
          subDepartmentRecords: [
            ...(d.subDepartmentRecords ?? []),
            {
              id: `${d.id}-sub-restricted`,
              departmentId: d.id,
              name: restrictedSub,
              active: false,
            },
          ],
        };
      }
      return d;
    }),
  };

  const headers = [
    'Employee Code',
    'Full Name',
    'Contact Email',
    'Phone Number',
    'Department',
    'Sub Department',
    'Role',
  ];
  const mapping = autoMapEmployeeColumns(headers);
  const result = validateAndBuildEmployeeImportRows({
    rows: [
      ['EMP-901', 'Blocked Dept User', '', '9800000901', accounts.name, '', 'Employee'],
      ['EMP-902', 'Blocked Sub User', '', '9800000902', production.name, restrictedSub, 'Employee'],
      ['EMP-903', 'Allowed User', '', '9800000903', production.name, '', 'Employee'],
    ],
    mapping,
    dataset: patchedDataset,
  });

  assert.equal(result.errorCount, 2);
  assert.equal(result.validEmployees.length, 1);
  assert.equal(result.validEmployees[0].employeeCode, 'EMP-903');
  assert.ok(result.rows[0].errors.some((e) => /restricted|inactive/i.test(e)));
  assert.ok(result.rows[1].errors.some((e) => /restricted|inactive/i.test(e)));
});

test('task import rejects restricted departments and restricted sub-departments', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const accounts = ds.departments.find((d) => d.name.toUpperCase() === 'ACCOUNTS')!;
  const production = ds.departments.find((d) => d.name.toUpperCase() === 'PRODUCTION')!;
  const prodEmp = ds.employees.find((e) => e.departmentId === production.id)!;
  const restrictedSub = 'Archived Shift';

  const patchedDataset = {
    ...ds,
    departments: ds.departments.map((d) => {
      if (d.id === accounts.id) return { ...d, active: false };
      if (d.id === production.id) {
        return {
          ...d,
          subDepartments: [...d.subDepartments, restrictedSub],
          subDepartmentRecords: [
            ...(d.subDepartmentRecords ?? []),
            {
              id: `${d.id}-sub-archived`,
              departmentId: d.id,
              name: restrictedSub,
              active: false,
            },
          ],
        };
      }
      return d;
    }),
  };

  const headers = ['Title', 'Department', 'Sub Department', 'Assignee', 'Due Date'];
  const mapping = autoMapImportColumns(headers);
  const result = validateAndBuildImportRows({
    rows: [
      ['Blocked Dept Task', accounts.name, '', prodEmp.id, TODAY],
      ['Blocked Sub Task', production.name, restrictedSub, prodEmp.id, TODAY],
      ['Valid Production Task', production.name, '', prodEmp.id, TODAY],
    ],
    mapping,
    dataset: patchedDataset,
    creatorId: ds.employees[0].id,
    todayIso: TODAY,
    timestamp: `${TODAY} 10:00`,
  });

  assert.equal(result.errorCount, 2);
  assert.equal(result.validTasks.length, 1);
  assert.equal(result.validTasks[0].title, 'Valid Production Task');
  assert.ok(result.rows[0].errors.some((e) => /restricted|inactive/i.test(e)));
  assert.ok(result.rows[1].errors.some((e) => /restricted|inactive/i.test(e)));
});

test('end-to-end paste into Master Data Import previews, flags anomalies, skips errors, and logs permanent audit history', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const initialCount = ds.departments.length;

  const pasted = [
    'Department Name\tSub Departments\tStatus',
    'Cold Storage\tBay 1;Bay 2\tActive',
    'Packaing\tLine 1\tActive',
    'ACCOUNTS\tDuplicate\tActive',
    '\tMissingName\tActive',
  ].join('\n');

  const parsed = parsePastedTableVerbatim(pasted);
  const preview = buildMasterImportPreview({
    entityType: 'departments',
    sourceFileName: 'pasted-departments',
    headers: parsed.headers,
    rows: parsed.rows,
    dataset: ds,
    todayIso: TODAY,
    previewId: 'IMP-PASTE-01',
  });

  assert.equal(preview.totalRows, 4);
  assert.equal(preview.duplicateCount, 1);
  assert.equal(preview.errorCount, 1);
  assert.equal(preview.rows[1].previewDepartment?.name, 'Packaing');
  assert.ok(preview.rows[1].issues.some((i) => i.severity === 'inconsistency'));

  const committed = commitMasterImportBatch(ds, {
    preview,
    approvedRowNumbers: [1, 2, 4],
    actorId: 'emp-001',
    actorName: 'Admin User',
    timestamp: `${TODAY} 16:00`,
    notes: 'Pasted from Excel',
  });

  assert.equal(committed.committedCount, 2);
  assert.equal(committed.dataset.departments.length, initialCount + 2);
  assert.equal(committed.dataset.importAuditHistory?.length, 1);
  assert.equal(committed.dataset.importAuditHistory?.[0].sourceFileName, 'pasted-departments');
  assert.equal(committed.dataset.importAuditHistory?.[0].committedCount, 2);
  assert.equal(committed.dataset.importAuditHistory?.[0].skippedCount, 2);
  assert.ok(committed.dataset.departments.some((d) => d.name === 'Packaing'));
});
