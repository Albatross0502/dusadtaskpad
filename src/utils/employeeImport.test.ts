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

test('validates duplicates, missing fields, and refuses silent rewrite of Packaing department', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const csv = [
    'Name,Email,Phone,Department,Role,Code',
    'Valid Person,valid.person@dusad.com,9829000999,Packaging,Employee,',
    'Legacy Spelling,legacy.person@dusad.com,9829000995,Packaing,Employee,EMP-905',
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
  assert.equal(result.errorCount, 4);
  assert.ok(result.validEmployees[0].employeeCode.startsWith('EMP-'));
  const dept = ds.departments.find((d) => d.id === result.validEmployees[0].departmentId);
  assert.equal(dept?.name, 'Packaging');
});

test('bulk employee import allows missing or blank optional contact emails without collisions', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const csvNoEmailCol = [
    'Employee Code,Full Name,Phone Number,Department,Role',
    'DUSAD-501,No Email One,9829000501,Packaging,Employee',
    'DUSAD-502,No Email Two,9829000502,Quality,Employee',
  ].join('\n');

  const parsedNoCol = parseEmployeeCsvText(csvNoEmailCol);
  const mapNoCol = autoMapEmployeeColumns(parsedNoCol.headers);
  assert.equal(mapNoCol.email, null);
  const resNoCol = validateAndBuildEmployeeImportRows({
    rows: parsedNoCol.rows,
    mapping: mapNoCol,
    dataset: ds,
  });
  assert.equal(resNoCol.errorCount, 0);
  assert.equal(resNoCol.validEmployees.length, 2);
  assert.equal(resNoCol.validEmployees[0].email, '');
  assert.equal(resNoCol.validEmployees[1].email, '');

  const csvMixedEmails = [
    'Code,Full Name,Contact Email (Optional),Phone Number,Department,Role',
    'DUSAD-503,Blank Row A,,9829000503,Packaging,Employee',
    'DUSAD-504,Blank Row B,,9829000504,Packaging,Employee',
    'DUSAD-505,Bad Email,not-an-email,9829000505,Packaging,Employee',
  ].join('\n');

  const parsedMixed = parseEmployeeCsvText(csvMixedEmails);
  const mapMixed = autoMapEmployeeColumns(parsedMixed.headers);
  const resMixed = validateAndBuildEmployeeImportRows({
    rows: parsedMixed.rows,
    mapping: mapMixed,
    dataset: { ...ds, employees: [...ds.employees, ...resNoCol.validEmployees] },
  });
  assert.equal(resMixed.validEmployees.length, 2);
  assert.equal(resMixed.errorCount, 1);
  assert.match(resMixed.rows[2].errors.join(' '), /Invalid email/i);
});

test('Phase 23: detects duplicate Login IDs and never overwrites existing Employee Codes or Login IDs', () => {
  const ds = createDemoDataset(new Date(TODAY));
  const withLogin = {
    ...ds,
    employees: ds.employees.map((e, i) =>
      i === 0 ? { ...e, loginId: 'DIRECTOR01' } : e
    ),
  };

  const csv = [
    'Employee Code,Login ID,Full Name,Phone Number,Department,Role',
    'DUSAD-701,DIRECTOR01,Existing Login Clash,9829000701,Packaging,Employee',
    'DUSAD-702,STAFF702,First Unique User,9829000702,Packaging,Employee',
    'DUSAD-703,staff702,Duplicate File Login,9829000703,Quality,Employee',
  ].join('\n');

  const parsed = parseEmployeeCsvText(csv);
  const mapping = autoMapEmployeeColumns(parsed.headers);
  assert.equal(mapping.loginId, 1);

  const res = validateAndBuildEmployeeImportRows({
    rows: parsed.rows,
    mapping,
    dataset: withLogin,
  });

  assert.equal(res.validEmployees.length, 1);
  assert.equal(res.validEmployees[0].loginId, 'STAFF702');
  assert.equal(res.errorCount, 2);
  assert.match(res.rows[0].errors.join(' '), /Login ID "DIRECTOR01" already exists/i);
  assert.match(res.rows[2].errors.join(' '), /Duplicate Login ID "staff702"/i);

  // Overwrite guard in applyBulkEmployeeImport
  const firstApply = applyBulkEmployeeImport(
    withLogin,
    res.validEmployees,
    'emp-001',
    'Admin',
    `${TODAY} 11:00`
  );
  assert.equal(firstApply.employees.length, withLogin.employees.length + 1);
  const secondApply = applyBulkEmployeeImport(
    firstApply,
    [{ ...res.validEmployees[0], id: 'emp-999', name: 'Attempted Overwrite' }],
    'emp-001',
    'Admin',
    `${TODAY} 11:05`
  );
  assert.equal(secondApply.employees.length, firstApply.employees.length);
  assert.equal(
    secondApply.employees.find((e) => e.loginId === 'STAFF702')?.name,
    'First Unique User'
  );
});

