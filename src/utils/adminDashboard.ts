import type {
  ActivityLogRecord,
  DemoDataset,
  DepartmentRecord,
} from '../types/domain';
import { computeDepartmentSummaries, computeTaskSummary } from './dashboard';

export type AdminAlertSeverity = 'danger' | 'warning' | 'info';

export type AdminAlertCode =
  | 'overdue_tasks'
  | 'locked_accounts'
  | 'inactive_employees'
  | 'restricted_departments'
  | 'storage_unavailable'
  | 'supabase_not_configured'
  | 'drive_not_connected';

export interface AdminSystemAlert {
  id: string;
  code: AdminAlertCode;
  severity: AdminAlertSeverity;
  count?: number;
  routeId?: string;
}

export interface AdminControlMetrics {
  totalEmployees: number;
  activeEmployees: number;
  inactiveEmployees: number;
  lockedEmployees: number;
  totalDepartments: number;
  activeDepartments: number;
  restrictedDepartments: number;
  totalTasks: number;
  pendingTasks: number;
  completedTasks: number;
  overdueTasks: number;
  awaitingApprovalTasks: number;
  closedIncompleteTasks: number;
  unreadNotifications: number;
}

export interface AdminDepartmentLauncherRow {
  departmentId: string;
  departmentName: string;
  active: boolean;
  isLegacyDemo: boolean;
  staffCount: number;
  subDepartmentCount: number;
  openTasks: number;
  overdueTasks: number;
  completedTasks: number;
}

export interface AdminAlertEnvironment {
  supabaseConfigured: boolean;
  localStorageAvailable: boolean;
  driveConnected?: boolean;
}

export function computeAdminControlMetrics(
  dataset: DemoDataset,
  todayIso: string
): AdminControlMetrics {
  const summary = computeTaskSummary(dataset.tasks, todayIso);
  const totalEmployees = dataset.employees.length;
  const activeEmployees = dataset.employees.filter((e) => e.active && !e.archived).length;
  const inactiveEmployees = totalEmployees - activeEmployees;
  const lockedEmployees = dataset.employees.filter((e) => Boolean(e.isLocked)).length;
  const totalDepartments = dataset.departments.length;
  const activeDepartments = dataset.departments.filter((d) => d.active).length;
  const restrictedDepartments = totalDepartments - activeDepartments;
  const unreadNotifications = dataset.notifications.filter((n) => !n.read).length;

  return {
    totalEmployees,
    activeEmployees,
    inactiveEmployees,
    lockedEmployees,
    totalDepartments,
    activeDepartments,
    restrictedDepartments,
    totalTasks: summary.total,
    pendingTasks: summary.open,
    completedTasks: summary.completed,
    overdueTasks: summary.overdue,
    awaitingApprovalTasks: summary.awaitingApproval,
    closedIncompleteTasks: summary.closedIncomplete,
    unreadNotifications,
  };
}

export function buildAdminDepartmentLauncherRows(
  dataset: DemoDataset,
  todayIso: string
): AdminDepartmentLauncherRow[] {
  const summaries = computeDepartmentSummaries(dataset.departments, dataset.tasks, todayIso);
  const summaryById = new Map(summaries.map((s) => [s.departmentId, s]));
  const staffCounts = new Map<string, number>();

  for (const emp of dataset.employees) {
    if (!emp.active || emp.archived) {
      continue;
    }
    staffCounts.set(emp.departmentId, (staffCounts.get(emp.departmentId) ?? 0) + 1);
  }

  return dataset.departments.map((dept) => {
    const row = summaryById.get(dept.id);
    return {
      departmentId: dept.id,
      departmentName: dept.name,
      active: dept.active,
      isLegacyDemo: Boolean(dept.isLegacyDemo),
      staffCount: staffCounts.get(dept.id) ?? 0,
      subDepartmentCount: dept.subDepartments.length,
      openTasks: row?.open ?? 0,
      overdueTasks: row?.overdue ?? 0,
      completedTasks: row?.completed ?? 0,
    };
  });
}

export function buildAdminSystemAlerts(
  metrics: AdminControlMetrics,
  env: AdminAlertEnvironment
): AdminSystemAlert[] {
  const alerts: AdminSystemAlert[] = [];

  if (!env.localStorageAvailable) {
    alerts.push({
      id: 'alert-storage-unavailable',
      code: 'storage_unavailable',
      severity: 'danger',
      routeId: 'system-data',
    });
  }

  if (metrics.overdueTasks > 0) {
    alerts.push({
      id: 'alert-overdue-tasks',
      code: 'overdue_tasks',
      severity: 'danger',
      count: metrics.overdueTasks,
      routeId: 'tasks-overdue',
    });
  }

  if (metrics.lockedEmployees > 0) {
    alerts.push({
      id: 'alert-locked-accounts',
      code: 'locked_accounts',
      severity: 'warning',
      count: metrics.lockedEmployees,
      routeId: 'admin-users',
    });
  }

  if (!env.supabaseConfigured) {
    alerts.push({
      id: 'alert-supabase-not-configured',
      code: 'supabase_not_configured',
      severity: 'warning',
      routeId: 'system-data',
    });
  }

  if (!env.driveConnected) {
    alerts.push({
      id: 'alert-drive-not-connected',
      code: 'drive_not_connected',
      severity: 'info',
      routeId: 'docs-attachments',
    });
  }

  if (metrics.inactiveEmployees > 0) {
    alerts.push({
      id: 'alert-inactive-employees',
      code: 'inactive_employees',
      severity: 'info',
      count: metrics.inactiveEmployees,
      routeId: 'org-employees',
    });
  }

  if (metrics.restrictedDepartments > 0) {
    alerts.push({
      id: 'alert-restricted-departments',
      code: 'restricted_departments',
      severity: 'info',
      count: metrics.restrictedDepartments,
      routeId: 'org-departments',
    });
  }

  return alerts;
}

export interface BuildDepartmentAccessAuditLogInput {
  id?: string;
  actorId: string;
  actorName: string;
  department: Pick<DepartmentRecord, 'id' | 'name'>;
  timestamp: string;
  source: string;
}

export function buildDepartmentAccessAuditLog(
  input: BuildDepartmentAccessAuditLogInput
): ActivityLogRecord {
  const uniqueSuffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return {
    id: input.id ?? `ACT-DEPT-${Date.now()}-${uniqueSuffix}`,
    actorId: input.actorId,
    actorName: input.actorName,
    departmentId: input.department.id,
    action: 'Admin opened department panel',
    detail: `Authorized management view opened for ${input.department.name} (${input.department.id}) via ${input.source}. Admin identity unchanged. [Succeeded]`,
    timestamp: input.timestamp,
  };
}
