import type {
  DashboardFilters,
  DateRangeFilter,
  DepartmentRecord,
  EmployeeRecord,
  TaskCategory,
} from '../types/domain';

import { normalizeCustomDateSelection } from './customDates';

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilters = {
  departmentId: 'all',
  employeeId: 'all',
  category: 'All',
  dateRange: 'all',
};

const VALID_CATEGORIES = new Set<string>(['All', 'Daily', 'Weekly', 'Monthly', 'Other']);
const VALID_DATE_RANGES = new Set<string>([
  'all',
  'today',
  'next_7_days',
  'overdue',
  'this_month',
  'custom',
]);

/**
 * Returns employees eligible for selection under the given department filter.
 * When `departmentId` is `'all'`, every employee in the dataset is returned.
 */
export function getEmployeesForDepartment(
  employees: EmployeeRecord[],
  departmentId: string
): EmployeeRecord[] {
  if (departmentId === 'all') {
    return employees;
  }
  return employees.filter((emp) => emp.departmentId === departmentId);
}

/**
 * Validates and normalizes dashboard filters against current departments and
 * employees so deleted, empty, or cross-department stale values never yield
 * mismatched dropdown states or silently empty dashboard results.
 */
export function normalizeDashboardFilters(
  filters: DashboardFilters,
  departments: DepartmentRecord[],
  employees: EmployeeRecord[]
): DashboardFilters {
  const validDepartmentId =
    filters.departmentId === 'all' ||
    departments.some((dept) => dept.id === filters.departmentId)
      ? filters.departmentId
      : 'all';

  const scopedEmployees = getEmployeesForDepartment(employees, validDepartmentId);
  const validEmployeeId =
    filters.employeeId === 'all' ||
    scopedEmployees.some((emp) => emp.id === filters.employeeId)
      ? filters.employeeId
      : 'all';

  const validCategory = VALID_CATEGORIES.has(filters.category)
    ? filters.category
    : ('All' as 'All' | TaskCategory);

  const validDateRange = VALID_DATE_RANGES.has(filters.dateRange)
    ? filters.dateRange
    : ('all' as DateRangeFilter);

  const normalized: DashboardFilters = {
    departmentId: validDepartmentId,
    employeeId: validEmployeeId,
    category: validCategory,
    dateRange: validDateRange,
  };

  if (filters.customDates) {
    normalized.customDates = normalizeCustomDateSelection(filters.customDates);
  }

  return normalized;
}

/**
 * Applies a department filter change while resetting any employee selection
 * that does not belong to the newly chosen department.
 */
export function applyDepartmentFilterChange(
  prev: DashboardFilters,
  nextDepartmentId: string,
  departments: DepartmentRecord[],
  employees: EmployeeRecord[]
): DashboardFilters {
  return normalizeDashboardFilters(
    { ...prev, departmentId: nextDepartmentId },
    departments,
    employees
  );
}
