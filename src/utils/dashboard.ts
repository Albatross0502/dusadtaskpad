import type {
  DashboardFilters,
  DemoDataset,
  DepartmentRecord,
  EmployeeRecord,
  TaskRecord,
} from '../types/domain';
import { isClosedIncompleteTask } from './foundationSchema';
import { matchesCustomDateSelection } from './customDates';

export interface TaskSummaryMetrics {
  total: number;
  open: number;
  notStarted: number;
  inProgress: number;
  awaitingApproval: number;
  returned: number;
  onHold: number;
  closedIncomplete: number;
  completed: number;
  verifiedCompleted: number;
  overdue: number;
  dueToday: number;
  completionRate: number;
  verificationRate: number;
}

export interface DepartmentSummaryRow {
  departmentId: string;
  departmentName: string;
  total: number;
  open: number;
  overdue: number;
  awaitingApproval: number;
  completed: number;
  verifiedCompleted: number;
  completionPercent: number;
}

export interface EmployeeSummaryRow {
  employeeId: string;
  employeeName: string;
  departmentName: string;
  designation: string;
  total: number;
  inProgress: number;
  awaitingApproval: number;
  returned: number;
  overdue: number;
  completed: number;
  verifiedCompleted: number;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

export function toIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  if (!isValidIsoDate(baseIso) || !Number.isFinite(days)) {
    return '';
  }
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + Math.trunc(days));
  return toIsoDate(dt);
}

export function isTaskOverdue(task: TaskRecord, todayIso: string): boolean {
  if (task.status === 'Completed' || isClosedIncompleteTask(task)) {
    return false;
  }
  if (!isValidIsoDate(task.dueDate) || !isValidIsoDate(todayIso)) {
    return false;
  }
  return task.dueDate < todayIso;
}

export function isTaskDueToday(task: TaskRecord, todayIso: string): boolean {
  if (task.status === 'Completed' || isClosedIncompleteTask(task)) {
    return false;
  }
  if (!isValidIsoDate(task.dueDate) || !isValidIsoDate(todayIso)) {
    return false;
  }
  return task.dueDate === todayIso;
}

export function isTaskUpcoming(task: TaskRecord, todayIso: string, windowDays = 7): boolean {
  if (task.status === 'Completed' || isClosedIncompleteTask(task)) {
    return false;
  }
  if (!isValidIsoDate(task.dueDate) || !isValidIsoDate(todayIso)) {
    return false;
  }
  const safeWindow = Number.isFinite(windowDays) ? Math.max(0, Math.floor(windowDays)) : 7;
  const endIso = addDaysIso(todayIso, safeWindow);
  return task.dueDate >= todayIso && task.dueDate <= endIso;
}

export function filterTasks(
  tasks: TaskRecord[],
  filters: DashboardFilters,
  todayIso: string
): TaskRecord[] {
  return tasks.filter((task) => {
    if (filters.departmentId !== 'all' && task.departmentId !== filters.departmentId) {
      return false;
    }
    if (filters.employeeId !== 'all') {
      const assigned =
        task.assigneeId === filters.employeeId ||
        task.additionalAssigneeIds.includes(filters.employeeId);
      if (!assigned) {
        return false;
      }
    }
    if (filters.category !== 'All' && task.category !== filters.category) {
      return false;
    }
    if (filters.dateRange === 'today' && !isTaskDueToday(task, todayIso)) {
      return false;
    }
    if (filters.dateRange === 'overdue' && !isTaskOverdue(task, todayIso)) {
      return false;
    }
    if (filters.dateRange === 'next_7_days' && !isTaskUpcoming(task, todayIso, 7)) {
      return false;
    }
    if (filters.dateRange === 'this_month') {
      if (
        !isValidIsoDate(task.dueDate) ||
        !isValidIsoDate(todayIso) ||
        !task.dueDate.startsWith(todayIso.slice(0, 7))
      ) {
        return false;
      }
    }
    if (
      filters.dateRange === 'custom' &&
      !matchesCustomDateSelection(task.dueDate, filters.customDates)
    ) {
      return false;
    }
    return true;
  });
}

export function computeTaskSummary(tasks: TaskRecord[], todayIso: string): TaskSummaryMetrics {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'Completed').length;
  const verifiedCompleted = tasks.filter(
    (t) => t.status === 'Completed' && t.verifiedApproved
  ).length;
  const inProgress = tasks.filter((t) => t.status === 'In Progress').length;
  const awaitingApproval = tasks.filter((t) => t.status === 'Under Review').length;
  const returned = tasks.filter((t) => t.status === 'Changes Requested').length;
  const notStarted = tasks.filter(
    (t) => t.status === 'Assigned' || t.status === 'Not Started'
  ).length;
  const closedIncomplete = tasks.filter(
    (t) => isClosedIncompleteTask(t) && t.status !== 'Completed'
  ).length;
  const onHold = tasks.filter(
    (t) => t.status === 'On Hold' && !isClosedIncompleteTask(t)
  ).length;
  const overdue = tasks.filter((t) => isTaskOverdue(t, todayIso)).length;
  const dueToday = tasks.filter((t) => isTaskDueToday(t, todayIso)).length;
  const open = total - completed;

  return {
    total,
    open,
    notStarted,
    inProgress,
    awaitingApproval,
    returned,
    onHold,
    closedIncomplete,
    completed,
    verifiedCompleted,
    overdue,
    dueToday,
    completionRate: total === 0 ? 0 : Math.round((completed / total) * 100),
    verificationRate: total === 0 ? 0 : Math.round((verifiedCompleted / total) * 100),
  };
}

export function computeDepartmentSummaries(
  departments: DepartmentRecord[],
  tasks: TaskRecord[],
  todayIso: string
): DepartmentSummaryRow[] {
  return departments.map((dept) => {
    const deptTasks = tasks.filter((t) => t.departmentId === dept.id);
    const metrics = computeTaskSummary(deptTasks, todayIso);
    return {
      departmentId: dept.id,
      departmentName: dept.name,
      total: metrics.total,
      open: metrics.open,
      overdue: metrics.overdue,
      awaitingApproval: metrics.awaitingApproval,
      completed: metrics.completed,
      verifiedCompleted: metrics.verifiedCompleted,
      completionPercent: metrics.completionRate,
    };
  });
}

export function computeEmployeeSummaries(
  employees: EmployeeRecord[],
  departments: DepartmentRecord[],
  tasks: TaskRecord[],
  todayIso: string
): EmployeeSummaryRow[] {
  const deptMap = new Map(departments.map((d) => [d.id, d.name]));
  const tasksByEmployee = new Map<string, TaskRecord[]>();

  for (const task of tasks) {
    const seen = new Set<string>();
    const ids = [task.assigneeId, ...(task.additionalAssigneeIds ?? [])];
    for (const empId of ids) {
      if (!empId || seen.has(empId)) continue;
      seen.add(empId);
      const bucket = tasksByEmployee.get(empId);
      if (bucket) {
        bucket.push(task);
      } else {
        tasksByEmployee.set(empId, [task]);
      }
    }
  }

  return employees
    .map((emp) => {
      const assigned = tasksByEmployee.get(emp.id) ?? [];
      const metrics = computeTaskSummary(assigned, todayIso);
      return {
        employeeId: emp.id,
        employeeName: emp.name,
        departmentName: deptMap.get(emp.departmentId) ?? 'Unassigned',
        designation: emp.designation,
        total: metrics.total,
        inProgress: metrics.inProgress,
        awaitingApproval: metrics.awaitingApproval,
        returned: metrics.returned,
        overdue: metrics.overdue,
        completed: metrics.completed,
        verifiedCompleted: metrics.verifiedCompleted,
      };
    })
    .filter((row) => row.total > 0);
}

export function findEmployeeByDemoUserId(
  dataset: DemoDataset,
  demoUserId: string
): EmployeeRecord | undefined {
  return dataset.employees.find((emp) => emp.linkedDemoUserId === demoUserId);
}

export interface BrowserStorageHealth {
  available: boolean;
  keysCount: number;
  approxBytes: number;
}

export function inspectLocalStorageHealth(): BrowserStorageHealth {
  try {
    const ls = window.localStorage;
    let totalBytes = 0;
    for (let i = 0; i < ls.length; i += 1) {
      const key = ls.key(i);
      if (key) {
        const val = ls.getItem(key) ?? '';
        totalBytes += (key.length + val.length) * 2;
      }
    }
    return {
      available: true,
      keysCount: ls.length,
      approxBytes: totalBytes,
    };
  } catch {
    return {
      available: false,
      keysCount: 0,
      approxBytes: 0,
    };
  }
}
