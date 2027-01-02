import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPLOYEE_REGISTER_HEADERS } from '../lib/firebase/authAccountsHelpers';
import {
  computeRetryDelayMs,
  escapeSheetCell,
  planEmployeeSheetSync,
  validateRegisterHeaders,
  type EmployeeSyncSource,
} from '../lib/google/sheetsHelpers';

const FIXED_TIME = new Date('2027-01-02T05:30:00.000Z'); // 11:00:00 IST

describe('google/sheetsHelpers (Phase 6 Option A)', () => {
  it('accepts the exact approved 5-column Option A header row', () => {
    const result = validateRegisterHeaders([...EMPLOYEE_REGISTER_HEADERS]);
    assert.equal(result.valid, true);
    assert.equal(result.error, undefined);
  });

  it('rejects empty headers, mismatched columns, or any Password column', () => {
    assert.equal(validateRegisterHeaders([]).valid, false);
    assert.equal(validateRegisterHeaders(undefined).valid, false);

    const withPassword = [
      'Employee ID',
      'Employee Name',
      'Login ID',
      'Password',
      'Last Updated',
    ];
    const check = validateRegisterHeaders(withPassword);
    assert.equal(check.valid, false);
    assert.match(check.error ?? '', /Password Status/);
  });

  it('escapes leading spreadsheet formula characters', () => {
    assert.equal(escapeSheetCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeSheetCell('+919876543210'), "'+919876543210");
    assert.equal(escapeSheetCell('-100'), "'-100");
    assert.equal(escapeSheetCell('@admin'), "'@admin");
    assert.equal(escapeSheetCell('DUSAD001'), 'DUSAD001');
  });

  it('appends new employees, updates matching Employee IDs in place, skips unchanged rows, and flags duplicates', () => {
    const existingRows: string[][] = [
      [...EMPLOYEE_REGISTER_HEADERS],
      ['EMP001', 'Asha Sharma', 'DUSAD001', 'Changed by Employee', '2027-01-01 10:00:00 IST'],
      ['EMP002', 'Ravi Verma', 'DUSAD002', 'Temporary', '2027-01-01 10:00:00 IST'],
      ['EMP002', 'Ravi Duplicate', 'DUSAD002', 'Temporary', '2027-01-01 10:00:00 IST'],
    ];

    const incoming: EmployeeSyncSource[] = [
      { employeeCode: 'EMP001', name: 'Asha Sharma', loginId: 'dusad001', passwordStatus: 'changed_by_employee' },
      { employeeCode: 'EMP002', name: 'Ravi Verma', loginId: 'dusad002', passwordStatus: 'reset_pending' },
      { employeeCode: 'EMP003', name: 'Meera Nair', loginId: 'dusad003', passwordStatus: 'temporary' },
    ];

    const plan = planEmployeeSheetSync(existingRows, incoming, FIXED_TIME);
    assert.equal(plan.headerValid, true);
    assert.equal(plan.unchangedCount, 1);
    assert.deepEqual(plan.duplicateIdsInSheet, ['EMP002']);

    assert.equal(plan.updates.length, 1);
    assert.equal(plan.updates[0].rowNumber, 3);
    assert.equal(plan.updates[0].employeeId, 'EMP002');
    assert.equal(plan.updates[0].values[3], 'Reset Pending');
    assert.equal(plan.updates[0].values[4], '2027-01-02 11:00:00 IST');

    assert.equal(plan.appends.length, 1);
    assert.equal(plan.appends[0].employeeId, 'EMP003');
    assert.equal(plan.appends[0].values[2], 'DUSAD003');
    assert.equal(plan.appends[0].values[3], 'Temporary');
    assert.equal(plan.appends[0].values.length, 5);
  });

  it('aborts planning when existing sheet headers violate Option A', () => {
    const plan = planEmployeeSheetSync(
      [['Employee ID', 'Name', 'Login ID', 'Plaintext Password', 'Updated']],
      [{ employeeCode: 'EMP001', name: 'Asha', loginId: 'DUSAD001', passwordStatus: 'temporary' }],
      FIXED_TIME
    );
    assert.equal(plan.headerValid, false);
    assert.equal(plan.updates.length, 0);
    assert.equal(plan.appends.length, 0);
  });

  it('computes bounded exponential retry delays', () => {
    assert.equal(computeRetryDelayMs(0), 1_000);
    assert.equal(computeRetryDelayMs(1), 1_000);
    assert.equal(computeRetryDelayMs(2), 2_000);
    assert.equal(computeRetryDelayMs(3), 4_000);
    assert.equal(computeRetryDelayMs(10), 60_000);
  });
});
