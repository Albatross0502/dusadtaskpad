import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { APP_NAVIGATION } from './constants/navigation';
import { DEMO_USERS } from './constants/demoUsers';
import { createDemoDataset } from './data/demoDataset';
import type {
  DelayReasonCategory,
  DemoDataset,
  DemoUser,
  EmployeeRecord,
  NotificationRecord,
  OperationsStateRecord,
  PermissionPolicyConfig,
  RecurringTemplateRecord,
  TaskAttachmentRecord,
  TaskPriority,
  TaskRecord,
  TaskTemplateRecord,
} from './types/domain';
import { clearSession, loadSavedSession, saveSession } from './utils/auth';
import { findEmployeeByDemoUserId, toIsoDate } from './utils/dashboard';
import {
  buildHistoryState,
  closeTopModalBackCloser,
  findNavItemById,
  formatRouteHash,
  getDefaultRouteForRole,
  getVisibleNavGroups,
  hasOpenModalBackClosers,
  isRouteAccessibleForRole,
  parseHistoryState,
  parseRouteHash,
  resolveHistoryPopAction,
  shouldPushHistoryEntry,
} from './utils/navigation';
import {
  applyAuditedTaskUpdate,
  canEditTask,
  createTasksFromForm,
  DATASET_STORAGE_KEY,
  duplicateTaskRecord,
  getAuthorisedTasksForRole,
  getTasksForRoute,
  loadDatasetFromStorage,
  saveDatasetToStorage,
  type TaskFormInput,
} from './utils/tasks';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { UndoToast } from './components/ui/UndoToast';
import {
  addTaskAttachment,
  addTaskComment,
  applyTaskProgressUpdate,
  applyTaskWorkflowTransition,
  removeTaskAttachment,
  type AddTaskCommentOptions,
  type TaskWorkflowAction,
} from './utils/taskWorkspace';
import {
  buildTaskFormInputFromTemplate,
  generateNextTaskTemplateId,
  generateNextTemplateId,
  generateTaskFromReusableTemplate,
  generateTaskFromTemplate,
  getTaskTemplatesList,
  type RecurringTemplateInput,
  type TaskTemplateInput,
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
  getApprovalTasksForRoute,
  type ApprovalRouteId,
} from './utils/approvals';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppShell } from './components/layout/AppShell';
import { ModulePlaceholder } from './components/pages/ModulePlaceholder';
import { DashboardRouter } from './components/dashboards/DashboardRouter';
import { TaskListView } from './components/tasks/TaskListView';
import { TaskForm } from './components/tasks/TaskForm';
import { TaskWorkspace } from './components/tasks/TaskWorkspace';
import { QuickCreateModal, type QuickCreatePayload } from './components/tasks/QuickCreateModal';
import { WorkloadEscalationsModal } from './components/tasks/WorkloadEscalationsModal';
import { OperationsAndAiHubModal } from './components/operations/OperationsAndAiHubModal';
import {
  appendDelayReason,
  appendManagementNote,
  appendWorkEvidence,
  loadOperationsState,
  recordTaskAcceptance,
  removeWorkEvidence,
  saveOperationsState,
  toggleEmergencyTaskMode,
} from './utils/operations';
import {
  addSubtask,
  applyAbsenceHandover,
  applyBulkTaskAction,
  canCompleteTaskWithSubtasks,
  decideDeadlineExtension,
  getDependencyState,
  loadTaskDrafts,
  removeSubtask,
  requestDeadlineExtension,
  toggleSubtask,
  wouldCreateDependencyCycle,
  type BulkTaskAction,
} from './utils/productivity';
import { RecurringTasksView } from './components/planning/RecurringTasksView';
import { CalendarScheduleView } from './components/planning/CalendarScheduleView';
import { StatusBoardView } from './components/planning/StatusBoardView';
import { TaskHistoryView } from './components/planning/TaskHistoryView';
import { EmployeesDirectoryView } from './components/organisation/EmployeesDirectoryView';
import { applyBulkEmployeeImport } from './utils/employeeImport';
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
import {
  dispatchNotificationAcrossChannels,
  loadNotificationChannelState,
  retryAllFailedDeliveries,
  retryDeliveryRecord,
  saveNotificationChannelState,
  type EscalationRuleRecord,
  type GmailChannelConfig,
  type NotificationChannelState,
  type WhatsAppChannelConfig,
  type WhatsAppConsentStatus,
} from './utils/notificationChannels';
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
import { KeyboardShortcutsModal } from './components/system/KeyboardShortcutsModal';
import { PersonalPreferencesModal } from './components/system/PersonalPreferencesPanel';
import { QuickAccessRail } from './components/tasks/QuickAccessRail';
import { useLanguage } from './contexts/LanguageContext';
import {
  appendClientError,
  loadUserPreferences,
  recordRecentlyViewedTask,
  saveUserPreferences,
  togglePinnedTask,
  type UserPreferences,
} from './utils/reliability';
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

function resolveInitialNavFromHash(user: DemoUser | null, dataset: DemoDataset): {
  routeId: string;
  taskId: string | null;
  foundation: boolean;
} {
  const defaultRoute = user ? getDefaultRouteForRole(user.role) : 'dashboard-company';
  if (!user || typeof window === 'undefined') {
    return { routeId: defaultRoute, taskId: null, foundation: false };
  }
  const parsed = parseRouteHash(window.location.hash);
  if (parsed.foundation) {
    return { routeId: defaultRoute, taskId: null, foundation: true };
  }
  if (parsed.routeId) {
    const groups = getVisibleNavGroups(APP_NAVIGATION, user.role);
    if (isRouteAccessibleForRole(groups, parsed.routeId)) {
      if (parsed.routeId === 'tasks-details') {
        const exists = parsed.taskId && dataset.tasks.some((t) => t.id === parsed.taskId);
        return {
          routeId: exists ? 'tasks-details' : defaultRoute,
          taskId: exists ? parsed.taskId : null,
          foundation: false,
        };
      }
      return { routeId: parsed.routeId, taskId: null, foundation: false };
    }
  }
  return { routeId: defaultRoute, taskId: null, foundation: false };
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

interface UndoSnapshot {
  id: number;
  message: string;
  previousTasks: TaskRecord[];
  previousActivities: DemoDataset['activities'];
}

interface PendingLeaveTarget {
  routeId: string;
  taskId: string | null;
  foundation: boolean;
  replace?: boolean;
}

export default function App() {
  const [initialUser] = useState<DemoUser | null>(() => resolveInitialUser());
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(initialUser);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Single browser-side demonstration dataset persisted to LocalStorage
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [dataset, setDataset] = useState<DemoDataset>(() => {
    const saved = loadDatasetFromStorage();
    return saved ?? createDemoDataset(new Date());
  });
  const [initialNav] = useState(() => resolveInitialNavFromHash(initialUser, dataset));
  const [activeRouteId, setActiveRouteId] = useState<string>(initialNav.routeId);
  const [lastTaskListRoute, setLastTaskListRoute] = useState<string>(
    initialUser?.role === 'employee' ? 'tasks-my' : 'tasks-all'
  );
  const [viewingFoundation, setViewingFoundation] = useState(initialNav.foundation);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialNav.taskId);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [templatePrefill, setTemplatePrefill] = useState<{
    templateId: string;
    input: TaskFormInput;
  } | null>(null);
  const [taskFormDirty, setTaskFormDirty] = useState(false);
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<PendingLeaveTarget | null>(null);
  const [orgDepartmentFilter, setOrgDepartmentFilter] = useState<string>('All');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs()
  );
  const [channelState, setChannelState] = useState<NotificationChannelState>(() =>
    loadNotificationChannelState(dataset.employees)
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
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateInitialTitle, setQuickCreateInitialTitle] = useState<string | undefined>(undefined);
  const [workloadHubOpen, setWorkloadHubOpen] = useState(false);
  const [operationsHubOpen, setOperationsHubOpen] = useState(false);
  const [operationsState, setOperationsState] = useState<OperationsStateRecord>(() =>
    loadOperationsState()
  );
  const [savedDraftCount, setSavedDraftCount] = useState(() => loadTaskDrafts().length);
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(() => loadUserPreferences());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [crossTabConflict, setCrossTabConflict] = useState(false);
  const { t } = useLanguage();
  const historyIndexRef = useRef<number>(0);
  const navSnapshotRef = useRef({
    currentUser,
    activeRouteId,
    selectedTaskId,
    viewingFoundation,
    taskFormDirty,
    visibleGroups: [] as ReturnType<typeof getVisibleNavGroups>,
    lastTaskListRoute,
  });
  const historyBootstrappedRef = useRef(false);
  const topModalCount =
    Number(quickCreateOpen) +
    Number(workloadHubOpen) +
    Number(operationsHubOpen) +
    Number(prefsOpen) +
    Number(shortcutsOpen);

  function handleUpdateUserPrefs(next: UserPreferences) {
    setUserPrefs(next);
    saveUserPreferences(next);
  }

  function handleTogglePinTask(taskId: string) {
    handleUpdateUserPrefs(togglePinnedTask(userPrefs, taskId));
  }

  // Apply root accessibility & display preference attributes live
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.density = userPrefs.density;
    root.dataset.fontScale = userPrefs.fontScale;
    root.dataset.reducedMotion = String(userPrefs.reducedMotion);
    root.dataset.highContrastFocus = String(userPrefs.highContrastFocus);
    root.dataset.compactKpis = String(userPrefs.compactDashboardKpis);
  }, [userPrefs]);

  // Capture unhandled runtime errors & cross-tab storage edits
  useEffect(() => {
    const stampNow = () => new Date().toISOString().replace('T', ' ').slice(0, 16);
    const onError = (event: ErrorEvent) => {
      appendClientError({
        source: 'window',
        message: event.message || 'Unhandled window error',
        detail: event.filename ? `${event.filename}:${event.lineno}` : undefined,
        timestamp: stampNow(),
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Promise rejection');
      appendClientError({
        source: 'promise',
        message: reason,
        timestamp: stampNow(),
      });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === DATASET_STORAGE_KEY && event.newValue !== null) {
        setCrossTabConflict(true);
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function refreshDraftCount() {
    setSavedDraftCount(loadTaskDrafts().length);
  }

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

  function captureUndoSnapshot(message: string) {
    setUndoSnapshot({
      id: Date.now(),
      message,
      previousTasks: dataset.tasks,
      previousActivities: dataset.activities,
    });
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    const restored: DemoDataset = {
      ...dataset,
      tasks: undoSnapshot.previousTasks,
      activities: undoSnapshot.previousActivities,
    };
    setUndoSnapshot(null);
    persistDataset(restored, t('undo.restoredMsg'));
  }

  function formatNowStamp(): string {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${todayIso} ${hh}:${mm}`;
  }

  function syncBrowserHistory(
    routeId: string,
    options?: { taskId?: string | null; foundation?: boolean; replace?: boolean; modalGuard?: boolean }
  ) {
    if (typeof window === 'undefined') {
      return;
    }
    const foundation = Boolean(options?.foundation);
    const taskId = options?.taskId ?? null;
    const hash = formatRouteHash(routeId, { taskId, foundation });
    const shouldReplace = Boolean(options?.replace);
    const nextIndex = shouldReplace ? historyIndexRef.current : historyIndexRef.current + 1;
    const entry = buildHistoryState(routeId, nextIndex, {
      taskId,
      foundation,
      modalGuard: options?.modalGuard,
    });
    try {
      if (shouldReplace) {
        window.history.replaceState(entry, '', hash);
      } else {
        window.history.pushState(entry, '', hash);
      }
      historyIndexRef.current = nextIndex;
    } catch {
      // Ignore history API errors in restricted sandbox frames
    }
  }

  function clearBrowserHistoryHash() {
    if (typeof window === 'undefined') {
      return;
    }
    historyIndexRef.current = 0;
    try {
      const cleanUrl = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(null, '', cleanUrl);
    } catch {
      // Ignore history API errors in restricted sandbox frames
    }
  }

  // Keep live snapshot ref current for popstate event listener
  useEffect(() => {
    navSnapshotRef.current = {
      currentUser,
      activeRouteId,
      selectedTaskId,
      viewingFoundation,
      taskFormDirty,
      visibleGroups,
      lastTaskListRoute,
    };
  }, [
    currentUser,
    activeRouteId,
    selectedTaskId,
    viewingFoundation,
    taskFormDirty,
    visibleGroups,
    lastTaskListRoute,
  ]);

  // Seed initial history entry once authenticated on mount
  useEffect(() => {
    if (historyBootstrappedRef.current || typeof window === 'undefined') {
      return;
    }
    historyBootstrappedRef.current = true;
    if (currentUser) {
      const existing = parseHistoryState(window.history.state);
      historyIndexRef.current = existing ? existing.index : 0;
      syncBrowserHistory(activeRouteId, {
        taskId: activeRouteId === 'tasks-details' ? selectedTaskId : null,
        foundation: viewingFoundation,
        replace: true,
      });
    }
  }, [currentUser, activeRouteId, selectedTaskId, viewingFoundation]);

  // Push a single guard entry if a top-level modal opens on the root entry (index 0)
  // so Android/browser Back closes the modal instead of exiting the app.
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser) {
      return;
    }
    if (topModalCount > 0 && historyIndexRef.current === 0) {
      syncBrowserHistory(activeRouteId, {
        taskId: activeRouteId === 'tasks-details' ? selectedTaskId : null,
        foundation: viewingFoundation,
        modalGuard: true,
      });
    }
  }, [topModalCount, currentUser, activeRouteId, selectedTaskId, viewingFoundation]);

  // Handle browser & Android/mobile Back / Forward buttons
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handlePopState = (event: PopStateEvent) => {
      const snap = navSnapshotRef.current;
      if (!snap.currentUser) {
        return;
      }

      const poppedState = parseHistoryState(event.state);
      const parsedHash = parseRouteHash(window.location.hash);
      const fallbackRoute = getDefaultRouteForRole(snap.currentUser.role);
      const target = poppedState
        ? {
            routeId: poppedState.routeId,
            taskId: poppedState.taskId,
            foundation: poppedState.foundation,
          }
        : {
            routeId: parsedHash.routeId ?? fallbackRoute,
            taskId: parsedHash.taskId,
            foundation: parsedHash.foundation,
          };

      const prevIndex = historyIndexRef.current;
      const decision = resolveHistoryPopAction({
        hasOpenModal: hasOpenModalBackClosers(),
        currentRouteId: snap.activeRouteId,
        currentTaskId: snap.selectedTaskId,
        currentFoundation: snap.viewingFoundation,
        taskFormDirty: snap.taskFormDirty,
        target,
        visibleGroups: snap.visibleGroups,
        fallbackRouteId: fallbackRoute,
      });

      if (decision.kind === 'close_modal') {
        closeTopModalBackCloser();
        // If we had popped off a modalGuard entry, stay on the underlying root entry.
        // Otherwise restore the current route entry so user remains on the same screen.
        if (poppedState && prevIndex > poppedState.index && prevIndex === 1 && poppedState.index === 0 && snap.activeRouteId === target.routeId && snap.viewingFoundation === target.foundation) {
          historyIndexRef.current = poppedState.index;
        } else {
          syncBrowserHistory(snap.activeRouteId, {
            taskId: snap.activeRouteId === 'tasks-details' ? snap.selectedTaskId : null,
            foundation: snap.viewingFoundation,
          });
        }
        return;
      }

      if (decision.kind === 'confirm_unsaved') {
        // Keep the user on tasks-create while asking for confirmation
        syncBrowserHistory(snap.activeRouteId, {
          taskId: null,
          foundation: false,
        });
        setPendingLeaveTarget({
          routeId: decision.targetRouteId,
          taskId: decision.targetTaskId,
          foundation: decision.targetFoundation,
          replace: true,
        });
        return;
      }

      historyIndexRef.current = poppedState ? poppedState.index : Math.max(0, historyIndexRef.current - 1);
      setTaskFormDirty(false);
      setEditingTaskId(null);
      setTemplatePrefill(null);
      setFeedback(null);
      setViewingFoundation(decision.foundation);
      if (!decision.foundation) {
        if (TASK_LIST_ROUTE_IDS.has(decision.routeId)) {
          setLastTaskListRoute(decision.routeId);
        }
        if (decision.routeId === 'tasks-details') {
          setSelectedTaskId(decision.taskId);
        }
        setActiveRouteId(decision.routeId);
      }
      window.scrollTo({ top: 0 });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync readable browser tab title with current screen
  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    if (!currentUser) {
      document.title = 'DUSAD TASKPAD — Sign In';
      return;
    }
    if (viewingFoundation) {
      document.title = 'Foundation Archive — DUSAD TASKPAD';
      return;
    }
    if (activeMatch) {
      const taskPrefix =
        activeMatch.item.id === 'tasks-details' && selectedTask ? `${selectedTask.id} · ` : '';
      document.title = `${taskPrefix}${activeMatch.item.label} — DUSAD TASKPAD`;
    }
  }, [currentUser, viewingFoundation, activeMatch, selectedTask]);

  function performNavigate(
    routeId: string,
    options?: { taskId?: string | null; replace?: boolean; foundation?: boolean }
  ) {
    const nextFoundation = Boolean(options?.foundation);
    const nextTaskId =
      routeId === 'tasks-details'
        ? options?.taskId ?? selectedTaskId
        : null;

    if (!nextFoundation && TASK_LIST_ROUTE_IDS.has(routeId)) {
      setLastTaskListRoute(routeId);
    }
    if (!nextFoundation && routeId === 'tasks-create') {
      setEditingTaskId(null);
      setTemplatePrefill(null);
    }
    if (!nextFoundation && routeId === 'tasks-details' && options?.taskId !== undefined) {
      setSelectedTaskId(options.taskId);
    }
    const shouldPush =
      !options?.replace &&
      shouldPushHistoryEntry(
        {
          routeId: activeRouteId,
          taskId: activeRouteId === 'tasks-details' ? selectedTaskId : null,
          foundation: viewingFoundation,
        },
        {
          routeId,
          taskId: nextTaskId,
          foundation: nextFoundation,
        }
      );

    setTaskFormDirty(false);
    setFeedback(null);
    setViewingFoundation(nextFoundation);
    if (!nextFoundation) {
      setActiveRouteId(routeId);
    }
    syncBrowserHistory(routeId, {
      taskId: nextTaskId,
      foundation: nextFoundation,
      replace: options?.replace || !shouldPush,
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }

  function handleNavigate(routeId: string) {
    if (
      !viewingFoundation &&
      activeRouteId === 'tasks-create' &&
      taskFormDirty &&
      routeId !== 'tasks-create'
    ) {
      setPendingLeaveTarget({ routeId, taskId: null, foundation: false });
      return;
    }
    performNavigate(routeId);
  }

  function handleOpenFoundation() {
    if (
      !viewingFoundation &&
      activeRouteId === 'tasks-create' &&
      taskFormDirty
    ) {
      setPendingLeaveTarget({ routeId: activeRouteId, taskId: null, foundation: true });
      return;
    }
    performNavigate(activeRouteId, { foundation: true });
  }

  function handleGoBack(fallbackRouteId: string) {
    if (typeof window !== 'undefined' && historyIndexRef.current > 0) {
      window.history.back();
      return;
    }
    performNavigate(fallbackRouteId, { replace: true });
  }

  function resetUserScopedState(nextRole?: DemoUser['role']) {
    setSelectedTaskId(null);
    setEditingTaskId(null);
    setTemplatePrefill(null);
    setTaskFormDirty(false);
    setPendingLeaveTarget(null);
    setOrgDepartmentFilter('All');
    setLastTaskListRoute(nextRole === 'employee' ? 'tasks-my' : 'tasks-all');
    setViewingFoundation(false);
    setFeedback(null);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }

  function handleLoginSuccess(user: DemoUser, rememberMe: boolean) {
    const defaultRoute = getDefaultRouteForRole(user.role);
    saveSession(user, rememberMe);
    setSessionExpired(false);
    setCurrentUser(user);
    setActiveRouteId(defaultRoute);
    resetUserScopedState(user.role);
    historyIndexRef.current = 0;
    syncBrowserHistory(defaultRoute, { taskId: null, foundation: false, replace: true });
  }

  function handleSwitchUser(user: DemoUser) {
    const remembered = loadSavedSession() !== null;
    const defaultRoute = getDefaultRouteForRole(user.role);
    saveSession(user, remembered);
    setCurrentUser(user);
    setActiveRouteId(defaultRoute);
    resetUserScopedState(user.role);
    historyIndexRef.current = 0;
    syncBrowserHistory(defaultRoute, { taskId: null, foundation: false, replace: true });
  }

  function handleSignOut() {
    clearSession();
    setSessionExpired(false);
    setCurrentUser(null);
    resetUserScopedState();
    clearBrowserHistoryHash();
  }

  function handleSimulateSessionExpiry() {
    clearSession();
    setSessionExpired(true);
    setCurrentUser(null);
    resetUserScopedState();
    clearBrowserHistoryHash();
  }

  function handleOpenCreateTask() {
    performNavigate('tasks-create');
  }

  function handleViewTask(task: TaskRecord) {
    handleUpdateUserPrefs(recordRecentlyViewedTask(userPrefs, task.id));
    performNavigate('tasks-details', { taskId: task.id });
  }

  // Global keyboard shortcuts (paused while typing in form controls or when disabled)
  useEffect(() => {
    if (!currentUser || !userPrefs.shortcutsEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      const key = event.key;
      if (key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if (key === '/') {
        event.preventDefault();
        const searchEl = document.getElementById('global-nav-search');
        searchEl?.focus();
      } else if (key === 'n' || key === 'N') {
        if (permissionMatrix[currentUser.role]?.create_tasks) {
          event.preventDefault();
          setQuickCreateInitialTitle(undefined);
          setQuickCreateOpen(true);
        }
      } else if (key === 'o' || key === 'O') {
        event.preventDefault();
        setOperationsHubOpen(true);
      } else if (key === 'p' || key === 'P') {
        event.preventDefault();
        setPrefsOpen(true);
      } else if (key === 'h' || key === 'H') {
        event.preventDefault();
        handleNavigate(getDefaultRouteForRole(currentUser.role));
      } else if (key === 't' || key === 'T') {
        event.preventDefault();
        handleNavigate(currentUser.role === 'employee' ? 'tasks-my' : 'tasks-all');
      } else if (key === 's' || key === 'S') {
        event.preventDefault();
        handleNavigate('system-help');
      } else if (key === 'Escape') {
        setShortcutsOpen(false);
        setPrefsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Global Ctrl+Z / Cmd+Z shortcut when an Undo toast snapshot is active
  useEffect(() => {
    if (!undoSnapshot) return;
    const onUndoKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      handleUndo();
    };
    window.addEventListener('keydown', onUndoKey);
    return () => window.removeEventListener('keydown', onUndoKey);
  });

  const canCreateTaskNow = Boolean(
    currentUser && permissionMatrix[currentUser.role]?.create_tasks
  );
  const canDeleteTaskNow = Boolean(
    currentUser && permissionMatrix[currentUser.role]?.delete_tasks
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
    setTemplatePrefill(null);
    setEditingTaskId(task.id);
    setTaskFormDirty(false);
    setViewingFoundation(false);
    setActiveRouteId('tasks-create');
    syncBrowserHistory('tasks-create', { taskId: null, foundation: false });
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
    setViewingFoundation(false);
    setActiveRouteId('tasks-details');
    syncBrowserHistory('tasks-details', { taskId: duplicatedTask.id, foundation: false });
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
      setViewingFoundation(false);
      setActiveRouteId('tasks-details');
      syncBrowserHistory('tasks-details', { taskId: existing.id, foundation: false, replace: true });
      return;
    }

    const rawCreated = createTasksFromForm(input, actorId, dataset.tasks);
    const sourceTplId = templatePrefill?.templateId;
    const created = sourceTplId
      ? rawCreated.map((t) => ({ ...t, sourceTemplateId: sourceTplId }))
      : rawCreated;
    const createdIds = created.map((t) => t.id).join(', ');
    const nextTaskTemplates = sourceTplId
      ? getTaskTemplatesList(dataset).map((tpl) =>
          tpl.id === sourceTplId ? { ...tpl, usageCount: tpl.usageCount + created.length } : tpl
        )
      : dataset.taskTemplates;
    const createdWithStamp = created.map((t) => ({ ...t, updatedAt: formatNowStamp() }));
    const next: DemoDataset = {
      ...dataset,
      tasks: [...createdWithStamp, ...dataset.tasks],
      taskTemplates: nextTaskTemplates,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: created[0].id,
          actorId,
          actorName,
          departmentId: created[0].departmentId,
          action: sourceTplId ? 'Task Created from Template' : 'Task Created',
          detail:
            created.length > 1
              ? `Created ${created.length} individual tasks (${createdIds}): ${created[0].title}${
                  sourceTplId ? ` (from ${sourceTplId})` : ''
                }.`
              : `Created ${created[0].id}: ${created[0].title}${
                  sourceTplId ? ` (from ${sourceTplId})` : ''
                }.`,
          timestamp: formatNowStamp(),
        },
        ...dataset.activities,
      ],
    };
    setTemplatePrefill(null);
    persistDataset(
      next,
      created.length > 1
        ? `Created ${created.length} individual tasks (${createdIds}).`
        : `Created task ${created[0].id}.`
    );
    const targetListRoute = currentUser.role === 'employee' ? 'tasks-my' : 'tasks-all';
    setViewingFoundation(false);
    setActiveRouteId(targetListRoute);
    syncBrowserHistory(targetListRoute, { taskId: null, foundation: false, replace: true });
  }

  function handleQuickCreateSubmit(payload: QuickCreatePayload) {
    if (!currentUser) return;
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const stamp = formatNowStamp();
    const reviewerId =
      dataset.employees.find((e) => e.id === payload.assigneeId)?.managerId ??
      activeEmployee?.managerId ??
      dataset.employees[0].id;
    const input: TaskFormInput = {
      title: payload.title,
      instructions: payload.title,
      departmentId: payload.departmentId,
      subDepartment: '',
      category: payload.category,
      taskType: 'Operational',
      priority: payload.priority,
      startDate: todayIso,
      dueDate: payload.dueDate,
      dueTime: '17:00',
      assignmentModel: 'single',
      assigneeId: payload.assigneeId,
      additionalAssigneeIds: [],
      reviewerId,
      approvalChain: ['Department Manager'],
      recurrenceFrequency: 'None',
      requiredEvidence: 'Written Summary',
      attachmentMeta: null,
      notes: '',
      dependsOnTaskIds: [],
    };
    const [created] = createTasksFromForm(input, actorId, dataset.tasks);
    if (!created) return;
    const stamped = { ...created, updatedAt: stamp };
    const next: DemoDataset = {
      ...dataset,
      tasks: [stamped, ...dataset.tasks],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: stamped.id,
          actorId,
          actorName,
          departmentId: stamped.departmentId,
          action: 'Task Created',
          detail: `Quick-created ${stamped.id}: ${stamped.title}.`,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, `Quick-created task ${stamped.id}.`);
    setSelectedTaskId(stamped.id);
    setViewingFoundation(false);
    setActiveRouteId('tasks-details');
    syncBrowserHistory('tasks-details', { taskId: stamped.id, foundation: false });
  }

  function handleQuickCreateOpenFullForm(prefill: Partial<QuickCreatePayload>) {
    const deptId =
      prefill.departmentId ?? activeEmployee?.departmentId ?? dataset.departments[0]?.id ?? '';
    const assigneeId =
      prefill.assigneeId ?? activeEmployee?.id ?? dataset.employees[0]?.id ?? '';
    setEditingTaskId(null);
    setTemplatePrefill({
      templateId: 'quick-create',
      input: {
        title: prefill.title ?? '',
        instructions: '',
        departmentId: deptId,
        subDepartment: '',
        category: prefill.category ?? 'Daily',
        taskType: 'Operational',
        priority: prefill.priority ?? 'Medium',
        startDate: todayIso,
        dueDate: prefill.dueDate ?? todayIso,
        dueTime: '17:00',
        assignmentModel: 'single',
        assigneeId,
        additionalAssigneeIds: [],
        reviewerId: activeEmployee?.managerId ?? dataset.employees[0]?.id ?? '',
        approvalChain: ['Department Manager'],
        recurrenceFrequency: 'None',
        requiredEvidence: 'Written Summary',
        attachmentMeta: null,
        notes: '',
        dependsOnTaskIds: [],
      },
    });
    setViewingFoundation(false);
    setActiveRouteId('tasks-create');
    syncBrowserHistory('tasks-create', { taskId: null, foundation: false });
  }

  function handleBulkTaskAction(selectedIds: string[], action: BulkTaskAction) {
    if (!currentUser) return;
    const actor = {
      id: activeEmployee?.id ?? dataset.employees[0].id,
      name: activeEmployee?.name ?? currentUser.name,
    };
    const res = applyBulkTaskAction(
      dataset.tasks,
      selectedIds,
      action,
      actor,
      dataset,
      formatNowStamp()
    );
    const next: DemoDataset = {
      ...dataset,
      tasks: res.updatedTasks,
      activities: [...res.activities, ...dataset.activities],
      notifications: [...res.notifications, ...dataset.notifications],
    };
    const suffix =
      res.skippedCount > 0
        ? ` (${res.skippedCount} skipped${res.skippedReasons[0] ? `: ${res.skippedReasons[0]}` : ''})`
        : '';
    if (res.updatedCount > 0) {
      captureUndoSnapshot(t('undo.bulkMsg', { count: res.updatedCount }));
    }
    persistDataset(next, `Updated ${res.updatedCount} task(s)${suffix}.`);
  }

  function handleImportTasks(importedTasks: TaskRecord[]) {
    if (!currentUser || importedTasks.length === 0) return;
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const stamp = formatNowStamp();
    captureUndoSnapshot(t('undo.importMsg', { count: importedTasks.length }));
    const next: DemoDataset = {
      ...dataset,
      tasks: [...importedTasks, ...dataset.tasks],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: importedTasks[0].id,
          actorId,
          actorName,
          departmentId: importedTasks[0].departmentId,
          action: 'Tasks Imported',
          detail: `Bulk imported ${importedTasks.length} task(s) via CSV/Excel.`,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, t('import.successBanner', { count: importedTasks.length }));
  }

  function handleExecuteHandover(fromEmployeeId: string, toEmployeeId: string, reason: string) {
    if (!currentUser) return;
    const actor = {
      id: activeEmployee?.id ?? dataset.employees[0].id,
      name: activeEmployee?.name ?? currentUser.name,
    };
    const res = applyAbsenceHandover(
      dataset.tasks,
      fromEmployeeId,
      toEmployeeId,
      reason,
      actor,
      dataset,
      formatNowStamp()
    );
    if (res.updatedCount === 0) {
      setFeedback({ type: 'error', message: 'No open tasks found to hand over.' });
      return;
    }
    const next: DemoDataset = {
      ...dataset,
      tasks: res.updatedTasks,
      activities: [...res.activities, ...dataset.activities],
      notifications: [...res.notifications, ...dataset.notifications],
    };
    persistDataset(next, `Handed over ${res.updatedCount} open task(s).`);
  }

  function handleAddSubtask(taskId: string, title: string) {
    const stamp = formatNowStamp();
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === taskId ? addSubtask(t, title, stamp) : t)),
    };
    persistDataset(next, `Added checklist item to ${taskId}.`);
  }

  function handleToggleSubtask(taskId: string, subtaskId: string) {
    if (!currentUser) return;
    const actor = {
      id: activeEmployee?.id ?? dataset.employees[0].id,
      name: activeEmployee?.name ?? currentUser.name,
    };
    const stamp = formatNowStamp();
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) =>
        t.id === taskId ? toggleSubtask(t, subtaskId, actor, stamp) : t
      ),
    };
    persistDataset(next, `Updated checklist on ${taskId}.`);
  }

  function handleRemoveSubtask(taskId: string, subtaskId: string) {
    const stamp = formatNowStamp();
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === taskId ? removeSubtask(t, subtaskId, stamp) : t)),
    };
    persistDataset(next, `Removed checklist item from ${taskId}.`);
  }

  function handleAddDependency(taskId: string, dependencyTaskId: string) {
    if (wouldCreateDependencyCycle(taskId, dependencyTaskId, dataset.tasks)) {
      setFeedback({
        type: 'error',
        message: 'Circular dependency detected — cannot link these tasks.',
      });
      return;
    }
    const stamp = formatNowStamp();
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const deps = Array.from(new Set([...(t.dependsOnTaskIds ?? []), dependencyTaskId]));
        return { ...t, dependsOnTaskIds: deps, updatedAt: stamp };
      }),
    };
    persistDataset(next, `Linked ${dependencyTaskId} as dependency of ${taskId}.`);
  }

  function handleRemoveDependency(taskId: string, dependencyTaskId: string) {
    const stamp = formatNowStamp();
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          dependsOnTaskIds: (t.dependsOnTaskIds ?? []).filter((id) => id !== dependencyTaskId),
          updatedAt: stamp,
        };
      }),
    };
    persistDataset(next, `Removed dependency ${dependencyTaskId} from ${taskId}.`);
  }

  function handleRequestExtension(taskId: string, newDueDate: string, reason: string) {
    if (!currentUser) return;
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const stamp = formatNowStamp();
    const res = requestDeadlineExtension(target, {
      requestedDueDate: newDueDate,
      reason,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      nowStamp: stamp,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error ?? 'Unable to request extension.' });
      return;
    }
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === taskId ? res.task : t)),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId,
          actorId: activeEmployee?.id ?? dataset.employees[0].id,
          actorName: activeEmployee?.name ?? currentUser.name,
          departmentId: target.departmentId,
          action: 'Extension Requested',
          detail: `Requested deadline extension to ${newDueDate}: ${reason}`,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, `Submitted extension request for ${taskId}.`);
  }

  function handleDecideExtension(
    taskId: string,
    requestId: string,
    decision: 'approved' | 'rejected',
    note: string
  ) {
    if (!currentUser) return;
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const stamp = formatNowStamp();
    const res = decideDeadlineExtension(target, {
      requestId,
      decision,
      note,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      nowStamp: stamp,
    });
    if (!res.ok) return;
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === taskId ? res.task : t)),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId,
          actorId: activeEmployee?.id ?? dataset.employees[0].id,
          actorName: activeEmployee?.name ?? currentUser.name,
          departmentId: target.departmentId,
          action: decision === 'approved' ? 'Extension Approved' : 'Extension Rejected',
          detail: `Deadline extension ${decision}${note.trim() ? `: ${note.trim()}` : ''}`,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, `Deadline extension ${decision} for ${taskId}.`);
  }

  /* Phase 14 — Intelligence, Operations & AI Preview Handlers */
  const canManageOpsNow = Boolean(
    currentUser &&
      ['director', 'super_admin', 'department_manager', 'team_leader'].includes(currentUser.role)
  );

  function handleUpdateOperations(next: OperationsStateRecord, toastMessage?: string) {
    saveOperationsState(next);
    setOperationsState(next);
    if (toastMessage) {
      setFeedback({ type: 'success', message: toastMessage });
    }
  }

  function mutateTaskIntelligence(
    taskId: string,
    updater: (task: TaskRecord, actorId: string, actorName: string, stamp: string) => TaskRecord,
    actionLabel: string,
    detail: string,
    toastMessage: string
  ) {
    if (!currentUser) return;
    const target = dataset.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const stamp = formatNowStamp();
    const updatedTask = updater(target, actorId, actorName, stamp);
    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === taskId ? updatedTask : t)),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId,
          actorId,
          actorName,
          departmentId: target.departmentId,
          action: actionLabel,
          detail,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    persistDataset(next, toastMessage);
  }

  function handleAcceptTask(taskId: string, note: string) {
    mutateTaskIntelligence(
      taskId,
      (task, actorId, actorName, stamp) =>
        recordTaskAcceptance(task, actorId, actorName, stamp, note),
      'Task Accepted',
      note.trim() ? `Accepted task: ${note.trim()}` : 'Assignee confirmed task acceptance.',
      `Task ${taskId} accepted.`
    );
  }

  function handleAddDelayReason(taskId: string, category: DelayReasonCategory, detail: string) {
    mutateTaskIntelligence(
      taskId,
      (task, actorId, actorName, stamp) =>
        appendDelayReason(task, category, detail, actorId, actorName, stamp),
      'Delay Reason Logged',
      `${category}: ${detail.trim()}`,
      `Delay reason logged on ${taskId}.`
    );
  }

  function handleAddWorkEvidence(taskId: string, label: string, reference: string) {
    mutateTaskIntelligence(
      taskId,
      (task, actorId, actorName, stamp) =>
        appendWorkEvidence(task, label, reference, actorId, actorName, stamp),
      'Work Evidence Added',
      `${label.trim()} (${reference.trim()})`,
      `Work evidence added to ${taskId}.`
    );
  }

  function handleRemoveWorkEvidence(taskId: string, evidenceId: string) {
    mutateTaskIntelligence(
      taskId,
      (task, _actorId, _actorName, stamp) => removeWorkEvidence(task, evidenceId, stamp),
      'Work Evidence Removed',
      `Removed work evidence item ${evidenceId}.`,
      `Work evidence removed from ${taskId}.`
    );
  }

  function handleAddManagementNote(taskId: string, body: string) {
    mutateTaskIntelligence(
      taskId,
      (task, actorId, actorName, stamp) =>
        appendManagementNote(task, body, actorId, actorName, stamp),
      'Management Review Note',
      body.trim(),
      `Management note saved on ${taskId}.`
    );
  }

  function handleToggleEmergency(taskId: string, nextEmergency: boolean, reason: string) {
    mutateTaskIntelligence(
      taskId,
      (task, _actorId, actorName, stamp) =>
        toggleEmergencyTaskMode(task, nextEmergency, reason, actorName, stamp),
      nextEmergency ? 'Emergency Mode Enabled' : 'Emergency Mode Cleared',
      nextEmergency ? reason.trim() : 'Cleared emergency task flag.',
      nextEmergency
        ? `${taskId} flagged as Emergency Mode.`
        : `Emergency Mode cleared for ${taskId}.`
    );
  }

  function handleApplySuggestedPriority(taskId: string, priority: TaskPriority) {
    mutateTaskIntelligence(
      taskId,
      (task, actorId, actorName, stamp) => ({
        ...task,
        priority,
        updatedAt: stamp,
        editHistory: [
          ...(task.editHistory ?? []),
          {
            id: `EDIT-${Date.now()}`,
            editorId: actorId,
            editorName: actorName,
            changedAt: stamp,
            reason: 'Applied Smart Priority suggestion',
            changes: [
              { field: 'priority', label: 'Priority', oldValue: task.priority, newValue: priority },
            ],
          },
        ],
      }),
      'Priority Updated',
      `Applied smart priority suggestion: ${priority}.`,
      `Priority updated to ${priority} for ${taskId}.`
    );
  }

  function handleDeleteTask(task: TaskRecord, reason?: string) {
    if (!currentUser || !canDeleteTaskNow) {
      setFeedback({
        type: 'error',
        message: 'Your current role does not have permission to cancel or archive tasks.',
      });
      return;
    }
    if (task.archived) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const stamp = formatNowStamp();
    const datePart = stamp.slice(0, 10);
    const timePart = stamp.slice(11, 16) || '00:00';
    const archiveNote =
      reason?.trim() || 'Cancelled / archived (permanent delete disabled to preserve history)';

    const nextTask: TaskRecord = {
      ...task,
      status: 'Closed But Incomplete',
      closedIncomplete: true,
      verifiedApproved: false,
      completedAt: undefined,
      closedById: actorId,
      closedByName: actorName,
      closedDate: datePart,
      closedTime: timePart,
      closureStatus: 'Closed But Incomplete',
      closureReason: archiveNote,
      archived: true,
      archivedAt: stamp,
      archivedByName: actorName,
      archiveReason: archiveNote,
      updatedAt: stamp,
      closureHistory: [
        {
          id: `CLS-${Date.now()}`,
          closedById: actorId,
          closedByName: actorName,
          closedDate: datePart,
          closedTime: timePart,
          closureStatus: 'Closed But Incomplete',
          closureReason: archiveNote,
        },
        ...(task.closureHistory ?? []),
      ],
    };

    const next: DemoDataset = {
      ...dataset,
      tasks: dataset.tasks.map((t) => (t.id === task.id ? nextTask : t)),
      activities: [
        {
          id: `ACT-${Date.now()}`,
          taskId: task.id,
          actorId,
          actorName,
          departmentId: task.departmentId,
          action: 'Task Cancelled / Archived',
          detail: `Archived ${task.id}: ${task.title} as Closed But Incomplete (history preserved). Reason: ${archiveNote}`,
          timestamp: stamp,
        },
        ...dataset.activities,
      ],
    };
    captureUndoSnapshot(t('undo.deletedMsg', { id: task.id }));
    persistDataset(next, `Cancelled / archived task ${task.id} (history preserved).`);
  }

  function handleWorkflowAction(
    taskId: string,
    action: TaskWorkflowAction,
    note: string
  ) {
    if (!currentUser) {
      return;
    }
    if (action === 'approve') {
      const targetTask = dataset.tasks.find((t) => t.id === taskId);
      if (targetTask) {
        const subCheck = canCompleteTaskWithSubtasks(targetTask);
        if (!subCheck.allowed) {
          setFeedback({
            type: 'error',
            message: `Complete all ${subCheck.remaining} remaining checklist item(s) before approving ${taskId}.`,
          });
          return;
        }
        const depCheck = getDependencyState(targetTask, dataset.tasks);
        if (depCheck.isBlocked) {
          setFeedback({
            type: 'error',
            message: `${taskId} is blocked by open dependency task(s): ${depCheck.blockingTasks
              .map((b) => b.id)
              .join(', ')}.`,
          });
          return;
        }
      }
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
      permissionMatrix,
      allowMultiLevelApproval: systemSettings.allowMultiLevelApproval,
      requireReturnReason: systemSettings.requireReturnReason,
    });
    if (!result.ok) {
      setFeedback({
        type: 'error',
        message: result.error ?? 'Could not complete workflow action.',
      });
      return;
    }
    captureUndoSnapshot(t('undo.workflowMsg', { id: taskId }));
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

  function handleAddComment(
    taskId: string,
    body: string,
    options?: AddTaskCommentOptions
  ): { ok: boolean; error?: string } {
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
      ...options,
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
        description: input.description?.trim() || undefined,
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
      description: input.description?.trim() || undefined,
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
    const target = dataset.recurringTemplates.find((r) => r.id === templateId);
    if (target) {
      const targetDept = dataset.departments.find((d) => d.id === target.departmentId);
      if (targetDept && !targetDept.active) {
        setFeedback({
          type: 'error',
          message: `Department "${targetDept.name}" is restricted and cannot receive new recurring tasks.`,
        });
        return;
      }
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

  function handleSaveTaskTemplate(
    input: TaskTemplateInput,
    editingTemplate?: TaskTemplateRecord | null
  ) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const currentList = getTaskTemplatesList(dataset);
    const nowStamp = formatNowStamp();

    if (editingTemplate) {
      const updatedTpl: TaskTemplateRecord = {
        ...editingTemplate,
        title: input.title.trim(),
        instructions: input.instructions.trim(),
        departmentId: input.departmentId,
        subDepartment: input.subDepartment.trim() || undefined,
        category: input.category,
        taskType: input.taskType,
        priority: input.priority,
        defaultAssigneeId: input.defaultAssigneeId,
        defaultReviewerId: input.defaultReviewerId,
        defaultDueTime: input.defaultDueTime,
        defaultOffsetDays: Math.max(0, Math.trunc(input.defaultOffsetDays)),
        approvalChain: input.approvalChain.length > 0 ? input.approvalChain : ['Department Manager'],
        requiredEvidence: input.requiredEvidence,
        checklistNote: input.checklistNote.trim() || undefined,
        active: input.active,
        updatedAt: nowStamp,
      };
      persistDataset(
        {
          ...dataset,
          taskTemplates: currentList.map((t) =>
            t.id === editingTemplate.id ? updatedTpl : t
          ),
          activities: [
            {
              id: `ACT-${Date.now()}`,
              actorId,
              actorName,
              departmentId: updatedTpl.departmentId,
              action: 'Task Template Updated',
              detail: `Updated reusable task template ${updatedTpl.id}: ${updatedTpl.title}.`,
              timestamp: nowStamp,
            },
            ...dataset.activities,
          ],
        },
        `Saved changes to task template ${editingTemplate.id}.`
      );
      return;
    }

    const newId = generateNextTaskTemplateId(currentList);
    const createdTpl: TaskTemplateRecord = {
      id: newId,
      title: input.title.trim(),
      instructions: input.instructions.trim(),
      departmentId: input.departmentId,
      subDepartment: input.subDepartment.trim() || undefined,
      category: input.category,
      taskType: input.taskType,
      priority: input.priority,
      defaultAssigneeId: input.defaultAssigneeId,
      defaultReviewerId: input.defaultReviewerId,
      defaultDueTime: input.defaultDueTime,
      defaultOffsetDays: Math.max(0, Math.trunc(input.defaultOffsetDays)),
      approvalChain: input.approvalChain.length > 0 ? input.approvalChain : ['Department Manager'],
      requiredEvidence: input.requiredEvidence,
      checklistNote: input.checklistNote.trim() || undefined,
      active: true,
      usageCount: 0,
      createdById: actorId,
      updatedAt: nowStamp,
    };
    persistDataset(
      {
        ...dataset,
        taskTemplates: [createdTpl, ...currentList],
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId,
            actorName,
            departmentId: createdTpl.departmentId,
            action: 'Task Template Created',
            detail: `Created reusable task template ${newId}: ${createdTpl.title}.`,
            timestamp: nowStamp,
          },
          ...dataset.activities,
        ],
      },
      `Created reusable task template ${newId}.`
    );
  }

  function handleToggleTaskTemplate(templateId: string) {
    if (!currentUser) {
      return;
    }
    const currentList = getTaskTemplatesList(dataset);
    const target = currentList.find((t) => t.id === templateId);
    if (!target) {
      return;
    }
    const nextActive = !target.active;
    const nowStamp = formatNowStamp();
    persistDataset(
      {
        ...dataset,
        taskTemplates: currentList.map((t) =>
          t.id === templateId ? { ...t, active: nextActive, updatedAt: nowStamp } : t
        ),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId: activeEmployee?.id ?? dataset.employees[0].id,
            actorName: activeEmployee?.name ?? currentUser.name,
            departmentId: target.departmentId,
            action: nextActive ? 'Task Template Resumed' : 'Task Template Paused',
            detail: `${target.id} (${target.title}) ${nextActive ? 'resumed' : 'paused'}.`,
            timestamp: nowStamp,
          },
          ...dataset.activities,
        ],
      },
      `${target.id} is now ${nextActive ? 'active' : 'paused'}.`
    );
  }

  function handleDuplicateTaskTemplate(templateId: string) {
    if (!currentUser) {
      return;
    }
    const currentList = getTaskTemplatesList(dataset);
    const target = currentList.find((t) => t.id === templateId);
    if (!target) {
      return;
    }
    const newId = generateNextTaskTemplateId(currentList);
    const nowStamp = formatNowStamp();
    const copy: TaskTemplateRecord = {
      ...target,
      id: newId,
      title: target.title.endsWith('(Copy)') ? target.title : `${target.title} (Copy)`,
      usageCount: 0,
      active: true,
      createdById: activeEmployee?.id ?? dataset.employees[0].id,
      updatedAt: nowStamp,
    };
    persistDataset(
      {
        ...dataset,
        taskTemplates: [copy, ...currentList],
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId: activeEmployee?.id ?? dataset.employees[0].id,
            actorName: activeEmployee?.name ?? currentUser.name,
            departmentId: copy.departmentId,
            action: 'Task Template Duplicated',
            detail: `Duplicated ${target.id} into ${newId}: ${copy.title}.`,
            timestamp: nowStamp,
          },
          ...dataset.activities,
        ],
      },
      `Duplicated ${target.id} as ${newId}.`
    );
  }

  function handleDeleteTaskTemplate(templateId: string) {
    if (!currentUser) {
      return;
    }
    const currentList = getTaskTemplatesList(dataset);
    const target = currentList.find((t) => t.id === templateId);
    if (!target) {
      return;
    }
    persistDataset(
      {
        ...dataset,
        taskTemplates: currentList.filter((t) => t.id !== templateId),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            actorId: activeEmployee?.id ?? dataset.employees[0].id,
            actorName: activeEmployee?.name ?? currentUser.name,
            departmentId: target.departmentId,
            action: 'Task Template Deleted',
            detail: `Deleted reusable task template ${target.id}: ${target.title}.`,
            timestamp: formatNowStamp(),
          },
          ...dataset.activities,
        ],
      },
      `Deleted task template ${target.id}.`
    );
  }

  function handleGenerateFromTaskTemplate(
    templateId: string,
    overrides: {
      assigneeId: string;
      reviewerId: string;
      dueDate: string;
      dueTime: string;
    }
  ): { ok: boolean; error?: string } {
    if (!currentUser) {
      return { ok: false, error: 'Please sign in to create a task.' };
    }
    const result = generateTaskFromReusableTemplate(dataset, {
      templateId,
      actorId: activeEmployee?.id ?? dataset.employees[0].id,
      actorName: activeEmployee?.name ?? currentUser.name,
      todayIso,
      timestamp: formatNowStamp(),
      overrideAssigneeId: overrides.assigneeId,
      overrideReviewerId: overrides.reviewerId,
      overrideDueDate: overrides.dueDate,
      overrideDueTime: overrides.dueTime,
    });
    if (!result.ok) {
      const errorMsg = result.error ?? 'Could not create task from template.';
      setFeedback({
        type: 'error',
        message: errorMsg,
      });
      return { ok: false, error: errorMsg };
    }
    persistDataset(
      result.dataset,
      `Created task ${result.createdTaskId} from reusable template ${templateId}.`
    );
    return { ok: true };
  }

  function handleOpenTemplateInTaskForm(
    template: TaskTemplateRecord,
    overrides: {
      assigneeId: string;
      reviewerId: string;
      dueDate: string;
      dueTime: string;
    }
  ) {
    const prefillInput = buildTaskFormInputFromTemplate(template, {
      todayIso,
      overrideAssigneeId: overrides.assigneeId,
      overrideReviewerId: overrides.reviewerId,
      overrideDueDate: overrides.dueDate,
      overrideDueTime: overrides.dueTime,
    });
    setEditingTaskId(null);
    setTemplatePrefill({ templateId: template.id, input: prefillInput });
    setTaskFormDirty(false);
    setFeedback(null);
    setViewingFoundation(false);
    setActiveRouteId('tasks-create');
    syncBrowserHistory('tasks-create', { taskId: null, foundation: false });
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

  function handleImportEmployees(newEmployees: EmployeeRecord[]) {
    if (!currentUser || newEmployees.length === 0) {
      return;
    }
    const nextDataset = applyBulkEmployeeImport(
      dataset,
      newEmployees,
      activeEmployee?.id ?? dataset.employees[0].id,
      activeEmployee?.name ?? currentUser.name,
      formatNowStamp()
    );
    persistDataset(
      nextDataset,
      `Imported ${newEmployees.length} employee record(s) from CSV.`
    );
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
      permissionMatrix,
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
      permissionMatrix,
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

  function updateChannelState(
    updater: (prev: NotificationChannelState) => NotificationChannelState
  ) {
    setChannelState((prev) => {
      const next = updater(prev);
      saveNotificationChannelState(next);
      return next;
    });
  }

  function handleUpdateGmailConfig(patch: Partial<GmailChannelConfig>) {
    updateChannelState((prev) => ({
      ...prev,
      gmail: { ...prev.gmail, ...patch },
    }));
  }

  function handleUpdateWhatsAppConfig(patch: Partial<WhatsAppChannelConfig>) {
    updateChannelState((prev) => ({
      ...prev,
      whatsapp: { ...prev.whatsapp, ...patch },
    }));
  }

  function handleToggleTemplateStatus(templateId: string) {
    updateChannelState((prev) => ({
      ...prev,
      templates: prev.templates.map((tpl) =>
        tpl.id === templateId
          ? { ...tpl, status: tpl.status === 'approved_demo' ? 'paused' : 'approved_demo' }
          : tpl
      ),
    }));
  }

  function handleUpdateConsent(employeeId: string, consent: WhatsAppConsentStatus) {
    updateChannelState((prev) => ({
      ...prev,
      consents: { ...prev.consents, [employeeId]: consent },
    }));
  }

  function handleToggleEventChannel(
    eventType: NotificationEventType,
    channel: 'in_app' | 'gmail' | 'whatsapp',
    enabled: boolean
  ) {
    updateChannelState((prev) => ({
      ...prev,
      eventChannels: {
        ...prev.eventChannels,
        [eventType]: {
          ...prev.eventChannels[eventType],
          [channel]: enabled,
        },
      },
    }));
  }

  function handleSimulateSend(params: {
    eventType: NotificationEventType;
    recipientId: string;
    task?: TaskRecord;
    subjectOrTemplate?: string;
    channels: ('in_app' | 'gmail' | 'whatsapp')[];
  }) {
    const recipient = dataset.employees.find((e) => e.id === params.recipientId);
    if (!recipient) {
      return;
    }
    const result = dispatchNotificationAcrossChannels(channelState, {
      eventType: params.eventType,
      recipient,
      task: params.task,
      subjectOrTemplate: params.subjectOrTemplate,
      channels: params.channels,
      timestamp: formatNowStamp(),
    });
    setChannelState(result.nextState);
    saveNotificationChannelState(result.nextState);

    const parts: string[] = [];
    if (result.succeededChannels.length > 0) {
      parts.push(`Demo logged: ${result.succeededChannels.join(', ')}`);
    }
    if (result.failedChannels.length > 0) {
      parts.push(`Simulated fail: ${result.failedChannels.join(', ')}`);
    }
    if (result.blockedChannels.length > 0) {
      parts.push(`Blocked: ${result.blockedChannels.join(', ')}`);
    }
    setFeedback({
      type: result.failedChannels.length > 0 && result.succeededChannels.length === 0 ? 'error' : 'success',
      message: `${parts.join(' · ') || 'No enabled channels'}. (Demo / Not Sent)`,
    });
  }

  function handleRetryDelivery(deliveryId: string) {
    const result = retryDeliveryRecord(channelState, deliveryId, formatNowStamp());
    if (!result.updated) {
      return;
    }
    setChannelState(result.nextState);
    saveNotificationChannelState(result.nextState);
    const ok = result.updated.status === 'demo_preview' || result.updated.status === 'delivered_local';
    setFeedback({
      type: ok ? 'success' : 'error',
      message: ok
        ? `Retry succeeded for ${result.updated.channel} (Demo / Not Sent).`
        : result.updated.errorDetail ?? 'Retry failed.',
    });
  }

  function handleRetryAllFailed(channel?: 'in_app' | 'gmail' | 'whatsapp') {
    const result = retryAllFailedDeliveries(channelState, formatNowStamp(), channel);
    if (result.retriedCount === 0) {
      return;
    }
    setChannelState(result.nextState);
    saveNotificationChannelState(result.nextState);
    setFeedback({
      type: 'success',
      message: `Retried ${result.retriedCount} delivery record${result.retriedCount === 1 ? '' : 's'} (Demo / Not Sent).`,
    });
  }

  function handleToggleEscalation(ruleId: string, active: boolean) {
    updateChannelState((prev) => ({
      ...prev,
      escalationRules: prev.escalationRules.map((rule) =>
        rule.id === ruleId ? { ...rule, active } : rule
      ),
    }));
  }

  function handleAddEscalation(rule: Omit<EscalationRuleRecord, 'id'>) {
    const newRule: EscalationRuleRecord = {
      ...rule,
      id: `ESC-${Date.now()}`,
    };
    updateChannelState((prev) => ({
      ...prev,
      escalationRules: [...prev.escalationRules, newRule],
    }));
    setFeedback({ type: 'success', message: `Escalation rule "${newRule.name}" saved.` });
  }

  function handleRemoveEscalation(ruleId: string) {
    updateChannelState((prev) => ({
      ...prev,
      escalationRules: prev.escalationRules.filter((rule) => rule.id !== ruleId),
    }));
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
    setViewingFoundation(false);
    setActiveRouteId('tasks-details');
    syncBrowserHistory('tasks-details', { taskId: target.id, foundation: false });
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
    return (
      <FoundationArchive
        onBack={() => {
          if (typeof window !== 'undefined' && historyIndexRef.current > 0) {
            window.history.back();
            return;
          }
          performNavigate(activeRouteId, { replace: true, foundation: false });
        }}
      />
    );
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
  const myReviewCount = getApprovalTasksForRoute(
    dataset.tasks,
    'approvals-my-reviews',
    currentUser.role,
    activeActorId,
    activeEmployee
  ).length;
  const pendingApprovalCount =
    currentUser.role === 'employee'
      ? 0
      : getApprovalTasksForRoute(
          dataset.tasks,
          'approvals-pending',
          currentUser.role,
          activeActorId,
          activeEmployee
        ).length;

  return (
    <AppShell
      currentUser={currentUser}
      visibleGroups={visibleGroups}
      activeGroup={activeMatch.group}
      activeItem={activeMatch.item}
      activeTitleOverride={
        routeId === 'tasks-create' && editingTask ? t('tasks.form.editTitle') : undefined
      }
      notifications={userNotifications}
      unreadNotificationCount={unreadNotificationCount}
      pendingApprovalCount={pendingApprovalCount}
      myReviewCount={myReviewCount}
      onNavigate={handleNavigate}
      onOpenNotificationTask={handleOpenNotificationTask}
      onMarkNotificationRead={handleToggleNotificationRead}
      onMarkAllNotificationsRead={() => handleMarkAllNotificationsRead('mine')}
      onSwitchUser={handleSwitchUser}
      onSignOut={handleSignOut}
      onSimulateSessionExpiry={handleSimulateSessionExpiry}
      onOpenFoundation={handleOpenFoundation}
      searchableTasks={getAuthorisedTasksForRole(dataset.tasks, currentUser.role, activeEmployee)}
      searchableEmployees={dataset.employees}
      searchableDepartments={dataset.departments}
      canQuickCreate={canCreateTaskNow}
      savedDraftCount={savedDraftCount}
      onQuickCreate={() => {
        setQuickCreateInitialTitle(undefined);
        setQuickCreateOpen(true);
      }}
      onOpenOperationsHub={() => setOperationsHubOpen(true)}
      onOpenPreferences={() => setPrefsOpen(true)}
      onOpenShortcuts={() => setShortcutsOpen(true)}
      defaultSidebarCollapsed={userPrefs.sidebarDefaultCollapsed}
      onOpenSearchTask={handleViewTask}
      onOpenSearchEmployee={() => handleNavigate('org-employees')}
      onOpenSearchDepartment={(dept) => {
        setOrgDepartmentFilter(dept.id);
        handleNavigate('org-employees');
      }}
    >
      {crossTabConflict && (
        <div
          role="alert"
          className="anim-banner-enter mb-4 flex items-center justify-between gap-3 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-4 py-2.5 text-xs text-[#7A3B08]"
        >
          <span>{t('p15.conflict.banner')}</span>
          <button
            type="button"
            aria-label="Dismiss conflict notice"
            onClick={() => setCrossTabConflict(false)}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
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
        <>
          {userPrefs.showRecentAndPinnedOnDashboard && (
            <QuickAccessRail
              tasks={getAuthorisedTasksForRole(dataset.tasks, currentUser.role, activeEmployee)}
              pinnedIds={userPrefs.pinnedTaskIds}
              recentIds={userPrefs.recentTaskIds}
              onViewTask={handleViewTask}
              onTogglePin={handleTogglePinTask}
            />
          )}
          <DashboardRouter
            routeId={routeId}
            currentUser={currentUser}
            dataset={dataset}
            todayIso={todayIso}
            onNavigate={handleNavigate}
            onViewTask={handleViewTask}
          />
        </>
      ) : routeId === 'tasks-create' ? (
        <TaskForm
          key={editingTask?.id ?? (templatePrefill ? `tpl-${templatePrefill.templateId}` : 'new')}
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          editingTask={editingTask}
          initialTemplateInput={templatePrefill?.input ?? null}
          sourceTemplateId={templatePrefill?.templateId ?? null}
          currentUserId={currentUser.id}
          onSave={handleSaveTask}
          onDirtyChange={setTaskFormDirty}
          onDraftsChange={refreshDraftCount}
          onCancel={() => {
            setEditingTaskId(null);
            setTemplatePrefill(null);
            setTaskFormDirty(false);
            handleGoBack(fallbackListRoute);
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
          canDelete={canDeleteTaskNow}
          permissionMatrix={permissionMatrix}
          allowMultiLevelApproval={systemSettings.allowMultiLevelApproval}
          requireReturnReason={systemSettings.requireReturnReason}
          onSelectTask={handleViewTask}
          onBack={() => handleGoBack(fallbackListRoute)}
          onEdit={handleEditTask}
          onDuplicate={handleDuplicateTask}
          onDelete={handleDeleteTask}
          onWorkflowAction={handleWorkflowAction}
          onUpdateProgress={handleUpdateProgress}
          onAddComment={handleAddComment}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={handleRemoveAttachment}
          onAddSubtask={handleAddSubtask}
          onToggleSubtask={handleToggleSubtask}
          onRemoveSubtask={handleRemoveSubtask}
          onAddDependency={handleAddDependency}
          onRemoveDependency={handleRemoveDependency}
          onRequestExtension={handleRequestExtension}
          onDecideExtension={handleDecideExtension}
          canManageOps={canManageOpsNow}
          onAcceptTask={handleAcceptTask}
          onAddDelayReason={handleAddDelayReason}
          onAddWorkEvidence={handleAddWorkEvidence}
          onRemoveWorkEvidence={handleRemoveWorkEvidence}
          onAddManagementNote={handleAddManagementNote}
          onToggleEmergency={handleToggleEmergency}
          onApplySuggestedPriority={handleApplySuggestedPriority}
          isPinned={selectedTask ? userPrefs.pinnedTaskIds.includes(selectedTask.id) : false}
          onTogglePin={handleTogglePinTask}
        />
      ) : routeId === 'planning-recurring' ? (
        <RecurringTasksView
          dataset={dataset}
          todayIso={todayIso}
          activeEmployeeId={activeEmployee?.id}
          onSaveTemplate={handleSaveTemplate}
          onToggleTemplate={handleToggleTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onGenerateNow={handleGenerateFromTemplate}
          onOpenTask={handleViewTask}
          onSaveTaskTemplate={handleSaveTaskTemplate}
          onToggleTaskTemplate={handleToggleTaskTemplate}
          onDuplicateTaskTemplate={handleDuplicateTaskTemplate}
          onDeleteTaskTemplate={handleDeleteTaskTemplate}
          onGenerateFromTaskTemplate={handleGenerateFromTaskTemplate}
          onOpenTemplateInTaskForm={handleOpenTemplateInTaskForm}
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
          permissionMatrix={permissionMatrix}
          allowMultiLevelApproval={systemSettings.allowMultiLevelApproval}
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
          onImportEmployees={handleImportEmployees}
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
          permissionMatrix={permissionMatrix}
          allowMultiLevelApproval={systemSettings.allowMultiLevelApproval}
          requireReturnReason={systemSettings.requireReturnReason}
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
          scoringConfig={systemSettings.performanceScoring}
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
          actorName={activeEmployee?.name ?? currentUser.name}
          timestamp={formatNowStamp()}
          unreadCount={unreadNotificationCount}
          todayIso={todayIso}
          onNavigate={handleNavigate}
          onOpenTask={handleViewTask}
          onAddComment={handleAddComment}
          onAddAttachment={handleAddAttachment}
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
          channelState={channelState}
          onUpdatePref={handleUpdateNotificationPref}
          onUpdateGmailConfig={handleUpdateGmailConfig}
          onUpdateWhatsAppConfig={handleUpdateWhatsAppConfig}
          onToggleTemplateStatus={handleToggleTemplateStatus}
          onUpdateConsent={handleUpdateConsent}
          onToggleEventChannel={handleToggleEventChannel}
          onSimulateSend={handleSimulateSend}
          onRetryDelivery={handleRetryDelivery}
          onRetryAllFailed={handleRetryAllFailed}
          onToggleEscalation={handleToggleEscalation}
          onAddEscalation={handleAddEscalation}
          onRemoveEscalation={handleRemoveEscalation}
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
          userPrefs={userPrefs}
          onUpdateUserPrefs={handleUpdateUserPrefs}
        />
      ) : routeId === 'system-data' ? (
        <SystemDataStatusView
          dataset={dataset}
          operationsState={operationsState}
          escalationRules={channelState.escalationRules}
          todayIso={todayIso}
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
          onOpenFoundation={handleOpenFoundation}
          onOpenPreferences={() => setPrefsOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      ) : isTaskListRoute && taskViewMeta ? (
        <TaskListView
          key={routeId}
          title={taskViewMeta.title}
          subtitle={taskViewMeta.subtitle}
          tasks={tasksForCurrentList}
          dataset={dataset}
          todayIso={todayIso}
          currentUserId={currentUser.id}
          hideCategoryFilter={taskViewMeta.hideCategory}
          canCreateTask={canCreateTaskNow}
          canDeleteTask={canDeleteTaskNow}
          canEditTask={checkCanEditTask}
          onCreateTask={handleOpenCreateTask}
          onViewTask={handleViewTask}
          onEditTask={handleEditTask}
          onDuplicateTask={handleDuplicateTask}
          onDeleteTask={handleDeleteTask}
          onBulkAction={handleBulkTaskAction}
          onImportTasks={handleImportTasks}
          onOpenWorkloadHub={() => setWorkloadHubOpen(true)}
        />
      ) : (
        <ModulePlaceholder
          group={activeMatch.group}
          item={activeMatch.item}
          onNavigate={handleNavigate}
          onOpenFoundation={handleOpenFoundation}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingLeaveTarget)}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes in the task form. Leaving this screen will discard those edits."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        tone="warning"
        onConfirm={() => {
          const target = pendingLeaveTarget;
          setPendingLeaveTarget(null);
          if (target) {
            performNavigate(target.routeId, {
              taskId: target.taskId,
              foundation: target.foundation,
              replace: target.replace,
            });
          }
        }}
        onClose={() => setPendingLeaveTarget(null)}
      />

      <QuickCreateModal
        open={quickCreateOpen}
        dataset={dataset}
        todayIso={todayIso}
        defaultDepartmentId={activeEmployee?.departmentId}
        defaultAssigneeId={activeEmployee?.id}
        initialTitle={quickCreateInitialTitle}
        onClose={() => {
          setQuickCreateOpen(false);
          setQuickCreateInitialTitle(undefined);
        }}
        onSubmit={handleQuickCreateSubmit}
        onOpenFullForm={handleQuickCreateOpenFullForm}
      />

      <WorkloadEscalationsModal
        open={workloadHubOpen}
        dataset={dataset}
        tasks={getAuthorisedTasksForRole(dataset.tasks, currentUser.role, activeEmployee)}
        todayIso={todayIso}
        onClose={() => setWorkloadHubOpen(false)}
        onExecuteHandover={handleExecuteHandover}
        onOpenTask={(targetId) => {
          const found = dataset.tasks.find((item) => item.id === targetId);
          if (found) handleViewTask(found);
        }}
      />

      <OperationsAndAiHubModal
        open={operationsHubOpen}
        dataset={dataset}
        scopedTasks={getAuthorisedTasksForRole(dataset.tasks, currentUser.role, activeEmployee)}
        operationsState={operationsState}
        todayIso={todayIso}
        timestamp={formatNowStamp()}
        currentUserId={currentUser.id}
        currentUserName={activeEmployee?.name ?? currentUser.name}
        currentUserDepartmentId={activeEmployee?.departmentId}
        canManageOps={canManageOpsNow}
        onClose={() => setOperationsHubOpen(false)}
        onUpdateOperations={handleUpdateOperations}
        onOpenTask={(targetId) => {
          const found = dataset.tasks.find((item) => item.id === targetId);
          if (found) handleViewTask(found);
        }}
      />

      <PersonalPreferencesModal
        open={prefsOpen}
        prefs={userPrefs}
        onChange={handleUpdateUserPrefs}
        onClose={() => setPrefsOpen(false)}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        shortcutsEnabled={userPrefs.shortcutsEnabled}
        onToggleShortcutsEnabled={(enabled) =>
          handleUpdateUserPrefs({ ...userPrefs, shortcutsEnabled: enabled })
        }
        onClose={() => setShortcutsOpen(false)}
      />

      {undoSnapshot && (
        <UndoToast
          key={undoSnapshot.id}
          message={undoSnapshot.message}
          onUndo={handleUndo}
          onDismiss={() => setUndoSnapshot(null)}
        />
      )}
    </AppShell>
  );
}
