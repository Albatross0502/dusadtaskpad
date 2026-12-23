import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Copy,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CustomDateSelection,
  DemoDataset,
  SavedTaskViewRecord,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
} from '../../utils/customDates';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  getTaskCategoryLabel,
  getTaskPriorityLabel,
  getTaskStatusLabel,
} from '../../utils/i18n';
import {
  computeSubtaskSummary,
  deleteTaskView,
  getDependencyState,
  loadSavedTaskViews,
  saveTaskView,
  type BulkTaskAction,
} from '../../utils/productivity';
import {
  sortTasks,
  type SortDirection,
  type TaskSortField,
} from '../../utils/tasks';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface TaskListViewProps {
  title: string;
  subtitle: string;
  tasks: TaskRecord[];
  dataset: DemoDataset;
  todayIso: string;
  currentUserId?: string;
  hideCategoryFilter?: boolean;
  canCreateTask?: boolean;
  canEditTask?: (task: TaskRecord) => boolean;
  onCreateTask: () => void;
  onViewTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDuplicateTask?: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onBulkAction?: (selectedIds: string[], action: BulkTaskAction) => void;
  onOpenWorkloadHub?: () => void;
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
  currentUserId = 'demo-user',
  hideCategoryFilter = false,
  canCreateTask = true,
  canEditTask,
  onCreateTask,
  onViewTask,
  onEditTask,
  onDuplicateTask,
  onDeleteTask,
  onBulkAction,
  onOpenWorkloadHub,
}: TaskListViewProps) {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );
  const [sortField, setSortField] = useState<TaskSortField>('dueDate');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [pendingDelete, setPendingDelete] = useState<TaskRecord | null>(null);

  // Saved Views (B-08)
  const [savedViews, setSavedViews] = useState<SavedTaskViewRecord[]>(() => loadSavedTaskViews());
  const [savingViewOpen, setSavingViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');

  // Bulk Selection (B-04)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<BulkTaskAction['type']>('set_priority');
  const [bulkValue, setBulkValue] = useState<string>('High');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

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
    statusFilter !== 'All' ||
    blockedOnly ||
    isCustomDateSelectionActive(customDates);

  function resetFilters() {
    setSearchQuery('');
    setDepartmentFilter('all');
    setCategoryFilter('All');
    setPriorityFilter('All');
    setStatusFilter('All');
    setBlockedOnly(false);
    setCustomDates(createEmptyCustomDateSelection());
  }

  function handleSaveCurrentView() {
    const name = newViewName.trim();
    if (!name) return;
    const view: SavedTaskViewRecord = {
      id: `view-${Date.now()}`,
      name,
      ownerUserId: currentUserId,
      filters: {
        searchQuery,
        departmentFilter: effectiveDepartmentFilter,
        categoryFilter,
        priorityFilter,
        statusFilter,
        blockedOnly,
        customDates,
      },
      createdAt: todayIso,
    };
    setSavedViews(saveTaskView(view));
    setNewViewName('');
    setSavingViewOpen(false);
  }

  function applySavedView(view: SavedTaskViewRecord) {
    setSearchQuery(view.filters.searchQuery);
    setDepartmentFilter(view.filters.departmentFilter);
    setCategoryFilter(view.filters.categoryFilter);
    setPriorityFilter(view.filters.priorityFilter);
    setStatusFilter(view.filters.statusFilter);
    setBlockedOnly(Boolean(view.filters.blockedOnly));
    setCustomDates(view.filters.customDates ?? createEmptyCustomDateSelection());
  }

  function handleDeleteView(viewId: string) {
    setSavedViews(deleteTaskView(viewId));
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
      if (blockedOnly && !getDependencyState(task, dataset.tasks).isBlocked) {
        return false;
      }
      if (!matchesCustomDateSelection(task.dueDate, customDates)) {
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
    dataset.tasks,
    searchQuery,
    effectiveDepartmentFilter,
    categoryFilter,
    priorityFilter,
    statusFilter,
    blockedOnly,
    customDates,
    hideCategoryFilter,
    sortField,
    sortDir,
    empNameById,
    deptNameById,
  ]);

  const visibleIds = useMemo(() => filteredAndSorted.map((t) => t.id), [filteredAndSorted]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function toggleRowSelection(taskId: string) {
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  }

  function executeBulkAction(reason: string) {
    if (!onBulkAction || selectedIds.length === 0) {
      setBulkConfirmOpen(false);
      return;
    }
    let action: BulkTaskAction;
    if (bulkMode === 'reassign') {
      action = { type: 'reassign', toEmployeeId: bulkValue, reason };
    } else if (bulkMode === 'set_priority') {
      action = { type: 'set_priority', priority: bulkValue as TaskPriority, reason };
    } else if (bulkMode === 'set_due_date') {
      action = { type: 'set_due_date', dueDate: bulkValue, reason };
    } else {
      action = { type: 'set_status', status: bulkValue as TaskStatus, reason };
    }
    onBulkAction(selectedIds, action);
    setSelectedIds([]);
    setBulkConfirmOpen(false);
  }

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
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenWorkloadHub && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
              onClick={onOpenWorkloadHub}
            >
              {t('p13.hub.openBtn')}
            </Button>
          )}
          {canCreateTask && (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={onCreateTask}
            >
              {t('tasks.common.createTask')}
            </Button>
          )}
        </div>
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <CustomDateFilter
              idPrefix="task-list-custom-dates"
              value={customDates}
              onApply={setCustomDates}
              onReset={() => setCustomDates(createEmptyCustomDateSelection())}
            />
            <button
              type="button"
              aria-pressed={blockedOnly}
              onClick={() => setBlockedOnly((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                blockedOnly
                  ? 'border-status-danger bg-status-danger/10 text-status-danger'
                  : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('p13.filters.blockedOnly')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSavingViewOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-800 transition-colors hover:border-brand-green hover:text-dusad-green-700"
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              {t('p13.views.saveBtn')}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-dusad-green-700 hover:underline"
              >
                {t('tasks.common.resetFilters')}
              </button>
            )}
          </div>
        </div>
        {savedViews.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-sage-200 pt-2.5">
            <span className="text-[11px] font-semibold text-sage-700">
              {t('p13.views.label')}:
            </span>
            {savedViews.map((view) => (
              <span
                key={view.id}
                className="inline-flex items-center overflow-hidden rounded-md border border-sage-400 bg-sage-100/70 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => applySavedView(view)}
                  className="px-2 py-1 font-medium text-sage-900 hover:bg-brand-green-soft hover:text-dusad-green-700"
                >
                  {view.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete saved view ${view.name}`}
                  onClick={() => handleDeleteView(view.id)}
                  className="px-1.5 py-1 text-sage-600 hover:bg-status-danger/10 hover:text-status-danger"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
      </Surface>

      {/* Bulk Action Toolbar (B-04) */}
      {onBulkAction && selectedIds.length > 0 && (
        <Surface className="border-brand-green/40 bg-dusad-green-100/45 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-dusad-green-700">
                {t('p13.bulk.selectedCount', { count: selectedIds.length })}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-medium text-sage-700 underline hover:text-sage-900"
              >
                {t('p13.bulk.clearSelection')}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t('p13.bulk.actionLabel')}
                value={bulkMode}
                onChange={(e) => {
                  const nextMode = e.target.value as BulkTaskAction['type'];
                  setBulkMode(nextMode);
                  if (nextMode === 'set_priority') setBulkValue('High');
                  else if (nextMode === 'set_status') setBulkValue('In Progress');
                  else if (nextMode === 'set_due_date') setBulkValue(todayIso);
                  else setBulkValue(dataset.employees.find((emp) => emp.active)?.id ?? '');
                }}
                className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900"
              >
                <option value="set_priority">{t('p13.bulk.modePriority')}</option>
                <option value="reassign">{t('p13.bulk.modeReassign')}</option>
                <option value="set_due_date">{t('p13.bulk.modeDueDate')}</option>
                <option value="set_status">{t('p13.bulk.modeStatus')}</option>
              </select>

              {bulkMode === 'reassign' && (
                <select
                  aria-label={t('p13.bulk.valueLabel')}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900"
                >
                  {dataset.employees
                    .filter((emp) => emp.active)
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                </select>
              )}
              {bulkMode === 'set_priority' && (
                <select
                  aria-label={t('p13.bulk.valueLabel')}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900"
                >
                  {(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => (
                    <option key={p} value={p}>
                      {getTaskPriorityLabel(language, p)}
                    </option>
                  ))}
                </select>
              )}
              {bulkMode === 'set_due_date' && (
                <input
                  type="date"
                  aria-label={t('p13.bulk.valueLabel')}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900"
                />
              )}
              {bulkMode === 'set_status' && (
                <select
                  aria-label={t('p13.bulk.valueLabel')}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900"
                >
                  {ALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {getTaskStatusLabel(language, s)}
                    </option>
                  ))}
                </select>
              )}

              <Button
                variant="primary"
                size="sm"
                onClick={() => setBulkConfirmOpen(true)}
              >
                {t('p13.bulk.applyBtn')}
              </Button>
            </div>
          </div>
        </Surface>
      )}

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
                    {onBulkAction && (
                      <th className="w-9 py-3 pl-3 pr-1">
                        <input
                          type="checkbox"
                          aria-label={t('p13.bulk.selectAllAria')}
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="h-3.5 w-3.5 accent-brand-green"
                        />
                      </th>
                    )}
                    <th className={`whitespace-nowrap py-3 pr-2 ${onBulkAction ? 'pl-2' : 'pl-4'}`}>
                      {t('tasks.list.colId')}
                    </th>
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
                    const depState = getDependencyState(task, dataset.tasks);
                    const subSummary = computeSubtaskSummary(task);
                    const isSelected = selectedIds.includes(task.id);
                    return (
                      <tr
                        key={task.id}
                        className={`transition-colors hover:bg-sage-100/70 ${
                          isSelected ? 'bg-dusad-green-100/35' : ''
                        }`}
                      >
                        {onBulkAction && (
                          <td className="w-9 py-2.5 pl-3 pr-1">
                            <input
                              type="checkbox"
                              aria-label={t('p13.bulk.selectRowAria', { id: task.id })}
                              checked={isSelected}
                              onChange={() => toggleRowSelection(task.id)}
                              className="h-3.5 w-3.5 accent-brand-green"
                            />
                          </td>
                        )}
                        <td
                          className={`whitespace-nowrap py-2.5 pr-2 font-mono text-xs tabular-nums text-sage-700 ${
                            onBulkAction ? 'pl-2' : 'pl-4'
                          }`}
                        >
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
                            {subSummary.total > 0
                              ? ` · ✓ ${subSummary.completed}/${subSummary.total}`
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
                          {depState.isBlocked && (
                            <span className="mt-0.5 inline-flex items-center gap-1 rounded border border-status-danger/30 bg-status-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-danger">
                              <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                              {t('p13.deps.blockedBadge')}
                            </span>
                          )}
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
                const depState = getDependencyState(task, dataset.tasks);
                const subSummary = computeSubtaskSummary(task);
                const isSelected = selectedIds.includes(task.id);
                return (
                  <li key={task.id} className={`p-4 ${isSelected ? 'bg-dusad-green-100/35' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {onBulkAction && (
                          <input
                            type="checkbox"
                            aria-label={t('p13.bulk.selectRowAria', { id: task.id })}
                            checked={isSelected}
                            onChange={() => toggleRowSelection(task.id)}
                            className="mt-1 h-4 w-4 shrink-0 accent-brand-green"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] tabular-nums text-sage-700">
                            {task.id} · {getTaskCategoryLabel(language, task.category)}
                            {subSummary.total > 0
                              ? ` · ✓ ${subSummary.completed}/${subSummary.total}`
                              : ''}
                          </p>
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="mt-0.5 text-left text-sm font-semibold text-sage-900 hover:text-brand-green"
                          >
                            {task.title}
                          </button>
                        </div>
                      </div>
                      <PriorityText priority={task.priority} />
                    </div>
                    <p className="mt-1.5 text-xs text-sage-700">
                      {empNameById.get(task.assigneeId) ?? t('tasks.common.unassigned')} ·{' '}
                      {t('tasks.list.duePrefix')}{' '}
                      <span className="font-mono tabular-nums">{task.dueDate}</span>
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusText
                          status={task.status}
                          overdue={overdue}
                          closedIncomplete={task.closedIncomplete}
                        />
                        {depState.isBlocked && (
                          <span className="inline-flex items-center gap-1 rounded border border-status-danger/30 bg-status-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-danger">
                            <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                            {t('p13.deps.blockedBadge')}
                          </span>
                        )}
                      </div>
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

      {/* Save View Modal (B-08) */}
      <Modal
        open={savingViewOpen}
        title={t('p13.views.modalTitle')}
        onClose={() => setSavingViewOpen(false)}
        maxWidthClass="max-w-sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setSavingViewOpen(false)}>
              {t('tasks.common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!newViewName.trim()}
              onClick={handleSaveCurrentView}
            >
              {t('p13.views.saveBtn')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="save-view-name" className="text-xs font-semibold text-sage-800">
            {t('p13.views.nameLabel')}
          </label>
          <input
            id="save-view-name"
            type="text"
            autoFocus
            value={newViewName}
            onChange={(e) => setNewViewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveCurrentView();
              }
            }}
            placeholder={t('p13.views.namePlaceholder')}
            className="h-9 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>
      </Modal>

      {/* Bulk Action Confirmation Dialog (B-04) */}
      <ConfirmDialog
        open={bulkConfirmOpen}
        title={t('p13.bulk.confirmTitle')}
        description={t('p13.bulk.confirmDesc', { count: selectedIds.length })}
        confirmLabel={t('p13.bulk.applyBtn')}
        cancelLabel={t('tasks.common.cancel')}
        onConfirm={executeBulkAction}
        onClose={() => setBulkConfirmOpen(false)}
      />
    </div>
  );
}
