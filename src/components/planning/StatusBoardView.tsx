import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type {
  DemoDataset,
  DemoUser,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  TASK_BOARD_COLUMNS,
  getBoardTransitionAction,
  getValidBoardDestinations,
} from '../../utils/planning';
import { canPerformWorkflowAction, type TaskWorkflowAction } from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { useEscapeKey } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';
import { PriorityText } from '../dashboards/DashboardShared';

interface StatusBoardViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentUser: DemoUser;
  actorId: string;
  todayIso: string;
  onViewTask: (task: TaskRecord) => void;
  onWorkflowAction: (taskId: string, action: TaskWorkflowAction, note: string) => void;
}

const COLUMN_ACCENT_BAR: Record<TaskStatus, string> = {
  Assigned: 'bg-brand-green/65',
  'Not Started': 'bg-sage-500',
  'In Progress': 'bg-brand-lime',
  'Under Review': 'bg-dusad-warm-500',
  'Changes Requested': 'bg-status-danger',
  'On Hold': 'bg-sage-700/60',
  'Closed But Incomplete': 'bg-[#9E470A]',
  Completed: 'bg-brand-green',
};

export function StatusBoardView({
  dataset,
  authorisedTasks,
  currentUser,
  actorId,
  todayIso,
  onViewTask,
  onWorkflowAction,
}: StatusBoardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [pendingReturn, setPendingReturn] = useState<{ task: TaskRecord; action: TaskWorkflowAction } | null>(null);

  useEscapeKey(Boolean(pendingReturn), () => setPendingReturn(null));
  const [returnReason, setReturnReason] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);

  const deptIds = useMemo(
    () => new Set(dataset.departments.map((d) => d.id)),
    [dataset.departments]
  );

  const effectiveDepartmentFilter =
    departmentFilter !== 'all' && deptIds.has(departmentFilter)
      ? departmentFilter
      : 'all';

  useEffect(() => {
    setPendingReturn(null);
    setReturnReason('');
    setReturnError(null);
  }, [currentUser.id]);

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    effectiveDepartmentFilter !== 'all' ||
    priorityFilter !== 'All';

  const empName = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return authorisedTasks.filter((t) => {
      if (effectiveDepartmentFilter !== 'all' && t.departmentId !== effectiveDepartmentFilter) {
        return false;
      }
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) {
        return false;
      }
      if (q) {
        const assignee = empName.get(t.assigneeId) ?? '';
        if (!`${t.id} ${t.title} ${assignee}`.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [authorisedTasks, effectiveDepartmentFilter, priorityFilter, searchQuery, empName]);

  function handleMove(task: TaskRecord, targetStatus: TaskStatus) {
    const action = getBoardTransitionAction(task.status, targetStatus);
    if (!action) {
      return;
    }
    if (action === 'return' || action === 'close_incomplete') {
      setPendingReturn({ task, action });
      setReturnReason('');
      setReturnError(null);
      return;
    }
    onWorkflowAction(task.id, action, '');
  }

  function submitReturnModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingReturn) {
      return;
    }
    if (!returnReason.trim()) {
      setReturnError('A clear return reason is required when moving a task to Changes Requested.');
      return;
    }
    onWorkflowAction(pendingReturn.task.id, pendingReturn.action, returnReason.trim());
    setPendingReturn(null);
    setReturnReason('');
    setReturnError(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          7-Column Workflow Board · {filteredTasks.length}{' '}
          {filteredTasks.length === 1 ? 'task' : 'tasks'} shown
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          Status Board
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          Transitions enforce workflow rules and simulated permissions for{' '}
          <strong className="text-sage-900">{currentUser.roleLabel}</strong>. Moving to Changes
          Requested requires a return reason.
        </p>
      </div>

      {/* Filters */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="board-search" className="sr-only">
              Search status board tasks
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="board-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, title, or assignee..."
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>
          <select
            aria-label="Filter board by department"
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="all">All Departments</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter board by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="All">All Priorities</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
        {hasFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-sage-300/80 pt-3 text-xs text-sage-700">
            <span>
              Filters active · {filteredTasks.length}{' '}
              {filteredTasks.length === 1 ? 'task' : 'tasks'} shown
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDepartmentFilter('all');
                setPriorityFilter('All');
              }}
              className="font-medium text-dusad-green-700 hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}
      </Surface>

      {/* Scrollable 8-Column Board */}
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1680px] grid-cols-8 gap-3">
          {TASK_BOARD_COLUMNS.map((status) => {
            const colTasks = filteredTasks.filter((t) => t.status === status);
            return (
              <section
                key={status}
                aria-label={`${status} column`}
                className="flex flex-col overflow-hidden rounded-xl border border-sage-500/75 bg-sage-300/50"
              >
                <div className={`h-[3px] w-full ${COLUMN_ACCENT_BAR[status]}`} aria-hidden="true" />
                <div className="flex flex-col p-2.5">
                  <div className="flex items-center justify-between px-1 pb-2.5">
                    <h3 className="text-xs font-semibold text-sage-900">{status}</h3>
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sage-700">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    {colTasks.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-sage-500 px-2.5 py-4 text-center text-[11px] text-sage-700">
                        No tasks
                      </p>
                    ) : (
                      colTasks.map((task) => {
                        const overdue = isTaskOverdue(task, todayIso);
                        const validTargets = getValidBoardDestinations(task.status).filter((dest) => {
                          const action = getBoardTransitionAction(task.status, dest);
                          return (
                            action !== null &&
                            canPerformWorkflowAction(task, action, currentUser.role, actorId)
                          );
                        });

                        return (
                          <article
                            key={task.id}
                            className="rounded-lg border border-sage-300 bg-white p-3 shadow-2xs transition-colors hover:border-brand-green/60"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-medium tabular-nums text-dusad-green-700">
                                {task.id}
                              </span>
                              <PriorityText priority={task.priority} />
                            </div>
                            <button
                              type="button"
                              onClick={() => onViewTask(task)}
                              className="mt-1.5 block text-left text-xs font-semibold leading-snug text-sage-900 transition-colors hover:text-dusad-green-700"
                            >
                              {task.title}
                            </button>
                            <p className="mt-1.5 truncate text-[11px] text-sage-700">
                              {empName.get(task.assigneeId) ?? 'Unassigned'}
                            </p>
                            <p
                              className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                                task.closedIncomplete || overdue
                                  ? 'font-semibold text-status-danger'
                                  : 'text-sage-700/80'
                              }`}
                            >
                              {task.closedIncomplete || task.status === 'Closed But Incomplete'
                                ? 'Closed But Incomplete'
                                : `Due ${task.dueDate}${overdue ? ' · Overdue' : ''}`}
                            </p>

                            {validTargets.length > 0 && (
                              <select
                                aria-label={`Move ${task.id} to status`}
                                value=""
                                onChange={(e) => {
                                  const val = e.target.value as TaskStatus;
                                  if (val) {
                                    handleMove(task, val);
                                  }
                                }}
                                className="mt-2.5 h-8 w-full rounded-md border border-sage-500/80 bg-sage-100 px-2 text-[11px] text-sage-800 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
                              >
                                <option value="">Move to…</option>
                                {validTargets.map((target) => (
                                  <option key={target} value={target}>
                                    {target}
                                  </option>
                                ))}
                              </select>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Mandatory Return Reason Modal */}
      {pendingReturn && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="board-return-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={submitReturnModal}
            noValidate
            className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <h3 id="board-return-title" className="font-display text-lg font-semibold text-sage-900">
              {pendingReturn.action === 'close_incomplete'
                ? `Close ${pendingReturn.task.id} But Incomplete`
                : `Return ${pendingReturn.task.id} for Correction`}
            </h3>
            <p className="mt-1 text-xs text-sage-700">{pendingReturn.task.title}</p>
            <label htmlFor="board-return-reason" className="mt-4 block text-sm font-medium text-sage-900">
              {pendingReturn.action === 'close_incomplete'
                ? 'Reason for Closing But Incomplete (Required)'
                : 'Return Reason (Required)'}
            </label>
            <textarea
              id="board-return-reason"
              rows={3}
              value={returnReason}
              onChange={(e) => {
                setReturnReason(e.target.value);
                if (returnError) {
                  setReturnError(null);
                }
              }}
              placeholder="Explain what needs correction (English or Hindi)..."
              className="mt-1.5 w-full rounded-lg border border-sage-500 px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
            {returnError && (
              <p role="alert" className="mt-1.5 text-xs text-status-danger">
                {returnError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingReturn(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" size="sm">
                Confirm Return
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
