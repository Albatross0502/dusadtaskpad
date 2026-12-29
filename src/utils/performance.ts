import type {
  CustomDateSelection,
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/domain';
import { matchesCustomDateSelection } from './customDates';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask } from './foundationSchema';
import type { PerformanceScoringConfig } from './admin';

export type PerformanceScoreGrade = 'A' | 'B' | 'C' | 'D';

export interface WeightedScoreResult {
  score: number;
  baseScore: number;
  penalty: number;
  grade: PerformanceScoreGrade;
}

/**
 * Computes a configurable weighted performance score (0–100) from task metrics.
 * Returns null when scoring is disabled or when there are no tasks in scope.
 */
export function computeWeightedPerformanceScore(
  metrics: EntityPerformanceMetrics,
  config: PerformanceScoringConfig
): WeightedScoreResult | null {
  if (!config.enabled || metrics.total <= 0) {
    return null;
  }
  const baseRaw =
    (metrics.completionRate * config.completionWeight +
      metrics.onTimeRate * config.onTimeWeight +
      metrics.verificationRate * config.verificationWeight +
      metrics.earlyRate * config.earlyWeight) /
    100;
  const baseScore = Math.round(baseRaw * 10) / 10;
  const penalty = Math.max(
    0,
    metrics.overdue * config.overduePenalty + metrics.returned * config.reworkPenalty
  );
  const score = Math.max(0, Math.min(100, Math.round(baseRaw - penalty)));
  const grade: PerformanceScoreGrade =
    score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
  return { score, baseScore, penalty, grade };
}

export type PerformanceRouteId =
  | 'perf-my'
  | 'perf-employee'
  | 'perf-department'
  | 'perf-company';

export type PerformanceDateWindow = 'all' | 'this_month' | 'last_30_days' | 'custom';

export interface EntityPerformanceMetrics {
  total: number;
  open: number;
  completed: number;
  verifiedApproved: number;
  unverifiedCompleted: number;
  notChecked: number;
  earlyCompleted: number;
  onTimeCompleted: number;
  lateCompleted: number;
  overdue: number;
  underReview: number;
  returned: number;
  rejectedIncomplete: number;
  completionRate: number;
  verificationRate: number;
  earlyRate: number;
  onTimeRate: number;
}

export interface EmployeePerformanceRow {
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string;
  departmentId: string;
  departmentName: string;
  subDepartment?: string;
  active: boolean;
  metrics: EntityPerformanceMetrics;
}

export interface DepartmentPerformanceRow {
  departmentId: string;
  departmentName: string;
  headName: string;
  activeStaff: number;
  metrics: EntityPerformanceMetrics;
}

export interface DistributionItem {
  label: string;
  count: number;
  sharePercent: number;
  tone: 'green' | 'gold' | 'danger' | 'info' | 'slate';
}

export interface CompanyPerformanceBreakdown {
  totals: EntityPerformanceMetrics;
  departments: DepartmentPerformanceRow[];
  statusDistribution: DistributionItem[];
  priorityDistribution: DistributionItem[];
  categoryDistribution: DistributionItem[];
  attentionEmployees: EmployeePerformanceRow[];
}

export function subtractDaysIso(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isFinite(days)) {
    return isoDate;
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d - days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function filterTasksByPerformanceWindow(
  tasks: TaskRecord[],
  window: PerformanceDateWindow,
  todayIso: string,
  customDates?: CustomDateSelection
): TaskRecord[] {
  if (window === 'all') {
    return tasks;
  }
  if (window === 'custom') {
    return tasks.filter((t) => matchesCustomDateSelection(t.dueDate, customDates));
  }
  if (window === 'this_month') {
    const prefix = todayIso.slice(0, 7);
    return tasks.filter(
      (t) =>
        t.dueDate.startsWith(prefix) ||
        t.startDate.startsWith(prefix) ||
        (t.completedAt?.startsWith(prefix) ?? false)
    );
  }
  const cutoff = subtractDaysIso(todayIso, 30);
  return tasks.filter((t) => t.dueDate >= cutoff || t.startDate >= cutoff);
}

/**
 * Pure provisional metric calculation strictly derived from task counts.
 * Avoids arbitrary weighted/AI scoring rules until company confirms final policy.
 */
export function computeEntityPerformance(
  tasks: TaskRecord[],
  todayIso: string
): EntityPerformanceMetrics {
  let completed = 0;
  let verifiedApproved = 0;
  let earlyCompleted = 0;
  let onTimeCompleted = 0;
  let lateCompleted = 0;
  let completedWithDate = 0;
  let overdue = 0;
  let underReview = 0;
  let returned = 0;
  let rejectedIncomplete = 0;
  let open = 0;

  for (const task of tasks) {
    if (isClosedIncompleteTask(task)) {
      rejectedIncomplete += 1;
      continue;
    }
    if (task.status === 'Completed') {
      completed += 1;
      if (task.verifiedApproved) {
        verifiedApproved += 1;
      }
      if (task.completedAt && isValidIsoDate(task.completedAt) && isValidIsoDate(task.dueDate)) {
        completedWithDate += 1;
        if (task.completedAt < task.dueDate) {
          earlyCompleted += 1;
        }
        if (task.completedAt <= task.dueDate) {
          onTimeCompleted += 1;
        } else {
          lateCompleted += 1;
        }
      }
    } else {
      open += 1;
      if (task.status === 'Under Review') {
        underReview += 1;
      }
      if (task.status === 'Changes Requested') {
        returned += 1;
      }
      if (isTaskOverdue(task, todayIso)) {
        overdue += 1;
      }
    }
  }

  const total = tasks.length;
  const unverifiedCompleted = Math.max(0, completed - verifiedApproved);

  return {
    total,
    open,
    completed,
    verifiedApproved,
    unverifiedCompleted,
    notChecked: unverifiedCompleted,
    earlyCompleted,
    onTimeCompleted,
    lateCompleted,
    overdue,
    underReview,
    returned,
    rejectedIncomplete,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    verificationRate: completed > 0 ? Math.round((verifiedApproved / completed) * 100) : 0,
    earlyRate:
      completedWithDate > 0 ? Math.round((earlyCompleted / completedWithDate) * 100) : 0,
    onTimeRate:
      completedWithDate > 0 ? Math.round((onTimeCompleted / completedWithDate) * 100) : 0,
  };
}

export function getTasksAssignedToEmployee(
  tasks: TaskRecord[],
  employeeId: string
): TaskRecord[] {
  return tasks.filter(
    (t) => t.assigneeId === employeeId || t.additionalAssigneeIds.includes(employeeId)
  );
}

export function computeEmployeePerformanceRows(
  dataset: DemoDataset,
  todayIso: string,
  options: {
    dateWindow: PerformanceDateWindow;
    customDates?: CustomDateSelection;
    departmentId?: string;
    query?: string;
    sortBy?: 'completion_desc' | 'overdue_desc' | 'on_time_desc' | 'assigned_desc';
  }
): EmployeePerformanceRow[] {
  const windowedTasks = filterTasksByPerformanceWindow(
    dataset.tasks,
    options.dateWindow,
    todayIso,
    options.customDates
  );
  const deptById = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const needle = (options.query ?? '').trim().toLowerCase();

  const rows: EmployeePerformanceRow[] = dataset.employees
    .filter((emp) => {
      if (options.departmentId && options.departmentId !== 'all' && emp.departmentId !== options.departmentId) {
        return false;
      }
      if (needle) {
        const dName = deptById.get(emp.departmentId) ?? '';
        const hay = `${emp.name} ${emp.employeeCode} ${emp.designation} ${dName} ${emp.subDepartment ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) {
          return false;
        }
      }
      return true;
    })
    .map((emp) => {
      const empTasks = getTasksAssignedToEmployee(windowedTasks, emp.id);
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        designation: emp.designation,
        departmentId: emp.departmentId,
        departmentName: deptById.get(emp.departmentId) ?? 'Unassigned',
        subDepartment: emp.subDepartment,
        active: emp.active,
        metrics: computeEntityPerformance(empTasks, todayIso),
      };
    });

  const sortBy = options.sortBy ?? 'completion_desc';
  return rows.sort((a, b) => {
    switch (sortBy) {
      case 'completion_desc':
        return (
          b.metrics.completionRate - a.metrics.completionRate ||
          b.metrics.completed - a.metrics.completed ||
          a.name.localeCompare(b.name)
        );
      case 'overdue_desc':
        return (
          b.metrics.overdue - a.metrics.overdue ||
          b.metrics.returned - a.metrics.returned ||
          a.name.localeCompare(b.name)
        );
      case 'on_time_desc':
        return (
          b.metrics.onTimeRate - a.metrics.onTimeRate ||
          b.metrics.onTimeCompleted - a.metrics.onTimeCompleted ||
          a.name.localeCompare(b.name)
        );
      case 'assigned_desc':
        return b.metrics.total - a.metrics.total || a.name.localeCompare(b.name);
    }
  });
}

export function computeDepartmentPerformanceRows(
  dataset: DemoDataset,
  todayIso: string,
  options: {
    dateWindow: PerformanceDateWindow;
    customDates?: CustomDateSelection;
    sortBy?: 'completion_desc' | 'overdue_desc' | 'open_desc';
  }
): DepartmentPerformanceRow[] {
  const windowedTasks = filterTasksByPerformanceWindow(
    dataset.tasks,
    options.dateWindow,
    todayIso,
    options.customDates
  );
  const empById = new Map(dataset.employees.map((e) => [e.id, e.name]));

  const rows: DepartmentPerformanceRow[] = dataset.departments.map((dept) => {
    const deptTasks = windowedTasks.filter((t) => t.departmentId === dept.id);
    const activeStaff = dataset.employees.filter(
      (e) => e.departmentId === dept.id && e.active
    ).length;
    return {
      departmentId: dept.id,
      departmentName: dept.name,
      headName: empById.get(dept.managerId) ?? 'Unassigned',
      activeStaff,
      metrics: computeEntityPerformance(deptTasks, todayIso),
    };
  });

  const sortBy = options.sortBy ?? 'completion_desc';
  return rows.sort((a, b) => {
    switch (sortBy) {
      case 'completion_desc':
        return (
          b.metrics.completionRate - a.metrics.completionRate ||
          b.metrics.total - a.metrics.total ||
          a.departmentName.localeCompare(b.departmentName)
        );
      case 'overdue_desc':
        return b.metrics.overdue - a.metrics.overdue || b.metrics.open - a.metrics.open;
      case 'open_desc':
        return b.metrics.open - a.metrics.open || b.metrics.total - a.metrics.total;
    }
  });
}

function toDistribution<T extends string>(
  counts: Map<T, number>,
  total: number,
  order: { key: T; label?: string; tone: DistributionItem['tone'] }[]
): DistributionItem[] {
  return order.map(({ key, label, tone }) => {
    const count = counts.get(key) ?? 0;
    return {
      label: label ?? key,
      count,
      sharePercent: total > 0 ? Math.round((count / total) * 100) : 0,
      tone,
    };
  });
}

export function computeCompanyPerformanceBreakdown(
  dataset: DemoDataset,
  todayIso: string,
  dateWindow: PerformanceDateWindow,
  customDates?: CustomDateSelection
): CompanyPerformanceBreakdown {
  const windowedTasks = filterTasksByPerformanceWindow(
    dataset.tasks,
    dateWindow,
    todayIso,
    customDates
  );
  const totals = computeEntityPerformance(windowedTasks, todayIso);
  const departments = computeDepartmentPerformanceRows(dataset, todayIso, {
    dateWindow,
    customDates,
    sortBy: 'completion_desc',
  });

  const statusCounts = new Map<TaskStatus, number>();
  const priorityCounts = new Map<TaskPriority, number>();
  const categoryCounts = new Map<TaskCategory, number>();

  for (const task of windowedTasks) {
    statusCounts.set(task.status, (statusCounts.get(task.status) ?? 0) + 1);
    priorityCounts.set(task.priority, (priorityCounts.get(task.priority) ?? 0) + 1);
    categoryCounts.set(task.category, (categoryCounts.get(task.category) ?? 0) + 1);
  }

  const statusDistribution = toDistribution<TaskStatus>(statusCounts, windowedTasks.length, [
    { key: 'Completed', tone: 'green' },
    { key: 'Under Review', tone: 'gold' },
    { key: 'In Progress', tone: 'info' },
    { key: 'Changes Requested', tone: 'danger' },
    { key: 'Assigned', tone: 'slate' },
    { key: 'Not Started', tone: 'slate' },
    { key: 'On Hold', tone: 'slate' },
    { key: 'Closed But Incomplete', tone: 'danger' },
  ]);

  const priorityDistribution = toDistribution<TaskPriority>(priorityCounts, windowedTasks.length, [
    { key: 'High', label: 'High Priority', tone: 'danger' },
    { key: 'Medium', label: 'Medium Priority', tone: 'gold' },
    { key: 'Low', label: 'Low Priority', tone: 'slate' },
  ]);

  const categoryDistribution = toDistribution<TaskCategory>(categoryCounts, windowedTasks.length, [
    { key: 'Daily', tone: 'green' },
    { key: 'Weekly', tone: 'info' },
    { key: 'Monthly', tone: 'gold' },
    { key: 'Other', tone: 'slate' },
  ]);

  const attentionEmployees = computeEmployeePerformanceRows(dataset, todayIso, {
    dateWindow,
    customDates,
    sortBy: 'overdue_desc',
  }).filter((row) => row.metrics.overdue > 0 || row.metrics.returned > 0);

  return {
    totals,
    departments,
    statusDistribution,
    priorityDistribution,
    categoryDistribution,
    attentionEmployees,
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const str =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPerformanceCsv(
  headers: string[],
  rows: (string | number)[][]
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}
