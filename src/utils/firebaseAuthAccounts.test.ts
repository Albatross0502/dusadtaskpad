import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS,
  EMPLOYEE_REGISTER_HEADERS,
  buildEmployeeRegisterRow,
  formatAsiaKolkataTimestamp,
  generateTemporaryPassword,
  isAuthorizedBootstrapAdminEmail,
  validateEmployeeAccountInput,
} from '../lib/firebase/authAccountsHelpers';

test('authorized bootstrap admin email is strictly hardikgautam.2002@gmail.com', () => {
  assert.deepEqual([...AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS], [
    'hardikgautam.2002@gmail.com',
  ]);
  assert.equal(isAuthorizedBootstrapAdminEmail('HARDIKGAUTAM.2002@GMAIL.COM'), true);
  assert.equal(isAuthorizedBootstrapAdminEmail('bpsr501@gmail.com'), false);
  assert.equal(isAuthorizedBootstrapAdminEmail('someone.else@gmail.com'), false);
  assert.equal(isAuthorizedBootstrapAdminEmail(null), false);
});

test('Option A employee register row contains zero password fields and uses Asia/Kolkata timestamp', () => {
  const sampleDate = new Date('2027-01-02T03:30:00Z'); // 09:00:00 IST
  const row = buildEmployeeRegisterRow(
    {
      employeeCode: 'EMP-101',
      name: 'Ramesh Kumar',
      loginId: ' ramesh01 ',
      passwordStatus: 'changed_by_employee',
    },
    sampleDate
  );

  assert.deepEqual(Object.keys(row), [...EMPLOYEE_REGISTER_HEADERS]);
  assert.equal('Password' in row, false);
  assert.equal(row['Employee ID'], 'EMP-101');
  assert.equal(row['Login ID'], 'RAMESH01');
  assert.equal(row['Password Status'], 'Changed by Employee');
  assert.equal(row['Last Updated'], '2027-01-02 09:00:00 IST');
  assert.match(formatAsiaKolkataTimestamp(sampleDate), /IST$/);
});

test('validateEmployeeAccountInput blocks duplicate Employee ID, Login ID, Employee Code, and bad role', () => {
  const existing = [
    { id: 'emp-101', employeeCode: 'EMP-101', loginId: 'RAMESH01' },
  ];

  const valid = validateEmployeeAccountInput(
    {
      id: 'emp-102',
      employeeCode: 'EMP-102',
      loginId: 'suresh02',
      name: 'Suresh Patel',
      departmentId: 'dept-acc',
      role: 'employee',
    },
    existing
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedLoginId, 'SURESH02');

  const duplicate = validateEmployeeAccountInput(
    {
      id: 'emp-101',
      employeeCode: 'emp-101',
      loginId: 'ramesh01',
      name: 'Duplicate User',
      departmentId: 'dept-acc',
      role: 'invalid_role',
    },
    existing
  );
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.errors.length >= 4);
});

test('generateTemporaryPassword produces strong mixed-character random passwords', () => {
  const p1 = generateTemporaryPassword(12);
  const p2 = generateTemporaryPassword(12);
  assert.equal(p1.length, 12);
  assert.equal(p2.length, 12);
  assert.notEqual(p1, p2);
  assert.match(p1, /[A-Z]/);
  assert.match(p1, /[a-z]/);
  assert.match(p1, /[0-9]/);
  assert.match(p1, /[@#$%&*]/);
});
