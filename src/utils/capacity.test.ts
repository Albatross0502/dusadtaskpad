import assert from 'node:assert/strict';
import test from 'node:test';
import { planEmployeeSheetSync } from '../lib/google/sheetsHelpers';
import { createSlidingWindowLimiter } from '../server/companyAuthHelpers';
import type { DepartmentRecord, EmployeeRecord, TaskRecord } from '../types/domain';
import { computeEmployeeSummaries } from './dashboard';
import { chunkIntoFirestoreBatches, transformSupabaseExportToFirestore } from './supabaseMigration';
import { buildXlsxWorkbook } from './xlsxExport';

const DEPARTMENTS: DepartmentRecord[] = Array.from({ length: 32 }, (_, i) => ({
  id: `dept-${i + 1}`,
  name: `Department ${i + 1}`,
  active: true,
} as DepartmentRecord));

function makeEmployees(count: number): EmployeeRecord[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `emp-${i + 1}`,
    employeeCode: `EMP${String(i + 1).padStart(4, '0')}`,
    loginId: `EMP${String(i + 1).padStart(4, '0')}`,
    name: `Employee ${i + 1}`,
    email: `emp${i + 1}@example.test`,
    phone: '9000000000',
    departmentId: `dept-${(i % 32) + 1}`,
    designation: 'Staff',
    role: 'employee',
    active: true,
  } as EmployeeRecord));
}

function makeTasks(count: number, empCount: number): TaskRecord[] {
  const statuses = [
    'Assigned',
    'Not Started',
    'In Progress',
    'Under Review',
    'Changes Requested',
    'On Hold',
    'Closed But Incomplete',
    'Completed',
  ] as const;

  return Array.from({ length: count }, (_, i) => ({
    id: `TSK-${String(i + 1).padStart(6, '0')}`,
    title: `Capacity Task ${i + 1}`,
    departmentId: `dept-${(i % 32) + 1}`,
    creatorId: 'emp-1',
    assigneeId: `emp-${(i % empCount) + 1}`,
    // Deliberately include assigneeId again on every 10th task to verify deduplication
    additionalAssigneeIds: i % 10 === 0 ? [`emp-${(i % empCount) + 1}`] : [],
    status: statuses[i % statuses.length],
    priority: 'Medium',
    progress: 50,
    dueDate: '2027-01-15',
    closedIncomplete: statuses[i % statuses.length] === 'Closed But Incomplete',
  } as unknown as TaskRecord));
}

test('office-NAT login IP limiter allows 150 simultaneous logins while per-ID limiter stops brute force', () => {
  const ipLimiter = createSlidingWindowLimiter({ maxRequests: 250, windowMs: 15 * 60 * 1000 });
  const idLimiter = createSlidingWindowLimiter({ maxRequests: 12, windowMs: 15 * 60 * 1000 });

  for (let i = 0; i < 150; i++) {
    assert.equal(ipLimiter.check('office-nat-ip').allowed, true);
    assert.equal(idLimiter.check(`EMP${i + 1}`).allowed, true);
  }

  for (let attempt = 0; attempt < 12; attempt++) {
    assert.equal(idLimiter.check('TARGET-EMP').allowed, true);
  }
  assert.equal(idLimiter.check('TARGET-EMP').allowed, false);
});

test('computeEmployeeSummaries handles 500 employees and 5,000 tasks without double-counting', () => {
  const emps = makeEmployees(500);
  const tasks = makeTasks(5000, 500);
  const summaries = computeEmployeeSummaries(emps, DEPARTMENTS, tasks, '2027-01-02');
  assert.equal(summaries.length, 500);
  const totalAssigned = summaries.reduce((sum, row) => sum + row.total, 0);
  assert.equal(totalAssigned, 5000, 'Each task must be counted once per unique employee');
});

test('500-employee Google Sheets sync plan and 1,000-task XLSX/migration batch stay within limits', () => {
  const emps = makeEmployees(500);
  const tasks = makeTasks(1000, 500);

  const sheetPlan = planEmployeeSheetSync(
    [['Employee ID', 'Employee Name', 'Login ID', 'Password Status', 'Last Updated']],
    emps.map((e) => ({
      employeeCode: e.employeeCode,
      name: e.name,
      loginId: e.loginId!,
      passwordStatus: 'temporary' as const,
    }))
  );
  assert.equal(sheetPlan.headerValid, true);
  assert.equal(sheetPlan.appends.length, 500);
  assert.equal(sheetPlan.duplicateIdsInSheet.length, 0);

  const workbook = buildXlsxWorkbook([
    {
      name: 'Tasks',
      headers: ['ID', 'Title', 'Department', 'Status', 'Priority', 'Due Date'],
      rows: tasks.map((t) => [t.id, t.title, t.departmentId, t.status, t.priority, t.dueDate]),
    },
  ]);
  assert.ok(workbook.byteLength > 10_000);

  const mig = transformSupabaseExportToFirestore({
    departments: DEPARTMENTS.map((d) => ({ id: d.id, name: d.name, active: true })),
    employees: emps.map((e) => ({
      id: e.id,
      auth_user_id: e.id,
      employee_code: e.employeeCode,
      login_id: e.loginId,
      name: e.name,
      department_id: e.departmentId,
      role: 'employee',
      active: true,
    })),
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      department_id: t.departmentId,
      creator_id: t.creatorId,
      assignee_id: t.assigneeId,
      status: t.status,
      closed_incomplete: t.status === 'Closed But Incomplete',
    })),
  });
  const batches = chunkIntoFirestoreBatches(mig.writes);
  assert.ok(batches.length > 0 && batches.every((b) => b.ops.length <= 450));
  assert.equal(mig.validation.ok, true);
});
