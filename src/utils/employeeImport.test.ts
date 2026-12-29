import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  applyBulkEmployeeImport,
  autoMapEmployeeColumns,
  buildSampleEmployeeImportCsv,
  parseEmployeeCsvText,
  validateAndBuildEmployeeImportRows,
} from './employeeImport';

const TODAY = '2026-12-28';

test('autoMapEmployeeColumns detects common CSV headers', () => {
  const mapping = autoMapEmployeeColumns([
    'Employee Code',
    'Full Name',
    'Work Email',
    'Phone Number',
    'Department',
    'Sub-Department',
    'Designation',
    'Role',
    'Reports To',
    'Status',
  ]);
  assert.equal(mapping.employeeCode, 0);
  assert.equal(mapping.name, 1);
  assert.equal(mapping.email, 2);
  assert.equal(mapping.phone, 3);
  assert.equal(mapping.department, 4);
  assert.equal(mapping.subDepartment, 5);
  assert.equal(mapping.designation, 6);
  assert.equal(mapping.role, 7);
  assert.equal(mapping.manager, 8);
  assert.equal(mapping.active, 9);
});

test('sample CSV parses, maps, validates, and imports cleanly', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const csv = buildSampleEmployeeImportCsv();
  const parsed = parseEmployeeCsvText(csv);
  assert.equal(parsed.rows.length, 2);

  const mapping = autoMapEmployeeColumns(parsed.headers);
  const result = validateAndBuildEmployeeImportRows({
    rows: parsed.rows,
    mapping,
    dataset: ds,
  });

  assert.equal(result.errorCount, 0);
  assert.equal(result.validEmployees.length, 2);
  assert.equal(result.validEmployees[0].subDepartment, 'GST');
  assert.equal(result.validEmployees[1].role, 'team_leader');

  const updated = applyBulkEmployeeImport(
    ds,
    result.validEmployees,
    'emp-001',
    'Rajesh Sharma',
    `${TODAY} 10:00`
  );
  assert.equal(updated.employees.length, ds.employees.length + 2);
  assert.equal(updated.activities[0].action, 'Employees Imported');
});

test('validates duplicates, missing fields, and normalizes legacy Packaing department', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const csv = [
    'Name,Email,Phone,Department,Role,Code',
    'Valid Person,valid.person@dusad.com,9829000999,Packaing,Employee,',
    'Duplicate Email,valid.person@dusad.com,9829000998,Quality,Employee,EMP-902',
    ',missing.name@dusad.com,9829000997,Quality,Employee,EMP-903',
    'Bad Dept,bad.dept@dusad.com,9829000996,NoSuchDept,Employee,EMP-904',
  ].join('\n');

  const parsed = parseEmployeeCsvText(csv);
  const mapping = autoMapEmployeeColumns(parsed.headers);
  const result = validateAndBuildEmployeeImportRows({
    rows: parsed.rows,
    mapping,
    dataset: ds,
  });

  assert.equal(result.validEmployees.length, 1);
  assert.equal(result.errorCount, 3);
  assert.ok(result.validEmployees[0].employeeCode.startsWith('EMP-'));
  const dept = ds.departments.find((d) => d.id === result.validEmployees[0].departmentId);
  assert.equal(dept?.name, 'Packaging');
});
