/**
 * Phase 9 — Super Admin Control Hub definitions & pure helpers.
 * Plain business language covering all 20 required management areas.
 * No technical database, SQL, or cloud-console jargon.
 */

import type { DemoDataset } from '../types/domain';

export type SuperAdminGroup =
  | 'People & Access'
  | 'Work & Reporting'
  | 'Tracking & Safety'
  | 'Settings & Health';

export type SuperAdminTargetRouteId =
  | 'org-employees'
  | 'org-departments'
  | 'admin-users'
  | 'admin-roles'
  | 'admin-permissions'
  | 'admin-settings'
  | 'tasks-all'
  | 'planning-recurring'
  | 'reports-tasks'
  | 'docs-attachments'
  | 'comm-notifications'
  | 'activity-task'
  | 'activity-audit'
  | 'system-backup'
  | 'system-data';

export interface SuperAdminModuleCard {
  id: string;
  number: number;
  title: string;
  group: SuperAdminGroup;
  description: string;
  keywords: string[];
  routeId: SuperAdminTargetRouteId;
  metricLabel?: string;
  metricValue?: string;
  attention?: boolean;
  /** Scroll to an in-page section ID on Admin -> Users when applicable. */
  inPageAnchor?: 'sync-panel' | 'sheets-panel' | 'accounts-table';
}

export interface SuperAdminHubMetrics {
  totalEmployees: number;
  activeEmployees: number;
  departments: number;
  subDepartments: number;
  totalTasks: number;
  openTasks: number;
  recurringTemplates: number;
  taskTemplates: number;
  attachments: number;
  notifications: number;
  activities: number;
  pendingSync: number;
  failedSync: number;
}

export function computeSuperAdminMetrics(
  dataset: DemoDataset,
  syncCounts: { pending: number; failed: number }
): SuperAdminHubMetrics {
  const activeEmployees = dataset.employees.filter((e) => e.active && !e.archived).length;
  const subDepartments = dataset.departments.reduce(
    (sum, dept) => sum + (dept.subDepartments?.length ?? 0),
    0
  );
  const openTasks = dataset.tasks.filter(
    (t) => t.status !== 'Completed' && t.status !== 'Closed But Incomplete'
  ).length;
  const attachments = dataset.tasks.reduce(
    (sum, t) => sum + (t.attachments?.length ?? 0),
    0
  );

  return {
    totalEmployees: dataset.employees.length,
    activeEmployees,
    departments: dataset.departments.length,
    subDepartments,
    totalTasks: dataset.tasks.length,
    openTasks,
    recurringTemplates: dataset.recurringTemplates?.length ?? 0,
    taskTemplates: dataset.taskTemplates?.length ?? 0,
    attachments,
    notifications: dataset.notifications?.length ?? 0,
    activities: dataset.activities?.length ?? 0,
    pendingSync: syncCounts.pending,
    failedSync: syncCounts.failed,
  };
}

/**
 * All 20 required Super Admin modules written in plain business language.
 */
export function buildSuperAdminModules(metrics: SuperAdminHubMetrics): SuperAdminModuleCard[] {
  return [
    {
      id: 'employees',
      number: 1,
      title: 'Employee Management',
      group: 'People & Access',
      description: 'Add, edit, transfer, or archive staff profiles.',
      keywords: ['staff', 'employee', 'directory', 'people', 'team'],
      routeId: 'org-employees',
      metricLabel: 'Active staff',
      metricValue: `${metrics.activeEmployees} / ${metrics.totalEmployees}`,
    },
    {
      id: 'accounts',
      number: 2,
      title: 'Account Management',
      group: 'People & Access',
      description: 'Create Login IDs, lock accounts, and reset passwords safely.',
      keywords: ['login', 'password', 'reset', 'lock', 'account', 'user'],
      routeId: 'admin-users',
      inPageAnchor: 'accounts-table',
      metricLabel: 'Accounts',
      metricValue: String(metrics.totalEmployees),
    },
    {
      id: 'departments',
      number: 3,
      title: 'Department Management',
      group: 'People & Access',
      description: 'Organise company departments and department heads.',
      keywords: ['department', 'division', 'head', 'manager'],
      routeId: 'org-departments',
      metricLabel: 'Departments',
      metricValue: String(metrics.departments),
    },
    {
      id: 'sub-departments',
      number: 4,
      title: 'Sub-Department Management',
      group: 'People & Access',
      description: 'Manage teams and sections inside each department.',
      keywords: ['sub-department', 'section', 'branch', 'team'],
      routeId: 'org-departments',
      metricLabel: 'Sub-departments',
      metricValue: String(metrics.subDepartments),
    },
    {
      id: 'roles',
      number: 5,
      title: 'Role Management',
      group: 'People & Access',
      description: 'Review the 6 company roles and who holds each role.',
      keywords: ['role', 'director', 'super admin', 'manager', 'leader', 'reviewer'],
      routeId: 'admin-roles',
      metricLabel: 'Roles',
      metricValue: '6 fixed roles',
    },
    {
      id: 'permissions',
      number: 6,
      title: 'Permission Management',
      group: 'People & Access',
      description: 'Control screen access and allowed actions per role.',
      keywords: ['permission', 'access', 'rights', 'matrix'],
      routeId: 'admin-permissions',
      metricLabel: 'Control',
      metricValue: 'Role rules',
    },
    {
      id: 'tasks',
      number: 7,
      title: 'Task Management',
      group: 'Work & Reporting',
      description: 'View, reassign, review, or close company tasks.',
      keywords: ['task', 'work', 'assign', 'overdue', 'pending'],
      routeId: 'tasks-all',
      metricLabel: 'Open tasks',
      metricValue: `${metrics.openTasks} / ${metrics.totalTasks}`,
    },
    {
      id: 'bulk-tasks',
      number: 8,
      title: 'Bulk Task Management',
      group: 'Work & Reporting',
      description: 'Select multiple tasks to update status or import in bulk.',
      keywords: ['bulk', 'import', 'excel', 'csv', 'batch', 'mass'],
      routeId: 'tasks-all',
      metricLabel: 'Tasks',
      metricValue: String(metrics.totalTasks),
    },
    {
      id: 'templates',
      number: 9,
      title: 'Task Templates',
      group: 'Work & Reporting',
      description: 'Create reusable task checklists for repeated work.',
      keywords: ['template', 'checklist', 'reusable', 'standard'],
      routeId: 'planning-recurring',
      metricLabel: 'Templates',
      metricValue: String(metrics.taskTemplates),
    },
    {
      id: 'recurring',
      number: 10,
      title: 'Recurring Tasks',
      group: 'Work & Reporting',
      description: 'Manage daily, weekly, monthly, and yearly schedules.',
      keywords: ['recurring', 'schedule', 'daily', 'weekly', 'monthly'],
      routeId: 'planning-recurring',
      metricLabel: 'Schedules',
      metricValue: String(metrics.recurringTemplates),
    },
    {
      id: 'reports',
      number: 11,
      title: 'Reports & Exports',
      group: 'Work & Reporting',
      description: 'View performance summaries and download Excel/PDF reports.',
      keywords: ['report', 'export', 'excel', 'pdf', 'summary', 'analytics'],
      routeId: 'reports-tasks',
      metricLabel: 'Export',
      metricValue: 'Excel / PDF',
    },
    {
      id: 'documents',
      number: 12,
      title: 'Document Management',
      group: 'Work & Reporting',
      description: 'Review uploaded task files and Google Drive folders.',
      keywords: ['document', 'file', 'attachment', 'drive', 'upload'],
      routeId: 'docs-attachments',
      metricLabel: 'Files',
      metricValue: String(metrics.attachments),
    },
    {
      id: 'notifications',
      number: 13,
      title: 'Notifications',
      group: 'Tracking & Safety',
      description: 'Manage reminders, alerts, and delivery status.',
      keywords: ['notification', 'alert', 'reminder', 'whatsapp', 'email'],
      routeId: 'comm-notifications',
      metricLabel: 'Alerts',
      metricValue: String(metrics.notifications),
    },
    {
      id: 'activity',
      number: 14,
      title: 'Activity History',
      group: 'Tracking & Safety',
      description: 'Track task progress changes and staff updates.',
      keywords: ['activity', 'history', 'timeline', 'updates'],
      routeId: 'activity-task',
      metricLabel: 'Events',
      metricValue: String(metrics.activities),
    },
    {
      id: 'audit',
      number: 15,
      title: 'Audit Logs',
      group: 'Tracking & Safety',
      description: 'Inspect permanent security, login, and admin change records.',
      keywords: ['audit', 'log', 'security', 'login history', 'record'],
      routeId: 'activity-audit',
      metricLabel: 'Protected',
      metricValue: 'Read-only log',
    },
    {
      id: 'backup',
      number: 16,
      title: 'Backup Management',
      group: 'Tracking & Safety',
      description: 'Download full backup files and verify recovery readiness.',
      keywords: ['backup', 'restore', 'download', 'recovery', 'export'],
      routeId: 'system-backup',
      metricLabel: 'Safety',
      metricValue: 'Manual export',
    },
    {
      id: 'sync',
      number: 17,
      title: 'Synchronisation Monitoring',
      group: 'Settings & Health',
      description: 'Monitor Sheet register updates, retries, and deletion rules.',
      keywords: ['sync', 'sheet', 'register', 'retry', 'failed', 'queue'],
      routeId: 'admin-users',
      inPageAnchor: 'sync-panel',
      metricLabel: metrics.failedSync > 0 ? 'Failed updates' : 'Pending',
      metricValue: String(metrics.failedSync > 0 ? metrics.failedSync : metrics.pendingSync),
      attention: metrics.failedSync > 0,
    },
    {
      id: 'settings',
      number: 18,
      title: 'Application Settings',
      group: 'Settings & Health',
      description: 'Configure company name, default due times, and scoring.',
      keywords: ['settings', 'company', 'defaults', 'language', 'scoring'],
      routeId: 'admin-settings',
      metricLabel: 'Config',
      metricValue: 'General',
    },
    {
      id: 'security',
      number: 19,
      title: 'Security Settings',
      group: 'Settings & Health',
      description: 'Control lockout limits, password rules, and login policies.',
      keywords: ['security', 'lockout', 'password', 'policy', 'login'],
      routeId: 'admin-settings',
      metricLabel: 'Policy',
      metricValue: 'No plaintext',
    },
    {
      id: 'errors',
      number: 20,
      title: 'Error Reporting & Health',
      group: 'Settings & Health',
      description: 'Check system readiness, storage usage, and any failed alerts.',
      keywords: ['error', 'health', 'status', 'storage', 'check', 'issue'],
      routeId: 'system-data',
      metricLabel: metrics.failedSync > 0 ? 'Action needed' : 'Status',
      metricValue: metrics.failedSync > 0 ? `${metrics.failedSync} failed` : 'Healthy',
      attention: metrics.failedSync > 0,
    },
  ];
}

export function filterSuperAdminModules(
  modules: SuperAdminModuleCard[],
  query: string,
  group: 'All' | SuperAdminGroup
): SuperAdminModuleCard[] {
  const q = query.trim().toLowerCase();
  return modules.filter((mod) => {
    if (group !== 'All' && mod.group !== group) return false;
    if (!q) return true;
    return (
      mod.title.toLowerCase().includes(q) ||
      mod.description.toLowerCase().includes(q) ||
      mod.group.toLowerCase().includes(q) ||
      mod.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  });
}
