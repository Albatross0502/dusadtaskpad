import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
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
import {
  buildPriorityDistributionData,
  buildStatusDistributionData,
  buildTasksCsv,
  buildTasksCsvFilename,
  buildTasksTableMatrix,
  buildTasksXlsxFilename,
  downloadUtf8Csv,
} from '../../utils/reports';
import {
  formatDateRangeLabel,
  isDateInIsoRange,
} from '../../utils/dateRange';
import { downloadXlsxWorkbook, type XlsxSheetInput } from '../../utils/xlsxExport';
import {
  paginateRows,
  readHiddenColumns,
  toggleColumnVisibility,
  writeHiddenColumns,
  type PageSizeOption,
} from '../../utils/tableControls';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { DateRangePicker } from '../ui/DateRangePicker';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ColumnToggleMenu, TablePaginationBar, type ColumnOption } from '../ui/TableControls';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';
import { TaskImportModal } from './TaskImportModal';

interface TaskListViewProps {
  title: string;
  subtitle: string;
  tasks: TaskRecord[];
  dataset: DemoDataset;
  todayIso: string;
  currentUserId?: string;
  hideCategoryFilter?: boolean;
  canCreateTask?: boolean;
  canDeleteTask?: boolean;
  canEditTask?: (task: TaskRecord) => boolean;
  onCreateTask: () => void;
  onViewTask: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDuplicateTask?: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord, reason?: string) => void;
  onBulkAction?: (selectedIds: string[], action: BulkTaskAction) => void;
  onImportTasks?: (tasks: TaskRecord[]) => void;
  onOpenWorkloadHub?: () => void;
}

const TASKS_HIDDEN_COLS_KEY = 'dusad-tasks-hidden-cols';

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
  canDeleteTask = true,
  canEditTask,
  onCreateTask,
  onViewTask,
  onEditTask,
  onDuplicateTask,
  onDeleteTask,
  onBulkAction,
  onImportTasks,
  onOpenWorkloadHub,
}: TaskListViewProps) {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );
  const [sortField, setSortField] = useState<TaskSortField>('dueDate');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [pendingDelete, setPendingDelete] = useState<TaskRecord | null>(null);
  const [archiveReason, setArchiveReason] = useState('');

  // Saved Views (B-08)
  const [savedViews, setSavedViews] = useState<SavedTaskViewRecord[]>(() => loadSavedTaskViews());
  const [savingViewOpen, setSavingViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');

  // Bulk Selection (B-04)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<BulkTaskAction['type']>('set_priority');
  const [bulkValue, setBulkValue] = useState<string>('High');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [hiddenCols, setHiddenCols] = useState<string[]>(() =>
    readHiddenColumns(TASKS_HIDDEN_COLS_KEY)
  );
  const isColVisible = (colId: string) => !hiddenCols.includes(colId);

  const columnOptions = useMemo<ColumnOption[]>(
    () => [
      { id: 'id', label: t('tasks.list.colId') },
      { id: 'task', label: t('tasks.list.colTask'), locked: true },
      { id: 'assignee', label: t('tasks.list.colAssignee') },
      { id: 'category', label: t('tasks.list.colCategory') },
      { id: 'priority', label: t('tasks.list.colPriority') },
      { id: 'status', label: t('tasks.list.colStatus') },
      { id: 'due', label: t('tasks.list.colDue') },
      { id: 'actions', label: t('tasks.list.colActions'), locked: true },
    ],
    [t]
  );

  function handleToggleCol(colId: string) {
    const allIds = columnOptions.map((c) => c.id);
    const next = toggleColumnVisibility(hiddenCols, colId, allIds);
    setHiddenCols(next);
    writeHiddenColumns(TASKS_HIDDEN_COLS_KEY, next);
  }

  function handleResetCols() {
    setHiddenCols([]);
    writeHiddenColumns(TASKS_HIDDEN_COLS_KEY, []);
  }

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
    Boolean(dateFrom || dateTo) ||
    isCustomDateSelectionActive(customDates);

  function resetFilters() {
    setSearchQuery('');
    setDepartmentFilter('all');
    setCategoryFilter('All');
    setPriorityFilter('All');
    setStatusFilter('All');
    setBlockedOnly(false);
    setDateFrom('');
    setDateTo('');
    setCustomDates(createEmptyCustomDateSelection());
    setPage(1);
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
        dateFrom,
        dateTo,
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
    setDateFrom(view.filters.dateFrom ?? '');
    setDateTo(view.filters.dateTo ?? '');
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
      if ((dateFrom || dateTo) && !isDateInIsoRange(task.dueDate, dateFrom, dateTo)) {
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
    dateFrom,
    dateTo,
    customDates,
    hideCategoryFilter,
    sortField,
    sortDir,
    empNameById,
    deptNameById,
  ]);

  const pagedRows = useMemo(
    () => paginateRows(filteredAndSorted, page, pageSize),
    [filteredAndSorted, page, pageSize]
  );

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
      onDeleteTask(pendingDelete, archiveReason.trim() || undefined);
      setPendingDelete(null);
      setArchiveReason('');
    }
  }

  function handleExportCsv() {
    if (filteredAndSorted.length === 0) {
      return;
    }
    const csv = buildTasksCsv(dataset, filteredAndSorted);
    const filename = buildTasksCsvFilename(title, todayIso, hasActiveFilters);
    downloadUtf8Csv(filename, csv);
  }

  function handleExportExcel() {
    if (filteredAndSorted.length === 0) {
      return;
    }
    const filterLabel = hasActiveFilters ? 'Filtered' : 'All Visible';
    const rangeLabel = formatDateRangeLabel(dateFrom, dateTo, language);
    const meta = [
      `${COMPANY_NAME} — ${APP_NAME} · ${title}`,
      `Generated: ${todayIso} · ${filterLabel} (${filteredAndSorted.length} tasks)${
        rangeLabel ? ` · Date Range: ${rangeLabel}` : ''
      }`,
    ];
    const priorityStats = buildPriorityDistributionData(filteredAndSorted);
    const statusStats = buildStatusDistributionData(filteredAndSorted);
    const summarySheet: XlsxSheetInput = {
      name: 'Summary',
      metadataLines: meta,
      headers: ['Metric', 'Count', 'Share / Note'],
      rows: [
        ['Total Tasks Shown', filteredAndSorted.length, filterLabel],
        ...priorityStats.map((item) => [`Priority: ${item.label}`, item.count, `${item.percent}%`]),
        ...statusStats.map((item) => [`Status: ${item.label}`, item.count, `${item.percent}%`]),
      ],
      summaryRow: ['Total Tasks', filteredAndSorted.length, ''],
    };
    const matrix = buildTasksTableMatrix(dataset, filteredAndSorted);
    const tasksSheet: XlsxSheetInput = {
      name: 'Tasks',
      metadataLines: meta,
      headers: matrix.headers,
      rows: matrix.rows,
    };
    downloadXlsxWorkbook(buildTasksXlsxFilename(title, todayIso, hasActiveFilters), [
      summarySheet,
      tasksSheet,
    ]);
  }

  async function handleExportPdf() {
    if (filteredAndSorted.length === 0 || exportingPdf) {
      return;
    }
    setExportingPdf(true);
    try {
      const { downloadTasksSummaryPdf } = await import('../../utils/taskPdfReport');
      downloadTasksSummaryPdf({
        title,
        subtitle,
        tasks: filteredAndSorted,
        dataset,
        todayIso,
        filters: {
          searchQuery,
          departmentId: effectiveDepartmentFilter,
          category: hideCategoryFilter ? 'All' : categoryFilter,
          priority: priorityFilter,
          status: statusFilter,
          blockedOnly,
          dateFrom,
          dateTo,
          customDates,
        },
        isFiltered: hasActiveFilters,
      });
    } finally {
      setExportingPdf(false);
    }
  }

  const countLabel =
    filteredAndSorted.length === 1
      ? t('tasks.list.shownSingular', { count: filteredAndSorted.length })
      : t('tasks.list.shownPlural', { count: filteredAndSorted.length });

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-dusad-green-700">{countLabel}</p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">{title}</h2>
          <p className="mt-1 text-sm text-sage-700">{subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start lg:justify-end">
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
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredAndSorted.length === 0}
            aria-label={t('tasks.list.exportCsvAria', { count: filteredAndSorted.length })}
            title={
              filteredAndSorted.length === 0
                ? t('tasks.list.exportCsvEmpty')
                : t('tasks.list.exportCsvAria', { count: filteredAndSorted.length })
            }
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            {t('tasks.list.exportCsv')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredAndSorted.length === 0}
            aria-label={t('tasks.list.exportExcelAria', { count: filteredAndSorted.length })}
            title={
              filteredAndSorted.length === 0
                ? t('tasks.list.exportExcelEmpty')
                : t('tasks.list.exportExcelAria', { count: filteredAndSorted.length })
            }
            icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            onClick={handleExportExcel}
          >
            {t('tasks.list.exportExcel')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredAndSorted.length === 0 || exportingPdf}
            aria-label={t('tasks.list.exportPdfAria', { count: filteredAndSorted.length })}
            title={
              filteredAndSorted.length === 0
                ? t('tasks.list.exportPdfEmpty')
                : t('tasks.list.exportPdfAria', { count: filteredAndSorted.length })
            }
            icon={<FileText className="h-4 w-4" aria-hidden="true" />}
            onClick={handleExportPdf}
          >
            {exportingPdf ? t('tasks.list.exportPdfGenerating') : t('tasks.list.exportPdf')}
          </Button>
          {canCreateTask && onImportTasks && (
            <Button
              variant="secondary"
              size="sm"
              data-testid="import-tasks-btn"
              icon={<Upload className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setImportOpen(true)}
            >
              {t('import.triggerBtn')}
            </Button>
          )}
          {canCreateTask && (
            <Button
              variant="primary"
              size="sm"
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
            <DateRangePicker
              idPrefix="task-list-date-range"
              from={dateFrom}
              to={dateTo}
              todayIso={todayIso}
              onChange={({ from, to }) => {
                setDateFrom(from);
                setDateTo(to);
              }}
            />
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
            <ColumnToggleMenu
              columns={columnOptions}
              hiddenColumnIds={hiddenCols}
              onToggleColumn={handleToggleCol}
              onReset={handleResetCols}
              testId="tasks-column-toggle"
            />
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
                      <th scope="col" className="w-9 py-3 pl-3 pr-1">
                        <input
                          type="checkbox"
                          aria-label={t('p13.bulk.selectAllAria')}
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="h-3.5 w-3.5 accent-brand-green"
                        />
                      </th>
                    )}
                    {isColVisible('id') && (
                      <th scope="col" className={`whitespace-nowrap py-3 pr-2 ${onBulkAction ? 'pl-2' : 'pl-4'}`}>
                        {t('tasks.list.colId')}
                      </th>
                    )}
                    <th scope="col" className={`px-3 py-3 ${!isColVisible('id') && !onBulkAction ? 'pl-4' : ''}`}>
                      <button
                        type="button"
                        onClick={() => toggleSort('title')}
                        className="whitespace-nowrap font-semibold hover:text-sage-900"
                      >
                        {t('tasks.list.colTask')} <SortIndicator field="title" />
                      </button>
                    </th>
                    {isColVisible('assignee') && (
                      <th scope="col" className="whitespace-nowrap px-3 py-3">{t('tasks.list.colAssignee')}</th>
                    )}
                    {isColVisible('category') && (
                      <th scope="col" className="hidden whitespace-nowrap px-3 py-3 lg:table-cell">
                        {t('tasks.list.colCategory')}
                      </th>
                    )}
                    {isColVisible('priority') && (
                      <th scope="col" className="whitespace-nowrap px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('priority')}
                          className="whitespace-nowrap font-semibold hover:text-sage-900"
                        >
                          {t('tasks.list.colPriority')} <SortIndicator field="priority" />
                        </button>
                      </th>
                    )}
                    {isColVisible('status') && (
                      <th scope="col" className="whitespace-nowrap px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('status')}
                          className="whitespace-nowrap font-semibold hover:text-sage-900"
                        >
                          {t('tasks.list.colStatus')} <SortIndicator field="status" />
                        </button>
                      </th>
                    )}
                    {isColVisible('due') && (
                      <th scope="col" className="whitespace-nowrap px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('dueDate')}
                          className="whitespace-nowrap font-semibold hover:text-sage-900"
                        >
                          {t('tasks.list.colDue')} <SortIndicator field="dueDate" />
                        </button>
                      </th>
                    )}
                    <th scope="col" className="whitespace-nowrap py-3 pl-2 pr-4 text-right">
                      {t('tasks.list.colActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {pagedRows.items.map((task) => {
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
                        {isColVisible('id') && (
                          <td
                            className={`whitespace-nowrap py-2.5 pr-2 font-mono text-xs tabular-nums text-sage-700 ${
                              onBulkAction ? 'pl-2' : 'pl-4'
                            }`}
                          >
                            {task.id}
                          </td>
                        )}
                        <td className={`max-w-[240px] px-3 py-2.5 xl:max-w-[300px] ${!isColVisible('id') && !onBulkAction ? 'pl-4' : ''}`}>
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
                        {isColVisible('assignee') && (
                          <td className="max-w-[140px] truncate px-3 py-2.5 text-xs text-sage-800">
                            {assigneeName}
                          </td>
                        )}
                        {isColVisible('category') && (
                          <td className="hidden whitespace-nowrap px-3 py-2.5 text-xs text-sage-700 lg:table-cell">
                            {getTaskCategoryLabel(language, task.category)}
                          </td>
                        )}
                        {isColVisible('priority') && (
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <PriorityText priority={task.priority} />
                          </td>
                        )}
                        {isColVisible('status') && (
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
                        )}
                        {isColVisible('due') && (
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-sage-800">
                            <div>{task.dueDate}</div>
                            <div className="text-[11px] text-sage-700">{task.dueTime}</div>
                          </td>
                        )}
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
                            {canDeleteTask && !task.archived && (
                              <button
                                type="button"
                                aria-label={t('tasks.list.deleteAria', { id: task.id })}
                                title={t('tasks.common.delete')}
                                onClick={() => {
                                  setArchiveReason('');
                                  setPendingDelete(task);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-brand-orange-soft hover:text-[#9E470A]"
                              >
                                <Archive className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Touch-Friendly Card List */}
            <ul className="flex flex-col gap-3 p-3 md:hidden">
              {pagedRows.items.map((task) => {
                const overdue = isTaskOverdue(task, todayIso);
                const allowEdit = canEditTask ? canEditTask(task) : true;
                const depState = getDependencyState(task, dataset.tasks);
                const subSummary = computeSubtaskSummary(task);
                const isSelected = selectedIds.includes(task.id);
                const assigneeName =
                  empNameById.get(task.assigneeId) ?? t('tasks.common.unassigned');
                const progressPct = Math.max(0, Math.min(100, task.progressPercent ?? 0));
                return (
                  <li
                    key={task.id}
                    className={`rounded-xl border p-4 shadow-[0_1px_3px_rgba(15,41,26,0.05)] transition-colors ${
                      isSelected
                        ? 'border-brand-green bg-dusad-green-100/40'
                        : 'border-sage-400 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {onBulkAction && (
                          <input
                            type="checkbox"
                            aria-label={t('p13.bulk.selectRowAria', { id: task.id })}
                            checked={isSelected}
                            onChange={() => toggleRowSelection(task.id)}
                            className="mt-1 h-5 w-5 shrink-0 accent-brand-green"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-sage-700">
                            <span className="font-mono font-semibold tabular-nums">
                              {task.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{getTaskCategoryLabel(language, task.category)}</span>
                            {subSummary.total > 0 && (
                              <span className="font-mono font-semibold text-dusad-green-700">
                                ✓ {subSummary.completed}/{subSummary.total}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="mt-1 text-left text-[15px] font-semibold leading-snug text-sage-900 active:text-brand-green"
                          >
                            {task.title}
                          </button>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <PriorityText priority={task.priority} />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-sage-700">
                      <span className="truncate font-medium text-sage-900">{assigneeName}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums">
                        {t('tasks.list.duePrefix')} {task.dueDate}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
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

                    {progressPct > 0 && (
                      <div className="mt-3 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sage-200">
                          <div
                            className="h-full rounded-full bg-brand-green transition-[width]"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-semibold tabular-nums text-sage-700">
                          {progressPct}%
                        </span>
                      </div>
                    )}

                    <div className="mt-3.5 flex items-center gap-2 border-t border-sage-300/80 pt-3">
                      <button
                        type="button"
                        onClick={() => onViewTask(task)}
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-green px-3 text-xs font-semibold text-white shadow-xs transition-opacity active:opacity-90"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        <span>{t('tasks.common.view')}</span>
                      </button>
                      {allowEdit && (
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-sage-400 bg-sage-100 px-3 text-xs font-semibold text-sage-900 transition-colors active:bg-sage-200"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          <span>{t('tasks.common.edit')}</span>
                        </button>
                      )}
                      {canCreateTask && onDuplicateTask && (
                        <button
                          type="button"
                          aria-label={t('tasks.list.duplicateAria', { id: task.id })}
                          onClick={() => onDuplicateTask(task)}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sage-400 bg-sage-100 text-sage-800 transition-colors active:bg-sage-200"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      {canDeleteTask && !task.archived && (
                        <button
                          type="button"
                          aria-label={t('tasks.list.deleteAria', { id: task.id })}
                          onClick={() => {
                            setArchiveReason('');
                            setPendingDelete(task);
                          }}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dusad-warm-300 bg-brand-orange-soft/60 text-[#9E470A] transition-colors active:bg-brand-orange-soft"
                        >
                          <Archive className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <TablePaginationBar
              meta={pagedRows.meta}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              testIdPrefix="tasks-pagination"
            />
          </>
        )}
      </Surface>

      {/* Cancel / Archive Confirmation Modal (G-02: Permanent delete disabled) */}
      <Modal
        open={Boolean(pendingDelete)}
        title={
          pendingDelete
            ? t('tasks.list.deleteTitle', { id: pendingDelete.id })
            : t('tasks.list.deleteTitleFallback')
        }
        onClose={() => {
          setPendingDelete(null);
          setArchiveReason('');
        }}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPendingDelete(null);
                setArchiveReason('');
              }}
            >
              {t('tasks.common.cancel')}
            </Button>
            <Button variant="orange" size="sm" onClick={confirmDelete}>
              {t('tasks.common.confirmDelete')}
            </Button>
          </>
        }
      >
        {pendingDelete && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-sage-800">
              {t('tasks.list.deleteBody', { title: pendingDelete.title })}
            </p>
            <div>
              <label
                htmlFor="archive-task-reason"
                className="block text-xs font-semibold text-sage-800"
              >
                {language === 'hi' ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}
              </label>
              <textarea
                id="archive-task-reason"
                rows={2}
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'यह कार्य क्यों रद्द / आर्काइव किया जा रहा है?'
                    : 'Why is this task being cancelled or archived?'
                }
                className="mt-1 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </div>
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

      {canCreateTask && onImportTasks && (
        <TaskImportModal
          open={importOpen}
          dataset={dataset}
          creatorId={currentUserId}
          todayIso={todayIso}
          timestamp={`${todayIso} ${new Date().toTimeString().slice(0, 5)}`}
          onClose={() => setImportOpen(false)}
          onImport={onImportTasks}
        />
      )}
    </div>
  );
}
