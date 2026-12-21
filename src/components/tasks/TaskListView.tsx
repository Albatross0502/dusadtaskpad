import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  sortTasks,
  type SortDirection,
  type TaskSortField,
} from '../../utils/tasks';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface TaskListViewProps {
  title: string;
  subtitle: string;
  tasks: TaskRecord[];
  dataset: DemoDataset;
  todayIso: string;
  hideCategoryFilter?: boolean;
  onCreateTask: () => void;
  onViewTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
}

export function TaskListView({
  title,
  subtitle,
  tasks,
  dataset,
  todayIso,
  hideCategoryFilter = false,
  onCreateTask,
  onViewTask,
  onEditTask,
  onDeleteTask,
}: TaskListViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [sortField, setSortField] = useState<TaskSortField>('dueDate');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [pendingDelete, setPendingDelete] = useState<TaskRecord | null>(null);

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const effectiveDepartmentFilter =
    departmentFilter !== 'all' && deptNameById.has(departmentFilter)
      ? departmentFilter
      : 'all';

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    effectiveDepartmentFilter !== 'all' ||
    (!hideCategoryFilter && categoryFilter !== 'All') ||
    priorityFilter !== 'All' ||
    statusFilter !== 'All';

  function resetFilters() {
    setSearchQuery('');
    setDepartmentFilter('all');
    setCategoryFilter('All');
    setPriorityFilter('All');
    setStatusFilter('All');
  }

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tasks.filter((task) => {
      if (effectiveDepartmentFilter !== 'all' && task.departmentId !== effectiveDepartmentFilter) {
        return false;
      }
      if (!hideCategoryFilter && categoryFilter !== 'All' && task.category !== categoryFilter) {
        return false;
      }
      if (priorityFilter !== 'All' && task.priority !== priorityFilter) {
        return false;
      }
      if (statusFilter !== 'All' && task.status !== statusFilter) {
        return false;
      }
      if (q) {
        const assigneeName = empNameById.get(task.assigneeId) ?? '';
        const deptName = deptNameById.get(task.departmentId) ?? '';
        const haystack =
          `${task.id} ${task.title} ${task.instructions} ${assigneeName} ${deptName}`.toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });
    return sortTasks(filtered, sortField, sortDir);
  }, [
    tasks,
    searchQuery,
    effectiveDepartmentFilter,
    categoryFilter,
    priorityFilter,
    statusFilter,
    hideCategoryFilter,
    sortField,
    sortDir,
    empNameById,
    deptNameById,
  ]);

  function toggleSort(field: TaskSortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'priority' ? 'desc' : 'asc');
    }
  }

  function SortIndicator({ field }: { field: TaskSortField }) {
    if (sortField !== field) {
      return null;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="inline h-3 w-3 ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="inline h-3 w-3 ml-1" aria-hidden="true" />
    );
  }

  function confirmDelete() {
    if (pendingDelete) {
      onDeleteTask(pendingDelete);
      setPendingDelete(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-dusad-green-700">
            {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'task' : 'tasks'} shown
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {title}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{subtitle}</p>
        </div>
        <Button
          variant="primary"
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={onCreateTask}
          className="self-start sm:self-auto"
        >
          Create Task
        </Button>
      </div>

      {/* Search & Filters */}
      <Surface className="p-4">
        <div
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
            hideCategoryFilter ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
          }`}
        >
          <div className="relative lg:col-span-2">
            <label htmlFor="task-list-search" className="sr-only">
              Search tasks
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="task-list-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, title, or assignee..."
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/60 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label="Filter by department"
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="all">All Departments</option>
            {dataset.departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>

          {!hideCategoryFilter && (
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | TaskCategory)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Categories</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Other">Other</option>
            </select>
          )}

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">Priority</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | TaskStatus)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">Status</option>
              <option value="Assigned">Assigned</option>
              <option value="Not Started">Not Started</option>
              <option value="In Progress">In Progress</option>
              <option value="Under Review">Under Review</option>
              <option value="Changes Requested">Changes Requested</option>
              <option value="On Hold">On Hold</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>
      </Surface>

      {/* Results Surface */}
      <Surface className="overflow-hidden">
        {filteredAndSorted.length === 0 ? (
          <EmptyState
            title="No matching tasks found"
            description={
              hasActiveFilters
                ? 'No tasks match your current search or filter selection.'
                : 'No tasks are currently in this view. Create a new task to get started.'
            }
            actionLabel={hasActiveFilters ? 'Reset Filters' : 'Create Task'}
            onAction={hasActiveFilters ? resetFilters : onCreateTask}
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-xs font-semibold text-sage-800">
                    <th className="whitespace-nowrap pl-4 pr-2 py-3">ID</th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('title')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        Task <SortIndicator field="title" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">Assignee</th>
                    <th className="whitespace-nowrap px-3 py-3 hidden lg:table-cell">Category</th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('priority')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        Priority <SortIndicator field="priority" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        Status <SortIndicator field="status" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('dueDate')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        Due <SortIndicator field="dueDate" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap pl-2 pr-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredAndSorted.map((task) => {
                    const overdue = isTaskOverdue(task, todayIso);
                    const assigneeName = empNameById.get(task.assigneeId) ?? 'Unassigned';
                    const deptName = deptNameById.get(task.departmentId) ?? 'Department';
                    const sharedCount = task.additionalAssigneeIds.length;
                    return (
                      <tr key={task.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="whitespace-nowrap pl-4 pr-2 py-2.5 font-mono text-xs tabular-nums text-sage-700">
                          {task.id}
                        </td>
                        <td className="max-w-[240px] xl:max-w-[300px] px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="block w-full truncate text-left font-medium text-sage-900 hover:text-brand-green"
                          >
                            {task.title}
                          </button>
                          <p className="mt-0.5 truncate text-[11px] text-sage-700">
                            {deptName}
                            {task.subDepartment ? ` / ${task.subDepartment}` : ''}
                            {sharedCount > 0 ? ` · Shared (+${sharedCount})` : ''}
                          </p>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-xs text-sage-800">
                          {assigneeName}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-2.5 text-xs text-sage-700 lg:table-cell">
                          {task.category}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <PriorityText priority={task.priority} />
                        </td>
                        <td className="max-w-[155px] px-3 py-2.5 leading-snug">
                          <StatusText status={task.status} overdue={overdue} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-sage-800">
                          <div>{task.dueDate}</div>
                          <div className="text-[11px] text-sage-700">{task.dueTime}</div>
                        </td>
                        <td className="whitespace-nowrap pl-2 pr-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`View task ${task.id}`}
                              onClick={() => onViewTask(task)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900"
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Edit task ${task.id}`}
                              onClick={() => onEditTask(task)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete task ${task.id}`}
                              onClick={() => setPendingDelete(task)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <ul className="divide-y divide-sage-500/45 md:hidden">
              {filteredAndSorted.map((task) => {
                const overdue = isTaskOverdue(task, todayIso);
                return (
                  <li key={task.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] tabular-nums text-sage-700">
                          {task.id} · {task.category}
                        </p>
                        <button
                          type="button"
                          onClick={() => onViewTask(task)}
                          className="mt-0.5 text-left text-sm font-semibold text-sage-900 hover:text-brand-green"
                        >
                          {task.title}
                        </button>
                      </div>
                      <PriorityText priority={task.priority} />
                    </div>
                    <p className="mt-1.5 text-xs text-sage-700">
                      {empNameById.get(task.assigneeId) ?? 'Unassigned'} · Due{' '}
                      <span className="font-mono tabular-nums">{task.dueDate}</span>
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <StatusText status={task.status} overdue={overdue} />
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onViewTask(task)}>
                          View
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => onEditTask(task)}>
                          Edit
                        </Button>
                        <button
                          type="button"
                          aria-label={`Delete task ${task.id}`}
                          onClick={() => setPendingDelete(task)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-status-danger transition-colors hover:bg-status-danger/8"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(pendingDelete)}
        title={pendingDelete ? `Delete Task ${pendingDelete.id}?` : 'Delete Task?'}
        onClose={() => setPendingDelete(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete}>
              Confirm Delete
            </Button>
          </>
        }
      >
        {pendingDelete && (
          <p className="text-sm text-sage-800">
            This will permanently remove{' '}
            <span className="font-medium text-sage-900">
              &ldquo;{pendingDelete.title}&rdquo;
            </span>{' '}
            from your local browser demonstration records. This action cannot be undone.
          </p>
        )}
      </Modal>
    </div>
  );
}
