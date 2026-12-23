import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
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
import { useLanguage } from '../../contexts/LanguageContext';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  getTaskCategoryLabel,
  getTaskPriorityLabel,
  getTaskStatusLabel,
} from '../../utils/i18n';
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
  canCreateTask?: boolean;
  canEditTask?: (task: TaskRecord) => boolean;
  onCreateTask: () => void;
  onViewTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDuplicateTask?: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
}

const ALL_STATUSES: TaskStatus[] = [
  'Assigned',
  'Not Started',
  'In Progress',
  'Under Review',
  'Changes Requested',
  'On Hold',
  'Closed But Incomplete',
  'Completed',
];

export function TaskListView({
  title,
  subtitle,
  tasks,
  dataset,
  todayIso,
  hideCategoryFilter = false,
  canCreateTask = true,
  canEditTask,
  onCreateTask,
  onViewTask,
  onEditTask,
  onDuplicateTask,
  onDeleteTask,
}: TaskListViewProps) {
  const { language, t } = useLanguage();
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
      <ArrowUp className="ml-1 inline h-3 w-3" aria-hidden="true" />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3" aria-hidden="true" />
    );
  }

  function confirmDelete() {
    if (pendingDelete) {
      onDeleteTask(pendingDelete);
      setPendingDelete(null);
    }
  }

  const countLabel =
    filteredAndSorted.length === 1
      ? t('tasks.list.shownSingular', { count: filteredAndSorted.length })
      : t('tasks.list.shownPlural', { count: filteredAndSorted.length });

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-dusad-green-700">{countLabel}</p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">{title}</h2>
          <p className="mt-1 text-sm text-sage-700">{subtitle}</p>
        </div>
        {canCreateTask && (
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={onCreateTask}
            className="self-start sm:self-auto"
          >
            {t('tasks.common.createTask')}
          </Button>
        )}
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
              {t('tasks.list.searchLabel')}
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
              placeholder={t('tasks.list.searchPlaceholder')}
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100/60 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label={t('tasks.list.filterDepartment')}
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="all">{t('tasks.list.allDepartments')}</option>
            {dataset.departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>

          {!hideCategoryFilter && (
            <select
              aria-label={t('tasks.list.filterCategory')}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | TaskCategory)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('tasks.list.allCategories')}</option>
              {(['Daily', 'Weekly', 'Monthly', 'Other'] as TaskCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {getTaskCategoryLabel(language, cat)}
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label={t('tasks.list.filterPriority')}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('tasks.list.priority')}</option>
              {(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => (
                <option key={p} value={p}>
                  {getTaskPriorityLabel(language, p)}
                </option>
              ))}
            </select>
            <select
              aria-label={t('tasks.list.filterStatus')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | TaskStatus)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('tasks.list.status')}</option>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {getTaskStatusLabel(language, s)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Surface>

      {/* Results Surface */}
      <Surface className="overflow-hidden">
        {filteredAndSorted.length === 0 ? (
          <EmptyState
            title={t('tasks.list.emptyTitle')}
            description={
              hasActiveFilters
                ? t('tasks.list.emptyFiltered')
                : t('tasks.list.emptyDefault')
            }
            actionLabel={
              hasActiveFilters
                ? t('tasks.common.resetFilters')
                : canCreateTask
                  ? t('tasks.common.createTask')
                  : undefined
            }
            onAction={
              hasActiveFilters
                ? resetFilters
                : canCreateTask
                  ? onCreateTask
                  : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-xs font-semibold text-sage-800">
                    <th className="whitespace-nowrap py-3 pl-4 pr-2">{t('tasks.list.colId')}</th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('title')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        {t('tasks.list.colTask')} <SortIndicator field="title" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">{t('tasks.list.colAssignee')}</th>
                    <th className="hidden whitespace-nowrap px-3 py-3 lg:table-cell">
                      {t('tasks.list.colCategory')}
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('priority')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        {t('tasks.list.colPriority')} <SortIndicator field="priority" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        {t('tasks.list.colStatus')} <SortIndicator field="status" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('dueDate')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        {t('tasks.list.colDue')} <SortIndicator field="dueDate" />
                      </button>
                    </th>
                    <th className="whitespace-nowrap py-3 pl-2 pr-4 text-right">
                      {t('tasks.list.colActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredAndSorted.map((task) => {
                    const overdue = isTaskOverdue(task, todayIso);
                    const assigneeName =
                      empNameById.get(task.assigneeId) ?? t('tasks.common.unassigned');
                    const deptName =
                      deptNameById.get(task.departmentId) ?? t('tasks.common.department');
                    const sharedCount = task.additionalAssigneeIds.length;
                    const allowEdit = canEditTask ? canEditTask(task) : true;
                    const wasEdited = Boolean(task.editHistory && task.editHistory.length > 0);
                    return (
                      <tr key={task.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="whitespace-nowrap py-2.5 pl-4 pr-2 font-mono text-xs tabular-nums text-sage-700">
                          {task.id}
                        </td>
                        <td className="max-w-[240px] px-3 py-2.5 xl:max-w-[300px]">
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
                            {sharedCount > 0
                              ? ` · ${t('tasks.list.sharedCount', { count: sharedCount })}`
                              : ''}
                            {wasEdited ? ` · ${t('tasks.list.editedTag')}` : ''}
                          </p>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-xs text-sage-800">
                          {assigneeName}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-2.5 text-xs text-sage-700 lg:table-cell">
                          {getTaskCategoryLabel(language, task.category)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <PriorityText priority={task.priority} />
                        </td>
                        <td className="max-w-[155px] px-3 py-2.5 leading-snug">
                          <StatusText
                            status={task.status}
                            overdue={overdue}
                            closedIncomplete={task.closedIncomplete}
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-sage-800">
                          <div>{task.dueDate}</div>
                          <div className="text-[11px] text-sage-700">{task.dueTime}</div>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pl-2 pr-4 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={t('tasks.list.viewAria', { id: task.id })}
                              title={t('tasks.common.view')}
                              onClick={() => onViewTask(task)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900"
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </button>
                            {allowEdit && (
                              <button
                                type="button"
                                aria-label={t('tasks.list.editAria', { id: task.id })}
                                title={t('tasks.common.edit')}
                                onClick={() => onEditTask(task)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                            {canCreateTask && onDuplicateTask && (
                              <button
                                type="button"
                                aria-label={t('tasks.list.duplicateAria', { id: task.id })}
                                title={t('tasks.common.duplicate')}
                                onClick={() => onDuplicateTask(task)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-brand-green"
                              >
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={t('tasks.list.deleteAria', { id: task.id })}
                              title={t('tasks.common.delete')}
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
                const allowEdit = canEditTask ? canEditTask(task) : true;
                return (
                  <li key={task.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] tabular-nums text-sage-700">
                          {task.id} · {getTaskCategoryLabel(language, task.category)}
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
                      {empNameById.get(task.assigneeId) ?? t('tasks.common.unassigned')} ·{' '}
                      {t('tasks.list.duePrefix')}{' '}
                      <span className="font-mono tabular-nums">{task.dueDate}</span>
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <StatusText
                        status={task.status}
                        overdue={overdue}
                        closedIncomplete={task.closedIncomplete}
                      />
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onViewTask(task)}>
                          {t('tasks.common.view')}
                        </Button>
                        {allowEdit && (
                          <Button variant="ghost" size="sm" onClick={() => onEditTask(task)}>
                            {t('tasks.common.edit')}
                          </Button>
                        )}
                        {canCreateTask && onDuplicateTask && (
                          <button
                            type="button"
                            aria-label={t('tasks.list.duplicateAria', { id: task.id })}
                            onClick={() => onDuplicateTask(task)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-brand-green"
                          >
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={t('tasks.list.deleteAria', { id: task.id })}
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

      {/* Delete Confirmation Modal (G-02 / C-01 preserved until user decides) */}
      <Modal
        open={Boolean(pendingDelete)}
        title={
          pendingDelete
            ? t('tasks.list.deleteTitle', { id: pendingDelete.id })
            : t('tasks.list.deleteTitleFallback')
        }
        onClose={() => setPendingDelete(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
              {t('tasks.common.cancel')}
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete}>
              {t('tasks.common.confirmDelete')}
            </Button>
          </>
        }
      >
        {pendingDelete && (
          <p className="text-sm text-sage-800">
            {t('tasks.list.deleteBody', { title: pendingDelete.title })}
          </p>
        )}
      </Modal>
    </div>
  );
}
