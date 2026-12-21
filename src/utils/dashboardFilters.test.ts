import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoDataset';
import {
  DEFAULT_DASHBOARD_FILTERS,
  applyDepartmentFilterChange,
  getEmployeesForDepartment,
  normalizeDashboardFilters,
} from './dashboardFilters';
import type { DashboardFilters } from '../types/domain';

const REF_DATE = new Date(2026, 11, 21);

test('getEmployeesForDepartment returns all employees for "all" and strictly department staff otherwise', () => {
  const ds = createDemoDataset(REF_DATE);

  const all = getEmployeesForDepartment(ds.employees, 'all');
  assert.equal(all.length, ds.employees.length);

  const accounts = getEmployeesForDepartment(ds.employees, 'dept-acc');
  assert.deepEqual(
    accounts.map((e) => e.id),
    ['emp-003', 'emp-007', 'emp-008']
  );

  const production = getEmployeesForDepartment(ds.employees, 'dept-prd');
  assert.deepEqual(
    production.map((e) => e.id),
    ['emp-004', 'emp-009']
  );

  const unknown = getEmployeesForDepartment(ds.employees, 'dept-does-not-exist');
  assert.equal(unknown.length, 0);
});

test('applyDepartmentFilterChange resets employee selection when switching to an unrelated department', () => {
  const ds = createDemoDataset(REF_DATE);

  const selectedAccountsEmployee: DashboardFilters = {
    departmentId: 'dept-acc',
    employeeId: 'emp-007',
    category: 'Monthly',
    dateRange: 'all',
  };

  // Switching to Production must clear Vikas Gupta (emp-007) while preserving category/dateRange
  const switchedToProduction = applyDepartmentFilterChange(
    selectedAccountsEmployee,
    'dept-prd',
    ds.departments,
    ds.employees
  );
  assert.deepEqual(switchedToProduction, {
    departmentId: 'dept-prd',
    employeeId: 'all',
    category: 'Monthly',
    dateRange: 'all',
  });

  // Switching back to All Departments keeps a valid employee selection
  const switchedToAll = applyDepartmentFilterChange(
    selectedAccountsEmployee,
    'all',
    ds.departments,
    ds.employees
  );
  assert.deepEqual(switchedToAll, {
    departmentId: 'all',
    employeeId: 'emp-007',
    category: 'Monthly',
    dateRange: 'all',
  });

  // Selecting an empty/invalid department resets both department and employee to 'all'
  const switchedToInvalid = applyDepartmentFilterChange(
    selectedAccountsEmployee,
    'dept-removed',
    ds.departments,
    ds.employees
  );
  assert.deepEqual(switchedToInvalid, {
    departmentId: 'all',
    employeeId: 'emp-007',
    category: 'Monthly',
    dateRange: 'all',
  });
});

test('normalizeDashboardFilters guards against stale employee, department, category, and dateRange values', () => {
  const ds = createDemoDataset(REF_DATE);

  // Cross-department mismatch: HR dept + Accounts employee -> resets employeeId only
  const mismatched = normalizeDashboardFilters(
    {
      departmentId: 'dept-hr',
      employeeId: 'emp-007',
      category: 'Daily',
      dateRange: 'overdue',
    },
    ds.departments,
    ds.employees
  );
  assert.deepEqual(mismatched, {
    departmentId: 'dept-hr',
    employeeId: 'all',
    category: 'Daily',
    dateRange: 'overdue',
  });

  // Completely invalid values reset cleanly to defaults
  const corrupted = normalizeDashboardFilters(
    {
      departmentId: '',
      employeeId: 'emp-999',
      category: 'Bogus' as DashboardFilters['category'],
      dateRange: 'yesterday_invalid' as DashboardFilters['dateRange'],
    },
    ds.departments,
    ds.employees
  );
  assert.deepEqual(corrupted, DEFAULT_DASHBOARD_FILTERS);
});
