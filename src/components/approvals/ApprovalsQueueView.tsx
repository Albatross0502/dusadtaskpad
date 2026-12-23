import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  RotateCcw,
  Search,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DemoDataset,
  TaskPriority,
  TaskRecord,
  UserRole,
} from '../../types/domain';
import {
  canRejectOrCloseIncomplete,
  filterAndSortApprovalTasks,
  getApprovalCounts,
  getApprovalTasksForRoute,
  type ApprovalRouteId,
  type ApprovalSortKey,
} from '../../utils/approvals';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  canPerformWorkflowAction,
  getApprovalStages,
  isReviewerForTask,
  type TaskWorkflowAction,
} from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { TextArea } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ApprovalsSubNav } from './ApprovalsSubNav';

interface ApprovalsQueueViewProps {
  routeId: Exclude<ApprovalRouteId, 'approvals-history'>;
  dataset: DemoDataset;
  currentRole: UserRole;
  actorId: string;
  todayIso: string;
  onNavigate: (routeId: ApprovalRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
  onWorkflowAction: (taskId: string, action: TaskWorkflowAction, note: string) => void;
  onRejectTask: (taskId: string, reason: string) => boolean;
  onReopenRejectedTask: (taskId: string, note: string) => boolean;
}

const QUEUE_META: Record<
  Exclude<ApprovalRouteId, 'approvals-history'>,
  { title: string; subtitle: string; emptyTitle: string; emptyDesc: string }
> = {
  'approvals-my-reviews': {
    title: 'My Reviews',
    subtitle: 'Tasks explicitly assigned to you as reviewer that are awaiting approval or verification.',
    emptyTitle: 'No items awaiting your review',
    emptyDesc: 'Submitted tasks assigned to you as reviewer will appear here automatically.',
  },
  'approvals-pending': {
    title: 'Pending Approvals',
    subtitle: 'Submitted or completed-but-unverified items across your authorised scope.',
    emptyTitle: 'Approval queue is clear',
    emptyDesc: 'No tasks are currently awaiting review or final verification.',
  },
  'approvals-returned': {
    title: 'Returned Tasks',
    subtitle: 'Tasks sent back for correction with mandatory reviewer remarks.',
    emptyTitle: 'No returned tasks',
    emptyDesc: 'Items returned for correction with feedback will be tracked here.',
  },
  'approvals-approved': {
    title: 'Approved Tasks',
    subtitle: 'Tasks completed and verified through review in this browser-side demo.',
    emptyTitle: 'No approved tasks yet',
    emptyDesc: 'Tasks verified through Approve & Complete appear here.',
  },
  'approvals-rejected': {
    title: 'Closed But Incomplete Tasks',
    subtitle: 'Tasks explicitly closed as Closed But Incomplete with a recorded reason and closing identity. Authorised reviewers can reopen them.',
    emptyTitle: 'No Closed But Incomplete tasks',
    emptyDesc: 'When a reviewer marks a task Closed But Incomplete, it is tracked here separately from Completed tasks.',
  },
};

type ModalAction =
  | { type: 'approve'; task: TaskRecord }
  | { type: 'return'; task: TaskRecord }
  | { type: 'reject'; task: TaskRecord }
  | { type: 'reopen'; task: TaskRecord };

const PRIORITY_CHIP: Record<TaskPriority, string> = {
  High: 'border border-status-danger/25 bg-status-danger/8 text-status-danger font-semibold',
  Medium: 'border border-dusad-warm-200 bg-brand-orange-soft text-brand-orange-text font-semibold',
  Low: 'border border-sage-500/80 bg-sage-100 text-sage-800 font-medium',
};

export function ApprovalsQueueView({
  routeId,
  dataset,
  currentRole,
  actorId,
  todayIso,
  onNavigate,
  onViewTask,
  onWorkflowAction,
  onRejectTask,
  onReopenRejectedTask,
}: ApprovalsQueueViewProps) {
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [priority, setPriority] = useState<'All' | TaskPriority>('All');
  const [sortBy, setSortBy] = useState<ApprovalSortKey>('due_asc');

  const [modal, setModal] = useState<ModalAction | null>(null);

  useEscapeKey(Boolean(modal), () => setModal(null));
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const activeEmployee = useMemo(
    () => dataset.employees.find((e) => e.id === actorId),
    [dataset.employees, actorId]
  );
  const deptName = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empName = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const counts = useMemo(
    () => getApprovalCounts(dataset.tasks, dataset.activities, currentRole, actorId, activeEmployee),
    [dataset.tasks, dataset.activities, currentRole, actorId, activeEmployee]
  );

  const rawQueue = useMemo(
    () => getApprovalTasksForRoute(dataset.tasks, routeId, currentRole, actorId, activeEmployee),
    [dataset.tasks, routeId, currentRole, actorId, activeEmployee]
  );

  const deptIds = useMemo(
    () => new Set(dataset.departments.map((d) => d.id)),
    [dataset.departments]
  );
  const effectiveDepartmentId =
    departmentId !== 'all' && deptIds.has(departmentId) ? departmentId : 'all';

  const hasFilters =
    Boolean(query.trim()) || effectiveDepartmentId !== 'all' || priority !== 'All';

  function resetFilters() {
    setQuery('');
    setDepartmentId('all');
    setPriority('All');
    setSortBy('due_asc');
  }

  const visibleTasks = useMemo(
    () =>
      filterAndSortApprovalTasks(
        rawQueue,
        { query, departmentId: effectiveDepartmentId, priority, sortBy },
        dataset.employees
      ),
    [rawQueue, query, effectiveDepartmentId, priority, sortBy, dataset.employees]
  );

  const meta = QUEUE_META[routeId];

  function openAction(type: ModalAction['type'], task: TaskRecord) {
    setModal({ type, task });
    setNote('');
    setNoteError(null);
  }

  function handleConfirmModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal) {
      return;
    }

    if (modal.type === 'approve') {
      onWorkflowAction(modal.task.id, 'approve', note.trim());
      setModal(null);
      return;
    }

    if (modal.type === 'return') {
      if (!note.trim()) {
        setNoteError('Please enter a clear return reason (English or Hindi).');
        return;
      }
      onWorkflowAction(modal.task.id, 'return', note.trim());
      setModal(null);
      return;
    }

    if (modal.type === 'reject') {
      if (!note.trim()) {
        setNoteError('A reason is required when marking a task Closed But Incomplete.');
        return;
      }
      const ok = onRejectTask(modal.task.id, note.trim());
      if (ok) {
        setModal(null);
      }
      return;
    }

    if (modal.type === 'reopen') {
      const ok = onReopenRejectedTask(modal.task.id, note.trim());
      if (ok) {
        setModal(null);
      }
    }
  }

  function renderRowActions(task: TaskRecord, mobile = false) {
    const isClosedIncomplete = task.status === 'Closed But Incomplete' || Boolean(task.closedIncomplete);
    const canApprove = !isClosedIncomplete && canPerformWorkflowAction(task, 'approve', currentRole, actorId);
    const canReturn = !isClosedIncomplete && canPerformWorkflowAction(task, 'return', currentRole, actorId);
    const canReject = canRejectOrCloseIncomplete(task, currentRole, actorId);
    const canReopen = isClosedIncomplete && isReviewerForTask(task, currentRole, actorId);

    if (mobile) {
      return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onViewTask(task)}
          >
            View
          </Button>
          {canApprove && (
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('approve', task)}
            >
              Approve
            </Button>
          )}
          {canReturn && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('return', task)}
            >
              Return
            </Button>
          )}
          {canReject && (
            <Button
              variant="ghost"
              size="sm"
              className="text-status-danger"
              icon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('reject', task)}
            >
              Reject
            </Button>
          )}
          {canReopen && (
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('reopen', task)}
            >
              Reopen
            </Button>
          )}
        </div>
      );
    }

    return (
      <div className="inline-flex items-center justify-end gap-1">
        <button
          type="button"
          aria-label={`View task ${task.id}`}
          onClick={() => onViewTask(task)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
        </button>
        {canApprove && (
          <button
            type="button"
            aria-label={`Approve task ${task.id}`}
            onClick={() => openAction('approve', task)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-brand-green transition-colors hover:bg-dusad-green-100"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {canReturn && (
          <button
            type="button"
            aria-label={`Return task ${task.id}`}
            onClick={() => openAction('return', task)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-dusad-warm-700 transition-colors hover:bg-brand-orange-soft"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {canReject && (
          <button
            type="button"
            aria-label={`Reject or close incomplete ${task.id}`}
            onClick={() => openAction('reject', task)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {canReopen && (
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => openAction('reopen', task)}
          >
            Reopen
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          {visibleTasks.length} {visibleTasks.length === 1 ? 'task' : 'tasks'} in queue
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          {meta.title}
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          {meta.subtitle} All review actions update browser-local demo state only.
        </p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">My Reviews</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
              {counts.myReviews}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-sage-500" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">Pending Queue</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
              {counts.pending}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">Returned</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
              {counts.returned}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
          <div className="p-4">
            <p className="text-xs font-medium text-sage-700">Verified Approved</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
              {counts.approved}
            </p>
          </div>
        </Surface>
      </div>

      {/* Sub-navigation across all 6 Approvals screens */}
      <ApprovalsSubNav
        activeRouteId={routeId}
        counts={counts}
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {/* Filter Toolbar */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <label htmlFor="approval-search" className="sr-only">
              Search approvals
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="approval-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search task ID, title, person, reason…"
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label="Filter approvals by department"
            value={effectiveDepartmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="all">All Departments</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter approvals by priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'All' | TaskPriority)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="All">All Priorities</option>
            <option value="High">High Priority</option>
            <option value="Medium">Medium Priority</option>
            <option value="Low">Low Priority</option>
          </select>

          <select
            aria-label="Sort approval queue"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ApprovalSortKey)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="due_asc">Due Date (Soonest)</option>
            <option value="due_desc">Due Date (Latest)</option>
            <option value="priority_desc">Priority (High to Low)</option>
            <option value="submitted_desc">Submitted (Newest)</option>
          </select>
        </div>

        {hasFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-sage-300/80 pt-3 text-xs text-sage-700">
            <span>
              Filters active · {visibleTasks.length}{' '}
              {visibleTasks.length === 1 ? 'task' : 'tasks'} shown
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-medium text-dusad-green-700 hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}
      </Surface>

      {/* Queue Table / Mobile Cards */}
      <Surface className="overflow-hidden">
        {visibleTasks.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No tasks match these filters' : meta.emptyTitle}
            description={
              hasFilters
                ? 'Try clearing your search query or resetting department and priority filters.'
                : meta.emptyDesc
            }
            actionLabel={hasFilters ? 'Reset filters' : undefined}
            onAction={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/80 text-xs font-semibold text-sage-800">
                    <th className="whitespace-nowrap pl-4 pr-2 py-3">ID</th>
                    <th className="px-3 py-3">Task &amp; Remarks</th>
                    <th className="px-3 py-3">Assignee / Reviewer</th>
                    <th className="whitespace-nowrap px-3 py-3">Priority</th>
                    <th className="whitespace-nowrap px-3 py-3">Stage / Status</th>
                    <th className="whitespace-nowrap px-3 py-3">Due / Sub.</th>
                    <th className="whitespace-nowrap pl-2 pr-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {visibleTasks.map((task) => {
                    const isOverdue = isTaskOverdue(task, todayIso);
                    const activeStage = getApprovalStages(task).find((s) => s.state === 'active' || s.state === 'returned');
                    const isClosedIncomplete = task.status === 'Closed But Incomplete' || Boolean(task.closedIncomplete);
                    const statusLabel = isClosedIncomplete
                      ? 'Closed But Incomplete'
                      : task.status === 'Completed' && !task.verifiedApproved
                      ? 'Completed (Unverified)'
                      : task.verifiedApproved
                      ? 'Approved & Verified'
                      : task.status;

                    return (
                      <tr key={task.id} className="transition-colors hover:bg-sage-100/60">
                        <td className="whitespace-nowrap pl-4 pr-2 py-3 align-top font-mono text-xs tabular-nums text-dusad-green-700">
                          {task.id}
                        </td>
                        <td className="max-w-[290px] px-3 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="text-left font-medium leading-snug text-sage-900 hover:text-dusad-green-700 hover:underline"
                          >
                            {task.title}
                          </button>
                          <p className="mt-0.5 text-[11px] text-sage-700">
                            {deptName.get(task.departmentId) ?? 'Department'}
                            {task.subDepartment ? ` / ${task.subDepartment}` : ''} · {task.category}
                          </p>
                          {(task.returnReason || task.rejectedReason) && (
                            <p className="mt-1 text-[11px] leading-snug text-status-danger">
                              Reason: {task.rejectedReason ?? task.returnReason}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top text-xs text-sage-800">
                          <div>{empName.get(task.assigneeId) ?? 'Unassigned'}</div>
                          <div className="mt-0.5 text-[11px] text-sage-700">
                            Rev: {empName.get(task.reviewerId) ?? 'Reviewer'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-top text-xs">
                          <span className={`inline-flex rounded px-2 py-0.5 text-[11px] ${PRIORITY_CHIP[task.priority]}`}>
                            {task.priority}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-top text-xs">
                          <div
                            className={`font-semibold ${
                              task.closedIncomplete
                                ? 'text-status-danger'
                                : task.verifiedApproved
                                ? 'text-dusad-green-700'
                                : task.status === 'Changes Requested'
                                ? 'text-dusad-warm-700'
                                : 'text-sage-900'
                            }`}
                          >
                            {statusLabel}
                          </div>
                          {activeStage && !task.closedIncomplete && (
                            <div className="mt-0.5 text-[11px] text-sage-700">
                              Stage: {activeStage.label}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 align-top font-mono text-xs tabular-nums">
                          <div className={isOverdue ? 'font-semibold text-status-danger' : 'text-sage-800'}>
                            {task.dueDate}
                          </div>
                          <div className="text-[11px] text-sage-700">
                            {task.closedDate
                              ? `Closed ${task.closedDate}${task.closedTime ? ` ${task.closedTime}` : ''}`
                              : task.rejectedAt
                              ? `Closed ${task.rejectedAt}`
                              : task.submittedAt
                              ? `Sub ${task.submittedAt}`
                              : task.dueTime}
                          </div>
                          {(task.closedByName || task.status === 'Completed' || task.closedIncomplete) && (
                            <div className="text-[10px] text-sage-700">
                              By: {task.closedByName ?? 'Not Available'}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap pl-2 pr-4 py-3 align-top text-right">
                          {renderRowActions(task, false)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-sage-300/70 md:hidden">
              {visibleTasks.map((task) => {
                const isClosedIncomplete = task.status === 'Closed But Incomplete' || Boolean(task.closedIncomplete);
                const statusLabel = isClosedIncomplete
                  ? 'Closed But Incomplete'
                  : task.status === 'Completed' && !task.verifiedApproved
                  ? 'Completed (Unverified)'
                  : task.verifiedApproved
                  ? 'Approved & Verified'
                  : task.status;

                return (
                  <li key={task.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono text-[11px] tabular-nums text-dusad-green-700">
                        {task.id} · {task.priority} · Due {task.dueDate}
                      </p>
                      <span
                        className={`shrink-0 text-right text-[11px] font-semibold ${
                          task.closedIncomplete
                            ? 'text-status-danger'
                            : task.verifiedApproved
                            ? 'text-dusad-green-700'
                            : 'text-dusad-warm-700'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewTask(task)}
                      className="mt-1 text-left text-sm font-semibold leading-snug text-sage-900 hover:text-dusad-green-700"
                    >
                      {task.title}
                    </button>
                    <p className="mt-1 text-xs text-sage-700">
                      {empName.get(task.assigneeId) ?? 'Unassigned'} · Rev:{' '}
                      {empName.get(task.reviewerId) ?? 'Reviewer'}
                    </p>
                    {(task.returnReason || task.rejectedReason) && (
                      <p className="mt-1.5 text-xs text-status-danger">
                        Reason: {task.rejectedReason ?? task.returnReason}
                      </p>
                    )}
                    {renderRowActions(task, true)}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>

      {/* Action Modal (Approve / Return / Reject / Reopen) */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleConfirmModal}
            noValidate
            className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="approval-modal-title" className="font-display text-lg font-semibold text-sage-900">
                  {modal.type === 'approve'
                    ? `Approve ${modal.task.id}`
                    : modal.type === 'return'
                    ? `Return ${modal.task.id} for Correction`
                    : modal.type === 'reject'
                    ? `Mark ${modal.task.id} Closed But Incomplete`
                    : `Reopen ${modal.task.id}`}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">{modal.task.title}</p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModal(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4">
              <TextArea
                id="approval-modal-note"
                rows={3}
                label={
                  modal.type === 'return'
                    ? 'Return Reason (Required)'
                    : modal.type === 'reject'
                    ? 'Rejection / Incomplete Reason (Required)'
                    : 'Remarks (Optional)'
                }
                required={modal.type === 'return' || modal.type === 'reject'}
                value={note}
                error={noteError}
                onChange={(e) => {
                  setNote(e.target.value);
                  setNoteError(null);
                }}
                placeholder={
                  modal.type === 'return'
                    ? 'Explain what needs correction (English or Hindi)…'
                    : modal.type === 'reject'
                    ? 'Explain why this task is being closed as Closed But Incomplete…'
                    : 'Optional review note recorded in Approval History…'
                }
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModal(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                variant={modal.type === 'reject' || modal.type === 'return' ? 'danger' : 'primary'}
              >
                {modal.type === 'approve'
                  ? 'Confirm Approval'
                  : modal.type === 'return'
                  ? 'Confirm Return'
                  : modal.type === 'reject'
                  ? 'Confirm Closed But Incomplete'
                  : 'Confirm Reopen'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
