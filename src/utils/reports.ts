import type {
  ActivityLogRecord,
  CustomDateSelection,
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/domain';
import { APPROVAL_ACTION_LABELS } from './approvals';
import { isCustomDateSelectionActive, matchesCustomDateSelection } from './customDates';
import { isTaskOverdue, isValidIsoDate } from './dashboard';
import { isClosedIncompleteTask, resolveClosureDisplay } from './foundationSchema';
import { buildPerformanceCsv } from './performance';

export type ReportsRouteId =
  | 'reports-tasks'
  | 'reports-employees'
  | 'reports-departments'
  | 'reports-overdue'
  | 'reports-approvals';

export type TaskReportPreset =
  | 'all'
  | 'completed_verified'
  | 'not_checked'
  | 'closed_incomplete'
  | 'early_completed'
  | 'high_open'
  | 'submitted';
export type ApprovalReportMode = 'queue' | 'history';

export interface ReportFilters {
  query: string;
  departmentId: string;
  employeeId: string;
  category: 'All' | TaskCategory;
  priority: 'All' | TaskPriority;
  status: 'All' | TaskStatus;
  dateFrom: string;
  dateTo: string;
  customDates?: CustomDateSelection;
  preset: TaskReportPreset;
  approvalMode: ApprovalReportMode;
}

export function getDefaultReportFilters(): ReportFilters {
  return {
    query: '',
    departmentId: 'All',
    employeeId: 'All',
    category: 'All',
    priority: 'All',
    status: 'All',
    dateFrom: '',
    dateTo: '',
    preset: 'all',
    approvalMode: 'queue',
  };
}

export function daysBetweenIso(earlierIso: string, laterIso: string): number {
  if (!isValidIsoDate(earlierIso) || !isValidIsoDate(laterIso)) {
    return 0;
  }
  const [y1, m1, d1] = earlierIso.split('-').map(Number);
  const [y2, m2, d2] = laterIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

export function filterTasksForReport(
  tasks: TaskRecord[],
  dataset: DemoDataset,
  filters: ReportFilters
): TaskRecord[] {
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const q = filters.query.trim().toLowerCase();

  return tasks
    .filter((task) => {
      if (filters.departmentId !== 'All' && task.departmentId !== filters.departmentId) {
        return false;
      }
      if (filters.employeeId !== 'All') {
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
      if (filters.priority !== 'All' && task.priority !== filters.priority) {
        return false;
      }
      if (filters.status !== 'All' && task.status !== filters.status) {
        return false;
      }
      if (filters.dateFrom && task.dueDate < filters.dateFrom) {
        return false;
      }
      if (filters.dateTo && task.dueDate > filters.dateTo) {
        return false;
      }
      if (
        isCustomDateSelectionActive(filters.customDates) &&
        !matchesCustomDateSelection(task.dueDate, filters.customDates)
      ) {
        return false;
      }
      if (filters.preset === 'completed_verified') {
        if (!(task.status === 'Completed' && task.verifiedApproved && !isClosedIncompleteTask(task))) {
          return false;
        }
      } else if (filters.preset === 'not_checked') {
        if (!(task.status === 'Completed' && !task.verifiedApproved && !isClosedIncompleteTask(task))) {
          return false;
        }
      } else if (filters.preset === 'closed_incomplete') {
        if (!isClosedIncompleteTask(task)) {
          return false;
        }
      } else if (filters.preset === 'early_completed') {
        if (
          !(
            task.status === 'Completed' &&
            !isClosedIncompleteTask(task) &&
            task.completedAt &&
            isValidIsoDate(task.completedAt) &&
            isValidIsoDate(task.dueDate) &&
            task.completedAt < task.dueDate
          )
        ) {
          return false;
        }
      } else if (filters.preset === 'high_open') {
        if (task.priority !== 'High' || task.status === 'Completed' || isClosedIncompleteTask(task)) {
          return false;
        }
      } else if (filters.preset === 'submitted') {
        if (task.status !== 'Under Review' || isClosedIncompleteTask(task)) {
          return false;
        }
      }
      if (q) {
        const assigneeName = empMap.get(task.assigneeId) ?? '';
        const deptName = deptMap.get(task.departmentId) ?? '';
        const hay = `${task.id} ${task.title} ${assigneeName} ${deptName} ${task.subDepartment ?? ''} ${task.status}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}

export interface OverdueReportRow {
  task: TaskRecord;
  departmentName: string;
  assigneeName: string;
  reviewerName: string;
  daysOverdue: number;
}

export function getOverdueReportRows(
  dataset: DemoDataset,
  authorisedTasks: TaskRecord[],
  todayIso: string,
  filters: ReportFilters
): OverdueReportRow[] {
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));

  return filterTasksForReport(
    authorisedTasks.filter((t) => isTaskOverdue(t, todayIso) && !isClosedIncompleteTask(t)),
    dataset,
    { ...filters, preset: 'all', status: 'All' }
  )
    .map((task) => ({
      task,
      departmentName: deptMap.get(task.departmentId) ?? task.departmentId,
      assigneeName: empMap.get(task.assigneeId) ?? 'Unassigned',
      reviewerName: empMap.get(task.reviewerId) ?? 'Unassigned',
      daysOverdue: daysBetweenIso(task.dueDate, todayIso),
    }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue || a.task.dueDate.localeCompare(b.task.dueDate));
}

export interface ApprovalQueueReportRow {
  task: TaskRecord;
  departmentName: string;
  assigneeName: string;
  reviewerName: string;
  queueState: 'Pending Review' | 'Unverified Completed' | 'Returned' | 'Verified Approved' | 'Closed But Incomplete';
}

export function getApprovalQueueReportRows(
  dataset: DemoDataset,
  authorisedTasks: TaskRecord[],
  filters: ReportFilters
): ApprovalQueueReportRow[] {
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));

  const relevant = authorisedTasks.filter(
    (t) =>
      t.status === 'Under Review' ||
      t.status === 'Changes Requested' ||
      t.status === 'Completed' ||
      isClosedIncompleteTask(t)
  );

  return filterTasksForReport(relevant, dataset, { ...filters, preset: 'all' }).map((task) => {
    let queueState: ApprovalQueueReportRow['queueState'] = 'Pending Review';
    if (isClosedIncompleteTask(task)) {
      queueState = 'Closed But Incomplete';
    } else if (task.status === 'Changes Requested') {
      queueState = 'Returned';
    } else if (task.status === 'Completed' && task.verifiedApproved) {
      queueState = 'Verified Approved';
    } else if (task.status === 'Completed' && !task.verifiedApproved) {
      queueState = 'Unverified Completed';
    }
    return {
      task,
      departmentName: deptMap.get(task.departmentId) ?? task.departmentId,
      assigneeName: empMap.get(task.assigneeId) ?? 'Unassigned',
      reviewerName: empMap.get(task.reviewerId) ?? 'Unassigned',
      queueState,
    };
  });
}

export function getApprovalLogReportRows(
  dataset: DemoDataset,
  filters: ReportFilters
): ActivityLogRecord[] {
  const q = filters.query.trim().toLowerCase();

  return dataset.activities
    .filter((act) => {
      if (!APPROVAL_ACTION_LABELS.has(act.action)) {
        return false;
      }
      if (filters.departmentId !== 'All' && act.departmentId !== filters.departmentId) {
        return false;
      }
      const dateOnly = act.timestamp.slice(0, 10);
      if (filters.dateFrom && dateOnly < filters.dateFrom) {
        return false;
      }
      if (filters.dateTo && dateOnly > filters.dateTo) {
        return false;
      }
      if (
        isCustomDateSelectionActive(filters.customDates) &&
        !matchesCustomDateSelection(dateOnly, filters.customDates)
      ) {
        return false;
      }
      if (q) {
        const hay = `${act.taskId ?? ''} ${act.actorName} ${act.action} ${act.detail}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function buildTasksTableMatrix(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  customHeaders?: string[]
): { headers: string[]; rows: (string | number)[][] } {
  const deptMap = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(dataset.employees.map((e) => [e.id, e.name]));

  const defaultHeaders = [
    'Task ID',
    'Title',
    'Department',
    'Sub-Department',
    'Category',
    'Priority',
    'Status',
    'Verified Approved',
    'Timeliness',
    'Assignee',
    'Reviewer',
    'Start Date',
    'Due Date',
    'Due Time',
    'Progress %',
    'Closed By',
    'Closed Date',
    'Closed Time',
    'Closure Status',
    'Closure Reason',
  ];

  const rows: (string | number)[][] = tasks.map((t) => {
    const closure = resolveClosureDisplay(t);
    let timeliness = '';
    if (isClosedIncompleteTask(t)) {
      timeliness = 'Closed But Incomplete';
    } else if (t.status === 'Completed' && t.completedAt && isValidIsoDate(t.completedAt) && isValidIsoDate(t.dueDate)) {
      if (t.completedAt < t.dueDate) timeliness = 'Early';
      else if (t.completedAt === t.dueDate) timeliness = 'On Time';
      else timeliness = 'Late';
    }
    return [
      t.id,
      t.title,
      deptMap.get(t.departmentId) ?? t.departmentId,
      t.subDepartment ?? '',
      t.category,
      t.priority,
      t.status,
      t.status === 'Completed' ? (t.verifiedApproved ? 'Yes' : 'Not Checked') : 'No',
      timeliness,
      empMap.get(t.assigneeId) ?? t.assigneeId,
      empMap.get(t.reviewerId) ?? t.reviewerId,
      t.startDate,
      t.dueDate,
      t.dueTime,
      t.progressPercent,
      closure?.closedByName ?? '',
      closure?.closedDate ?? '',
      closure?.closedTime ?? '',
      closure?.status ?? '',
      closure?.closureReason ?? '',
    ];
  });

  return { headers: customHeaders ?? defaultHeaders, rows };
}

export function buildTasksCsv(
  dataset: DemoDataset,
  tasks: TaskRecord[],
  customHeaders?: string[]
): string {
  const { headers, rows } = buildTasksTableMatrix(dataset, tasks, customHeaders);
  return buildPerformanceCsv(headers, rows);
}

export function buildTasksCsvFilename(
  viewTitle: string,
  todayIso: string,
  isFiltered = false
): string {
  const slug = viewTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeBase = slug || 'tasks';
  const safeDate = isValidIsoDate(todayIso) ? todayIso : 'export';
  const filterSuffix = isFiltered ? '-filtered' : '';
  return `dusad-${safeBase}${filterSuffix}-${safeDate}.csv`;
}

export function buildTasksXlsxFilename(
  viewTitle: string,
  todayIso: string,
  isFiltered = false
): string {
  return buildTasksCsvFilename(viewTitle, todayIso, isFiltered).replace(/\.csv$/i, '.xlsx');
}

export function buildOverdueMatrix(
  rows: OverdueReportRow[],
  customHeaders?: string[]
): { headers: string[]; rows: (string | number)[][] } {
  const headers = customHeaders ?? [
    'Task ID',
    'Title',
    'Department',
    'Priority',
    'Status',
    'Assignee',
    'Reviewer',
    'Due Date',
    'Days Overdue',
    'Progress %',
  ];
  return {
    headers,
    rows: rows.map((r) => [
      r.task.id,
      r.task.title,
      r.departmentName,
      r.task.priority,
      r.task.status,
      r.assigneeName,
      r.reviewerName,
      r.task.dueDate,
      r.daysOverdue,
      r.task.progressPercent,
    ]),
  };
}

export function buildOverdueCsv(rows: OverdueReportRow[], customHeaders?: string[]): string {
  const matrix = buildOverdueMatrix(rows, customHeaders);
  return buildPerformanceCsv(matrix.headers, matrix.rows);
}

export function buildApprovalQueueMatrix(
  rows: ApprovalQueueReportRow[],
  customHeaders?: string[]
): { headers: string[]; rows: (string | number)[][] } {
  const headers = customHeaders ?? [
    'Task ID',
    'Title',
    'Department',
    'Queue State',
    'Status',
    'Priority',
    'Assignee',
    'Reviewer',
    'Due Date',
    'Submitted At',
    'Completed At',
    'Closed By',
    'Closed Date',
    'Closed Time',
    'Closure Status',
    'Return / Closure Reason',
  ];

  return {
    headers,
    rows: rows.map((r) => {
      const closure = resolveClosureDisplay(r.task);
      return [
        r.task.id,
        r.task.title,
        r.departmentName,
        r.queueState,
        r.task.status,
        r.task.priority,
        r.assigneeName,
        r.reviewerName,
        r.task.dueDate,
        r.task.submittedAt ?? '',
        r.task.completedAt ?? '',
        closure?.closedByName ?? '',
        closure?.closedDate ?? '',
        closure?.closedTime ?? '',
        closure?.status ?? '',
        closure?.closureReason || r.task.rejectedReason || r.task.returnReason || '',
      ];
    }),
  };
}

export function buildApprovalQueueCsv(
  rows: ApprovalQueueReportRow[],
  customHeaders?: string[]
): string {
  const matrix = buildApprovalQueueMatrix(rows, customHeaders);
  return buildPerformanceCsv(matrix.headers, matrix.rows);
}

export function buildApprovalHistoryMatrix(
  activities: ActivityLogRecord[],
  customHeaders?: string[]
): { headers: string[]; rows: (string | number)[][] } {
  const headers = customHeaders ?? ['Timestamp', 'Task ID', 'Action', 'Actor', 'Detail'];
  return {
    headers,
    rows: activities.map((a) => [a.timestamp, a.taskId ?? '', a.action, a.actorName, a.detail]),
  };
}

export function buildApprovalHistoryCsv(
  activities: ActivityLogRecord[],
  customHeaders?: string[]
): string {
  const matrix = buildApprovalHistoryMatrix(activities, customHeaders);
  return buildPerformanceCsv(matrix.headers, matrix.rows);
}

export function downloadUtf8Csv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface TaskDistributionDatum {
  key: string;
  label: string;
  count: number;
  percent: number;
  color: string;
}

export interface PriorityStatusStackDatum {
  status: TaskStatus;
  High: number;
  Medium: number;
  Low: number;
  total: number;
}

export const PRIORITY_CHART_COLORS: Record<TaskPriority, string> = {
  High: '#ED3237',
  Medium: '#F58634',
  Low: '#647A6D',
};

export const STATUS_CHART_COLORS: Record<TaskStatus, string> = {
  Completed: '#008A2E',
  'Under Review': '#F58634',
  'In Progress': '#006B23',
  'Changes Requested': '#DC6E1E',
  'Closed But Incomplete': '#ED3237',
  Assigned: '#7BC943',
  'Not Started': '#94AA9C',
  'On Hold': '#4C6456',
};

const REPORT_STATUS_ORDER: TaskStatus[] = [
  'Completed',
  'Under Review',
  'In Progress',
  'Assigned',
  'Not Started',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
];

export function buildPriorityDistributionData(tasks: TaskRecord[]): TaskDistributionDatum[] {
  const total = tasks.length;
  const counts: Record<TaskPriority, number> = { High: 0, Medium: 0, Low: 0 };

  for (const task of tasks) {
    counts[task.priority] = (counts[task.priority] ?? 0) + 1;
  }

  return (['High', 'Medium', 'Low'] as TaskPriority[]).map((priority) => {
    const count = counts[priority];
    return {
      key: priority,
      label: priority,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
      color: PRIORITY_CHART_COLORS[priority],
    };
  });
}

export function buildStatusDistributionData(tasks: TaskRecord[]): TaskDistributionDatum[] {
  const total = tasks.length;
  const counts = new Map<TaskStatus, number>();

  for (const task of tasks) {
    const effectiveStatus: TaskStatus = isClosedIncompleteTask(task)
      ? 'Closed But Incomplete'
      : task.status;
    counts.set(effectiveStatus, (counts.get(effectiveStatus) ?? 0) + 1);
  }

  return REPORT_STATUS_ORDER.filter((status) => (counts.get(status) ?? 0) > 0).map((status) => {
    const count = counts.get(status) ?? 0;
    return {
      key: status,
      label: status,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
      color: STATUS_CHART_COLORS[status],
    };
  });
}

export function buildPriorityStatusStackData(tasks: TaskRecord[]): PriorityStatusStackDatum[] {
  const buckets = new Map<TaskStatus, { High: number; Medium: number; Low: number }>();

  for (const task of tasks) {
    const effectiveStatus: TaskStatus = isClosedIncompleteTask(task)
      ? 'Closed But Incomplete'
      : task.status;
    const entry = buckets.get(effectiveStatus) ?? { High: 0, Medium: 0, Low: 0 };
    entry[task.priority] += 1;
    buckets.set(effectiveStatus, entry);
  }

  return REPORT_STATUS_ORDER.filter((status) => buckets.has(status)).map((status) => {
    const entry = buckets.get(status)!;
    return {
      status,
      High: entry.High,
      Medium: entry.Medium,
      Low: entry.Low,
      total: entry.High + entry.Medium + entry.Low,
    };
  });
}

