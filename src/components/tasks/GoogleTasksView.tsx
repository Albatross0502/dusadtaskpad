import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Edit3,
  Link2,
  ListTodo,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getInMemoryCompanyToken, hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  createGoogleTaskApi,
  fetchGoogleTaskItems,
  fetchGoogleTaskLinks,
  fetchGoogleTaskLists,
  fetchGoogleTasksAuditLogs,
  fetchGoogleTasksStatus,
  publishTaskpadTaskToGoogleApi,
  retryGoogleTaskLinkApi,
  saveGoogleTasksPolicy,
  updateGoogleTaskApi,
  type GoogleTasksAuditLogItem,
  type GoogleTasksStatusResponse,
} from '../../lib/google/googleTasksClient';
import type { DemoDataset, DemoUser, TaskRecord } from '../../types/domain';
import {
  canPublishTaskToGoogle,
  createDefaultGoogleTasksPolicy,
  filterGoogleTasks,
  type GoogleTaskItem,
  type GoogleTaskLinkRecord,
  type GoogleTaskListSummary,
  type GoogleTasksPolicyConfig,
  type GoogleTasksStatusFilter,
} from '../../utils/googleTasksIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { GoogleTasksAccessPanel } from './GoogleTasksAccessPanel';

interface GoogleTasksViewProps {
  dataset: DemoDataset;
  authorisedTasks: readonly TaskRecord[];
  currentUser: DemoUser;
  onViewTask?: (taskId: string) => void;
}

export function GoogleTasksView({
  dataset,
  authorisedTasks,
  currentUser,
  onViewTask,
}: GoogleTasksViewProps) {
  const isSuperAdmin = currentUser.role === 'super_admin';
  const isAdminViewer = isSuperAdmin || currentUser.role === 'director';
  const hasLiveSession = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<GoogleTasksStatusResponse | null>(null);
  const [lists, setLists] = useState<GoogleTaskListSummary[]>([]);
  const [selectedListId, setSelectedListId] = useState('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [links, setLinks] = useState<GoogleTaskLinkRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<GoogleTasksAuditLogItem[]>([]);

  const [activeTab, setActiveTab] = useState<'google' | 'publish'>('google');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GoogleTasksStatusFilter>('all');
  const [showAccessPanel, setShowAccessPanel] = useState(false);

  const [loading, setLoading] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'amber' | 'rose' | 'green'; text: string } | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<GoogleTaskItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formSaving, setFormSaving] = useState(false);

  const perms = status?.permissions ?? {
    view: true,
    create: isSuperAdmin,
    edit: isAdminViewer || currentUser.role === 'department_manager',
    complete: isAdminViewer || currentUser.role === 'department_manager' || currentUser.role === 'team_leader',
    publish: isAdminViewer || currentUser.role === 'department_manager',
    retry: isAdminViewer,
  };

  const loadTasksForList = useCallback(
    async (listId: string, q?: string, filter?: GoogleTasksStatusFilter) => {
      if (!listId) {
        setTasks([]);
        return;
      }
      const res = await fetchGoogleTaskItems({
        listId,
        query: q,
        statusFilter: filter ?? 'all',
      });
      if (res.ok) {
        setTasks(res.tasks);
      } else {
        setTasks([]);
        if (res.message) setNotice({ tone: 'amber', text: res.message });
      }
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    if (!hasLiveSession) {
      setStatus(null);
      setLists([]);
      setTasks([]);
      setLinks([]);
      setAuditLogs([]);
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      const s = await fetchGoogleTasksStatus();
      setStatus(s);
      const linkList = await fetchGoogleTaskLinks();
      setLinks(linkList);
      if (isAdminViewer) {
        const audit = await fetchGoogleTasksAuditLogs();
        setAuditLogs(audit);
      }
      if (!s?.backendReady) {
        setLists([]);
        setTasks([]);
        return;
      }
      const listsRes = await fetchGoogleTaskLists();
      if (listsRes.ok) {
        setLists(listsRes.lists);
        const nextList =
          (selectedListId && listsRes.lists.some((l) => l.id === selectedListId) && selectedListId) ||
          (s.defaultPublishListId &&
            listsRes.lists.some((l) => l.id === s.defaultPublishListId) &&
            s.defaultPublishListId) ||
          listsRes.lists[0]?.id ||
          '';
        setSelectedListId(nextList);
        if (nextList) {
          await loadTasksForList(nextList, searchQuery, statusFilter);
        }
      } else {
        setLists([]);
        setTasks([]);
        if (listsRes.message) setNotice({ tone: 'amber', text: listsRes.message });
      }
    } finally {
      setLoading(false);
    }
  }, [hasLiveSession, isAdminViewer, loadTasksForList, searchQuery, selectedListId, statusFilter]);

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLiveSession, currentUser.id]);

  const filteredGoogleTasks = useMemo(
    () => filterGoogleTasks(tasks, { query: searchQuery, statusFilter }),
    [tasks, searchQuery, statusFilter]
  );

  const linkByTaskpadId = useMemo(() => {
    const map = new Map<string, GoogleTaskLinkRecord>();
    for (const link of links) {
      map.set(link.taskpadTaskId, link);
    }
    return map;
  }, [links]);

  const publishableTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...authorisedTasks]
      .sort((a, b) => Number(b.verifiedApproved) - Number(a.verifiedApproved))
      .filter((t) => {
        if (!q) return true;
        return (
          t.id.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          (t.departmentId ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 50);
  }, [authorisedTasks, searchQuery]);

  function openCreateModal() {
    setEditingTask(null);
    setFormTitle('');
    setFormNotes('');
    setFormDueDate('');
    setModalOpen(true);
  }

  function openEditModal(item: GoogleTaskItem) {
    setEditingTask(item);
    setFormTitle(item.title);
    setFormNotes(item.notes ?? '');
    setFormDueDate(item.due ?? '');
    setModalOpen(true);
  }

  async function handleSubmitTaskForm(e: FormEvent) {
    e.preventDefault();
    const targetListId = editingTask?.listId || selectedListId || status?.defaultPublishListId || '';
    if (!targetListId) {
      setNotice({ tone: 'amber', text: 'Select or authorize a Google Task list first.' });
      return;
    }
    setFormSaving(true);
    setNotice(null);
    try {
      if (editingTask) {
        const res = await updateGoogleTaskApi(editingTask.id, {
          listId: targetListId,
          title: formTitle,
          notes: formNotes,
          dueDate: formDueDate || null,
        });
        if (!res.ok) {
          setNotice({ tone: 'rose', text: res.message || 'Could not update Google Task.' });
          return;
        }
        setNotice({ tone: 'green', text: 'Google Task updated safely.' });
      } else {
        const res = await createGoogleTaskApi({
          listId: targetListId,
          title: formTitle,
          notes: formNotes,
          dueDate: formDueDate || null,
        });
        if (!res.ok) {
          setNotice({ tone: 'rose', text: res.message || 'Could not create Google Task.' });
          return;
        }
        setNotice({ tone: 'green', text: 'Google Task created.' });
      }
      setModalOpen(false);
      await loadTasksForList(targetListId, searchQuery, statusFilter);
      if (isAdminViewer) setAuditLogs(await fetchGoogleTasksAuditLogs());
    } finally {
      setFormSaving(false);
    }
  }

  async function handleToggleComplete(item: GoogleTaskItem) {
    if (!perms.complete) return;
    setBusyTaskId(item.id);
    setNotice(null);
    try {
      const nextStatus = item.status === 'completed' ? 'needsAction' : 'completed';
      const res = await updateGoogleTaskApi(item.id, { listId: item.listId, status: nextStatus });
      if (!res.ok) {
        setNotice({ tone: 'rose', text: res.message || 'Unable to update task completion.' });
        return;
      }
      setNotice({
        tone: 'green',
        text:
          nextStatus === 'completed'
            ? 'Google Task marked completed. Official TASKPAD approvals remain unchanged.'
            : 'Google Task reopened as pending.',
      });
      await loadTasksForList(item.listId, searchQuery, statusFilter);
      setLinks(await fetchGoogleTaskLinks());
      if (isAdminViewer) setAuditLogs(await fetchGoogleTasksAuditLogs());
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handlePublishTask(task: TaskRecord) {
    const targetListId = selectedListId || status?.defaultPublishListId || '';
    if (!targetListId) {
      setNotice({
        tone: 'amber',
        text: isAdminViewer
          ? 'Authorize a Google Task list in Access & Audit before publishing tasks.'
          : 'No Google Task list is currently authorized for publishing.',
      });
      return;
    }
    setBusyTaskId(task.id);
    setNotice(null);
    try {
      const res = await publishTaskpadTaskToGoogleApi(targetListId, task);
      if (!res.ok) {
        setNotice({ tone: 'rose', text: res.message || 'Failed to publish task.' });
      } else if (res.alreadyLinked) {
        setNotice({
          tone: 'amber',
          text: `${task.id} is already linked to Google Tasks — duplicate creation was prevented.`,
        });
      } else {
        setNotice({
          tone: 'green',
          text: `Published approved task ${task.id} to Google Tasks safely.`,
        });
      }
      setLinks(await fetchGoogleTaskLinks());
      await loadTasksForList(targetListId, searchQuery, statusFilter);
      if (isAdminViewer) setAuditLogs(await fetchGoogleTasksAuditLogs());
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleRetryLink(taskpadTaskId: string) {
    setBusyTaskId(taskpadTaskId);
    setNotice(null);
    try {
      const res = await retryGoogleTaskLinkApi(taskpadTaskId);
      if (!res.ok) {
        setNotice({ tone: 'rose', text: res.message || 'Safe retry failed.' });
      } else {
        setNotice({
          tone: 'green',
          text: res.alreadyLinked
            ? `Reconciled existing Google Task for ${taskpadTaskId}.`
            : `Safe retry succeeded for ${taskpadTaskId}.`,
        });
      }
      setLinks(await fetchGoogleTaskLinks());
      if (selectedListId) await loadTasksForList(selectedListId, searchQuery, statusFilter);
      if (isAdminViewer) setAuditLogs(await fetchGoogleTasksAuditLogs());
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleSavePolicy(next: GoogleTasksPolicyConfig) {
    const res = await saveGoogleTasksPolicy(next);
    if (!res.ok) throw new Error(res.message || 'Failed to save Google Tasks policy.');
    setNotice({ tone: 'green', text: 'Google Tasks access & privacy policy updated.' });
    await loadWorkspace();
  }

  const effectivePolicy = status?.policy ?? createDefaultGoogleTasksPolicy();
  const isBackendConnected = Boolean(status?.backendReady);

  return (
    <div className="flex flex-col gap-4 pb-8">
      {/* Header */}
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-dusad-green-700">
              Google Tasks · Productivity Add-On
            </div>
            <h2 className="mt-0.5 flex items-center gap-2 text-lg font-bold text-sage-900 sm:text-xl">
              <ListTodo className="h-5 w-5 text-dusad-green-700" aria-hidden="true" />
              Google Tasks
            </h2>
            <p className="mt-1 text-xs text-sage-700">
              TASKPAD remains your primary task-management &amp; approval system. Deleting a Google Task never removes official TASKPAD records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdminViewer ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowAccessPanel((v) => !v)}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {showAccessPanel ? 'Hide Access & Audit' : 'Access & Audit'}
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sync Now
            </Button>
            {perms.create ? (
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Google Task
              </Button>
            ) : null}
          </div>
        </div>

        {/* Honest connection status banner */}
        {!hasLiveSession ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              {isAdminViewer
                ? `Live Google Tasks sync requires an active server session. Demo preview shows TASKPAD approval readiness only; central account (${CENTRAL_COMPANY_GOOGLE_EMAIL}) tokens never touch the browser.`
                : 'Google Tasks sync is not active for your current session. Your regular TASKPAD tasks remain available under My Tasks.'}
            </div>
          </div>
        ) : !isBackendConnected ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              {isAdminViewer
                ? `Google Tasks OAuth credentials are not configured on the server yet (${(status?.missingEnvKeys ?? []).join(', ') || 'GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN'}). No fake Google Tasks data is displayed.`
                : 'Company Google Tasks sync is currently disabled by your administrator. Use My Tasks for your official TASKPAD assignments.'}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dusad-green-300 bg-dusad-green-50/70 px-3 py-2 text-xs text-dusad-green-900">
            <span className="flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              {isAdminViewer
                ? `Connected via central account (${status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL}) · Personal lists kept private`
                : 'Showing only authorized company Google Task lists · Personal tasks remain private'}
            </span>
            {isAdminViewer && (status?.syncStatus.failedSyncCount ?? 0) > 0 ? (
              <span className="font-semibold text-rose-700">
                {status?.syncStatus.failedSyncCount} pending retry / failed sync job(s)
              </span>
            ) : null}
          </div>
        )}

        {notice ? (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              notice.tone === 'rose'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : notice.tone === 'green'
                  ? 'border-dusad-green-300 bg-dusad-green-50 text-dusad-green-900'
                  : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            {notice.text}
          </div>
        ) : null}
      </Surface>

      {/* Super Admin Access, Privacy & Audit Panel */}
      {showAccessPanel && isAdminViewer ? (
        <GoogleTasksAccessPanel
          policy={effectivePolicy}
          departments={dataset.departments}
          links={links}
          auditLogs={auditLogs}
          canEditPolicy={isSuperAdmin}
          onSavePolicy={handleSavePolicy}
          onRetryLink={handleRetryLink}
        />
      ) : null}

      {/* Controls Bar */}
      <Surface className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={activeTab === 'google' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('google')}
            >
              Google Tasks ({filteredGoogleTasks.length})
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'publish' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('publish')}
            >
              Publish Approved TASKPAD ({publishableTasks.length})
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {lists.length > 0 ? (
              <select
                aria-label="Authorized Google Task List"
                value={selectedListId}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedListId(next);
                  void loadTasksForList(next, searchQuery, statusFilter);
                }}
                className="rounded-lg border border-sage-500/70 bg-white px-2.5 py-1.5 text-xs text-sage-900 outline-none focus:border-dusad-green-700"
              >
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>
            ) : null}

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks or TASKPAD ID..."
                className="w-full rounded-lg border border-sage-500/70 bg-white py-1.5 pl-8 pr-3 text-xs text-sage-900 outline-none focus:border-dusad-green-700 sm:w-56"
              />
            </div>

            {activeTab === 'google' ? (
              <select
                aria-label="Filter Google Tasks by status"
                value={statusFilter}
                onChange={(e) => {
                  const next = e.target.value as GoogleTasksStatusFilter;
                  setStatusFilter(next);
                  if (selectedListId) void loadTasksForList(selectedListId, searchQuery, next);
                }}
                className="rounded-lg border border-sage-500/70 bg-white px-2.5 py-1.5 text-xs text-sage-900 outline-none focus:border-dusad-green-700"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
              </select>
            ) : null}
          </div>
        </div>
      </Surface>

      {/* Main Content */}
      {activeTab === 'google' ? (
        <Surface className="p-4 sm:p-5">
          {filteredGoogleTasks.length === 0 ? (
            <div className="py-10 text-center">
              <ListTodo className="mx-auto h-8 w-8 text-sage-500" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-sage-900">
                {!isBackendConnected
                  ? 'Google Tasks sync is awaiting server connection'
                  : lists.length === 0
                    ? 'No authorized Google Task lists available'
                    : 'No Google Tasks match this view'}
              </p>
              <p className="mt-1 text-xs text-sage-700">
                {!isBackendConnected
                  ? isAdminViewer
                    ? 'Configure server-side Google OAuth environment variables to display live authorized Google Task lists. Official TASKPAD tasks remain intact in My Tasks.'
                    : 'When your administrator activates company Google Tasks, authorized company tasks will appear here.'
                  : lists.length === 0
                    ? isAdminViewer
                      ? 'Open Access & Audit to authorize specific company Google Task List IDs. Personal lists stay private by default.'
                      : 'No shared Google Task lists have been authorized for your role yet.'
                    : 'Try adjusting your search or status filter.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredGoogleTasks.map((item) => {
                const isDone = item.status === 'completed';
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 rounded-lg border border-sage-400/60 bg-white/90 p-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        disabled={!perms.complete || busyTaskId === item.id}
                        aria-label={isDone ? `Reopen ${item.title}` : `Complete ${item.title}`}
                        onClick={() => void handleToggleComplete(item)}
                        className="mt-0.5 shrink-0 text-dusad-green-700 disabled:opacity-50"
                      >
                        {isDone ? (
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Circle className="h-5 w-5 text-sage-500" aria-hidden="true" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold ${isDone ? 'text-sage-600 line-through' : 'text-sage-900'}`}>
                          {item.title}
                        </div>
                        {item.notes ? (
                          <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-sage-700">
                            {item.notes}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-sage-700">
                          <span className={isDone ? 'font-semibold text-dusad-green-700' : 'font-semibold text-amber-800'}>
                            {isDone ? 'Completed' : 'Pending'}
                          </span>
                          {item.due ? <span>Due: {item.due}</span> : null}
                          {item.linkedTaskpadId ? (
                            <button
                              type="button"
                              onClick={() => onViewTask?.(item.linkedTaskpadId!)}
                              className="inline-flex items-center gap-1 rounded bg-dusad-green-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-dusad-green-800 hover:bg-dusad-green-100"
                            >
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              {item.linkedTaskpadId}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {perms.edit ? (
                      <Button size="sm" variant="secondary" onClick={() => openEditModal(item)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      ) : (
        <Surface className="p-4 sm:p-5">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-sage-900">
              Publish Approved TASKPAD Tasks to Google Tasks
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              Only verified, approved TASKPAD tasks can be published. Each TASKPAD ID is linked once to prevent duplicates, and remote deletion never removes official TASKPAD records.
            </p>
          </div>
          {publishableTasks.length === 0 ? (
            <p className="py-6 text-center text-xs text-sage-700">
              No authorized TASKPAD tasks match your search.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-400/50 text-sage-700">
                    <th className="py-2 pr-3 font-semibold">TASKPAD ID</th>
                    <th className="py-2 pr-3 font-semibold">Task</th>
                    <th className="py-2 pr-3 font-semibold">Approval</th>
                    <th className="py-2 pr-3 font-semibold">Google Link</th>
                    <th className="py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {publishableTasks.map((task) => {
                    const elig = canPublishTaskToGoogle(task);
                    const link = linkByTaskpadId.get(task.id);
                    const isSynced = link?.syncStatus === 'synced';
                    const isRetryable = link?.syncStatus === 'failed' || link?.syncStatus === 'pending_retry';
                    const isRemoteDeleted = link?.syncStatus === 'unlinked_remote_deleted';

                    return (
                      <tr key={task.id} className="border-b border-sage-300/40 text-sage-900">
                        <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px]">
                          <button
                            type="button"
                            className="text-dusad-green-800 hover:underline"
                            onClick={() => onViewTask?.(task.id)}
                          >
                            {task.id}
                          </button>
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-medium text-sage-900">{task.title}</div>
                          <div className="text-[11px] text-sage-600">
                            {task.dueDate ? `Due ${task.dueDate}` : 'No due date'} · {task.status}
                          </div>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          {elig.ok ? (
                            <span className="font-semibold text-dusad-green-700">Approved</span>
                          ) : (
                            <span className="text-amber-800">Approval Required</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          {isSynced ? (
                            <span className="inline-flex items-center gap-1 rounded bg-dusad-green-50 px-2 py-0.5 text-[11px] font-semibold text-dusad-green-800">
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              Linked ({link.remoteCompleted ? 'Done' : 'Active'})
                            </span>
                          ) : isRetryable ? (
                            <span className="font-semibold text-rose-700">
                              Retry Needed ({link.retryCount})
                            </span>
                          ) : isRemoteDeleted ? (
                            <span className="text-amber-800">
                              Removed Remotely (TASKPAD Safe)
                            </span>
                          ) : (
                            <span className="text-sage-600">Not published</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2 text-right">
                          {isRetryable && perms.retry ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyTaskId === task.id}
                              onClick={() => void handleRetryLink(task.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              Retry Sync
                            </Button>
                          ) : isSynced ? (
                            <span className="text-[11px] font-medium text-sage-600">
                              Duplicate Protected
                            </span>
                          ) : perms.publish && elig.ok ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyTaskId === task.id || !isBackendConnected}
                              onClick={() => void handlePublishTask(task)}
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              Publish
                            </Button>
                          ) : (
                            <span className="text-[11px] text-sage-500">
                              {elig.ok ? 'View Only' : 'Approve in TASKPAD'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* Create / Edit Google Task Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="google-task-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-sage-400 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-sage-300 pb-3">
              <h3 id="google-task-modal-title" className="text-base font-bold text-sage-900">
                {editingTask ? 'Edit Google Task' : 'New Google Task'}
              </h3>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-sage-600 hover:bg-sage-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form className="mt-4 flex flex-col gap-3" onSubmit={handleSubmitTaskForm}>
              <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
                Title
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Task title"
                  className="rounded-lg border border-sage-500/70 px-3 py-2 text-sm text-sage-900 outline-none focus:border-dusad-green-700"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
                Description / Notes
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Details and instructions..."
                  className="rounded-lg border border-sage-500/70 px-3 py-2 text-sm text-sage-900 outline-none focus:border-dusad-green-700"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
                Due Date (optional)
                <input
                  type="date"
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                  className="rounded-lg border border-sage-500/70 px-3 py-2 text-sm text-sage-900 outline-none focus:border-dusad-green-700"
                />
              </label>
              <div className="mt-2 flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={formSaving}>
                  {formSaving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
