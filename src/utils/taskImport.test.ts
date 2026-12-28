import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import { buildXlsxWorkbook } from './xlsxExport';
import {
  autoMapImportColumns,
  buildSampleImportCsv,
  normalizeImportDate,
  parseCsvText,
  parseXlsxBuffer,
  validateAndBuildImportRows,
} from './taskImport';

test('parseCsvText handles BOM, CRLF, quoted commas, and escaped quotes', () => {
  const csv =
    '\uFEFFTitle,Instructions,Priority,Due Date\r\n"Check ""Line 1"", Tank A","Record readings, sign off",High,2026-12-30\r\n\r\nSimple Task,Do it,Low,31/12/2026\n';
  const parsed = parseCsvText(csv);
  assert.deepEqual(parsed.headers, ['Title', 'Instructions', 'Priority', 'Due Date']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], 'Check "Line 1", Tank A');
  assert.equal(parsed.rows[0][1], 'Record readings, sign off');
  assert.equal(parsed.rows[1][0], 'Simple Task');
});

test('autoMapImportColumns matches English and Hindi header aliases', () => {
  const mapping = autoMapImportColumns([
    'Task Title',
    'Description',
    'Department',
    'Assigned To',
    'Priority',
    'Deadline',
    'Category',
    'Status',
  ]);
  assert.equal(mapping.title, 0);
  assert.equal(mapping.instructions, 1);
  assert.equal(mapping.department, 2);
  assert.equal(mapping.assignee, 3);
  assert.equal(mapping.priority, 4);
  assert.equal(mapping.dueDate, 5);
  assert.equal(mapping.category, 6);
  assert.equal(mapping.status, 7);
});

test('normalizeImportDate supports ISO, DD/MM/YYYY, and rejects invalid dates', () => {
  assert.equal(normalizeImportDate('2026-12-28'), '2026-12-28');
  assert.equal(normalizeImportDate('28/12/2026'), '2026-12-28');
  assert.equal(normalizeImportDate('05-01-2027'), '2027-01-05');
  assert.equal(normalizeImportDate('31/02/2026'), null);
  assert.equal(normalizeImportDate('not-a-date'), null);
});

test('validateAndBuildImportRows creates valid tasks and reports per-row errors', () => {
  const dataset = createDemoDataset(new Date('2026-12-28T10:00:00Z'));
  const sampleDept = dataset.departments[0];
  const sampleEmp = dataset.employees[0];
  const mapping = autoMapImportColumns([
    'Title',
    'Department',
    'Assignee',
    'Priority',
    'Category',
    'Due Date',
  ]);
  const res = validateAndBuildImportRows({
    rows: [
      ['Valid Import Task', sampleDept.name, sampleEmp.employeeCode, 'High', 'Weekly', '2026-12-30'],
      ['', 'Unknown Dept', sampleEmp.name, 'UrgentX', 'Daily', '99/99/2026'],
    ],
    mapping,
    dataset,
    creatorId: sampleEmp.id,
    todayIso: '2026-12-28',
    timestamp: '2026-12-28 10:00',
  });

  assert.equal(res.validTasks.length, 1);
  assert.equal(res.errorCount, 1);
  assert.equal(res.validTasks[0].title, 'Valid Import Task');
  assert.equal(res.validTasks[0].priority, 'High');
  assert.equal(res.validTasks[0].category, 'Weekly');
  assert.equal(res.validTasks[0].departmentId, sampleDept.id);
  assert.equal(res.validTasks[0].assigneeId, sampleEmp.id);
  assert.ok(res.validTasks[0].id.startsWith('TSK-'));
  assert.ok(res.rows[1].errors.length >= 4);
});

test('parseXlsxBuffer round-trips workbooks produced by xlsxExport', async () => {
  const bytes = buildXlsxWorkbook([
    {
      name: 'Tasks',
      headers: ['Title', 'Department', 'Priority', 'Due Date'],
      rows: [
        ['Inspect Grain Silo', 'Production', 'High', '2026-12-29'],
        ['Audit Weighbridge', 'Quality', 'Medium', '2026-12-30'],
      ],
    },
  ]);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const parsed = await parseXlsxBuffer(copy.buffer);
  assert.deepEqual(parsed.headers, ['Title', 'Department', 'Priority', 'Due Date']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], 'Inspect Grain Silo');
  assert.equal(parsed.rows[1][2], 'Medium');
});

test('buildSampleImportCsv parses back cleanly with valid rows', () => {
  const dataset = createDemoDataset(new Date('2026-12-28T10:00:00Z'));
  const csv = buildSampleImportCsv(dataset, '2026-12-28');
  const parsed = parseCsvText(csv);
  const mapping = autoMapImportColumns(parsed.headers);
  const result = validateAndBuildImportRows({
    rows: parsed.rows,
    mapping,
    dataset,
    creatorId: dataset.employees[0].id,
    todayIso: '2026-12-28',
    timestamp: '2026-12-28 10:00',
  });
  assert.equal(result.errorCount, 0);
  assert.equal(result.validTasks.length, 2);
});
