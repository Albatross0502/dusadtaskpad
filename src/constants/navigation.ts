import type { NavGroupConfig } from '../types/domain';

/**
 * Complete 13-group, 51-screen navigation structure matching Section 5 of the
 * DUSAD TASKPAD frontend specification. Visibility adapts per demonstration role.
 */
export const APP_NAVIGATION: NavGroupConfig[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    iconName: 'LayoutDashboard',
    items: [
      {
        id: 'dashboard-my',
        label: 'My Dashboard',
        phase: 'F3',
        description: 'Personal task totals, deadlines, returned items, and recent discussions.',
      },
      {
        id: 'dashboard-department',
        label: 'Department Dashboard',
        phase: 'F3',
        description: 'Department workload, due-today queue, employee status, and pending reviews.',
        allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader', 'reviewer'],
      },
      {
        id: 'dashboard-company',
        label: 'Company Dashboard',
        phase: 'F3',
        description: 'Executive overview across all departments, priorities, and approvals.',
        allowedRoles: ['director', 'super_admin'],
      },
    ],
  },
  {
    id: 'tasks',
    label: 'Tasks',
    iconName: 'CheckSquare',
    items: [
      {
        id: 'tasks-my',
        label: 'My Tasks',
        phase: 'F4',
        description: 'Tasks assigned directly to your active demonstration user.',
      },
      {
        id: 'tasks-all',
        label: 'All Authorised Tasks',
        phase: 'F4',
        description: 'All tasks visible within your simulated department or company scope.',
        allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader', 'reviewer'],
      },
      {
        id: 'tasks-create',
        label: 'Create Task',
        phase: 'F4',
        description: 'Validated 18-field task creation form with explicit assignment models.',
      },
      {
        id: 'tasks-details',
        label: 'Task Details',
        phase: 'F5',
        description: 'Full task workspace with status actions, comments, attachments, and history.',
      },
      {
        id: 'tasks-assigned-by-me',
        label: 'Assigned by Me',
        phase: 'F4',
        description: 'Track tasks delegated by your active demonstration user.',
      },
      {
        id: 'tasks-submitted',
        label: 'Submitted Tasks',
        phase: 'F4',
        description: 'Tasks submitted for review or awaiting next-stage verification.',
      },
      {
        id: 'tasks-returned',
        label: 'Returned Tasks',
        phase: 'F4',
        description: 'Tasks returned for correction with mandatory reviewer remarks.',
      },
      {
        id: 'tasks-completed',
        label: 'Completed Tasks',
        phase: 'F4',
        description: 'Completed tasks distinguishing submitted vs. approved/verified items.',
      },
      {
        id: 'tasks-overdue',
        label: 'Overdue Tasks',
        phase: 'F4',
        description: 'Tasks past their exact deadline date and time.',
      },
    ],
  },
  {
    id: 'task-management',
    label: 'Task Management',
    iconName: 'ListFilter',
    items: [
      {
        id: 'cat-daily',
        label: 'Daily',
        phase: 'F4',
        description: 'Tasks categorised as Daily (kept distinct from recurrence frequency).',
      },
      {
        id: 'cat-weekly',
        label: 'Weekly',
        phase: 'F4',
        description: 'Tasks categorised as Weekly.',
      },
      {
        id: 'cat-monthly',
        label: 'Monthly',
        phase: 'F4',
        description: 'Tasks categorised as Monthly.',
      },
      {
        id: 'cat-other',
        label: 'Other',
        phase: 'F4',
        description: 'Tasks categorised as Other (does not imply yearly recurrence).',
      },
    ],
  },
  {
    id: 'work-planning',
    label: 'Work Planning',
    iconName: 'CalendarRange',
    items: [
      {
        id: 'planning-recurring',
        label: 'Recurring Tasks',
        phase: 'F8',
        description: 'Daily, Weekly, Monthly, and Yearly templates with duplicate-safe generation.',
      },
      {
        id: 'planning-calendar',
        label: 'Calendar',
        phase: 'F10',
        description: 'Monthly, weekly, and daily schedule showing deadlines and recurring items.',
      },
      {
        id: 'planning-google-calendar',
        label: 'My Calendar',
        phase: 'P38',
        description: 'Central company Google Calendar (Asia/Kolkata) with task deadline overlays.',
      },
      {
        id: 'planning-board',
        label: 'Status Board',
        phase: 'F10',
        description: '7-column workflow board enforcing valid status transitions.',
      },
    ],
  },
  {
    id: 'approvals',
    label: 'Approvals',
    iconName: 'ClipboardCheck',
    items: [
      {
        id: 'approvals-my-reviews',
        label: 'My Reviews',
        phase: 'F9',
        description: 'Tasks awaiting your first-level review action.',
      },
      {
        id: 'approvals-pending',
        label: 'Pending Approvals',
        phase: 'F9',
        description: 'Multi-level approval queue awaiting authorisation.',
        allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader', 'reviewer'],
      },
      {
        id: 'approvals-returned',
        label: 'Returned Tasks',
        phase: 'F9',
        description: 'Items returned for correction with recorded reasons.',
      },
      {
        id: 'approvals-approved',
        label: 'Approved Tasks',
        phase: 'F9',
        description: 'Tasks verified and approved through their configured chain.',
      },
      {
        id: 'approvals-rejected',
        label: 'Closed But Incomplete Tasks',
        phase: 'F9',
        description: 'Tasks closed as Closed But Incomplete by an authorised reviewer.',
      },
      {
        id: 'approvals-history',
        label: 'Approval History',
        phase: 'F9',
        description: 'Chronological local demonstration record of all approval actions.',
      },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    iconName: 'BarChart3',
    items: [
      {
        id: 'perf-my',
        label: 'My Performance',
        phase: 'F11',
        description: 'Personal completion, timeliness, overdue, and returned task counts.',
      },
      {
        id: 'perf-employee',
        label: 'Employee Performance',
        phase: 'F11',
        description: 'Individual provisional performance metrics calculated from demo records.',
        allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader'],
      },
      {
        id: 'perf-department',
        label: 'Department Performance',
        phase: 'F11',
        description: 'Department completion rates, overdue load, and approval delays.',
        allowedRoles: ['director', 'super_admin', 'department_manager'],
      },
      {
        id: 'perf-company',
        label: 'Company Performance',
        phase: 'F11',
        description: 'Company-wide comparisons and trend charts from local sample data.',
        allowedRoles: ['director', 'super_admin'],
      },
    ],
  },
  {
    id: 'organisation',
    label: 'Organisation',
    iconName: 'Building2',
    allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader', 'reviewer'],
    items: [
      {
        id: 'org-employees',
        label: 'Employees',
        phase: 'F6',
        description: 'Sample employee directory, profiles, department assignments, and statuses.',
      },
      {
        id: 'org-departments',
        label: 'Departments',
        phase: 'F6',
        description: '7 core departments including the 6 Accounts sub-departments.',
      },
      {
        id: 'org-hierarchy',
        label: 'Reporting Hierarchy',
        phase: 'F7',
        description: 'Visual organisation tree with editable reporting relationships.',
      },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    iconName: 'MessageSquare',
    items: [
      {
        id: 'comm-discussion',
        label: 'Task Discussion',
        phase: 'F12',
        description: 'Threaded Hindi/English task comments with optional browser voice typing.',
      },
      {
        id: 'comm-notifications',
        label: 'Notifications',
        phase: 'F13',
        description: 'In-session notification centre across 11 task and approval event types.',
      },
      {
        id: 'comm-emails',
        label: 'My Emails',
        phase: 'P37',
        description: 'Authorized shared company Gmail workflows inside TASKPAD.',
      },
    ],
  },
  {
    id: 'documents',
    label: 'Documents',
    iconName: 'Paperclip',
    items: [
      {
        id: 'docs-attachments',
        label: 'Task Attachments',
        phase: 'F12',
        description: 'Browser-side file selection, previews, downloads, and IndexedDB storage.',
      },
      {
        id: 'docs-linked',
        label: 'Linked Documents',
        phase: 'F12',
        description: 'Reference links associated with tasks inside the local demo store.',
      },
      {
        id: 'docs-files',
        label: 'My Files',
        phase: 'P39',
        description: 'Central company Google Drive repository with role/department folder restrictions.',
      },
      {
        id: 'docs-spreadsheets',
        label: 'My Spreadsheets',
        phase: 'P40',
        description: 'Authorized Google Sheets viewing, filtering, safe range editing, and Excel/PDF export.',
      },
      {
        id: 'docs-google-docs',
        label: 'My Documents',
        phase: 'P40',
        description: 'Authorized Google Docs preview, creation, editing with conflict checks, and PDF export.',
      },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    iconName: 'FileSpreadsheet',
    allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader', 'reviewer'],
    items: [
      {
        id: 'reports-tasks',
        label: 'Task Reports',
        phase: 'F14',
        description: 'All, Daily, Weekly, Monthly, Priority, and Completed task reports with CSV export.',
      },
      {
        id: 'reports-employees',
        label: 'Employee Reports',
        phase: 'F14',
        description: 'Employee-wise task and provisional performance exports.',
      },
      {
        id: 'reports-departments',
        label: 'Department Reports',
        phase: 'F14',
        description: 'Department-wise summary reports filtered by date and status.',
      },
      {
        id: 'reports-overdue',
        label: 'Overdue Reports',
        phase: 'F14',
        description: 'Filterable report of overdue items for follow-up and printing.',
      },
      {
        id: 'reports-approvals',
        label: 'Approval Reports',
        phase: 'F14',
        description: 'Pending approval queues, turnaround, and approval history exports.',
      },
    ],
  },
  {
    id: 'activity',
    label: 'Activity',
    iconName: 'History',
    items: [
      {
        id: 'activity-task',
        label: 'Task History',
        phase: 'F5',
        description: 'Browser-side log of creation, assignment, progress, and review events.',
      },
      {
        id: 'activity-user',
        label: 'User Activity',
        phase: 'F15',
        description: 'Recent demonstration actions grouped by user.',
        allowedRoles: ['director', 'super_admin', 'department_manager'],
      },
      {
        id: 'activity-audit',
        label: 'Audit History',
        phase: 'F15',
        description: 'Local configuration and workflow audit log (not a server-side audit record).',
        allowedRoles: ['director', 'super_admin'],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    iconName: 'ShieldCheck',
    allowedRoles: ['director', 'super_admin'],
    items: [
      {
        id: 'admin-users',
        label: 'Users',
        phase: 'F15',
        description: 'Manage fictional demonstration user accounts.',
      },
      {
        id: 'admin-roles',
        label: 'Roles',
        phase: 'F15',
        description: 'Review and configure the 6 frontend demonstration roles.',
      },
      {
        id: 'admin-permissions',
        label: 'Permissions',
        phase: 'F15',
        description: 'Simulated UI permission matrix (no real security enforcement).',
      },
      {
        id: 'admin-settings',
        label: 'System Settings',
        phase: 'F15',
        description: 'Company profile, categories, priorities, reminders, and workflow rules.',
      },
      {
        id: 'admin-google-hub',
        label: 'Google Integration Center',
        phase: 'P36',
        description: 'Manage the central company Google account and all 12 modular integrations.',
        allowedRoles: ['director', 'super_admin'],
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    iconName: 'HardDrive',
    items: [
      {
        id: 'system-data',
        label: 'Data Status',
        phase: 'F15',
        description: 'Inspect LocalStorage and IndexedDB demonstration record status.',
      },
      {
        id: 'system-backup',
        label: 'Backup Status',
        phase: 'F15',
        description: 'Honest frontend-only backup status (no automated server backups exist).',
      },
      {
        id: 'system-help',
        label: 'Help and Instructions',
        phase: 'F1 / F15',
        description: 'Usage guide, demonstration notices, and access to the Phase F1 Foundation.',
      },
    ],
  },
];
