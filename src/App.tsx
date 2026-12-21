import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { APP_NAVIGATION } from './constants/navigation';
import { DEMO_USERS } from './constants/demoUsers';
import { createDemoDataset } from './data/demoDataset';
import type {
  DemoDataset,
  DemoUser,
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
  applyTaskUpdate,
  createTasksFromForm,
  getAuthorisedTasksForRole,
  getTasksForRoute,
  loadDatasetFromStorage,
  saveDatasetToStorage,
  type TaskFormInput,
} from './utils/tasks';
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

  function handleNavigate(routeId: string) {
    if (TASK_LIST_ROUTE_IDS.has(routeId)) {
      setLastTaskListRoute(routeId);
    }
    if (routeId === 'tasks-create') {
      setEditingTaskId(null);
    }
    setActiveRouteId(routeId);
  }

  function handleLoginSuccess(user: DemoUser, rememberMe: boolean) {
    saveSession(user, rememberMe);
    setSessionExpired(false);
    setCurrentUser(user);
    setActiveRouteId(getDefaultRouteForRole(user.role));
    setViewingFoundation(false);
    setFeedback(null);
  }

  function handleSwitchUser(user: DemoUser) {
    const remembered = loadSavedSession() !== null;
    saveSession(user, remembered);
    setCurrentUser(user);
    setActiveRouteId(getDefaultRouteForRole(user.role));
    setEditingTaskId(null);
    setFeedback(null);
  }

  function handleSignOut() {
    clearSession();
    setSessionExpired(false);
    setCurrentUser(null);
    setViewingFoundation(false);
    setFeedback(null);
  }

  function handleSimulateSessionExpiry() {
    clearSession();
    setSessionExpired(true);
    setCurrentUser(null);
    setViewingFoundation(false);
    setFeedback(null);
  }

  function handleOpenCreateTask() {
    setEditingTaskId(null);
    setActiveRouteId('tasks-create');
  }

  function handleViewTask(task: TaskRecord) {
    setSelectedTaskId(task.id);
    setActiveRouteId('tasks-details');
  }

  function handleEditTask(task: TaskRecord) {
    setEditingTaskId(task.id);
    setActiveRouteId('tasks-create');
  }

  function handleSaveTask(input: TaskFormInput, existing?: TaskRecord | null) {
    if (!currentUser) {
      return;
    }
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;

    if (existing) {
      const updated = applyTaskUpdate(existing, input);
      const next: DemoDataset = {
        ...dataset,
        tasks: dataset.tasks.map((t) => (t.id === existing.id ? updated : t)),
        activities: [
          {
            id: `ACT-${Date.now()}`,
            taskId: existing.id,
            actorId,
            actorName,
            departmentId: updated.departmentId,
            action: 'Task Updated',
            detail: `Updated ${existing.id}: ${updated.title}.`,
            timestamp: formatNowStamp(),
          },
          ...dataset.activities,
        ],
      };
      persistDataset(next, `Saved changes to ${existing.id}.`);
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
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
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
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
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
    const actorId = activeEmployee?.id ?? dataset.employees[0].id;
    const actorName = activeEmployee?.name ?? currentUser.name;
    const next = removeTaskAttachment(dataset, {
      taskId,
      attachmentId,
      actorId,
      actorName,
      timestamp: formatNowStamp(),
    });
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

  return (
    <AppShell
      currentUser={currentUser}
      visibleGroups={visibleGroups}
      activeGroup={activeMatch.group}
      activeItem={activeMatch.item}
      onNavigate={handleNavigate}
      onSwitchUser={handleSwitchUser}
      onSignOut={handleSignOut}
      onSimulateSessionExpiry={handleSimulateSessionExpiry}
      onOpenFoundation={() => setViewingFoundation(true)}
    >
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-brand-green/25 bg-brand-green-soft text-brand-green-text'
              : 'border-red-200 bg-red-50 text-status-danger'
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
        />
      ) : routeId === 'tasks-create' ? (
        <TaskForm
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          editingTask={editingTask}
          onSave={handleSaveTask}
          onCancel={() => {
            setEditingTaskId(null);
            setActiveRouteId(fallbackListRoute);
          }}
        />
      ) : routeId === 'tasks-details' ? (
        <TaskWorkspace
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
          onSelectTask={handleViewTask}
          onBack={() => setActiveRouteId(fallbackListRoute)}
          onEdit={handleEditTask}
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
          actorId={activeEmployee?.id ?? dataset.employees[0].id}
          todayIso={todayIso}
          onViewTask={handleViewTask}
          onWorkflowAction={handleWorkflowAction}
        />
      ) : routeId === 'activity-task' ? (
        <TaskHistoryView dataset={dataset} onViewTask={handleViewTask} />
      ) : isTaskListRoute && taskViewMeta ? (
        <TaskListView
          title={taskViewMeta.title}
          subtitle={taskViewMeta.subtitle}
          tasks={tasksForCurrentList}
          dataset={dataset}
          todayIso={todayIso}
          hideCategoryFilter={taskViewMeta.hideCategory}
          onCreateTask={handleOpenCreateTask}
          onViewTask={handleViewTask}
          onEditTask={handleEditTask}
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
    </AppShell>
  );
}
