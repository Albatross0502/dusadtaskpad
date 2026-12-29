import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Building2, ChevronDown, ChevronRight, Flag, GripVertical, Layers, Search, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  CustomDateSelection,
  DemoDataset,
  DemoUser,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain';
import type { PermissionMatrix } from '../../utils/admin';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
} from '../../utils/customDates';
import { isTaskOverdue } from '../../utils/dashboard';
import { isClosedIncompleteTask } from '../../utils/foundationSchema';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import {
  BOARD_SWIMLANE_STORAGE_KEY,
  TASK_BOARD_COLUMNS,
  buildBoardSwimlanes,
  computeBoardAutoScrollDelta,
  computeTaskProgressRing,
  evaluateBoardDrop,
  getBoardTransitionAction,
  getValidBoardDestinations,
  parseBoardSwimlaneMode,
  requiresBoardTransitionReason,
  type BoardSwimlaneMode,
  type ProgressRingTone,
} from '../../utils/planning';
import { canPerformWorkflowAction, type TaskWorkflowAction } from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { useEscapeKey } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';
import { PriorityText } from '../dashboards/DashboardShared';

interface StatusBoardViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentUser: DemoUser;
  actorId: string;
  todayIso: string;
  permissionMatrix?: PermissionMatrix;
  allowMultiLevelApproval?: boolean;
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

const PRIORITY_LANE_ACCENT: Record<TaskPriority, string> = {
  High: 'bg-status-danger',
  Medium: 'bg-dusad-warm-500',
  Low: 'bg-brand-green',
};

const PRIORITY_LANE_TEXT: Record<TaskPriority, string> = {
  High: 'text-status-danger',
  Medium: 'text-[#9E470A]',
  Low: 'text-dusad-green-700',
};

const PROGRESS_RING_STROKE: Record<ProgressRingTone, string> = {
  complete: 'stroke-brand-green',
  danger: 'stroke-status-danger',
  review: 'stroke-dusad-warm-500',
  active: 'stroke-brand-lime',
  hold: 'stroke-sage-700/75',
  neutral: 'stroke-brand-green/60',
};

const PROGRESS_RING_TEXT: Record<ProgressRingTone, string> = {
  complete: 'text-dusad-green-700',
  danger: 'text-status-danger',
  review: 'text-[#9E470A]',
  active: 'text-dusad-green-700',
  hold: 'text-sage-700',
  neutral: 'text-sage-700',
};

function readInitialSwimlaneMode(): BoardSwimlaneMode {
  try {
    return parseBoardSwimlaneMode(window.localStorage.getItem(BOARD_SWIMLANE_STORAGE_KEY));
  } catch {
    return 'none';
  }
}

export function StatusBoardView({
  dataset,
  authorisedTasks,
  currentUser,
  actorId,
  todayIso,
  permissionMatrix,
  allowMultiLevelApproval = true,
  onViewTask,
  onWorkflowAction,
}: StatusBoardViewProps) {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );
  const [swimlaneMode, setSwimlaneMode] = useState<BoardSwimlaneMode>(readInitialSwimlaneMode);
  const [activeStatusTab, setActiveStatusTab] = useState<TaskStatus>('Assigned');
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({});
  const [pendingReturn, setPendingReturn] = useState<{ task: TaskRecord; action: TaskWorkflowAction } | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [dragOverLaneKey, setDragOverLaneKey] = useState<string | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);
  const boardScrollRef = useRef<HTMLDivElement | null>(null);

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
    setDraggedTaskId(null);
    setDragOverStatus(null);
    setDragOverLaneKey(null);
    setDropNotice(null);
  }, [currentUser.id]);

  function handleSwimlaneModeChange(nextMode: BoardSwimlaneMode) {
    setSwimlaneMode(nextMode);
    setCollapsedLanes({});
    setDragOverLaneKey(null);
    try {
      window.localStorage.setItem(BOARD_SWIMLANE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    effectiveDepartmentFilter !== 'all' ||
    priorityFilter !== 'All' ||
    isCustomDateSelectionActive(customDates);

  const empName = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  const workflowOptions = useMemo(
    () => ({ permissionMatrix, allowMultiLevelApproval }),
    [permissionMatrix, allowMultiLevelApproval]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return authorisedTasks.filter((task) => {
      if (effectiveDepartmentFilter !== 'all' && task.departmentId !== effectiveDepartmentFilter) {
        return false;
      }
      if (priorityFilter !== 'All' && task.priority !== priorityFilter) {
        return false;
      }
      if (!matchesCustomDateSelection(task.dueDate, customDates)) {
        return false;
      }
      if (q) {
        const assignee = empName.get(task.assigneeId) ?? '';
        if (!`${task.id} ${task.title} ${assignee}`.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [authorisedTasks, effectiveDepartmentFilter, priorityFilter, customDates, searchQuery, empName]);

  const swimlanes = useMemo(
    () =>
      buildBoardSwimlanes({
        tasks: filteredTasks,
        mode: swimlaneMode,
        departments: dataset.departments,
        todayIso,
        priorityLabel: (p) => getTaskPriorityLabel(language, p),
        unassignedLabel: t('board.laneUnassigned'),
      }),
    [filteredTasks, swimlaneMode, dataset.departments, todayIso, language, t]
  );

  const activeDraggedTask = useMemo(
    () => (draggedTaskId ? filteredTasks.find((task) => task.id === draggedTaskId) ?? null : null),
    [draggedTaskId, filteredTasks]
  );

  const allLanesCollapsed =
    swimlaneMode !== 'none' &&
    swimlanes.length > 0 &&
    swimlanes.every((lane) => Boolean(collapsedLanes[lane.key]));

  function toggleLaneCollapsed(laneKey: string) {
    setCollapsedLanes((prev) => ({
      ...prev,
      [laneKey]: !prev[laneKey],
    }));
  }

  function toggleAllLanes() {
    if (allLanesCollapsed) {
      setCollapsedLanes({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const lane of swimlanes) {
      next[lane.key] = true;
    }
    setCollapsedLanes(next);
  }

  function clearDragState() {
    setDraggedTaskId(null);
    setDragOverStatus(null);
    setDragOverLaneKey(null);
  }

  function handleMove(task: TaskRecord, targetStatus: TaskStatus) {
    const outcome = evaluateBoardDrop({
      task,
      targetStatus,
      role: currentUser.role,
      actorId,
      options: workflowOptions,
    });
    if (!outcome.allowed) {
      if (outcome.reason === 'invalid_transition') {
        setDropNotice(
          t('board.dropRejectedInvalid', {
            id: task.id,
            from: getTaskStatusLabel(language, task.status),
            to: getTaskStatusLabel(language, targetStatus),
          })
        );
      } else if (outcome.reason === 'permission_denied') {
        setDropNotice(
          t('board.dropRejectedPermission', {
            id: task.id,
            role: currentUser.roleLabel,
            to: getTaskStatusLabel(language, targetStatus),
          })
        );
      }
      return;
    }
    setDropNotice(null);
    if (outcome.requiresReason) {
      setPendingReturn({ task, action: outcome.action });
      setReturnReason('');
      setReturnError(null);
      return;
    }
    onWorkflowAction(task.id, outcome.action, '');
  }

  function handleCardDragStart(event: DragEvent<HTMLElement>, task: TaskRecord, laneKey?: string) {
    setDropNotice(null);
    setDraggedTaskId(task.id);
    setDragOverStatus(task.status);
    setDragOverLaneKey(laneKey ?? null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
  }

  function handleBoardDragOver(event: DragEvent<HTMLDivElement>) {
    if (!draggedTaskId || !boardScrollRef.current) {
      return;
    }
    const rect = boardScrollRef.current.getBoundingClientRect();
    const delta = computeBoardAutoScrollDelta({
      pointerX: event.clientX,
      containerLeft: rect.left,
      containerRight: rect.right,
    });
    if (delta !== 0) {
      boardScrollRef.current.scrollLeft += delta;
    }
  }

  function handleColumnDragOver(event: DragEvent<HTMLElement>, status: TaskStatus, laneKey?: string) {
    const taskId = draggedTaskId || event.dataTransfer.getData('text/plain');
    if (!taskId) {
      return;
    }
    const draggedTask = filteredTasks.find((item) => item.id === taskId);
    if (!draggedTask) {
      return;
    }
    const outcome = evaluateBoardDrop({
      task: draggedTask,
      targetStatus: status,
      role: currentUser.role,
      actorId,
      options: workflowOptions,
    });
    // Always allow drop handling so invalid drops surface a clear inline explanation
    event.preventDefault();
    event.dataTransfer.dropEffect = outcome.allowed ? 'move' : 'none';
    if (dragOverStatus !== status) {
      setDragOverStatus(status);
    }
    const nextLaneKey = laneKey ?? null;
    if (dragOverLaneKey !== nextLaneKey) {
      setDragOverLaneKey(nextLaneKey);
    }
  }

  function handleColumnDragLeave(event: DragEvent<HTMLElement>, status: TaskStatus, laneKey?: string) {
    if (dragOverStatus !== status || dragOverLaneKey !== (laneKey ?? null)) {
      return;
    }
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) {
      return;
    }
    setDragOverStatus(null);
    setDragOverLaneKey(null);
  }

  function handleColumnDrop(event: DragEvent<HTMLElement>, status: TaskStatus) {
    event.preventDefault();
    const taskId = draggedTaskId || event.dataTransfer.getData('text/plain');
    clearDragState();
    if (!taskId) {
      return;
    }
    const task = filteredTasks.find((item) => item.id === taskId);
    if (!task) {
      return;
    }
    handleMove(task, status);
  }

  function submitReturnModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingReturn) {
      return;
    }
    if (!returnReason.trim()) {
      setReturnError(t('board.returnError'));
      return;
    }
    onWorkflowAction(pendingReturn.task.id, pendingReturn.action, returnReason.trim());
    setPendingReturn(null);
    setReturnReason('');
    setReturnError(null);
  }

  function resetAllFilters() {
    setSearchQuery('');
    setDepartmentFilter('all');
    setPriorityFilter('All');
    setCustomDates(createEmptyCustomDateSelection());
  }

  function renderTaskCard(task: TaskRecord, laneKey?: string, enableDrag = true) {
    const overdue = isTaskOverdue(task, todayIso);
    const closedInc = isClosedIncompleteTask(task);
    const ringSize = enableDrag ? 38 : 42;
    const ring = computeTaskProgressRing({
      progressPercent: task.progressPercent,
      status: task.status,
      overdue,
      closedIncomplete: closedInc,
      size: ringSize,
      strokeWidth: enableDrag ? 3.5 : 4,
    });
    const statusLabel = getTaskStatusLabel(language, task.status);
    const validTargets = getValidBoardDestinations(task.status).filter((dest) => {
      const action = getBoardTransitionAction(task.status, dest);
      return (
        action !== null &&
        canPerformWorkflowAction(
          task,
          action,
          currentUser.role,
          actorId,
          workflowOptions
        )
      );
    });
    const isDraggable = enableDrag && validTargets.length > 0;
    const isDragging = enableDrag && draggedTaskId === task.id;

    return (
      <article
        key={task.id}
        data-task-id={task.id}
        data-draggable={isDraggable ? 'true' : 'false'}
        draggable={isDraggable}
        title={
          isDraggable
            ? t('board.dragCardAria', { id: task.id, title: task.title })
            : undefined
        }
        onDragStart={isDraggable ? (e) => handleCardDragStart(e, task, laneKey) : undefined}
        onDragEnd={enableDrag ? clearDragState : undefined}
        className={`rounded-lg border bg-white ${enableDrag ? 'p-3' : 'p-3.5'} shadow-2xs transition-colors duration-150 ${
          isDragging
            ? 'border-dashed border-brand-green opacity-45 ring-2 ring-brand-green/35'
            : isDraggable
              ? 'cursor-grab border-sage-300 hover:border-brand-green/60 hover:shadow-xs active:cursor-grabbing'
              : 'border-sage-300'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {isDraggable && (
              <GripVertical
                className="h-3.5 w-3.5 shrink-0 text-sage-500"
                aria-hidden="true"
              />
            )}
            <span className="font-mono text-[10px] font-medium tabular-nums text-dusad-green-700">
              {task.id}
            </span>
          </div>
          <PriorityText priority={task.priority} />
        </div>
        <button
          type="button"
          onClick={() => onViewTask(task)}
          className={`mt-1.5 block w-full text-left font-semibold leading-snug text-sage-900 transition-colors hover:text-dusad-green-700 ${
            enableDrag ? 'text-xs' : 'text-sm'
          }`}
        >
          {task.title}
        </button>

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] text-sage-700">
              {empName.get(task.assigneeId) ?? 'Unassigned'}
            </p>
            <p
              className={`mt-0.5 font-mono text-[10px] leading-tight tabular-nums ${
                closedInc || overdue ? 'font-semibold text-status-danger' : 'text-sage-700/80'
              }`}
            >
              {closedInc ? (
                getTaskStatusLabel(language, 'Closed But Incomplete')
              ) : (
                <>
                  <span className="block">{t('board.duePrefix', { date: task.dueDate })}</span>
                  {overdue && <span className="block">{t('board.overdueSuffix')}</span>}
                </>
              )}
            </p>
          </div>

          <div
            role="progressbar"
            aria-valuenow={ring.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${task.id} progress: ${ring.percent}% (${statusLabel})`}
            title={`${ring.percent}% · ${statusLabel}`}
            data-testid={`task-progress-ring-${task.id}`}
            data-ring-tone={ring.tone}
            className="relative flex shrink-0 items-center justify-center"
            style={{ width: ring.size, height: ring.size }}
          >
            <svg
              width={ring.size}
              height={ring.size}
              viewBox={`0 0 ${ring.size} ${ring.size}`}
              className="block"
              aria-hidden="true"
            >
              <circle
                cx={ring.center}
                cy={ring.center}
                r={ring.radius}
                fill="none"
                strokeWidth={ring.strokeWidth}
                className="stroke-sage-300 dark:stroke-sage-500/40"
              />
              {ring.percent > 0 && (
                <circle
                  cx={ring.center}
                  cy={ring.center}
                  r={ring.radius}
                  fill="none"
                  strokeWidth={ring.strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={ring.circumference}
                  strokeDashoffset={ring.dashOffset}
                  transform={`rotate(-90 ${ring.center} ${ring.center})`}
                  className={`${PROGRESS_RING_STROKE[ring.tone]} transition-[stroke-dashoffset] duration-300 ease-out`}
                />
              )}
            </svg>
            <span
              className={`pointer-events-none absolute font-mono text-[9px] font-bold leading-none tabular-nums ${PROGRESS_RING_TEXT[ring.tone]}`}
            >
              {ring.percent}%
            </span>
          </div>
        </div>

        {validTargets.length > 0 && (
          <select
            aria-label={`Move ${task.id} to status`}
            value=""
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              const val = e.target.value as TaskStatus;
              if (val) {
                handleMove(task, val);
              }
            }}
            className={`mt-2.5 w-full rounded-md border border-sage-500/80 bg-sage-100 px-2.5 text-[11px] text-sage-800 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none ${
              enableDrag ? 'h-9 sm:h-8' : 'h-10'
            }`}
          >
            <option value="">{t('board.moveTo')}</option>
            {validTargets.map((target) => (
              <option key={target} value={target}>
                {getTaskStatusLabel(language, target)}
              </option>
            ))}
          </select>
        )}
      </article>
    );
  }

  function getColumnDropState(status: TaskStatus, laneKey?: string, isDraggedLane = true) {
    const dropEvaluation = activeDraggedTask
      ? evaluateBoardDrop({
          task: activeDraggedTask,
          targetStatus: status,
          role: currentUser.role,
          actorId,
          options: workflowOptions,
        })
      : null;
    const isHovered = dragOverStatus === status && dragOverLaneKey === (laneKey ?? null);
    const dropState = !dropEvaluation
      ? 'idle'
      : !isDraggedLane && !isHovered
        ? 'idle'
        : !dropEvaluation.allowed
          ? dropEvaluation.reason === 'same_column'
            ? 'source'
            : isHovered
              ? 'invalid-hover'
              : 'invalid'
          : isHovered
            ? 'valid-hover'
            : 'valid';
    const columnSurfaceClass =
      dropState === 'valid-hover'
        ? 'border-brand-green bg-brand-lime/15 ring-2 ring-brand-green/40'
        : dropState === 'valid'
          ? 'border-dashed border-brand-green/70 bg-brand-lime/5'
          : dropState === 'invalid-hover'
            ? 'border-dashed border-status-danger/70 bg-status-danger/5'
            : dropState === 'invalid'
              ? 'border-sage-500/60 bg-sage-300/35 opacity-65'
              : 'border-sage-500/75 bg-sage-300/50';
    return { dropEvaluation, dropState, columnSurfaceClass };
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          {filteredTasks.length === 1
            ? t('board.eyebrowOne')
            : t('board.eyebrow', { count: filteredTasks.length })}
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          {t('board.title')}
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          {t('board.subtitle', { role: currentUser.roleLabel })}
        </p>
        <p className="mt-1 hidden items-center gap-1.5 text-xs font-medium text-dusad-green-700 md:inline-flex">
          <GripVertical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('board.dragHint')}</span>
        </p>
      </div>

      {/* Filters */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="board-search" className="sr-only">
              {t('board.searchLabel')}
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
              placeholder={t('board.searchPlaceholder')}
              className="h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:h-9"
            />
          </div>
          <select
            aria-label={t('board.allDepartments')}
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-10 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:h-9"
          >
            <option value="all">{t('board.allDepartments')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t('board.allPriorities')}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="h-10 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none sm:h-9"
          >
            <option value="All">{t('board.allPriorities')}</option>
            {(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {getTaskPriorityLabel(language, p)}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-sage-300/80 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <CustomDateFilter
              idPrefix="board-custom-dates"
              value={customDates}
              onApply={setCustomDates}
              onReset={() => setCustomDates(createEmptyCustomDateSelection())}
            />

            {/* Swimlane Mode Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-sage-700">
                <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('board.groupBy')}:</span>
              </span>
              <div
                role="group"
                aria-label={t('board.groupBy')}
                className="inline-flex items-center rounded-lg border border-sage-400/90 bg-sage-200/90 p-0.5"
              >
                {(
                  [
                    { value: 'none', label: t('board.swimlaneNone') },
                    { value: 'department', label: t('board.swimlaneDepartment') },
                    { value: 'priority', label: t('board.swimlanePriority') },
                  ] as Array<{ value: BoardSwimlaneMode; label: string }>
                ).map((option) => {
                  const active = swimlaneMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      data-testid={`board-swimlane-${option.value}`}
                      aria-pressed={active}
                      onClick={() => handleSwimlaneModeChange(option.value)}
                      className={`rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/40 ${
                        active
                          ? 'border border-brand-green/45 bg-white font-semibold text-dusad-green-700 shadow-2xs'
                          : 'border border-transparent font-medium text-sage-700 hover:text-sage-900'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {swimlaneMode !== 'none' && swimlanes.length > 1 && (
                <button
                  type="button"
                  data-testid="board-swimlane-toggle-all"
                  onClick={toggleAllLanes}
                  className="text-xs font-medium text-dusad-green-700 hover:underline"
                >
                  {allLanesCollapsed ? t('board.expandAll') : t('board.collapseAll')}
                </button>
              )}
            </div>
          </div>

          {hasFilters && (
            <div className="flex items-center gap-3 text-xs text-sage-700">
              <span>
                {filteredTasks.length === 1
                  ? t('board.filtersActiveOne')
                  : t('board.filtersActive', { count: filteredTasks.length })}
              </span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="font-medium text-dusad-green-700 hover:underline"
              >
                {t('board.resetFilters')}
              </button>
            </div>
          )}
        </div>
      </Surface>

      {/* Drop feedback notice */}
      {dropNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-lg border border-status-danger/35 bg-status-danger/5 px-3.5 py-2.5 text-xs text-status-danger"
        >
          <span>{dropNotice}</span>
          <button
            type="button"
            onClick={() => setDropNotice(null)}
            aria-label={t('board.dismissNotice')}
            className="shrink-0 rounded p-0.5 text-status-danger transition-colors hover:bg-status-danger/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Mobile Tabbed Status Column Switcher (< 768px) */}
      <div className="flex flex-col gap-3 md:hidden" data-testid="board-mobile-view">
        <div
          role="tablist"
          aria-label={t('board.title')}
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2"
        >
          {TASK_BOARD_COLUMNS.map((status) => {
            const count = filteredTasks.reduce(
              (acc, task) => acc + (task.status === status ? 1 : 0),
              0
            );
            const isActive = activeStatusTab === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                data-testid={`board-mobile-tab-${status}`}
                aria-selected={isActive}
                onClick={() => setActiveStatusTab(status)}
                className={`relative flex shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-lg border px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/40 ${
                  isActive
                    ? 'border-brand-green bg-white font-semibold text-dusad-green-700 shadow-xs'
                    : 'border-sage-400/80 bg-sage-200/70 font-medium text-sage-800 hover:bg-white/80'
                }`}
              >
                <span
                  className={`absolute inset-x-0 top-0 h-[3px] ${COLUMN_ACCENT_BAR[status]}`}
                  aria-hidden="true"
                />
                <span>{getTaskStatusLabel(language, status)}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-brand-lime/25 text-dusad-green-800'
                      : 'bg-white/80 text-sage-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {(() => {
          const activeTasks = filteredTasks.filter((task) => task.status === activeStatusTab);
          const activeLanes =
            swimlaneMode === 'none'
              ? []
              : swimlanes
                  .map((lane) => ({
                    ...lane,
                    statusTasks: lane.tasks.filter((task) => task.status === activeStatusTab),
                  }))
                  .filter((lane) => lane.statusTasks.length > 0);

          return (
            <section
              role="tabpanel"
              aria-label={`${getTaskStatusLabel(language, activeStatusTab)} column`}
              data-testid="board-mobile-panel"
              data-active-status={activeStatusTab}
              className="overflow-hidden rounded-xl border border-sage-500/75 bg-sage-300/45"
            >
              <div
                className={`h-[3px] w-full ${COLUMN_ACCENT_BAR[activeStatusTab]}`}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-3 p-3">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="text-sm font-semibold text-sage-900">
                    {getTaskStatusLabel(language, activeStatusTab)}
                  </h3>
                  <span className="shrink-0 rounded bg-white/85 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-sage-700">
                    {activeTasks.length}
                  </span>
                </div>

                {activeTasks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-sage-500 bg-white/60 px-3 py-8 text-center text-xs text-sage-700">
                    {t('board.emptyColumn')}
                  </p>
                ) : swimlaneMode === 'none' ? (
                  <div className="flex flex-col gap-2.5">
                    {activeTasks.map((task) => renderTaskCard(task, undefined, false))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3" data-swimlane-mode={swimlaneMode}>
                    {activeLanes.map((lane) => {
                      const isCollapsed = Boolean(collapsedLanes[lane.key]);
                      const accentClass =
                        swimlaneMode === 'priority' && lane.priority
                          ? PRIORITY_LANE_ACCENT[lane.priority]
                          : 'bg-brand-green';
                      const labelClass =
                        swimlaneMode === 'priority' && lane.priority
                          ? PRIORITY_LANE_TEXT[lane.priority]
                          : 'text-sage-900';
                      const LaneIcon = swimlaneMode === 'priority' ? Flag : Building2;
                      const laneOverdue = lane.statusTasks.filter((t) =>
                        isTaskOverdue(t, todayIso)
                      ).length;

                      return (
                        <div
                          key={lane.key}
                          data-mobile-swimlane={lane.key}
                          className="overflow-hidden rounded-lg border border-sage-500/75 bg-sage-200/35"
                        >
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            onClick={() => toggleLaneCollapsed(lane.key)}
                            className="flex w-full items-center bg-white/95 text-left transition-colors hover:bg-sage-100/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green/40"
                          >
                            <span
                              className={`w-1 shrink-0 self-stretch ${accentClass}`}
                              aria-hidden="true"
                            />
                            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 px-3 py-2.5">
                              {isCollapsed ? (
                                <ChevronRight
                                  className="h-4 w-4 shrink-0 text-sage-600"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  className="h-4 w-4 shrink-0 text-sage-600"
                                  aria-hidden="true"
                                />
                              )}
                              <LaneIcon
                                className={`h-3.5 w-3.5 shrink-0 ${labelClass}`}
                                aria-hidden="true"
                              />
                              <span className={`truncate text-xs font-semibold ${labelClass}`}>
                                {lane.label}
                              </span>
                              <span className="rounded bg-sage-200/85 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-sage-800">
                                {lane.statusTasks.length}
                              </span>
                              {laneOverdue > 0 && (
                                <span className="rounded bg-status-danger/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-status-danger">
                                  {t('board.laneOverdueCount', { count: laneOverdue })}
                                </span>
                              )}
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div className="flex flex-col gap-2.5 border-t border-sage-400/60 p-2.5">
                              {lane.statusTasks.map((task) =>
                                renderTaskCard(task, lane.key, false)
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          );
        })()}
      </div>

      {/* Scrollable 8-Column Board (Flat or Swimlanes, >= 768px) */}
      <div
        ref={boardScrollRef}
        onDragOver={handleBoardDragOver}
        className="hidden overflow-x-auto pb-2 md:block"
      >
        {swimlaneMode === 'none' ? (
          <div className="grid min-w-[1840px] grid-cols-8 gap-3 sm:min-w-[1680px]">
            {TASK_BOARD_COLUMNS.map((status) => {
              const colTasks = filteredTasks.filter((task) => task.status === status);
              const { dropEvaluation, dropState, columnSurfaceClass } = getColumnDropState(status);

              return (
                <section
                  key={status}
                  data-status-column={status}
                  data-drop-state={dropState}
                  aria-label={`${getTaskStatusLabel(language, status)} column`}
                  onDragOver={(e) => handleColumnDragOver(e, status)}
                  onDragLeave={(e) => handleColumnDragLeave(e, status)}
                  onDrop={(e) => handleColumnDrop(e, status)}
                  className={`flex flex-col overflow-hidden rounded-xl border transition-all duration-150 ${columnSurfaceClass}`}
                >
                  <div className={`h-[3px] w-full ${COLUMN_ACCENT_BAR[status]}`} aria-hidden="true" />
                  <div className="flex flex-1 flex-col p-2.5">
                    <div className="flex items-center justify-between gap-1 px-1 pb-2.5">
                      <h3 className="text-xs font-semibold text-sage-900">
                        {getTaskStatusLabel(language, status)}
                      </h3>
                      <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sage-700">
                        {colTasks.length}
                      </span>
                    </div>

                    <div className="relative flex min-h-[160px] flex-1 flex-col gap-2">
                      {(dropState === 'valid' || dropState === 'valid-hover') && dropEvaluation?.allowed && (
                        <div className="pointer-events-none absolute inset-x-0 -top-2 z-10 flex justify-center">
                          <span className="rounded-md border border-brand-green/70 bg-white px-2 py-0.5 text-[10px] font-semibold text-dusad-green-700 shadow-xs">
                            {requiresBoardTransitionReason(dropEvaluation.action)
                              ? t('board.dropHereReason')
                              : t('board.dropHere')}
                          </span>
                        </div>
                      )}

                      {dropState === 'invalid-hover' && (
                        <div className="pointer-events-none absolute inset-x-0 -top-2 z-10 flex justify-center">
                          <span className="rounded-md border border-status-danger/60 bg-white px-2 py-0.5 text-[10px] font-semibold text-status-danger shadow-xs">
                            {t('board.dropNotAllowed')}
                          </span>
                        </div>
                      )}

                      {colTasks.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-sage-500 px-2.5 py-6 text-center text-[11px] text-sage-700">
                          {t('board.emptyColumn')}
                        </p>
                      ) : (
                        colTasks.map((task) => renderTaskCard(task))
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        ) : swimlanes.length === 0 ? (
          <Surface className="px-4 py-12 text-center text-sm text-sage-700">
            {t('board.emptyBoard')}
          </Surface>
        ) : (
          <div className="flex min-w-[1840px] flex-col gap-3.5 sm:min-w-[1680px]" data-swimlane-mode={swimlaneMode}>
            {/* Shared 8-Column Header Bar */}
            <div className="sticky top-0 z-10 grid grid-cols-8 gap-3 px-[11px]">
              {TASK_BOARD_COLUMNS.map((status) => {
                const totalForStatus = filteredTasks.reduce(
                  (count, task) => count + (task.status === status ? 1 : 0),
                  0
                );
                return (
                  <div
                    key={status}
                    className="overflow-hidden rounded-lg border border-sage-500/80 bg-white shadow-2xs"
                  >
                    <div className={`h-[3px] w-full ${COLUMN_ACCENT_BAR[status]}`} aria-hidden="true" />
                    <div className="flex items-center justify-between gap-1 px-3 py-2">
                      <span className="truncate text-xs font-semibold text-sage-900">
                        {getTaskStatusLabel(language, status)}
                      </span>
                      <span className="shrink-0 rounded bg-sage-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sage-700">
                        {totalForStatus}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Grouped Swimlane Rows */}
            {swimlanes.map((lane) => {
              const isCollapsed = Boolean(collapsedLanes[lane.key]);
              const isDraggedLane =
                activeDraggedTask !== null &&
                (swimlaneMode === 'priority'
                  ? lane.priority === activeDraggedTask.priority
                  : lane.departmentId
                    ? lane.departmentId === activeDraggedTask.departmentId
                    : lane.key === 'dept-unassigned');
              const accentClass =
                swimlaneMode === 'priority' && lane.priority
                  ? PRIORITY_LANE_ACCENT[lane.priority]
                  : 'bg-brand-green';
              const labelClass =
                swimlaneMode === 'priority' && lane.priority
                  ? PRIORITY_LANE_TEXT[lane.priority]
                  : 'text-sage-900';
              const LaneIcon = swimlaneMode === 'priority' ? Flag : Building2;

              return (
                <section
                  key={lane.key}
                  data-swimlane={lane.key}
                  aria-label={`${lane.label} swimlane`}
                  className="overflow-hidden rounded-xl border border-sage-500/80 bg-sage-200/35"
                >
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleLaneCollapsed(lane.key)}
                    className="flex w-full items-center border-b border-sage-400/70 bg-white/95 text-left transition-colors hover:bg-sage-100/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green/40"
                  >
                    <span className={`w-1 self-stretch shrink-0 ${accentClass}`} aria-hidden="true" />
                    <span className="sticky left-0 inline-flex items-center gap-2.5 px-3.5 py-2.5">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-sage-600" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-sage-600" aria-hidden="true" />
                      )}
                      <LaneIcon className={`h-3.5 w-3.5 shrink-0 ${labelClass}`} aria-hidden="true" />
                      <span className={`text-xs font-semibold ${labelClass}`}>
                        {lane.label}
                      </span>
                      <span className="rounded bg-sage-200/85 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-sage-800">
                        {lane.tasks.length === 1
                          ? t('board.laneTaskCountOne')
                          : t('board.laneTaskCount', { count: lane.tasks.length })}
                      </span>
                      {lane.overdueCount > 0 && (
                        <span className="rounded bg-status-danger/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-status-danger">
                          {t('board.laneOverdueCount', { count: lane.overdueCount })}
                        </span>
                      )}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="grid grid-cols-8 gap-3 p-2.5">
                      {TASK_BOARD_COLUMNS.map((status) => {
                        const colTasks = lane.tasks.filter((task) => task.status === status);
                        const { dropEvaluation, dropState, columnSurfaceClass } = getColumnDropState(
                          status,
                          lane.key,
                          isDraggedLane
                        );

                        return (
                          <div
                            key={`${lane.key}-${status}`}
                            data-status-column={status}
                            data-swimlane-column={lane.key}
                            data-drop-state={dropState}
                            onDragOver={(e) => handleColumnDragOver(e, status, lane.key)}
                            onDragLeave={(e) => handleColumnDragLeave(e, status, lane.key)}
                            onDrop={(e) => handleColumnDrop(e, status)}
                            className={`relative flex min-h-[88px] flex-col gap-2 rounded-lg border p-2 transition-all duration-150 ${columnSurfaceClass}`}
                          >
                            {dropState === 'valid-hover' && dropEvaluation?.allowed && (
                              <div className="pointer-events-none absolute inset-x-0 -top-2 z-10 flex justify-center">
                                <span className="rounded-md border border-brand-green/70 bg-white px-2 py-0.5 text-[10px] font-semibold text-dusad-green-700 shadow-xs">
                                  {requiresBoardTransitionReason(dropEvaluation.action)
                                    ? t('board.dropHereReason')
                                    : t('board.dropHere')}
                                </span>
                              </div>
                            )}

                            {dropState === 'invalid-hover' && (
                              <div className="pointer-events-none absolute inset-x-0 -top-2 z-10 flex justify-center">
                                <span className="rounded-md border border-status-danger/60 bg-white px-2 py-0.5 text-[10px] font-semibold text-status-danger shadow-xs">
                                  {t('board.dropNotAllowed')}
                                </span>
                              </div>
                            )}

                            {colTasks.length === 0 ? (
                              <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-sage-400/75 px-2 py-3 text-center text-[10px] text-sage-600">
                                {t('board.emptyColumn')}
                              </div>
                            ) : (
                              colTasks.map((task) => renderTaskCard(task, lane.key))
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Mandatory Reason Modal */}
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
                ? t('board.closeIncompleteTitle', { id: pendingReturn.task.id })
                : t('board.returnTitle', { id: pendingReturn.task.id })}
            </h3>
            <p className="mt-1 text-xs text-sage-700">{pendingReturn.task.title}</p>
            <label htmlFor="board-return-reason" className="mt-4 block text-sm font-medium text-sage-900">
              {pendingReturn.action === 'close_incomplete'
                ? t('board.closeIncompleteReasonLabel')
                : t('board.returnReasonLabel')}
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
              placeholder={t('board.returnPlaceholder')}
              className="mt-1.5 w-full rounded-lg border border-sage-500 px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
            {returnError && (
              <p role="alert" className="mt-1.5 text-xs text-status-danger">
                {returnError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingReturn(null)}>
                {t('board.cancel')}
              </Button>
              <Button type="submit" variant="danger" size="sm">
                {pendingReturn.action === 'close_incomplete'
                  ? t('board.confirmCloseIncomplete')
                  : t('board.confirmReturn')}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
