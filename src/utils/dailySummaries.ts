import type { CustomDateSelection, DemoDataset, TaskRecord } from '../types/domain';
import { isCustomDateSelectionActive, matchesCustomDateSelection } from './customDates';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask, resolveClosureDisplay } from './foundationSchema';

export type DailySummaryScope = 'employee' | 'department' | 'company';

export interface DailySummaryCounters {
  total: number;
  dueInPeriod: number;
  open: number;
  inProgress: number;
  underReview: number;
  returned: number;
  completed: number;
  verifiedApproved: number;
  earlyCompleted: number;
  onTimeCompleted: number;
  lateCompleted: number;
  notChecked: number;
  overdue: number;
  closedIncomplete: number;
}

export interface DailyEmployeeSummaryRow {
  employeeId: string;
  employeeCode: string;
  name: string;
  designation: string;
  departmentId: string;
  departmentName: string;
  counts: DailySummaryCounters;
}

export interface DailyDepartmentSummaryRow {
  departmentId: string;
  departmentName: string;
  headName: string;
  activeStaff: number;
  counts: DailySummaryCounters;
}

export interface DailyCompanyClosureItem {
  taskId: string;
  title: string;
  departmentName: string;
  closedByName: string;
  closedDate: string;
  closedTime: string;
  status: string;
  reason: string;
  isHistoricalUnknown: boolean;
}

export interface DailySummaryBundle {
  targetDate: string;
  usingCustomDates: boolean;
  totalTasks: number;
  matchedTasks: TaskRecord[];
  companyTotals: DailySummaryCounters;
  employees: DailyEmployeeSummaryRow[];
  departments: DailyDepartmentSummaryRow[];
  recentClosures: DailyCompanyClosureItem[];
}

function createEmptyCounters(): DailySummaryCounters {
  return {
    total: 0,
    dueInPeriod: 0,
    open: 0,
    inProgress: 0,
    underReview: 0,
    returned: 0,
    completed: 0,
    verifiedApproved: 0,
    earlyCompleted: 0,
    onTimeCompleted: 0,
    lateCompleted: 0,
    notChecked: 0,
    overdue: 0,
    closedIncomplete: 0,
  };
}

export function summarizeTasksDaily(
  tasks: TaskRecord[],
  targetDate: string,
  todayIso: string,
  customDates?: CustomDateSelection
): DailySummaryCounters {
  const counts = createEmptyCounters();
  const useCustom = isCustomDateSelectionActive(customDates);

  for (const task of tasks) {
    counts.total += 1;
    const dueMatch = useCustom
      ? matchesCustomDateSelection(task.dueDate, customDates)
      : task.dueDate === targetDate;
    if (dueMatch) {
      counts.dueInPeriod += 1;
    }

    if (isClosedIncompleteTask(task)) {
      counts.closedIncomplete += 1;
      continue;
    }

    if (task.status === 'Completed') {
      counts.completed += 1;
      if (task.verifiedApproved) {
        counts.verifiedApproved += 1;
      } else {
        counts.notChecked += 1;
      }
      if (task.completedAt && isValidIsoDate(task.completedAt) && isValidIsoDate(task.dueDate)) {
        if (task.completedAt < task.dueDate) {
          counts.earlyCompleted += 1;
        }
        if (task.completedAt <= task.dueDate) {
          counts.onTimeCompleted += 1;
        } else {
          counts.lateCompleted += 1;
        }
      }
    } else {
      counts.open += 1;
      if (task.status === 'In Progress') {
        counts.inProgress += 1;
      }
      if (task.status === 'Under Review') {
        counts.underReview += 1;
      }
      if (task.status === 'Changes Requested') {
        counts.returned += 1;
      }
      if (isTaskOverdue(task, todayIso)) {
        counts.overdue += 1;
      }
    }
  }

  return counts;
}

/**
 * Computes Employee, Department, and Company daily summaries honoring either
 * an active Custom Dates selection (matching due date OR closure date) or a
 * single focus date.
 */
export function buildDailySummaryBundle(
  dataset: DemoDataset,
  tasksScope: TaskRecord[],
  options: {
    targetDate: string;
    todayIso: string;
    customDates?: CustomDateSelection;
    departmentId?: string;
    onlyActiveTasksOnDate?: boolean;
  }
): DailySummaryBundle {
  const useCustom = isCustomDateSelectionActive(options.customDates);
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));

  const deptFilteredTasks =
    options.departmentId && options.departmentId !== 'All' && options.departmentId !== 'all'
      ? tasksScope.filter((t) => t.departmentId === options.departmentId)
      : tasksScope;

  const matchedTasks = deptFilteredTasks.filter((t) => {
    if (useCustom) {
      return (
        matchesCustomDateSelection(t.dueDate, options.customDates) ||
        matchesCustomDateSelection(t.closedDate ?? t.completedAt, options.customDates)
      );
    }
    if (options.onlyActiveTasksOnDate) {
      return (
        t.dueDate === options.targetDate ||
        t.closedDate === options.targetDate ||
        t.completedAt === options.targetDate
      );
    }
    return true;
  });

  const companyTotals = summarizeTasksDaily(
    matchedTasks,
    options.targetDate,
    options.todayIso,
    options.customDates
  );

  const employees: DailyEmployeeSummaryRow[] = dataset.employees
    .filter((emp) => {
      if (
        options.departmentId &&
        options.departmentId !== 'All' &&
        options.departmentId !== 'all' &&
        emp.departmentId !== options.departmentId
      ) {
        return false;
      }
      return true;
    })
    .map((emp) => {
      const empTasks = matchedTasks.filter(
        (t) => t.assigneeId === emp.id || t.additionalAssigneeIds.includes(emp.id)
      );
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        designation: emp.designation,
        departmentId: emp.departmentId,
        departmentName: deptMap.get(emp.departmentId) ?? 'Unassigned',
        counts: summarizeTasksDaily(empTasks, options.targetDate, options.todayIso, options.customDates),
      };
    })
    .sort(
      (a, b) =>
        b.counts.overdue - a.counts.overdue ||
        b.counts.total - a.counts.total ||
        a.name.localeCompare(b.name)
    );

  const departments: DailyDepartmentSummaryRow[] = dataset.departments
    .filter((dept) => {
      if (
        options.departmentId &&
        options.departmentId !== 'All' &&
        options.departmentId !== 'all' &&
        dept.id !== options.departmentId
      ) {
        return false;
      }
      return true;
    })
    .map((dept) => {
      const dTasks = matchedTasks.filter((t) => t.departmentId === dept.id);
      const activeStaff = dataset.employees.filter(
        (e) => e.departmentId === dept.id && e.active
      ).length;
      return {
        departmentId: dept.id,
        departmentName: dept.name,
        headName: empMap.get(dept.managerId) ?? 'Unassigned',
        activeStaff,
        counts: summarizeTasksDaily(dTasks, options.targetDate, options.todayIso, options.customDates),
      };
    })
    .sort(
      (a, b) =>
        b.counts.total - a.counts.total ||
        b.counts.overdue - a.counts.overdue ||
        a.departmentName.localeCompare(b.departmentName)
    );

  const recentClosures: DailyCompanyClosureItem[] = [];
  for (const t of matchedTasks) {
    const resolved = resolveClosureDisplay(t);
    if (!resolved) {
      continue;
    }
    recentClosures.push({
      taskId: t.id,
      title: t.title,
      departmentName: deptMap.get(t.departmentId) ?? t.departmentId,
      closedByName: resolved.closedByName,
      closedDate: resolved.closedDate,
      closedTime: resolved.closedTime,
      status: resolved.status,
      reason: resolved.closureReason,
      isHistoricalUnknown: resolved.isHistoricalUnknown,
    });
  }
  recentClosures.sort(
    (a, b) => b.closedDate.localeCompare(a.closedDate) || a.taskId.localeCompare(b.taskId)
  );

  return {
    targetDate: options.targetDate,
    usingCustomDates: useCustom,
    totalTasks: matchedTasks.length,
    matchedTasks,
    companyTotals,
    employees,
    departments,
    recentClosures,
  };
}
