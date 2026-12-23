import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { APP_NAVIGATION } from './constants/navigation';
import { DEMO_USERS } from './constants/demoUsers';
import { createDemoDataset } from './data/demoDataset';
import type {
  DemoDataset,
  DemoUser,
  NotificationRecord,
  PermissionPolicyConfig,
  RecurringTemplateRecord,
  TaskAttachmentRecord,
  TaskRecord,
} from './types/domain';
import { clearSession, loadSavedSession, saveSession } from './utils/auth';
import { findEmployeeByDemoUserId, toIsoDate } from './utils/dashboard';
import {
  findNavItemById,
  getDefaultRouteForRole,
  getVisibleNavGroups,
} from './utils/navigation';
import {
  applyAuditedTaskUpdate,
  canEditTask,
  createTasksFromForm,
  duplicateTaskRecord,
  getAuthorisedTasksForRole,
  getTasksForRoute,
  loadDatasetFromStorage,
  saveDatasetToStorage,
  type TaskFormInput,
} from './utils/tasks';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import {
  addTaskAttachment,
  addTaskComment,
  applyTaskProgressUpdate,
  applyTaskWorkflowTransition,
  removeTaskAttachment,
  type TaskWorkflowAction,
} from './utils/taskWorkspace';
import {
  generateNextTemplateId,
  generateTaskFromTemplate,
  type RecurringTemplateInput,
} from './utils/planning';
import {
  applyDepartmentSave,
  applyDepartmentToggleActive,
  applyEmployeeSave,
  applyEmployeeToggleActive,
  applyReportingUpdate,
  applySubDepartmentAdd,
  applySubDepartmentToggleActive,
  canManageOrganisation,
  type DepartmentFormInput,
  type EmployeeFormInput,
} from './utils/organisation';
import {
  applyRejectIncompleteTransition,
  applyReopenRejectedTransition,
  type ApprovalRouteId,
} from './utils/approvals';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppShell } from './components/layout/AppShell';
import { ModulePlaceholder } from './components/pages/ModulePlaceholder';
import { DashboardRouter } from './components/dashboards/DashboardRouter';
import { TaskListView } from './components/tasks/TaskListView';
import { TaskForm } from './components/tasks/TaskForm';
import { TaskWorkspace } from './components/tasks/TaskWorkspace';
import { RecurringTasksView } from './components/planning/RecurringTasksView';
import { CalendarScheduleView } from './components/planning/CalendarScheduleView';
import { StatusBoardView } from './components/planning/StatusBoardView';
import { TaskHistoryView } from './components/planning/TaskHistoryView';
import { EmployeesDirectoryView } from './components/organisation/EmployeesDirectoryView';
import { DepartmentsView } from './components/organisation/DepartmentsView';
import { ReportingHierarchyView } from './components/organisation/ReportingHierarchyView';
import { ApprovalsQueueView } from './components/approvals/ApprovalsQueueView';
import { ApprovalHistoryView } from './components/approvals/ApprovalHistoryView';
import { PerformanceView } from './components/performance/PerformanceView';
import type { PerformanceRouteId } from './utils/performance';
import {
  applyDismissNotification,
  applyMarkAllNotificationsRead,
  applyMarkNotificationRead,
  getDefaultNotificationPrefs,
  getUnreadNotificationCount,
  loadNotificationPrefs,
  saveNotificationPrefs,
  scanAndGenerateDueAlerts,
  type NotificationEventType,
  type NotificationPrefs,
  type NotificationScope,
} from './utils/communication';
import { TaskDiscussionView } from './components/communication/TaskDiscussionView';
import { NotificationsView } from './components/communication/NotificationsView';
import { clearAllFileBlobs, deleteFileBlob } from './utils/fileStore';
import {
  applyRemoveLinkedDocument,
  applySaveLinkedDocument,
  type LinkedDocumentFormInput,
} from './utils/documents';
import { TaskAttachmentsLibraryView } from './components/documents/TaskAttachmentsLibraryView';
import { LinkedDocumentsView } from './components/documents/LinkedDocumentsView';
import { ReportsView } from './components/reports/ReportsView';
import type { ReportsRouteId } from './utils/reports';
import { UserActivityView } from './components/activity/UserActivityView';
import { AuditHistoryView } from './components/activity/AuditHistoryView';
import {
  appendAdminAuditEvent,
  getDefaultPermissionMatrix,
  getDefaultSystemSettings,
  loadPermissionMatrix,
  loadPermissionPolicy,
  loadSystemSettings,
  PERMISSION_DEFINITIONS,
  savePermissionMatrix,
  savePermissionPolicy,
  saveSystemSettings,
  toggleMatrixPermission,
  type PermissionKey,
  type PermissionMatrix,
  type SystemSettings,
} from './utils/admin';
import { ROLE_DISPLAY_LABELS } from './utils/activity';
import { AdminUsersView } from './components/admin/AdminUsersView';
import { AdminRolesView } from './components/admin/AdminRolesView';
import { AdminPermissionsView } from './components/admin/AdminPermissionsView';
import { AdminSettingsView } from './components/admin/AdminSettingsView';
import {
  getDefaultLastBackupMeta,
  loadLastBackupMeta,
  saveLastBackupMeta,
  type LastBackupMeta,
  type SystemBackupPayload,
} from './utils/system';
import { SystemDataStatusView } from './components/system/SystemDataStatusView';
import { SystemBackupStatusView } from './components/system/SystemBackupStatusView';
import { SystemHelpView } from './components/system/SystemHelpView';
import { FoundationArchive } from './components/f1/FoundationArchive';

function resolveInitialUser(): DemoUser | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    return DEMO_USERS[0];
  }
  return loadSavedSession();
}

const DASHBOARD_ROUTE_IDS = new Set([
  'dashboard-my',
  'dashboard-department',
  'dashboard-company',
]);

const APPROVAL_QUEUE_ROUTE_IDS = new Set<Exclude<ApprovalRouteId, 'approvals-history'>>([
  'approvals-my-reviews',
  'approvals-pending',
  'approvals-returned',
  'approvals-approved',
  'approvals-rejected',
]);

const PERFORMANCE_ROUTE_IDS = new Set<PerformanceRouteId>([
  'perf-my',
  'perf-employee',
  'perf-department',
  'perf-company',
]);

const REPORTS_ROUTE_IDS = new Set<ReportsRouteId>([
  'reports-tasks',
  'reports-employees',
  'reports-departments',
  'reports-overdue',
  'reports-approvals',
]);

const TASK_LIST_ROUTE_IDS = new Set([
  'tasks-my',
  'tasks-all',
  'tasks-assigned-by-me',
  'tasks-submitted',
  'tasks-returned',
  'tasks-completed',
  'tasks-overdue',
  'cat-daily',
  'cat-weekly',
  'cat-monthly',
  'cat-other',
]);

const TASK_ROUTE_TITLES: Record<string, { title: string; subtitle: string; hideCategory?: boolean }> = {
  'tasks-my': {
    title: 'My Tasks',
    subtitle: 'Tasks assigned directly to your active demonstration user.',
  },
  'tasks-all': {
    title: 'All Authorised Tasks',
    subtitle: 'Tasks visible within your simulated role and department scope.',
  },
  'tasks-assigned-by-me': {
    title: 'Assigned by Me',
    subtitle: 'Tasks created and delegated by your active demonstration user.',
  },
  'tasks-submitted': {
    title: 'Submitted Tasks',
    subtitle: 'Tasks submitted for review or awaiting next-stage verification.',
  },
  'tasks-returned': {
    title: 'Returned Tasks',
    subtitle: 'Tasks returned for correction with reviewer feedback.',
  },
  'tasks-completed': {
    title: 'Completed Tasks',
    subtitle: 'Completed tasks (verified approvals remain tracked separately in dashboards).',
  },
  'tasks-overdue': {
    title: 'Overdue Tasks',
    subtitle: 'Open tasks past their deadline date.',
  },
  'cat-daily': {
    title: 'Daily Tasks',
    subtitle: 'Tasks categorised as Daily (kept separate from recurrence frequency).',
    hideCategory: true,
  },
  'cat-weekly': {
    title: 'Weekly Tasks',
    subtitle: 'Tasks categorised as Weekly.',
    hideCategory: true,
  },
  'cat-monthly': {
    title: 'Monthly Tasks',
    subtitle: 'Tasks categorised as Monthly.',
    hideCategory: true,
  },
  'cat-other': {
    title: 'Other Tasks',
    subtitle: 'Tasks categorised as Other (does not automatically imply yearly recurrence).',
    hideCategory: true,
  },
};

interface FeedbackBanner {
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  const [initialUser] = useState<DemoUser | null>(() => resolveInitialUser());
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(initialUser);
  const [activeRouteId, setActiveRouteId] = useState<string>(() =>
    initialUser ? getDefaultRouteForRole(initialUser.role) : 'dashboard-company'
  );
  const [lastTaskListRoute, setLastTaskListRoute] = useState<string>('tasks-all');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [viewingFoundation, setViewingFoundation] = useState(false);

  // Single browser-side demonstration dataset persisted to LocalStorage
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [dataset, setDataset] = useState<DemoDataset>(() => {
    const saved = loadDatasetFromStorage();
    return saved ?? createDemoDataset(new Date());
  });
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskFormDirty, setTaskFormDirty] = useState(false);
  const [pendingLeaveRoute, setPendingLeaveRoute] = useState<string | null>(null);
  const [orgDepartmentFilter, setOrgDepartmentFilter] = useState<string>('All');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs()
  );
  const [permissionMatrix, setPermissionMatrix] = useState<PermissionMatrix>(() =>
    loadPermissionMatrix()
  );
  const [permissionPolicy, setPermissionPolicy] = useState<PermissionPolicyConfig>(() =>
    loadPermissionPolicy()
  );
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() =>
    loadSystemSettings()
  );
  const [lastBackupMeta, setLastBackupMeta] = useState<LastBackupMeta>(() =>
    loadLastBackupMeta()
  );
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const visibleGroups = useMemo(
    () => (currentUser ? getVisibleNavGroups(APP_NAVIGATION, currentUser.role) : []),
    [currentUser]
  );

  const activeEmployee = useMemo(
    () => (currentUser ? findEmployeeByDemoUserId(dataset, currentUser.id) : undefined),
    [dataset, currentUser]
  );

  const activeMatch = useMemo(() => {
    if (!currentUser || visibleGroups.length === 0) {
      return null;
    }
    return (
      findNavItemById(visibleGroups, activeRouteId) ??
      findNavItemById(visibleGroups, getDefaultRouteForRole(currentUser.role)) ?? {
        group: visibleGroups[0],
        item: visibleGroups[0].items[0],
      }
    );
  }, [currentUser, visibleGroups, activeRouteId]);

  const selectedTask = useMemo(
    () => dataset.tasks.find((t) => t.id === selectedTaskId) ?? null,
    [dataset.tasks, selectedTaskId]
  );

  const editingTask = useMemo(
    () => dataset.tasks.find((t) => t.id === editingTaskId) ?? null,
    [dataset.tasks, editingTaskId]
  );

  function persistDataset(next: DemoDataset, successMessage: string) {
    setDataset(next);
    const saved = saveDatasetToStorage(next);
    if (!saved.ok) {
      setFeedback({
        type: 'error',
        message: saved.error ?? 'Failed to save changes in browser LocalStorage.',
      });
      return;
    }
    setFeedback({ type: 'success', message: successMessage });
  }

  function formatNowStamp(): string {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${todayIso} ${hh}:${mm}`;
  }

  function performNavigate(routeId: string) {
    if (TASK_LIST_ROUTE_IDS.has(routeId)) {
      setLastTaskListRoute(routeId);
    }
    if (routeId === 'tasks-create') {
      setEditingTaskId(null);
    }
    setTaskFormDirty(false);
    setFeedback(null);
    setActiveRouteId(routeId);
  }

  function handleNavigate(routeId: string) {
    if (
      activeRouteId === 'tasks-create' &&
      taskFormDirty &&
      routeId !== 'tasks-create'
    ) {
      setPendingLeaveRoute(routeId);
      return;
    }
    performNavigate(routeId);
  }

  function resetUserScopedState(nextRole?: DemoUser['role']) {
    setSelectedTaskId(null);
    setEditingTaskId(null);
    setTaskFormDirty(false);
    setPendingLeaveRoute(null);
    setOrgDepartmentFilter('All');
    setLastTaskListRoute(nextRole === 'employee' ? 'tasks-my' : 'tasks-all');
    setViewingFoundation(false);
    setFeedback(null);
  }

  function handleLoginSuccess(user: DemoUser, rememberMe: boolean) {
    saveSession(user, rememberMe);
    setSessionExpired(false);
    setCurrentUser(user);
    setActiveRouteId(getDefaultRouteForRole(user.role));
    resetUserScopedState(user.role);
  }

  function handleSwitchUser(user: DemoUser) {
    const remembered = loadSavedSession() !== null;
    saveSession(user, remembered);
    setCurrentUser(user);
    setActiveRouteId(getDefaultRouteForRole(user.role));
    resetUserScopedState(user.role);
  }

  function handleSignOut() {
    clearSession();
    setSessionExpired(false);
    setCurrentUser(null);
    resetUserScopedState();
  }

  function handleSimulateSessionExpiry() {
    clearSession();
    setSessionExpired(true);
    setCurrentUser(null);
    resetUserScopedState();
  }

  function handleOpenCreateTask() {
    setEditingTaskId(null);
    setActiveRouteId('tasks-create');
  }

  function handleViewTask(task: TaskRecord) {
    setSelectedTaskId(task.id);
    setActiveRouteId('tasks-details');
  }

  const canCreateTaskNow = Boolean(
    currentUser && permissionMatrix[currentUser.role]?.create_tasks
  );

  function checkCanEditTask(task: TaskRecord): boolean {
    if (!currentUser) {
      return false;
    }
    return canEditTask(task, currentUser.role, permissionMatrix, activeEmployee?.id);
  }

  function handleEditTask(task: TaskRecord) {
    if (!checkCanEditTask(task)) {
      setFeedback({
        type: 'error',
        message: 'Your current role does not have permission to edit this task.',
      });
      return;
    }
    setEditingTaskId(task.id);
    setTaskFormDirty(false);
    setActiveRouteId('tasks-create');
  }

  function handleDuplicateTask(task: TaskRecord) {
    if (!currentUser || !canCreateTaskNow) {
      setFeedback({
        type: 'error',
        message: 'Your current role does not have permission to create or duplicate tasks.',
      });
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const { dataset: next, duplicatedTask } = duplicateTaskRecord(dataset, {
      sourceTask: task,
      actorId,
      actorName,
      timestamp: formatNowStamp(),
    });
    persistDataset(
      next,
      `Duplicated ${task.id} as ${duplicatedTask.id} with clean history.`
    );
    setSelectedTaskId(duplicatedTask.id);
    setActiveRouteId('tasks-details');
  }

  function handleSaveTask(
    input: TaskFormInput,
    existing?: TaskRecord | null,
    editReason?: string
  ) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;

    if (existing) {
      if (!checkCanEditTask(existing)) {
        setFeedback({
          type: 'error',
          message: 'Your current role does not have permission to edit this task.',
        });
        return;
      }
      const audited = applyAuditedTaskUpdate(dataset, {
        existing,
        input,
        editorId: actorId,
        editorName: actorName,
        timestamp: formatNowStamp(),
        reason: editReason,
      });
      const summarySuffix =
        audited.changes.length === 0
          ? 'No changes detected.'
          : `${audited.changes.length} ${
              audited.changes.length === 1 ? 'field' : 'fields'
            } logged in Edit History${
              audited.notificationCount > 0
                ? ` · ${audited.notificationCount} notified`
                : ''
            }.`;
      persistDataset(
        audited.dataset,
        `Saved changes to ${existing.id}. ${summarySuffix}`
      );
      setTaskFormDirty(false);
      setSelectedTaskId(existing.id);
      setEditingTaskId(null);
      setActiveRouteId('tasks-details');
      return;
    }

    const created = createTasksFromForm(input, actorId, dataset.tasks);
    const createdIds = created.map((t) => t.id).join(', ');
    const next: DemoDataset = {
      ...dataset,
      tasks: [...created, ...dataset.tasks],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: created[0].id,
          actorId,
          actorName,
          departmentId: created[0].departmentId,
          action: 'Task Created',
          detail:
            created.length > 1
              ? `Created ${created.length} individual tasks (${createdIds}): ${created[0].title}.`
              : `Created ${created[0].id}: ${created[0].title}.`,
          timestamp: formatNowStamp(),
        },
        ...dataset.activities,
      ],
    };
    persistDataset(
      next,
      created.length > 1
        ? `Created ${created.length} individual tasks (${createdIds}).`
        : `Created task ${created[0].id}.`
    );
    setActiveRouteId(
      currentUser.role === 'employee' ? 'tasks-my' : 'tasks-all'
    );
  }

  function handleDeleteTask(task: TaskRecord) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.filter((t) => t.id !== task.id),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: task.id,
          actorId,
          actorName,
          departmentId: task.departmentId,
          action: 'Task Deleted',
          detail: `Deleted ${task.id}: ${task.title}.`,
          timestamp: formatNowStamp(),
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, `Deleted task ${task.id}.`);
    if (selectedTaskId === task.id) {
      setSelectedTaskId(null);
      setActiveRouteId(
        currentUser.role === 'employee' ? 'tasks-my' : lastTaskListRoute
      );
    }
  }

  function handleWorkflowAction(
    taskId: string,
    action: TaskWorkflowAction,
    note: string
  ) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const result = applyTaskWorkflowTransition(dataset, {
      taskId,
      action,
      actorId,
      actorName,
      actorRole: currentUser.role,
      note,
      todayIso,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not complete workflow action.',
      });
      return;
    }
    persistDataset(result.dataset, result.message ?? `Updated ${taskId}.`);
  }

  function handleUpdateProgress(taskId: string, progressPercent: number) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const next = applyTaskProgressUpdate(dataset, {
      taskId,
      progressPercent,
      actorId,
      actorName,
      timestamp: formatNowStamp(),
    });
    persistDataset(next, `Updated progress for ${taskId} to ${progressPercent}%.`);
  }

  function handleAddComment(taskId: string, body: string): { ok: boolean; error?: string } {
    if (!currentUser) {
      return { ok: false, error: 'Sign in required.' };
    }
    const actorId = activeEmployee?.id ?? '';
    const actorName = activeEmployee?.name ?? currentUser.name;
    const result = addTaskComment(dataset, {
      taskId,
      authorId: actorId,
      authorName: actorName,
      body,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    persistDataset(result.dataset, `Posted comment on ${taskId}.`);
    return { ok: true };
  }

  function handleAddAttachment(taskId: string, attachment: TaskAttachmentRecord) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? '';
    const actorName = activeEmployee?.name ?? currentUser.name;
    const next = addTaskAttachment(dataset, {
      taskId,
      attachment,
      actorId,
      actorName,
      timestamp: formatNowStamp(),
    });
    persistDataset(next, `Attached ${attachment.name} to ${taskId}.`);
  }

  function handleRemoveAttachment(taskId: string, attachmentId: string) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? '';
    const actorName = activeEmployee?.name ?? currentUser.name;
    const next = removeTaskAttachment(dataset, {
      taskId,
      attachmentId,
      actorId,
      actorName,
      timestamp: formatNowStamp(),
    });
    void deleteFileBlob(attachmentId);
    persistDataset(next, `Removed attachment from ${taskId}.`);
  }

  function handleSaveTemplate(
    input: RecurringTemplateInput,
    editingTemplate?: RecurringTemplateRecord | null
  ) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;

    if (editingTemplate) {
      const updatedTpl: RecurringTemplateRecord = {
        ...editingTemplate,
        title: input.title.trim(),
        departmentId: input.departmentId,
        subDepartment: input.subDepartment.trim() || undefined,
        assigneeId: input.assigneeId,
        category: input.category,
        frequency: input.frequency,
        nextOccurrence: input.nextOccurrence,
        dueTime: input.dueTime,
        active: input.active,
      };
      persistDataset(
        {
          ...dataset,
          recurringTemplates: dataset.recurringTemplates.map((r) =>
            r.id === editingTemplate.id ? updatedTpl : r
          ),
          activities: [
            {
              id: `ACT-${Date.now()}`,
              actorId,
              actorName,
              departmentId: updatedTpl.departmentId,
              action: 'Template Updated',
              detail: `Updated recurring template ${updatedTpl.id}: ${updatedTpl.title}.`,
              timestamp: formatNowStamp(),
            },
            ...dataset.activities,
          ],
        },
        `Saved changes to template ${editingTemplate.id}.`
      );
      return;
    }

    const newId = generateNextTemplateId(dataset.recurringTemplates);
    const createdTpl: RecurringTemplateRecord = {
      id: newId,
      title: input.title.trim(),
      departmentId: input.departmentId,
      subDepartment: input.subDepartment.trim() || undefined,
      assigneeId: input.assigneeId,
      category: input.category,
      frequency: input.frequency,
      nextOccurrence: input.nextOccurrence,
      dueTime: input.dueTime,
      active: true,
    };
    persistDataset(
      {
        ...dataset,
        recurringTemplates: [createdTpl, ...dataset.recurringTemplates],
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId,
            actorName,
            departmentId: createdTpl.departmentId,
            action: 'Template Created',
            detail: `Created recurring template ${newId}: ${createdTpl.title} (${createdTpl.frequency}).`,
            timestamp: formatNowStamp(),
          },
          ...dataset.activities,
        ],
      },
      `Created recurring template ${newId}.`
    );
  }

  function handleToggleTemplate(templateId: string) {
    const target = dataset.recurringTemplates.find((r) => r.id === templateId);
    if (!target || !currentUser) {
      return;
    }
    const nextActive = !target.active;
    persistDataset(
      {
        ...dataset,
        recurringTemplates: dataset.recurringTemplates.map((r) =>
          r.id === templateId ? { ...r, active: nextActive } : r
        ),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId: activeEmployee?.id ?? dataset.employees[0].id,
            actorName: activeEmployee?.name ?? currentUser.name,
            departmentId: target.departmentId,
            action: nextActive ? 'Template Resumed' : 'Template Paused',
            detail: `${target.id} (${target.title}) ${nextActive ? 'resumed' : 'paused'}.`,
            timestamp: formatNowStamp(),
          },
          ...dataset.activities,
        ],
      },
      `${target.id} is now ${nextActive ? 'active' : 'paused'}.`
    );
  }

  function handleDeleteTemplate(templateId: string) {
    const target = dataset.recurringTemplates.find((r) => r.id === templateId);
    if (!target || !currentUser) {
      return;
    }
    persistDataset(
      {
        ...dataset,
        recurringTemplates: dataset.recurringTemplates.filter((r) => r.id !== templateId),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId: activeEmployee?.id ?? dataset.employees[0].id,
            actorName: activeEmployee?.name ?? currentUser.name,
            departmentId: target.departmentId,
            action: 'Template Deleted',
            detail: `Deleted recurring template ${target.id}: ${target.title}.`,
            timestamp: formatNowStamp(),
          },
          ...dataset.activities,
        ],
      },
      `Deleted recurring template ${target.id}.`
    );
  }

  function handleGenerateFromTemplate(templateId: string) {
    if (!currentUser) {
      return;
    }
    const result = generateTaskFromTemplate(dataset, {
      templateId,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      todayIso,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not generate task from template.',
      });
      return;
    }
    persistDataset(
      result.dataset,
      `Generated task ${result.createdTaskId} from ${templateId} and advanced next occurrence.`
    );
  }

  function handleSaveEmployee(input: EmployeeFormInput, editingId?: string | null): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applyEmployeeSave(
      dataset,
      input,
      editingId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not save employee record.' });
      return false;
    }
    persistDataset(
      result.dataset,
      editingId ? `Updated employee ${input.employeeCode}.` : `Added employee ${input.name} (${input.employeeCode}).`
    );
    return true;
  }

  function handleToggleEmployeeActive(employeeId: string) {
    if (!currentUser) {
      return;
    }
    const result = applyEmployeeToggleActive(
      dataset,
      employeeId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not update employee status.' });
      return;
    }
    persistDataset(
      result.dataset,
      `Employee marked ${result.nextActive ? 'Active' : 'Inactive'}.`
    );
  }

  function handleSaveDepartment(input: DepartmentFormInput, editingId?: string | null): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applyDepartmentSave(
      dataset,
      input,
      editingId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not save department.' });
      return false;
    }
    persistDataset(
      result.dataset,
      editingId ? `Updated department ${input.name}.` : `Created department ${input.name}.`
    );
    return true;
  }

  function handleToggleDepartmentActive(departmentId: string) {
    if (!currentUser) {
      return;
    }
    const result = applyDepartmentToggleActive(
      dataset,
      departmentId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not update department status.' });
      return;
    }
    persistDataset(
      result.dataset,
      `Department marked ${result.nextActive ? 'Active' : 'Restricted'}.`
    );
  }

  function handleAddSubDepartment(departmentId: string, name: string): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applySubDepartmentAdd(
      dataset,
      departmentId,
      name,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not add sub-department.' });
      return false;
    }
    persistDataset(result.dataset, `Added sub-department "${name.trim()}".`);
    return true;
  }

  function handleToggleSubDepartmentActive(departmentId: string, subDepartmentId: string) {
    if (!currentUser) {
      return;
    }
    const result = applySubDepartmentToggleActive(
      dataset,
      departmentId,
      subDepartmentId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not update sub-department status.',
      });
      return;
    }
    persistDataset(
      result.dataset,
      `Sub-department marked ${result.nextActive ? 'Active' : 'Restricted'}.`
    );
  }

  function handleUpdateReporting(
    employeeId: string,
    managerId: string | null,
    teamLeaderId: string | null
  ): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applyReportingUpdate(
      dataset,
      employeeId,
      managerId,
      teamLeaderId,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error ?? 'Could not update reporting line.' });
      return false;
    }
    persistDataset(result.dataset, 'Reporting relationship updated.');
    return true;
  }

  function handleRejectTask(taskId: string, reason: string): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applyRejectIncompleteTransition(dataset, {
      taskId,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      actorRole: currentUser.role,
      reason,
      todayIso,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not mark task Closed But Incomplete.',
      });
      return false;
    }
    persistDataset(result.dataset, result.message ?? `${taskId} marked Closed But Incomplete.`);
    return true;
  }

  function handleReopenRejectedTask(taskId: string, note: string): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applyReopenRejectedTransition(dataset, {
      taskId,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      actorRole: currentUser.role,
      note,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not reopen task.',
      });
      return false;
    }
    persistDataset(result.dataset, result.message ?? `${taskId} reopened.`);
    return true;
  }

  function handleUpdateNotificationPref(type: NotificationEventType, enabled: boolean) {
    setNotificationPrefs((prev) => {
      const next = { ...prev, [type]: enabled };
      saveNotificationPrefs(next);
      return next;
    });
  }

  function handleToggleNotificationRead(notificationId: string, read: boolean) {
    const next = applyMarkNotificationRead(dataset, notificationId, read);
    persistDataset(next, read ? 'Notification marked as read.' : 'Notification marked as unread.');
  }

  function handleMarkAllNotificationsRead(scope: NotificationScope) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? '';
    const result = applyMarkAllNotificationsRead(dataset, scope, actorId);
    if (result.updatedCount === 0) {
      return;
    }
    persistDataset(
      result.dataset,
      `Marked ${result.updatedCount} notification${result.updatedCount === 1 ? '' : 's'} as read.`
    );
  }

  function handleDismissNotification(notificationId: string) {
    const next = applyDismissNotification(dataset, notificationId);
    persistDataset(next, 'Notification dismissed.');
  }

  function handleOpenNotificationTask(notification: NotificationRecord) {
    if (!notification.taskId || !currentUser) {
      return;
    }
    const authorised = getAuthorisedTasksForRole(
      dataset.tasks,
      currentUser.role,
      activeEmployee
    );
    const target = authorised.find((t) => t.id === notification.taskId);
    if (!target) {
      const exists = dataset.tasks.some((t) => t.id === notification.taskId);
      setFeedback({
        type: 'error',
        message: exists
          ? `Task ${notification.taskId} is outside your current role permissions.`
          : `Task ${notification.taskId} no longer exists.`,
      });
      return;
    }
    if (!notification.read) {
      const next = applyMarkNotificationRead(dataset, notification.id, true);
      setDataset(next);
      saveDatasetToStorage(next);
    }
    setSelectedTaskId(target.id);
    setActiveRouteId('tasks-details');
  }

  function handleScanDueAlerts() {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? '';
    const authorised = getAuthorisedTasksForRole(
      dataset.tasks,
      currentUser.role,
      activeEmployee
    );
    const result = scanAndGenerateDueAlerts(
      dataset,
      authorised,
      actorId,
      todayIso,
      formatNowStamp(),
      notificationPrefs
    );
    if (result.createdCount === 0) {
      setFeedback({
        type: 'success',
        message: 'Scan complete — no new overdue, due-soon, or pending review alerts found.',
      });
      return;
    }
    persistDataset(
      result.dataset,
      `Generated ${result.createdCount} new in-session alert${result.createdCount === 1 ? '' : 's'}.`
    );
  }

  function handleSaveLinkedDocument(
    input: LinkedDocumentFormInput,
    editingId?: string | null
  ): boolean {
    if (!currentUser) {
      return false;
    }
    const result = applySaveLinkedDocument(dataset, {
      input,
      editingId,
      actorId: activeEmployee?.id ?? '',
      actorName: activeEmployee?.name ?? currentUser.name,
      timestamp: formatNowStamp(),
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not save document link.',
      });
      return false;
    }
    persistDataset(
      result.dataset,
      editingId ? `Updated linked document "${input.title}".` : `Added linked document "${input.title}".`
    );
    return true;
  }

  function handleRemoveLinkedDocument(docId: string) {
    if (!currentUser) {
      return;
    }
    const next = applyRemoveLinkedDocument(dataset, {
      docId,
      actorId: activeEmployee?.id ?? '',
      actorName: activeEmployee?.name ?? currentUser.name,
      timestamp: formatNowStamp(),
    });
    persistDataset(next, 'Removed linked document.');
  }

  function handleTogglePermission(role: DemoUser['role'], key: PermissionKey) {
    if (!currentUser) {
      return;
    }
    const result = toggleMatrixPermission(permissionMatrix, role, key);
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'This permission cannot be disabled.',
      });
      return;
    }
    setPermissionMatrix(result.matrix);
    savePermissionMatrix(result.matrix);
    const label = PERMISSION_DEFINITIONS.find((d) => d.key === key)?.label ?? key;
    const enabled = result.matrix[role][key];
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'Permission Matrix Updated',
      detail: `${enabled ? 'Enabled' : 'Disabled'} "${label}" for ${ROLE_DISPLAY_LABELS[role]} (simulated UI matrix).`,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      departmentId: activeEmployee?.departmentId,
      timestamp: formatNowStamp(),
    });
    persistDataset(
      nextDataset,
      `${enabled ? 'Enabled' : 'Disabled'} "${label}" for ${ROLE_DISPLAY_LABELS[role]}.`
    );
  }

  function handleUpdatePermissionPolicy(next: PermissionPolicyConfig) {
    if (!currentUser) {
      return;
    }
    const stamped: PermissionPolicyConfig = {
      ...next,
      updatedAt: formatNowStamp(),
      updatedBy: activeEmployee?.name ?? currentUser.name,
    };
    setPermissionPolicy(stamped);
    savePermissionPolicy(stamped);
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'Permission Policy Updated',
      detail: `Updated scope policy (cross-dept assign: ${
        stamped.allowCrossDepartmentAssignment ? 'On' : 'Off'
      }, receiving mgr monitor: ${
        stamped.receivingManagerMonitorsCrossDept ? 'On' : 'Off'
      }).`,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      departmentId: activeEmployee?.departmentId,
      timestamp: stamped.updatedAt,
    });
    persistDataset(nextDataset, 'Saved permission scope and policy settings.');
  }

  function handleResetPermissions() {
    if (!currentUser) {
      return;
    }
    const defaults = getDefaultPermissionMatrix();
    setPermissionMatrix(defaults);
    savePermissionMatrix(defaults);
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'Permission Matrix Reset',
      detail: 'Reset simulated UI permission matrix to default role capabilities.',
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      departmentId: activeEmployee?.departmentId,
      timestamp: formatNowStamp(),
    });
    persistDataset(nextDataset, 'Simulated permission matrix reset to defaults.');
  }

  function handleSaveSystemSettings(
    input: Omit<SystemSettings, 'updatedAt' | 'updatedBy'>
  ): boolean {
    if (!currentUser) {
      return false;
    }
    const saved: SystemSettings = {
      ...input,
      updatedAt: formatNowStamp(),
      updatedBy: activeEmployee?.name ?? currentUser.name,
    };
    setSystemSettings(saved);
    saveSystemSettings(saved);
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'System Settings Updated',
      detail: `Saved local settings (due time ${saved.defaultTaskDueTime}, warning ${saved.dueSoonWarningDays}d, default ${saved.defaultTaskCategory}/${saved.defaultTaskPriority}).`,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      departmentId: activeEmployee?.departmentId,
      timestamp: formatNowStamp(),
    });
    persistDataset(nextDataset, 'System settings saved locally.');
    return true;
  }

  function handleResetSystemSettings() {
    if (!currentUser) {
      return;
    }
    const defaults: SystemSettings = {
      ...getDefaultSystemSettings(),
      updatedAt: formatNowStamp(),
      updatedBy: activeEmployee?.name ?? currentUser.name,
    };
    setSystemSettings(defaults);
    saveSystemSettings(defaults);
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'System Settings Reset',
      detail: 'Restored local demonstration system settings to default values.',
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      departmentId: activeEmployee?.departmentId,
      timestamp: formatNowStamp(),
    });
    persistDataset(nextDataset, 'System settings restored to defaults.');
  }

  function handleBackupExported(filename: string) {
    if (!currentUser) {
      return;
    }
    const stamp = formatNowStamp();
    const actorName = activeEmployee?.name ?? currentUser.name;
    const nextMeta: LastBackupMeta = {
      ...lastBackupMeta,
      lastExportAt: stamp,
      lastExportBy: actorName,
      lastExportFilename: filename,
    };
    setLastBackupMeta(nextMeta);
    saveLastBackupMeta(nextMeta);
    const nextDataset = appendAdminAuditEvent(dataset, {
      action: 'Manual Backup Exported',
      detail: `Exported local JSON snapshot "${filename}" (IndexedDB blobs excluded).`,
      actorId: activeEmployee?.id ?? '',
      actorName,
      departmentId: activeEmployee?.departmentId,
      timestamp: stamp,
    });
    persistDataset(nextDataset, `Downloaded manual backup ${filename}.`);
  }

  function handleRestoreBackup(payload: SystemBackupPayload) {
    if (!currentUser) {
      return;
    }
    const stamp = formatNowStamp();
    const actorName = activeEmployee?.name ?? currentUser.name;
    setPermissionMatrix(payload.permissionMatrix);
    savePermissionMatrix(payload.permissionMatrix);
    setSystemSettings(payload.systemSettings);
    saveSystemSettings(payload.systemSettings);
    setNotificationPrefs(payload.notificationPrefs);
    saveNotificationPrefs(payload.notificationPrefs);
    const nextMeta: LastBackupMeta = {
      ...lastBackupMeta,
      lastRestoreAt: stamp,
      lastRestoreBy: actorName,
    };
    setLastBackupMeta(nextMeta);
    saveLastBackupMeta(nextMeta);
    const restoredWithAudit = appendAdminAuditEvent(payload.dataset, {
      action: 'Manual Backup Restored',
      detail: `Restored local JSON snapshot exported ${payload.exportedAt} (${payload.dataset.tasks.length} tasks).`,
      actorId: activeEmployee?.id ?? '',
      actorName,
      departmentId: activeEmployee?.departmentId,
      timestamp: stamp,
    });
    setSelectedTaskId(null);
    setEditingTaskId(null);
    persistDataset(
      restoredWithAudit,
      `Restored ${payload.dataset.tasks.length} tasks and workspace preferences from JSON backup.`
    );
  }

  async function handleResetAllDemoData(clearIndexedDb: boolean) {
    if (!currentUser) {
      return;
    }
    const freshDataset = createDemoDataset(new Date());
    const defaultMatrix = getDefaultPermissionMatrix();
    const defaultSettings = getDefaultSystemSettings();
    const defaultPrefs = getDefaultNotificationPrefs();
    const defaultMeta = getDefaultLastBackupMeta();

    setPermissionMatrix(defaultMatrix);
    savePermissionMatrix(defaultMatrix);
    setSystemSettings(defaultSettings);
    saveSystemSettings(defaultSettings);
    setNotificationPrefs(defaultPrefs);
    saveNotificationPrefs(defaultPrefs);
    setLastBackupMeta(defaultMeta);
    saveLastBackupMeta(defaultMeta);
    setSelectedTaskId(null);
    setEditingTaskId(null);

    let idbClearError: string | null = null;
    if (clearIndexedDb) {
      const clearRes = await clearAllFileBlobs();
      if (!clearRes.ok) {
        idbClearError = clearRes.error ?? 'IndexedDB could not be cleared.';
      }
    }

    if (idbClearError) {
      setDataset(freshDataset);
      saveDatasetToStorage(freshDataset);
      setFeedback({
        type: 'error',
        message: `Workspace data reset, but browser IndexedDB files could not be cleared (${idbClearError}).`,
      });
      return;
    }

    persistDataset(
      freshDataset,
      clearIndexedDb
        ? 'Demonstration data and browser IndexedDB files reset to defaults.'
        : 'Demonstration data reset to defaults (IndexedDB files kept).'
    );
  }

  if (!currentUser || !activeMatch) {
    return (
      <LoginScreen
        onLoginSuccess={handleLoginSuccess}
        sessionExpired={sessionExpired}
        onDismissSessionNotice={() => setSessionExpired(false)}
      />
    );
  }

  if (viewingFoundation) {
    return <FoundationArchive onBack={() => setViewingFoundation(false)} />;
  }

  const routeId = activeMatch.item.id;
  const isDashboardRoute = DASHBOARD_ROUTE_IDS.has(routeId);
  const isTaskListRoute = TASK_LIST_ROUTE_IDS.has(routeId);
  const fallbackListRoute = currentUser.role === 'employee' ? 'tasks-my' : lastTaskListRoute;

  const taskViewMeta = TASK_ROUTE_TITLES[routeId];
  const tasksForCurrentList = isTaskListRoute
    ? getTasksForRoute(dataset.tasks, routeId, currentUser.role, todayIso, activeEmployee)
    : [];

  const activeActorId = activeEmployee?.id ?? '';
  const userNotifications = dataset.notifications
    .filter((n) => n.userId === activeActorId)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unreadNotificationCount = getUnreadNotificationCount(
    dataset.notifications,
    activeActorId
  );

  return (
    <AppShell
      currentUser={currentUser}
      visibleGroups={visibleGroups}
      activeGroup={activeMatch.group}
      activeItem={activeMatch.item}
      notifications={userNotifications}
      unreadNotificationCount={unreadNotificationCount}
      onNavigate={handleNavigate}
      onOpenNotificationTask={handleOpenNotificationTask}
      onMarkNotificationRead={handleToggleNotificationRead}
      onMarkAllNotificationsRead={() => handleMarkAllNotificationsRead('mine')}
      onSwitchUser={handleSwitchUser}
      onSignOut={handleSignOut}
      onSimulateSessionExpiry={handleSimulateSessionExpiry}
      onOpenFoundation={() => setViewingFoundation(true)}
    >
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`anim-banner-enter mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-brand-green/25 bg-dusad-green-100 text-dusad-green-700'
              : 'border-status-danger/35 bg-status-danger/8 text-status-danger'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedback(null)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {isDashboardRoute ? (
        <DashboardRouter
          routeId={routeId}
          currentUser={currentUser}
          dataset={dataset}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onViewTask={handleViewTask}
        />
      ) : routeId === 'tasks-create' ? (
        <TaskForm
          key={editingTask?.id ?? 'new'}
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          editingTask={editingTask}
          onSave={handleSaveTask}
          onDirtyChange={setTaskFormDirty}
          onCancel={() => {
            setEditingTaskId(null);
            setTaskFormDirty(false);
            setActiveRouteId(fallbackListRoute);
          }}
        />
      ) : routeId === 'tasks-details' ? (
        <TaskWorkspace
          key={selectedTask?.id ?? 'none'}
          task={selectedTask}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          currentUser={currentUser}
          actorId={activeEmployee?.id ?? dataset.employees[0].id}
          actorName={activeEmployee?.name ?? currentUser.name}
          todayIso={todayIso}
          timestamp={formatNowStamp()}
          canEdit={selectedTask ? checkCanEditTask(selectedTask) : false}
          canCreate={canCreateTaskNow}
          onSelectTask={handleViewTask}
          onBack={() => setActiveRouteId(fallbackListRoute)}
          onEdit={handleEditTask}
          onDuplicate={handleDuplicateTask}
          onDelete={handleDeleteTask}
          onWorkflowAction={handleWorkflowAction}
          onUpdateProgress={handleUpdateProgress}
          onAddComment={handleAddComment}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={handleRemoveAttachment}
        />
      ) : routeId === 'planning-recurring' ? (
        <RecurringTasksView
          dataset={dataset}
          todayIso={todayIso}
          onSaveTemplate={handleSaveTemplate}
          onToggleTemplate={handleToggleTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onGenerateNow={handleGenerateFromTemplate}
        />
      ) : routeId === 'planning-calendar' ? (
        <CalendarScheduleView
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          todayIso={todayIso}
          onViewTask={handleViewTask}
          onGenerateTemplate={handleGenerateFromTemplate}
        />
      ) : routeId === 'planning-board' ? (
        <StatusBoardView
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          currentUser={currentUser}
          actorId={activeActorId}
          todayIso={todayIso}
          onViewTask={handleViewTask}
          onWorkflowAction={handleWorkflowAction}
        />
      ) : routeId === 'activity-task' ? (
        <TaskHistoryView
          dataset={dataset}
          currentRole={currentUser.role}
          onNavigate={handleNavigate}
          onViewTask={handleViewTask}
        />
      ) : routeId === 'activity-user' ? (
        <UserActivityView
          dataset={dataset}
          currentRole={currentUser.role}
          departmentScopeId={
            currentUser.role === 'department_manager'
              ? activeEmployee?.departmentId
              : null
          }
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
        />
      ) : routeId === 'activity-audit' ? (
        <AuditHistoryView
          dataset={dataset}
          currentRole={currentUser.role}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
        />
      ) : routeId === 'org-employees' ? (
        <EmployeesDirectoryView
          dataset={dataset}
          currentRole={currentUser.role}
          canManage={canManageOrganisation(currentUser.role, permissionMatrix)}
          todayIso={todayIso}
          initialDepartmentFilter={orgDepartmentFilter}
          onClearDepartmentFilter={() => setOrgDepartmentFilter('All')}
          onSaveEmployee={handleSaveEmployee}
          onToggleEmployeeActive={handleToggleEmployeeActive}
          onNavigateHierarchy={() => handleNavigate('org-hierarchy')}
        />
      ) : routeId === 'org-departments' ? (
        <DepartmentsView
          dataset={dataset}
          currentRole={currentUser.role}
          canManage={canManageOrganisation(currentUser.role, permissionMatrix)}
          todayIso={todayIso}
          onSaveDepartment={handleSaveDepartment}
          onToggleDepartmentActive={handleToggleDepartmentActive}
          onAddSubDepartment={handleAddSubDepartment}
          onToggleSubDepartmentActive={handleToggleSubDepartmentActive}
          onViewDepartmentEmployees={(departmentId) => {
            setOrgDepartmentFilter(departmentId);
            handleNavigate('org-employees');
          }}
        />
      ) : routeId === 'org-hierarchy' ? (
        <ReportingHierarchyView
          dataset={dataset}
          currentRole={currentUser.role}
          canManage={canManageOrganisation(currentUser.role, permissionMatrix)}
          onUpdateReporting={handleUpdateReporting}
        />
      ) : routeId === 'approvals-history' ? (
        <ApprovalHistoryView
          dataset={dataset}
          currentRole={currentUser.role}
          actorId={activeActorId}
          onNavigate={handleNavigate}
          onViewTask={handleViewTask}
        />
      ) : APPROVAL_QUEUE_ROUTE_IDS.has(routeId as Exclude<ApprovalRouteId, 'approvals-history'>) ? (
        <ApprovalsQueueView
          key={currentUser.id}
          routeId={routeId as Exclude<ApprovalRouteId, 'approvals-history'>}
          dataset={dataset}
          currentRole={currentUser.role}
          actorId={activeActorId}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onViewTask={handleViewTask}
          onWorkflowAction={handleWorkflowAction}
          onRejectTask={handleRejectTask}
          onReopenRejectedTask={handleReopenRejectedTask}
        />
      ) : PERFORMANCE_ROUTE_IDS.has(routeId as PerformanceRouteId) ? (
        <PerformanceView
          key={currentUser.id}
          routeId={routeId as PerformanceRouteId}
          dataset={dataset}
          currentRole={currentUser.role}
          actorId={activeActorId}
          actorName={activeEmployee?.name ?? currentUser.name}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onViewTask={handleViewTask}
        />
      ) : routeId === 'comm-discussion' ? (
        <TaskDiscussionView
          key={currentUser.id}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          actorId={activeActorId}
          unreadCount={unreadNotificationCount}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
          onAddComment={handleAddComment}
        />
      ) : routeId === 'comm-notifications' ? (
        <NotificationsView
          key={currentUser.id}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          currentRole={currentUser.role}
          actorId={activeActorId}
          prefs={notificationPrefs}
          onUpdatePref={handleUpdateNotificationPref}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
          onToggleRead={handleToggleNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onDismiss={handleDismissNotification}
          onScanDueAlerts={handleScanDueAlerts}
        />
      ) : routeId === 'docs-attachments' ? (
        <TaskAttachmentsLibraryView
          key={currentUser.id}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          actorId={activeActorId}
          actorName={activeEmployee?.name ?? currentUser.name}
          timestamp={formatNowStamp()}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={handleRemoveAttachment}
        />
      ) : routeId === 'docs-linked' ? (
        <LinkedDocumentsView
          key={currentUser.id}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
          onSaveDocument={handleSaveLinkedDocument}
          onRemoveDocument={handleRemoveLinkedDocument}
        />
      ) : REPORTS_ROUTE_IDS.has(routeId as ReportsRouteId) ? (
        <ReportsView
          key={currentUser.id}
          routeId={routeId as ReportsRouteId}
          dataset={dataset}
          authorisedTasks={getAuthorisedTasksForRole(
            dataset.tasks,
            currentUser.role,
            activeEmployee
          )}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
        />
      ) : routeId === 'admin-users' ? (
        <AdminUsersView
          dataset={dataset}
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onSwitchUser={handleSwitchUser}
          onToggleEmployeeActive={handleToggleEmployeeActive}
        />
      ) : routeId === 'admin-roles' ? (
        <AdminRolesView
          dataset={dataset}
          permissionMatrix={permissionMatrix}
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onSwitchUser={handleSwitchUser}
        />
      ) : routeId === 'admin-permissions' ? (
        <AdminPermissionsView
          matrix={permissionMatrix}
          policy={permissionPolicy}
          onNavigate={handleNavigate}
          onTogglePermission={handleTogglePermission}
          onResetPermissions={handleResetPermissions}
          onUpdatePolicy={handleUpdatePermissionPolicy}
        />
      ) : routeId === 'admin-settings' ? (
        <AdminSettingsView
          settings={systemSettings}
          onNavigate={handleNavigate}
          onSaveSettings={handleSaveSystemSettings}
          onResetSettings={handleResetSystemSettings}
        />
      ) : routeId === 'system-data' ? (
        <SystemDataStatusView
          dataset={dataset}
          onNavigate={handleNavigate}
          onResetAllDemoData={handleResetAllDemoData}
        />
      ) : routeId === 'system-backup' ? (
        <SystemBackupStatusView
          dataset={dataset}
          permissionMatrix={permissionMatrix}
          systemSettings={systemSettings}
          notificationPrefs={notificationPrefs}
          lastBackupMeta={lastBackupMeta}
          currentUserName={activeEmployee?.name ?? currentUser.name}
          todayIso={todayIso}
          timestamp={formatNowStamp()}
          onNavigate={handleNavigate}
          onExportRecorded={handleBackupExported}
          onRestoreBackup={handleRestoreBackup}
        />
      ) : routeId === 'system-help' ? (
        <SystemHelpView
          onNavigate={handleNavigate}
          onOpenFoundation={() => setViewingFoundation(true)}
        />
      ) : isTaskListRoute && taskViewMeta ? (
        <TaskListView
          key={routeId}
          title={taskViewMeta.title}
          subtitle={taskViewMeta.subtitle}
          tasks={tasksForCurrentList}
          dataset={dataset}
          todayIso={todayIso}
          hideCategoryFilter={taskViewMeta.hideCategory}
          canCreateTask={canCreateTaskNow}
          canEditTask={checkCanEditTask}
          onCreateTask={handleOpenCreateTask}
          onViewTask={handleViewTask}
          onEditTask={handleEditTask}
          onDuplicateTask={handleDuplicateTask}
          onDeleteTask={handleDeleteTask}
        />
      ) : (
        <ModulePlaceholder
          group={activeMatch.group}
          item={activeMatch.item}
          onNavigate={handleNavigate}
          onOpenFoundation={() => setViewingFoundation(true)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingLeaveRoute)}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes in the task form. Leaving this screen will discard those edits."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        tone="warning"
        onConfirm={() => {
          const target = pendingLeaveRoute;
          setPendingLeaveRoute(null);
          if (target) {
            performNavigate(target);
          }
        }}
        onClose={() => setPendingLeaveRoute(null)}
      />
    </AppShell>
  );
}
