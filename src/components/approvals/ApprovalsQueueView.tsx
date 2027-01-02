import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  History,
  PanelRightOpen,
  RotateCcw,
  Search,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  ApprovalStageHistoryEntry,
  CustomDateSelection,
  DemoDataset,
  TaskPriority,
  TaskRecord,
  UserRole,
} from '../../types/domain';
import type { PermissionMatrix } from '../../utils/admin';
import {
  canRejectOrCloseIncomplete,
  computeReviewerMetrics,
  filterAndSortApprovalTasks,
  formatTurnaroundHours,
  getApprovalCounts,
  getApprovalTasksForRoute,
  getPendingWaitInfo,
  getStageProgressSummary,
  getTaskBulkEligibility,
  type ApprovalRouteId,
  type ApprovalSortKey,
  type BulkApprovalAction,
  type BulkApprovalDecisionResult,
} from '../../utils/approvals';
import { buildTasksCsv, buildTasksCsvFilename, downloadUtf8Csv } from '../../utils/reports';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  NOT_AVAILABLE_LABEL,
  isClosedIncompleteTask,
  resolveClosureDisplay,
} from '../../utils/foundationSchema';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import {
  canPerformWorkflowAction,
  getApprovalStages,
  isReviewerForTask,
  type TaskWorkflowAction,
} from '../../utils/taskWorkspace';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { TextArea } from '../ui/FormField';
import { Modal, useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ApprovalsSubNav } from './ApprovalsSubNav';
import { ApprovalPreviewDrawer } from './ApprovalPreviewDrawer';
import { ApprovalEscalationPanel } from './ApprovalEscalationPanel';
import type { ApprovalEscalationPolicy } from '../../utils/approvalEscalation';

interface ApprovalsQueueViewProps {
  routeId: Exclude<ApprovalRouteId, 'approvals-history'>;
  dataset: DemoDataset;
  currentRole: UserRole;
  actorId: string;
  todayIso: string;
  permissionMatrix?: PermissionMatrix;
  allowMultiLevelApproval?: boolean;
  requireReturnReason?: boolean;
  onNavigate: (routeId: ApprovalRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
  onWorkflowAction: (taskId: string, action: TaskWorkflowAction, note: string) => void;
  onBulkDecision?: (
    taskIds: string[],
    action: BulkApprovalAction,
    note: string
  ) => BulkApprovalDecisionResult;
  onRejectTask: (taskId: string, reason: string) => boolean;
  onReopenRejectedTask: (taskId: string, note: string) => boolean;
  escalationPolicy?: ApprovalEscalationPolicy;
  gmailConnected?: boolean;
  whatsappEnabled?: boolean;
  onSaveEscalationPolicy?: (next: ApprovalEscalationPolicy) => void;
  onRunEscalationCycle?: () => void;
}

const QUEUE_KEY_PREFIX: Record<
  Exclude<ApprovalRouteId, 'approvals-history'>,
  string
> = {
  'approvals-my-reviews': 'myReviews',
  'approvals-pending': 'pending',
  'approvals-returned': 'returned',
  'approvals-approved': 'approved',
  'approvals-rejected': 'rejected',
};

type ModalAction =
  | { type: 'advance_stage'; task: TaskRecord }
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
  permissionMatrix,
  allowMultiLevelApproval = true,
  requireReturnReason = true,
  onNavigate,
  onViewTask,
  onWorkflowAction,
  onBulkDecision,
  onRejectTask,
  onReopenRejectedTask,
  escalationPolicy,
  gmailConnected = false,
  whatsappEnabled = false,
  onSaveEscalationPolicy,
  onRunEscalationCycle,
}: ApprovalsQueueViewProps) {
  const { language, t } = useLanguage();
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [priority, setPriority] = useState<'All' | TaskPriority>('All');
  const [sortBy, setSortBy] = useState<ApprovalSortKey>('due_asc');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );
  const [metricsOpen, setMetricsOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkModal, setBulkModal] = useState<{ action: BulkApprovalAction } | null>(null);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [previewTaskId, setPreviewTaskId] = useState<string | null>(null);

  const [modal, setModal] = useState<ModalAction | null>(null);
  const [historyTaskId, setHistoryTaskId] = useState<string | null>(null);

  useEscapeKey(Boolean(modal), () => setModal(null));
  useEscapeKey(Boolean(bulkModal), () => setBulkModal(null));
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

  const reviewerMetrics = useMemo(
    () => computeReviewerMetrics(dataset, todayIso),
    [dataset, todayIso]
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
    Boolean(query.trim()) ||
    effectiveDepartmentId !== 'all' ||
    priority !== 'All' ||
    isCustomDateSelectionActive(customDates);

  function resetFilters() {
    setQuery('');
    setDepartmentId('all');
    setPriority('All');
    setSortBy('due_asc');
    setCustomDates(createEmptyCustomDateSelection());
  }

  const visibleTasks = useMemo(
    () =>
      filterAndSortApprovalTasks(
        rawQueue,
        { query, departmentId: effectiveDepartmentId, priority, sortBy, customDates },
        dataset.employees
      ),
    [rawQueue, query, effectiveDepartmentId, priority, sortBy, customDates, dataset.employees]
  );

  const historyTask = useMemo(
    () => (historyTaskId ? dataset.tasks.find((item) => item.id === historyTaskId) ?? null : null),
    [historyTaskId, dataset.tasks]
  );

  const previewTask = useMemo(
    () => (previewTaskId ? dataset.tasks.find((item) => item.id === previewTaskId) ?? null : null),
    [previewTaskId, dataset.tasks]
  );

  const prefix = QUEUE_KEY_PREFIX[routeId];
  const queueTitle = t(`approvals.queues.${prefix}Title`);
  const queueSubtitle = t(`approvals.queues.${prefix}Subtitle`);
  const emptyTitle = t(`approvals.queues.${prefix}EmptyTitle`);
  const emptyDesc = t(`approvals.queues.${prefix}EmptyDesc`);

  const workflowOptions = useMemo(
    () => ({ permissionMatrix, allowMultiLevelApproval }),
    [permissionMatrix, allowMultiLevelApproval]
  );

  const bulkEnabled =
    Boolean(onBulkDecision) &&
    (routeId === 'approvals-my-reviews' ||
      routeId === 'approvals-pending' ||
      routeId === 'approvals-returned');

  const visibleIdSet = useMemo(
    () => new Set(visibleTasks.map((task) => task.id)),
    [visibleTasks]
  );

  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet]
  );

  const activeSelectedSet = useMemo(() => new Set(activeSelectedIds), [activeSelectedIds]);
  const allVisibleSelected =
    visibleTasks.length > 0 && activeSelectedIds.length === visibleTasks.length;

  const bulkApproveAnalysis = useMemo(() => {
    const eligible: TaskRecord[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const id of activeSelectedIds) {
      const task = visibleTasks.find((item) => item.id === id);
      if (!task) continue;
      const res = getTaskBulkEligibility(
        task,
        dataset.tasks,
        'approve',
        currentRole,
        actorId,
        workflowOptions
      );
      if (res.eligible) {
        eligible.push(task);
      } else {
        skipped.push({ id: task.id, reason: res.detail ?? '' });
      }
    }
    return { eligible, skipped };
  }, [activeSelectedIds, visibleTasks, dataset.tasks, currentRole, actorId, workflowOptions]);

  const bulkReturnAnalysis = useMemo(() => {
    const eligible: TaskRecord[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const id of activeSelectedIds) {
      const task = visibleTasks.find((item) => item.id === id);
      if (!task) continue;
      const res = getTaskBulkEligibility(
        task,
        dataset.tasks,
        'return',
        currentRole,
        actorId,
        workflowOptions
      );
      if (res.eligible) {
        eligible.push(task);
      } else {
        skipped.push({ id: task.id, reason: res.detail ?? '' });
      }
    }
    return { eligible, skipped };
  }, [activeSelectedIds, visibleTasks, dataset.tasks, currentRole, actorId, workflowOptions]);

  function toggleSelectTask(taskId: string) {
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleTasks.map((task) => task.id));
    }
  }

  function openBulkModal(action: BulkApprovalAction) {
    setBulkModal({ action });
    setBulkNote('');
    setBulkError(null);
  }

  function handleConfirmBulkModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bulkModal || !onBulkDecision) {
      return;
    }
    if (bulkModal.action === 'return' && requireReturnReason && !bulkNote.trim()) {
      setBulkError(t('approvals.bulk.returnError'));
      return;
    }
    const result = onBulkDecision(activeSelectedIds, bulkModal.action, bulkNote.trim());
    if (!result.ok) {
      setBulkError(result.error ?? t('approvals.bulk.returnError'));
      return;
    }
    setBulkModal(null);
    setBulkNote('');
    setBulkError(null);
    setSelectedIds([]);
  }

  function handleExportCsv() {
    if (visibleTasks.length === 0) {
      return;
    }
    const csv = buildTasksCsv(dataset, visibleTasks);
    const filename = buildTasksCsvFilename(`Approvals ${prefix}`, todayIso, hasFilters);
    downloadUtf8Csv(filename, csv);
  }

  function formatNotAvailable(val: string | null | undefined): string {
    if (!val || val === NOT_AVAILABLE_LABEL) {
      return t('approvals.table.notAvailable');
    }
    return val;
  }

  function formatDecisionLabel(decision: ApprovalStageHistoryEntry['decision']): string {
    switch (decision) {
      case 'approved':
        return t('tasks.workspace.stageDecisionApproved');
      case 'returned':
        return t('tasks.workspace.stageDecisionReturned');
      case 'closed_incomplete':
        return t('tasks.workspace.stageDecisionClosedIncomplete');
      case 'reopened':
        return t('tasks.workspace.stageDecisionReopened');
    }
  }

  function formatAvgResponse(hours: number | null): string {
    const raw = formatTurnaroundHours(hours);
    return raw === NOT_AVAILABLE_LABEL ? t('approvals.table.notAvailable') : raw;
  }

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

    if (modal.type === 'advance_stage') {
      onWorkflowAction(modal.task.id, 'advance_stage', note.trim());
      setModal(null);
      return;
    }

    if (modal.type === 'approve') {
      onWorkflowAction(modal.task.id, 'approve', note.trim());
      setModal(null);
      return;
    }

    if (modal.type === 'return') {
      if (requireReturnReason && !note.trim()) {
        setNoteError(t('approvals.modal.returnError'));
        return;
      }
      onWorkflowAction(modal.task.id, 'return', note.trim());
      setModal(null);
      return;
    }

    if (modal.type === 'reject') {
      if (!note.trim()) {
        setNoteError(t('approvals.modal.rejectError'));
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
    const isClosedIncomplete = isClosedIncompleteTask(task);
    const canAdvance =
      !isClosedIncomplete &&
      canPerformWorkflowAction(task, 'advance_stage', currentRole, actorId, workflowOptions);
    const canApprove =
      !isClosedIncomplete &&
      canPerformWorkflowAction(task, 'approve', currentRole, actorId, workflowOptions);
    const canReturn =
      !isClosedIncomplete &&
      canPerformWorkflowAction(task, 'return', currentRole, actorId, workflowOptions);
    const canReject = canRejectOrCloseIncomplete(task, currentRole, actorId, permissionMatrix);
    const canReopen =
      isClosedIncomplete &&
      (permissionMatrix
        ? Boolean(
            permissionMatrix[currentRole]?.approve_tasks ||
              permissionMatrix[currentRole]?.reject_incomplete
          )
        : isReviewerForTask(task, currentRole, actorId));

    if (mobile) {
      return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setPreviewTaskId(task.id)}
          >
            {t('approvals.actions.view')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<History className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setHistoryTaskId(task.id)}
          >
            {t('approvals.tabs.history')}
          </Button>
          {canAdvance && (
            <Button
              variant="primary"
              size="sm"
              icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('advance_stage', task)}
            >
              {t('approvals.actions.advanceStage')}
            </Button>
          )}
          {canApprove && (
            <Button
              variant={canAdvance ? 'secondary' : 'primary'}
              size="sm"
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('approve', task)}
            >
              {t('approvals.actions.approve')}
            </Button>
          )}
          {canReturn && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('return', task)}
            >
              {t('approvals.actions.return')}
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
              {t('approvals.actions.reject')}
            </Button>
          )}
          {canReopen && (
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openAction('reopen', task)}
            >
              {t('approvals.actions.reopen')}
            </Button>
          )}
        </div>
      );
    }

    return (
      <div className="inline-flex items-center justify-end gap-0.5">
        <button
          type="button"
          title={t('approvals.preview.openAria', { id: task.id })}
          aria-label={t('approvals.preview.openAria', { id: task.id })}
          data-testid={`approval-preview-btn-${task.id}`}
          onClick={() => setPreviewTaskId(task.id)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-dusad-green-700 transition-colors hover:bg-dusad-green-100"
        >
          <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t('approvals.actions.view')}
          aria-label={t('approvals.actions.viewAria', { id: task.id })}
          onClick={() => onViewTask(task)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t('approvals.actions.history')}
          aria-label={t('approvals.actions.historyAria', { id: task.id })}
          onClick={() => setHistoryTaskId(task.id)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
        >
          <History className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {canAdvance && (
          <button
            type="button"
            title={t('approvals.actions.advanceStage')}
            aria-label={t('approvals.actions.advanceAria', { id: task.id })}
            onClick={() => openAction('advance_stage', task)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-dusad-green-700 transition-colors hover:bg-dusad-green-100"
          >
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {canApprove && (
          <button
            type="button"
            title={t('approvals.actions.approve')}
            aria-label={t('approvals.actions.approveAria', { id: task.id })}
            onClick={() => openAction('approve', task)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-brand-green transition-colors hover:bg-dusad-green-100"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {canReturn && (
          <button
            type="button"
            title={t('approvals.actions.return')}
            aria-label={t('approvals.actions.returnAria', { id: task.id })}
            onClick={() => openAction('return', task)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-dusad-warm-700 transition-colors hover:bg-brand-orange-soft"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {canReject && (
          <button
            type="button"
            title={t('approvals.actions.reject')}
            aria-label={t('approvals.actions.rejectAria', { id: task.id })}
            onClick={() => openAction('reject', task)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {canReopen && (
          <button
            type="button"
            title={t('approvals.actions.reopen')}
            aria-label={t('approvals.actions.reopenAria', { id: task.id })}
            onClick={() => openAction('reopen', task)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-dusad-green-700 transition-colors hover:bg-dusad-green-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  const modalStageSummary = modal ? getStageProgressSummary(modal.task) : null;
  const modalNextStageLabel =
    modal && modalStageSummary
      ? modalStageSummary.chain[modalStageSummary.current] ?? ''
      : '';
  const modalRequiresReason =
    modal?.type === 'reject' || (modal?.type === 'return' && requireReturnReason);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t(
              visibleTasks.length === 1
                ? 'approvals.header.countSingular'
                : 'approvals.header.countPlural',
              { count: visibleTasks.length }
            )}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {queueTitle}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {queueSubtitle} {t('approvals.header.localDemoSuffix')}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start">
          <Button
            variant="secondary"
            size="sm"
            data-testid="approvals-export-csv-btn"
            disabled={visibleTasks.length === 0}
            aria-label={t('tasks.list.exportCsvAria', { count: visibleTasks.length })}
            title={
              visibleTasks.length === 0
                ? t('tasks.list.exportCsvEmpty')
                : t('tasks.list.exportCsvAria', { count: visibleTasks.length })
            }
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            {t('tasks.list.exportCsv')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={
              metricsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            onClick={() => setMetricsOpen((prev) => !prev)}
          >
            {metricsOpen
              ? t('approvals.metrics.toggleHide')
              : t('approvals.metrics.toggleShow', { count: reviewerMetrics.rows.length })}
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip (6 compact cards) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.myReviews')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
              {counts.myReviews}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-sage-500" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.pending')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
              {counts.pending}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-warm-700" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.returned')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
              {counts.returned}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.closedIncomplete')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
              {counts.rejected}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.verified')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
              {counts.approved}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-green-700" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('approvals.kpis.avgResponse')}</p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums text-sage-900">
              {formatAvgResponse(reviewerMetrics.overallAvgHours)}
            </p>
            <p className="mt-0.5 text-[10px] text-sage-700">
              {t('approvals.kpis.measuredSub', { count: reviewerMetrics.measuredDecisions })}
            </p>
          </div>
        </Surface>
      </div>

      {/* Collapsible Reviewer Response Time & Queue Metrics */}
      {metricsOpen && (
        <Surface className="overflow-hidden p-4 sm:p-5" data-testid="reviewer-metrics-panel">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-sage-900">
                {t('approvals.metrics.title')}
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                {t('approvals.metrics.subtitle')}
              </p>
            </div>
          </div>

          {reviewerMetrics.rows.length === 0 ? (
            <p className="mt-3 text-xs text-sage-700">{t('approvals.metrics.empty')}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/80 font-semibold text-sage-800">
                    <th className="px-3 py-2">{t('approvals.metrics.colReviewer')}</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">{t('approvals.metrics.colPending')}</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">{t('approvals.metrics.colOverdue')}</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">{t('approvals.metrics.colDecisions')}</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">{t('approvals.metrics.colAvgTime')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {reviewerMetrics.rows.map((row) => (
                    <tr key={row.reviewerId} className="hover:bg-sage-100/50">
                      <td className="px-3 py-2 font-medium text-sage-900">{row.reviewerName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-sage-800">
                        {row.pendingCount}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums ${
                          row.overduePendingCount > 0 ? 'font-semibold text-status-danger' : 'text-sage-700'
                        }`}
                      >
                        {row.overduePendingCount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-sage-800">
                        {row.decisionsCount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-dusad-green-700">
                        {formatAvgResponse(row.avgResponseHours)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* Sub-navigation across all 6 Approvals screens */}
      <ApprovalsSubNav
        activeRouteId={routeId}
        counts={counts}
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      {(routeId === 'approvals-pending' || routeId === 'approvals-my-reviews') &&
        escalationPolicy &&
        onSaveEscalationPolicy &&
        onRunEscalationCycle && (
          <ApprovalEscalationPanel
            dataset={dataset}
            currentRole={currentRole}
            policy={escalationPolicy}
            gmailConnected={gmailConnected}
            whatsappEnabled={whatsappEnabled}
            onSavePolicy={onSaveEscalationPolicy}
            onRunCycle={onRunEscalationCycle}
          />
        )}

      {/* Filter Toolbar */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <label htmlFor="approval-search" className="sr-only">
              {t('approvals.filters.searchLabel')}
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
              placeholder={t('approvals.filters.searchPlaceholder')}
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label={t('approvals.filters.deptAria')}
            value={effectiveDepartmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="hidden min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none md:block"
          >
            <option value="all">{t('approvals.filters.allDepts')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label={t('approvals.filters.priorityAria')}
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'All' | TaskPriority)}
            className="hidden min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none md:block"
          >
            <option value="All">{t('approvals.filters.allPriorities')}</option>
            <option value="High">{t('approvals.filters.highPriority')}</option>
            <option value="Medium">{t('approvals.filters.mediumPriority')}</option>
            <option value="Low">{t('approvals.filters.lowPriority')}</option>
          </select>

          <select
            aria-label={t('approvals.filters.sortAria')}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ApprovalSortKey)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="due_asc">{t('approvals.filters.sortDueAsc')}</option>
            <option value="due_desc">{t('approvals.filters.sortDueDesc')}</option>
            <option value="priority_desc">{t('approvals.filters.sortPriorityDesc')}</option>
            <option value="submitted_desc">{t('approvals.filters.sortSubmittedDesc')}</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
          <CustomDateFilter
            idPrefix="approvals-queue-custom-dates"
            value={customDates}
            onApply={setCustomDates}
            onReset={() => setCustomDates(createEmptyCustomDateSelection())}
          />
          {hasFilters && (
            <div className="hidden items-center gap-3 text-xs text-sage-700 md:flex">
              <span>{t('approvals.filters.activeSummary', { count: visibleTasks.length })}</span>
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-dusad-green-700 hover:underline"
              >
                {t('approvals.filters.reset')}
              </button>
            </div>
          )}
        </div>
      </Surface>

      {/* Mobile Quick-Filter Bar matching Status Board (< 768px) */}
      <div className="flex flex-col gap-2 md:hidden" data-testid="approvals-mobile-quick-filters">
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label={t('approvals.filters.deptAria')}
            data-testid="approvals-mobile-dept-filter"
            value={effectiveDepartmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className={`h-10 w-full min-w-0 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none ${
              effectiveDepartmentId !== 'all'
                ? 'border-brand-green bg-brand-green-soft/45 text-dusad-green-700'
                : 'border-sage-500 bg-white text-sage-900'
            }`}
          >
            <option value="all">{t('approvals.filters.allDepts')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t('approvals.filters.priorityAria')}
            data-testid="approvals-mobile-priority-filter"
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'All' | TaskPriority)}
            className={`h-10 w-full min-w-0 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none ${
              priority !== 'All'
                ? 'border-brand-green bg-brand-green-soft/45 text-dusad-green-700'
                : 'border-sage-500 bg-white text-sage-900'
            }`}
          >
            <option value="All">{t('approvals.filters.allPriorities')}</option>
            <option value="High">{t('approvals.filters.highPriority')}</option>
            <option value="Medium">{t('approvals.filters.mediumPriority')}</option>
            <option value="Low">{t('approvals.filters.lowPriority')}</option>
          </select>
        </div>
        {hasFilters && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-sage-700">
            <span>{t('approvals.filters.activeSummary', { count: visibleTasks.length })}</span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-dusad-green-700 hover:underline"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('approvals.filters.reset')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {bulkEnabled && activeSelectedIds.length > 0 && (
        <div
          role="region"
          aria-label="Bulk approval actions"
          data-testid="approvals-bulk-bar"
          className="anim-banner-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-green/45 bg-dusad-green-100/75 px-4 py-2.5 text-xs shadow-xs"
        >
          <span className="font-semibold text-dusad-green-800">
            {activeSelectedIds.length === 1
              ? t('approvals.bulk.selectedCountOne')
              : t('approvals.bulk.selectedCount', { count: activeSelectedIds.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              data-testid="approvals-bulk-approve-btn"
              disabled={bulkApproveAnalysis.eligible.length === 0}
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openBulkModal('approve')}
            >
              {t('approvals.bulk.approveBtn', { count: bulkApproveAnalysis.eligible.length })}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              data-testid="approvals-bulk-return-btn"
              disabled={bulkReturnAnalysis.eligible.length === 0}
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => openBulkModal('return')}
            >
              {t('approvals.bulk.returnBtn', { count: bulkReturnAnalysis.eligible.length })}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
            >
              {t('approvals.bulk.clearBtn')}
            </Button>
          </div>
        </div>
      )}

      {/* Queue Table / Mobile Cards */}
      <Surface className="overflow-hidden">
        {visibleTasks.length === 0 ? (
          <EmptyState
            title={hasFilters ? t('approvals.table.emptyFilteredTitle') : emptyTitle}
            description={hasFilters ? t('approvals.table.emptyFilteredDesc') : emptyDesc}
            actionLabel={hasFilters ? t('approvals.filters.reset') : undefined}
            onAction={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <>
            {/* Desktop Table (compact padding for zero horizontal overflow at 1440px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/80 text-[11px] font-semibold text-sage-800">
                    {bulkEnabled && (
                      <th className="w-9 pl-3 pr-1 py-2.5">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          aria-label={t('approvals.bulk.selectAllAria', { count: visibleTasks.length })}
                          data-testid="approvals-select-all"
                          className="h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green/30"
                        />
                      </th>
                    )}
                    <th className="whitespace-nowrap pl-3 pr-2 py-2.5">{t('approvals.table.colId')}</th>
                    <th className="px-2 py-2.5">{t('approvals.table.colTask')}</th>
                    <th className="px-2 py-2.5">{t('approvals.table.colPeople')}</th>
                    <th className="whitespace-nowrap px-2 py-2.5">{t('approvals.table.colPriority')}</th>
                    <th className="px-2 py-2.5">{t('approvals.table.colStageStatus')}</th>
                    <th className="whitespace-nowrap px-2 py-2.5">{t('approvals.table.colDueSub')}</th>
                    <th className="whitespace-nowrap pl-2 pr-3 py-2.5 text-right">{t('approvals.table.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {visibleTasks.map((task) => {
                    const isOverdue = isTaskOverdue(task, todayIso);
                    const isClosedIncomplete = isClosedIncompleteTask(task);
                    const stageSummary = getStageProgressSummary(task);
                    const waitInfo = getPendingWaitInfo(task, todayIso);
                    const closureCount = task.closureHistory?.length ?? 0;
                    const decisionCount = task.approvalStageHistory?.length ?? 0;
                    const statusLabel = isClosedIncomplete
                      ? t('approvals.table.closedIncomplete')
                      : task.status === 'Completed' && !task.verifiedApproved
                      ? t('approvals.table.completedUnverified')
                      : task.verifiedApproved
                      ? t('approvals.table.approvedVerified')
                      : getTaskStatusLabel(language, task.status);

                    return (
                      <tr
                        key={task.id}
                        className={`transition-colors hover:bg-sage-100/60 ${
                          activeSelectedSet.has(task.id) ? 'bg-brand-green-soft/35' : ''
                        }`}
                      >
                        {bulkEnabled && (
                          <td className="w-9 pl-3 pr-1 py-2.5 align-top">
                            <input
                              type="checkbox"
                              checked={activeSelectedSet.has(task.id)}
                              onChange={() => toggleSelectTask(task.id)}
                              aria-label={t('approvals.bulk.selectTaskAria', { id: task.id })}
                              data-testid={`approvals-select-${task.id}`}
                              className="mt-0.5 h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green/30"
                            />
                          </td>
                        )}
                        <td className="whitespace-nowrap pl-3 pr-2 py-2.5 align-top font-mono text-[11px] tabular-nums text-dusad-green-700">
                          {task.id}
                        </td>
                        <td className="max-w-[230px] px-2 py-2.5 align-top">
                          <button
                            type="button"
                            onClick={() => setPreviewTaskId(task.id)}
                            className="text-left font-medium leading-snug text-sage-900 hover:text-dusad-green-700 hover:underline"
                          >
                            {task.title}
                          </button>
                          <p className="mt-0.5 text-[11px] text-sage-700">
                            {deptName.get(task.departmentId) ?? t('tasks.common.department')}
                            {task.subDepartment ? ` / ${task.subDepartment}` : ''}
                          </p>
                          {(task.returnReason || task.rejectedReason || task.closureReason) && (
                            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-status-danger">
                              {t('approvals.table.reasonPrefix')}{' '}
                              {task.closureReason ?? task.rejectedReason ?? task.returnReason}
                            </p>
                          )}
                        </td>
                        <td className="max-w-[140px] px-2 py-2.5 align-top text-[11px] text-sage-800">
                          <div className="truncate font-medium">
                            {empName.get(task.assigneeId) ?? t('tasks.common.unassigned')}
                          </div>
                          <div className="mt-0.5 truncate text-sage-700">
                            {t('approvals.table.revPrefix')} {empName.get(task.reviewerId) ?? '—'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 align-top">
                          <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] ${PRIORITY_CHIP[task.priority]}`}>
                            {getTaskPriorityLabel(language, task.priority)}
                          </span>
                        </td>
                        <td className="max-w-[165px] px-2 py-2.5 align-top text-[11px]">
                          <div
                            className={`font-semibold leading-snug ${
                              isClosedIncomplete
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
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-sage-700">
                            <span className="rounded border border-sage-400/80 bg-sage-100 px-1.5 py-0.5 font-mono font-medium tabular-nums text-sage-800">
                              {t('approvals.table.stageBadge', {
                                current: stageSummary.current,
                                total: stageSummary.total,
                              })}
                            </span>
                            {decisionCount > 0 && (
                              <span className="text-dusad-green-700">
                                {t(
                                  decisionCount === 1
                                    ? 'approvals.table.stageHistoryBadgeSingular'
                                    : 'approvals.table.stageHistoryBadge',
                                  { count: decisionCount }
                                )}
                              </span>
                            )}
                          </div>
                          {!isClosedIncomplete && (
                            <div className="mt-0.5 truncate text-[10px] text-sage-700">
                              {stageSummary.activeLabel}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 align-top font-mono text-[11px] tabular-nums">
                          <div className={isOverdue ? 'font-semibold text-status-danger' : 'text-sage-800'}>
                            {task.dueDate}
                          </div>
                          <div className="text-[10px] text-sage-700">
                            {task.closedDate
                              ? `${t('approvals.table.closedPrefix')} ${task.closedDate}`
                              : task.rejectedAt
                              ? `${t('approvals.table.closedPrefix')} ${task.rejectedAt}`
                              : task.submittedAt
                              ? `${t('approvals.table.subPrefix')} ${task.submittedAt}`
                              : task.dueTime}
                          </div>
                          {!isClosedIncomplete && !task.verifiedApproved && waitInfo.bucket !== 'unknown' && (
                            <div
                              className={`mt-0.5 font-sans text-[10px] font-medium ${
                                waitInfo.bucket === 'aging'
                                  ? 'text-status-danger'
                                  : waitInfo.bucket === 'today'
                                  ? 'text-dusad-green-700'
                                  : 'text-dusad-warm-700'
                              }`}
                            >
                              {waitInfo.bucket === 'today'
                                ? t('approvals.table.waitToday')
                                : t('approvals.table.waitDays', { days: waitInfo.daysWaiting })}
                            </div>
                          )}
                          {(task.closedByName || task.status === 'Completed' || isClosedIncomplete) && (
                            <div className="mt-0.5 font-sans text-[10px] text-sage-700">
                              {t('approvals.table.byPrefix')} {formatNotAvailable(task.closedByName)}
                              {closureCount > 0 && (
                                <>
                                  {' '}
                                  <span className="font-mono text-dusad-green-700">
                                    (
                                    {t(
                                      closureCount === 1
                                        ? 'approvals.table.closuresBadgeSingular'
                                        : 'approvals.table.closuresBadge',
                                      { count: closureCount }
                                    )}
                                    )
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap pl-2 pr-3 py-2.5 align-top text-right">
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
                const isClosedIncomplete = isClosedIncompleteTask(task);
                const stageSummary = getStageProgressSummary(task);
                const waitInfo = getPendingWaitInfo(task, todayIso);
                const closureCount = task.closureHistory?.length ?? 0;
                const statusLabel = isClosedIncomplete
                  ? t('approvals.table.closedIncomplete')
                  : task.status === 'Completed' && !task.verifiedApproved
                  ? t('approvals.table.completedUnverified')
                  : task.verifiedApproved
                  ? t('approvals.table.approvedVerified')
                  : getTaskStatusLabel(language, task.status);

                return (
                  <li
                    key={task.id}
                    className={`p-4 ${activeSelectedSet.has(task.id) ? 'bg-brand-green-soft/30' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {bulkEnabled && (
                          <input
                            type="checkbox"
                            checked={activeSelectedSet.has(task.id)}
                            onChange={() => toggleSelectTask(task.id)}
                            aria-label={t('approvals.bulk.selectTaskAria', { id: task.id })}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 text-brand-green focus:ring-brand-green/30"
                          />
                        )}
                        <p className="font-mono text-[11px] tabular-nums text-dusad-green-700">
                          {task.id} · {getTaskPriorityLabel(language, task.priority)} · {task.dueDate}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-right text-[11px] font-semibold ${
                          isClosedIncomplete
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
                      onClick={() => setPreviewTaskId(task.id)}
                      className="mt-1 text-left text-sm font-semibold leading-snug text-sage-900 hover:text-dusad-green-700"
                    >
                      {task.title}
                    </button>
                    <p className="mt-1 text-xs text-sage-700">
                      {empName.get(task.assigneeId) ?? t('tasks.common.unassigned')} ·{' '}
                      {t('approvals.table.revPrefix')} {empName.get(task.reviewerId) ?? '—'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-sage-700">
                      <span className="rounded border border-sage-400/80 bg-sage-100 px-1.5 py-0.5 font-mono font-medium tabular-nums text-sage-800">
                        {t('approvals.table.stageBadge', {
                          current: stageSummary.current,
                          total: stageSummary.total,
                        })}
                      </span>
                      <span>{stageSummary.activeLabel}</span>
                      {!isClosedIncomplete && !task.verifiedApproved && waitInfo.bucket !== 'unknown' && (
                        <span
                          className={
                            waitInfo.bucket === 'aging'
                              ? 'font-medium text-status-danger'
                              : 'font-medium text-dusad-warm-700'
                          }
                        >
                          {waitInfo.bucket === 'today'
                            ? t('approvals.table.waitToday')
                            : t('approvals.table.waitDays', { days: waitInfo.daysWaiting })}
                        </span>
                      )}
                    </div>
                    {(task.closedByName || task.status === 'Completed' || isClosedIncomplete) && (
                      <p className="mt-1 text-[11px] text-sage-700">
                        {t('approvals.table.byPrefix')} {formatNotAvailable(task.closedByName)}
                        {closureCount > 0 &&
                          ` · ${t(
                            closureCount === 1
                              ? 'approvals.table.closuresBadgeSingular'
                              : 'approvals.table.closuresBadge',
                            { count: closureCount }
                          )}`}
                      </p>
                    )}
                    {(task.returnReason || task.rejectedReason || task.closureReason) && (
                      <p className="mt-1.5 text-xs text-status-danger">
                        {t('approvals.table.reasonPrefix')}{' '}
                        {task.closureReason ?? task.rejectedReason ?? task.returnReason}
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

      {/* Action Modal (Advance Stage / Approve / Return / Reject / Reopen) */}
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
                  {modal.type === 'advance_stage'
                    ? t('approvals.modal.advanceTitle', { id: modal.task.id })
                    : modal.type === 'approve'
                    ? modalStageSummary && modalStageSummary.isMultiStage && modalStageSummary.current < modalStageSummary.total
                      ? t('approvals.modal.finalApproveTitle', { id: modal.task.id })
                      : t('approvals.modal.approveTitle', { id: modal.task.id })
                    : modal.type === 'return'
                    ? t('approvals.modal.returnTitle', { id: modal.task.id })
                    : modal.type === 'reject'
                    ? t('approvals.modal.rejectTitle', { id: modal.task.id })
                    : t('approvals.modal.reopenTitle', { id: modal.task.id })}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">{modal.task.title}</p>
              </div>
              <button
                type="button"
                aria-label={t('approvals.modal.closeModalAria')}
                onClick={() => setModal(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {modal.type === 'advance_stage' && modalStageSummary && (
              <p className="mt-3 rounded-lg border border-brand-green/25 bg-dusad-green-100/60 px-3 py-2 text-xs leading-relaxed text-dusad-green-700">
                {t('approvals.modal.advanceHelper', {
                  current: modalStageSummary.activeLabel,
                  step: modalStageSummary.current,
                  total: modalStageSummary.total,
                  next: modalNextStageLabel,
                })}
              </p>
            )}

            <div className="mt-4">
              <TextArea
                id="approval-modal-note"
                rows={3}
                label={
                  modal.type === 'return'
                    ? requireReturnReason
                      ? t('approvals.modal.returnReasonRequired')
                      : t('approvals.modal.returnReasonOptional')
                    : modal.type === 'reject'
                    ? t('approvals.modal.rejectReasonRequired')
                    : t('approvals.modal.remarksOptional')
                }
                required={modalRequiresReason}
                value={note}
                error={noteError}
                onChange={(e) => {
                  setNote(e.target.value);
                  setNoteError(null);
                }}
                placeholder={
                  modal.type === 'return'
                    ? t('approvals.modal.placeholderReturn')
                    : modal.type === 'reject'
                    ? t('approvals.modal.placeholderReject')
                    : t('approvals.modal.placeholderOptional')
                }
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModal(null)}>
                {t('approvals.modal.cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                variant={modal.type === 'reject' || modal.type === 'return' ? 'danger' : 'primary'}
              >
                {modal.type === 'advance_stage'
                  ? t('approvals.modal.confirmAdvance')
                  : modal.type === 'approve'
                  ? t('approvals.modal.confirmApprove')
                  : modal.type === 'return'
                  ? t('approvals.modal.confirmReturn')
                  : modal.type === 'reject'
                  ? t('approvals.modal.confirmReject')
                  : t('approvals.modal.confirmReopen')}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Stage & Closure History Quick-View Modal */}
      <Modal
        open={Boolean(historyTask)}
        title={
          historyTask
            ? t('approvals.historyModal.title', { id: historyTask.id })
            : ''
        }
        subtitle={historyTask ? t('approvals.historyModal.subtitle') : undefined}
        onClose={() => setHistoryTaskId(null)}
        maxWidthClass="max-w-lg"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setHistoryTaskId(null)}>
            {t('approvals.historyModal.close')}
          </Button>
        }
      >
        {historyTask && (() => {
          const stages = getApprovalStages(historyTask);
          const stageHistory = historyTask.approvalStageHistory ?? [];
          const closureHistory = historyTask.closureHistory ?? [];
          const closureSummary = resolveClosureDisplay(historyTask);

          return (
            <div className="flex flex-col gap-5 text-xs">
              <div>
                <p className="font-semibold text-sage-900">
                  {t('approvals.historyModal.stageHeading')}
                </p>
                <ol className="mt-2 flex flex-wrap items-center gap-2">
                  {stages.map((stage, idx) => (
                    <li key={`${stage.label}-${idx}`} className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium ${
                          stage.state === 'done'
                            ? 'border-brand-green/30 bg-dusad-green-100 text-dusad-green-700'
                            : stage.state === 'active'
                            ? 'border-dusad-warm-500 bg-brand-orange-soft text-[#7A3B08]'
                            : stage.state === 'returned' || stage.state === 'closed_incomplete'
                            ? 'border-status-danger/35 bg-status-danger/8 text-status-danger'
                            : 'border-sage-500 bg-sage-100 text-sage-700'
                        }`}
                      >
                        {stage.state === 'done' && <Check className="h-3 w-3" aria-hidden="true" />}
                        {stage.state === 'closed_incomplete' && (
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {stage.state === 'returned' && (
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{stage.label}</span>
                      </span>
                      {idx < stages.length - 1 && (
                        <span className="text-sage-500" aria-hidden="true">→</span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <p className="font-semibold text-sage-900">
                  {t('approvals.historyModal.decisionsHeading', { count: stageHistory.length })}
                </p>
                {stageHistory.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-3 py-2.5 text-sage-700">
                    {t('approvals.historyModal.decisionsEmpty')}
                  </p>
                ) : (
                  <ol className="mt-2 space-y-2">
                    {stageHistory.map((ev) => (
                      <li
                        key={ev.id}
                        className="rounded-lg border border-sage-400/80 bg-sage-100/60 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`font-semibold ${
                              ev.decision === 'approved'
                                ? 'text-dusad-green-700'
                                : ev.decision === 'reopened'
                                ? 'text-dusad-warm-700'
                                : 'text-status-danger'
                            }`}
                          >
                            {formatDecisionLabel(ev.decision)} · {ev.stageLabel}
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-sage-700">
                            {ev.decidedAt}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-sage-800">{ev.actorName}</p>
                        {ev.note && (
                          <p className="mt-1 text-sage-800">{ev.note}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div>
                <p className="font-semibold text-sage-900">
                  {t('approvals.historyModal.closuresHeading', { count: closureHistory.length })}
                </p>
                {closureSummary && (
                  <div
                    className={`mt-2 rounded-lg border px-3 py-2 ${
                      closureSummary.status === 'Closed But Incomplete'
                        ? 'border-status-danger/30 bg-status-danger/6'
                        : 'border-brand-green/25 bg-dusad-green-100/55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="text-sage-900">{t('approvals.historyModal.closureCurrent')}</span>
                      <span
                        className={
                          closureSummary.status === 'Closed But Incomplete'
                            ? 'text-status-danger'
                            : 'text-dusad-green-700'
                        }
                      >
                        {getTaskStatusLabel(language, closureSummary.status)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-sage-800">
                      {t('approvals.table.byPrefix')} {formatNotAvailable(closureSummary.closedByName)} ·{' '}
                      {formatNotAvailable(closureSummary.closedDate)}{' '}
                      {formatNotAvailable(closureSummary.closedTime)}
                    </p>
                    {closureSummary.closureReason && (
                      <p className="mt-1 text-sage-800">
                        {t('approvals.table.reasonPrefix')} {closureSummary.closureReason}
                      </p>
                    )}
                  </div>
                )}

                {closureHistory.length === 0 ? (
                  !closureSummary && (
                    <p className="mt-2 rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-3 py-2.5 text-sage-700">
                      {t('approvals.historyModal.closuresEmpty')}
                    </p>
                  )
                ) : (
                  <ol className="mt-2 space-y-2">
                    {closureHistory.map((ev, idx) => (
                      <li
                        key={ev.id}
                        className="rounded-lg border border-sage-400/80 bg-sage-100/60 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-sage-900">
                            {t('approvals.historyModal.closureEntry', { num: idx + 1 })} ·{' '}
                            {formatNotAvailable(ev.closedByName)}
                          </span>
                          <span
                            className={`font-semibold ${
                              ev.closureStatus === 'Closed But Incomplete'
                                ? 'text-status-danger'
                                : 'text-dusad-green-700'
                            }`}
                          >
                            {getTaskStatusLabel(language, ev.closureStatus)}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] tabular-nums text-sage-700">
                          {formatNotAvailable(ev.closedDate)} · {formatNotAvailable(ev.closedTime)}
                        </p>
                        {ev.closureReason && (
                          <p className="mt-1 text-sage-800">
                            {t('approvals.table.reasonPrefix')} {ev.closureReason}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Bulk Approve / Return Confirmation Modal */}
      {bulkModal && (() => {
        const analysis =
          bulkModal.action === 'approve' ? bulkApproveAnalysis : bulkReturnAnalysis;
        const requireReason = bulkModal.action === 'return' && requireReturnReason;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-approval-modal-title"
            className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
          >
            <form
              onSubmit={handleConfirmBulkModal}
              noValidate
              data-testid="approvals-bulk-modal"
              className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
            >
              <div className="flex items-start justify-between gap-2">
                <h3
                  id="bulk-approval-modal-title"
                  className="font-display text-lg font-semibold text-sage-900"
                >
                  {bulkModal.action === 'approve'
                    ? t('approvals.bulk.approveTitle', { count: analysis.eligible.length })
                    : t('approvals.bulk.returnTitle', { count: analysis.eligible.length })}
                </h3>
                <button
                  type="button"
                  aria-label={t('approvals.modal.closeModalAria')}
                  onClick={() => setBulkModal(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2 text-xs text-dusad-green-700">
                {t('approvals.bulk.eligibleNote', { count: analysis.eligible.length })}
              </p>

              {analysis.skipped.length > 0 && (
                <div className="mt-3 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2 text-xs text-[#7A3B08]">
                  <p className="font-semibold">
                    {t('approvals.bulk.skippedNote', { count: analysis.skipped.length })}
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                    {analysis.skipped.map((item) => (
                      <li key={item.id}>{item.reason || item.id}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4">
                <TextArea
                  id="bulk-approval-note"
                  rows={3}
                  label={
                    bulkModal.action === 'return'
                      ? requireReason
                        ? t('approvals.modal.returnReasonRequired')
                        : t('approvals.modal.returnReasonOptional')
                      : t('approvals.modal.remarksOptional')
                  }
                  required={requireReason}
                  value={bulkNote}
                  error={bulkError}
                  onChange={(e) => {
                    setBulkNote(e.target.value);
                    setBulkError(null);
                  }}
                  placeholder={
                    bulkModal.action === 'return'
                      ? t('approvals.modal.placeholderReturn')
                      : t('approvals.modal.placeholderOptional')
                  }
                />
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setBulkModal(null)}>
                  {t('approvals.modal.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="approvals-bulk-confirm-btn"
                  variant={bulkModal.action === 'return' ? 'danger' : 'primary'}
                >
                  {bulkModal.action === 'approve'
                    ? t('approvals.bulk.confirmApprove', { count: analysis.eligible.length })
                    : t('approvals.bulk.confirmReturn', { count: analysis.eligible.length })}
                </Button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Slide-Over Quick Preview Drawer */}
      <ApprovalPreviewDrawer
        task={previewTask}
        todayIso={todayIso}
        departmentName={
          previewTask
            ? deptName.get(previewTask.departmentId) ?? t('tasks.common.department')
            : ''
        }
        assigneeName={
          previewTask
            ? empName.get(previewTask.assigneeId) ?? t('tasks.common.unassigned')
            : ''
        }
        reviewerName={
          previewTask ? empName.get(previewTask.reviewerId) ?? '—' : ''
        }
        canAdvance={
          previewTask
            ? !isClosedIncompleteTask(previewTask) &&
              canPerformWorkflowAction(
                previewTask,
                'advance_stage',
                currentRole,
                actorId,
                workflowOptions
              )
            : false
        }
        canApprove={
          previewTask
            ? !isClosedIncompleteTask(previewTask) &&
              canPerformWorkflowAction(
                previewTask,
                'approve',
                currentRole,
                actorId,
                workflowOptions
              )
            : false
        }
        canReturn={
          previewTask
            ? !isClosedIncompleteTask(previewTask) &&
              canPerformWorkflowAction(
                previewTask,
                'return',
                currentRole,
                actorId,
                workflowOptions
              )
            : false
        }
        canReject={
          previewTask
            ? canRejectOrCloseIncomplete(
                previewTask,
                currentRole,
                actorId,
                permissionMatrix
              )
            : false
        }
        canReopen={
          previewTask
            ? isClosedIncompleteTask(previewTask) &&
              (permissionMatrix
                ? Boolean(
                    permissionMatrix[currentRole]?.approve_tasks ||
                      permissionMatrix[currentRole]?.reject_incomplete
                  )
                : isReviewerForTask(previewTask, currentRole, actorId))
            : false
        }
        onClose={() => setPreviewTaskId(null)}
        onOpenFullWorkspace={onViewTask}
        onAction={(actionType, targetTask) => {
          setPreviewTaskId(null);
          openAction(actionType, targetTask);
        }}
      />
    </div>
  );
}
