import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoDataset } from '../data/demoDataset';
import {
  DUPLICATE_SUBMISSION_WINDOW_MS,
  auditDatasetIntegrity,
  buildTaskSubmissionFingerprint,
  isRecentDuplicateSubmission,
  isValidIsoCalendarDate,
  recordSubmissionFingerprint,
  validateCentralEmployeeRecord,
  validateCentralTaskRecord,
  validateDateRange,
} from './dataValidation';

test('Phase 31: central data validation, uniqueness, date ranges, and duplicate submission guard', () => {
  const dataset = createDemoDataset(new Date('2027-01-02T09:00:00Z'));

  // 1) Baseline demo dataset passes integrity scan cleanly
  const cleanReport = auditDatasetIntegrity(dataset, '2027-01-02T09:00:00Z');
  assert.equal(cleanReport.status, 'healthy');
  assert.equal(cleanReport.duplicateEmployeeIds, 0);
  assert.equal(cleanReport.duplicateEmployeeCodes, 0);
  assert.equal(cleanReport.duplicateLoginIds, 0);
  assert.equal(cleanReport.duplicateTaskIds, 0);
  assert.equal(cleanReport.invalidDatesOrRanges, 0);

  // 2) Valid & invalid calendar dates / date ranges
  assert.equal(isValidIsoCalendarDate('2027-01-15'), true);
  assert.equal(isValidIsoCalendarDate('2027-02-30'), false);
  assert.equal(isValidIsoCalendarDate('2027-13-01'), false);
  assert.equal(validateDateRange('2027-01-10', '2027-01-15').length, 0);
  assert.equal(validateDateRange('2027-01-20', '2027-01-10')[0].code, 'INVERTED_DATE_RANGE');

  // 3) Employee uniqueness & reference checks
  const firstEmp = dataset.employees[0];
  const dupEmpRes = validateCentralEmployeeRecord(
    {
      id: firstEmp.id,
      employeeCode: firstEmp.employeeCode.toLowerCase(),
      loginId: firstEmp.loginId?.toLowerCase() ?? 'DUSAD001',
      name: '',
      email: 'bad-email',
      departmentId: 'missing-dept',
      managerId: 'missing-mgr',
    },
    dataset.employees,
    dataset.departments
  );
  assert.equal(dupEmpRes.valid, false);
  const empCodes = dupEmpRes.errors.map((e) => e.code);
  assert.ok(empCodes.includes('DUPLICATE_EMPLOYEE_ID'));
  assert.ok(empCodes.includes('DUPLICATE_EMPLOYEE_CODE'));
  assert.ok(empCodes.includes('MISSING_EMPLOYEE_NAME'));
  assert.ok(empCodes.includes('INVALID_EMAIL'));
  assert.ok(empCodes.includes('INVALID_DEPARTMENT_REF'));
  assert.ok(empCodes.includes('INVALID_MANAGER_REF'));

  // Login ID duplicate check (case-insensitive)
  const existingWithLogin = dataset.employees.find((e) => Boolean(e.loginId));
  if (existingWithLogin?.loginId) {
    const dupLogin = validateCentralEmployeeRecord(
      {
        employeeCode: 'EMP-9999',
        loginId: existingWithLogin.loginId.toLowerCase(),
        name: 'New Test Staff',
        departmentId: dataset.departments[0].id,
      },
      dataset.employees,
      dataset.departments
    );
    assert.equal(dupLogin.valid, false);
    assert.ok(dupLogin.errors.some((e) => e.code === 'DUPLICATE_LOGIN_ID'));
  }

  // Self-manager reference check
  const selfMgr = validateCentralEmployeeRecord(
    {
      employeeCode: firstEmp.employeeCode,
      name: firstEmp.name,
      departmentId: firstEmp.departmentId,
      managerId: firstEmp.id,
    },
    dataset.employees,
    dataset.departments,
    firstEmp.id
  );
  assert.equal(selfMgr.valid, false);
  assert.ok(selfMgr.errors.some((e) => e.code === 'SELF_MANAGER_REF'));

  // 4) Task uniqueness, mandatory fields, reference checks, and date range
  const firstTask = dataset.tasks[0];
  const badTask = validateCentralTaskRecord(
    {
      id: firstTask.id,
      title: '',
      departmentId: 'missing-dept',
      assigneeIds: ['missing-emp'],
      reviewerId: 'missing-rev',
      startDate: '2027-02-10',
      dueDate: '2027-02-01',
      progress: 140,
    },
    dataset.tasks,
    dataset.employees,
    dataset.departments
  );
  assert.equal(badTask.valid, false);
  const taskCodes = badTask.errors.map((e) => e.code);
  assert.ok(taskCodes.includes('DUPLICATE_TASK_ID'));
  assert.ok(taskCodes.includes('MISSING_TASK_TITLE'));
  assert.ok(taskCodes.includes('INVALID_DEPARTMENT_REF'));
  assert.ok(taskCodes.includes('INVALID_ASSIGNEE_REF'));
  assert.ok(taskCodes.includes('INVALID_REVIEWER_REF'));
  assert.ok(taskCodes.includes('INVERTED_DATE_RANGE'));
  assert.ok(taskCodes.includes('INVALID_PROGRESS'));

  // Valid task passes
  const goodTask = validateCentralTaskRecord(
    {
      id: 'TSK-UNIQUE-999',
      title: 'Monthly flour moisture check',
      departmentId: dataset.departments[0].id,
      assigneeIds: [firstEmp.id],
      startDate: '2027-01-02',
      dueDate: '2027-01-05',
      progress: 25,
      status: 'Closed But Incomplete',
    },
    dataset.tasks,
    dataset.employees,
    dataset.departments
  );
  assert.equal(goodTask.valid, true);

  // 5) Duplicate submission guard (within 15s blocked, after 15s allowed)
  const fp = buildTaskSubmissionFingerprint(
    {
      title: 'Daily Mill Inspection',
      departmentId: dataset.departments[0].id,
      assigneeIds: [firstEmp.id],
      startDate: '2027-01-02',
      dueDate: '2027-01-02',
    },
    firstEmp.id
  );
  const baseMs = 1_700_000_000_000;
  let guard: Record<string, number> = {};
  assert.equal(isRecentDuplicateSubmission(guard, fp, baseMs), false);
  guard = recordSubmissionFingerprint(guard, fp, baseMs);
  assert.equal(isRecentDuplicateSubmission(guard, fp, baseMs + 4_000), true);
  assert.equal(
    isRecentDuplicateSubmission(guard, fp, baseMs + DUPLICATE_SUBMISSION_WINDOW_MS + 100),
    false
  );

  // 6) Dataset integrity catches injected duplicates and broken refs
  const corrupted = {
    ...dataset,
    employees: [...dataset.employees, { ...firstEmp }],
    tasks: [...dataset.tasks, { ...firstTask, departmentId: 'ghost-dept' }],
  };
  const badReport = auditDatasetIntegrity(corrupted, '2027-01-02T09:05:00Z');
  assert.equal(badReport.status, 'issues_found');
  assert.equal(badReport.duplicateEmployeeIds, 1);
  assert.equal(badReport.duplicateEmployeeCodes, 1);
  assert.equal(badReport.duplicateTaskIds, 1);
  assert.ok(badReport.brokenReferences >= 1);
});
