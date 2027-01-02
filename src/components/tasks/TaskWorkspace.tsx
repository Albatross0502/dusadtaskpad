import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CornerDownRight,
  FileDiff,
  MessageSquare,
  Paperclip,
  PauseCircle,
  Pencil,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ApprovalStageHistoryEntry,
  DelayReasonCategory,
  DemoDataset,
  DemoUser,
  TaskAttachmentRecord,
  TaskCommentRecord,
  TaskPriority,
  TaskRecord,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import type { PermissionMatrix } from '../../utils/admin';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  NOT_AVAILABLE_LABEL,
  isClosedIncompleteTask,
  resolveClosureDisplay,
} from '../../utils/foundationSchema';
import {
  getRecurrenceFrequencyLabel,
  getRoleLabel,
  getTaskCategoryLabel,
  getTaskStatusLabel,
} from '../../utils/i18n';
import {
  buildCommentAttachmentRefs,
  extractMentionedEmployeeIds,
  groupCommentsIntoThreads,
} from '../../utils/communication';
import {
  formatFileSize,
  getApprovalStages,
  getAvailableWorkflowActions,
  getNormalizedApprovalStageIndex,
  getTaskActivities,
  getTaskApprovalChain,
  getTaskAttachments,
  getTaskComments,
  hasNextApprovalStage,
  type AddTaskCommentOptions,
  type TaskWorkflowAction,
  type WorkflowActionMeta,
} from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';
import { AttachmentPreviewModal } from '../communication/AttachmentPreviewModal';
import { CommentBody } from '../communication/CommentBody';
import { MentionTextarea } from '../communication/MentionTextarea';
import {
  canCompleteTaskWithSubtasks,
  canModifyTaskChecklist,
  getDependencyState,
} from '../../utils/productivity';
import { TaskAttachmentsPanel } from './TaskAttachmentsPanel';
import { TaskProductivityPanels } from './TaskProductivityPanels';
import { TaskIntelligencePanels } from './TaskIntelligencePanels';

interface TaskWorkspaceProps {
  task: TaskRecord | null;
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentUser: DemoUser;
  actorId: string;
  actorName: string;
  todayIso: string;
  timestamp: string;
  canEdit?: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  permissionMatrix?: PermissionMatrix;
  allowMultiLevelApproval?: boolean;
  requireReturnReason?: boolean;
  onSelectTask: (task: TaskRecord) => void;
  onBack: () => void;
  onEdit: (task: TaskRecord) => void;
  onDuplicate?: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord, reason?: string) => void;
  onWorkflowAction: (taskId: string, action: TaskWorkflowAction, note: string) => void;
  onUpdateProgress: (taskId: string, progressPercent: number) => void;
  onAddComment: (
    taskId: string,
    body: string,
    options?: AddTaskCommentOptions
  ) => { ok: boolean; error?: string };
  onAddAttachment: (taskId: string, attachment: TaskAttachmentRecord) => void;
  onRemoveAttachment: (taskId: string, attachmentId: string) => void;
  onAddSubtask?: (taskId: string, title: string, description?: string) => void;
  onUpdateSubtask?: (taskId: string, subtaskId: string, title: string, description?: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
  onRemoveSubtask?: (taskId: string, subtaskId: string) => void;
  onAddDependency?: (taskId: string, dependencyTaskId: string) => void;
  onRemoveDependency?: (taskId: string, dependencyTaskId: string) => void;
  onRequestExtension?: (taskId: string, newDueDate: string, reason: string) => void;
  onDecideExtension?: (
    taskId: string,
    requestId: string,
    decision: 'approved' | 'rejected',
    note: string
  ) => void;
  canManageOps?: boolean;
  onAcceptTask?: (taskId: string, note: string) => void;
  onAddDelayReason?: (taskId: string, category: DelayReasonCategory, detail: string) => void;
  onAddWorkEvidence?: (taskId: string, label: string, reference: string) => void;
  onRemoveWorkEvidence?: (taskId: string, evidenceId: string) => void;
  onAddManagementNote?: (taskId: string, body: string) => void;
  onToggleEmergency?: (taskId: string, nextEmergency: boolean, reason: string) => void;
  onApplySuggestedPriority?: (taskId: string, priority: TaskPriority) => void;
  isPinned?: boolean;
  onTogglePin?: (taskId: string) => void;
}

const BILINGUAL_QUICK_REPLIES = [
  'Please share a status update. / कृपया प्रगति अपडेट साझा करें।',
  'Work reviewed and noted. / कार्य की समीक्षा कर ली गई है।',
  'Supporting file attached. / सहायक फ़ाइल संलग्न कर दी गई है।',
];

function ActionIcon({ action }: { action: TaskWorkflowAction }) {
  switch (action) {
    case 'start':
    case 'resume':
      return <Play className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'hold':
      return <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'submit':
      return <Send className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'advance_stage':
      return <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'approve':
      return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'return':
    case 'reopen':
      return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'close_incomplete':
      return <XCircle className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

export function TaskWorkspace({
  task,
  dataset,
  authorisedTasks,
  currentUser,
  actorId,
  actorName,
  todayIso,
  timestamp,
  canEdit = true,
  canCreate = true,
  canDelete = true,
  permissionMatrix,
  allowMultiLevelApproval = true,
  requireReturnReason = true,
  onSelectTask,
  onBack,
  onEdit,
  onDuplicate,
  onDelete,
  onWorkflowAction,
  onUpdateProgress,
  onAddComment,
  onAddAttachment,
  onRemoveAttachment,
  onAddSubtask,
  onUpdateSubtask,
  onToggleSubtask,
  onRemoveSubtask,
  onAddDependency,
  onRemoveDependency,
  onRequestExtension,
  onDecideExtension,
  canManageOps = false,
  onAcceptTask,
  onAddDelayReason,
  onAddWorkEvidence,
  onRemoveWorkEvidence,
  onAddManagementNote,
  onToggleEmergency,
  onApplySuggestedPriority,
  isPinned = false,
  onTogglePin,
}: TaskWorkspaceProps) {
  const { language, t } = useLanguage();
  const [progressDraft, setProgressDraft] = useState<number>(task?.progressPercent ?? 0);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<TaskCommentRecord | null>(null);
  const [linkedAttachmentIds, setLinkedAttachmentIds] = useState<string[]>([]);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<TaskAttachmentRecord | null>(null);
  const [pendingAction, setPendingAction] = useState<WorkflowActionMeta | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');

  useEffect(() => {
    setProgressDraft(task?.progressPercent ?? 0);
  }, [task?.id, task?.progressPercent]);

  useEffect(() => {
    setCommentText('');
    setCommentError(null);
    setReplyTo(null);
    setLinkedAttachmentIds([]);
    setAttachPickerOpen(false);
    setPreviewAttachment(null);
    setPendingAction(null);
    setActionNote('');
    setActionError(null);
    setConfirmDeleteOpen(false);
  }, [task?.id]);

  if (!task) {
    return (
      <div className="flex flex-col gap-5">
        <Surface className="p-6">
          <EmptyState
            title={t('tasks.workspace.emptyTitle')}
            description={t('tasks.workspace.emptyDesc')}
            actionLabel={t('tasks.workspace.emptyBack')}
            onAction={onBack}
          />
          {authorisedTasks.length > 0 && (
            <div className="mt-6 border-t border-sage-500/60 pt-5">
              <p className="text-xs font-semibold text-sage-800">
                {t('tasks.workspace.quickSelect')}
              </p>
              <ul className="mt-3 divide-y divide-sage-500/45 rounded-lg border border-sage-500/80">
                {authorisedTasks.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTask(item)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-sage-100"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-semibold tabular-nums text-dusad-green-700">
                          {item.id}
                        </p>
                        <p className="truncate text-sm font-medium text-sage-900">
                          {item.title}
                        </p>
                      </div>
                      <StatusText
                        status={item.status}
                        overdue={isTaskOverdue(item, todayIso)}
                        closedIncomplete={item.closedIncomplete}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Surface>
      </div>
    );
  }

  const dept =
    dataset.departments.find((d) => d.id === task.departmentId)?.name ??
    t('tasks.common.department');
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? t('tasks.common.unassigned');
  const overdue = isTaskOverdue(task, todayIso);
  const actions = getAvailableWorkflowActions(task, currentUser.role, actorId, {
    permissionMatrix,
    allowMultiLevelApproval,
  });
  const stages = getApprovalStages(task);
  const approvalChain = getTaskApprovalChain(task);
  const activeStageIndex = getNormalizedApprovalStageIndex(task);
  const nextStageLabel = approvalChain[activeStageIndex + 1] ?? '';
  const stageHistory = task.approvalStageHistory ?? [];
  const comments = getTaskComments(dataset, task.id);
  const commentThreads = groupCommentsIntoThreads(comments);
  const taskAttachments = getTaskAttachments(task);
  const activities = getTaskActivities(dataset, task.id);
  const editHistory = task.editHistory ?? [];
  const closureHistory = task.closureHistory ?? [];
  const closureSummary = resolveClosureDisplay(task);
  const isClosedIncomplete = isClosedIncompleteTask(task);
  const progressLocked = (task.status === 'Completed' && task.verifiedApproved) || isClosedIncomplete;
  const depState = getDependencyState(task, dataset.tasks);
  const subtaskCheck = canCompleteTaskWithSubtasks(task);
  const canModifyChecklist = canModifyTaskChecklist(
    task,
    currentUser.role,
    actorId,
    permissionMatrix
  );
  const canDecideExtension =
    currentUser.role === 'director' ||
    currentUser.role === 'super_admin' ||
    currentUser.role === 'department_manager' ||
    currentUser.role === 'reviewer';

  function formatClosureValue(val: string): string {
    return val === NOT_AVAILABLE_LABEL ? t('tasks.workspace.notAvailable') : val;
  }

  function formatStageDecisionLabel(decision: ApprovalStageHistoryEntry['decision']): string {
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

  function getLocalizedActionLabel(meta: WorkflowActionMeta): string {
    if (meta.action === 'submit' && task?.status === 'Changes Requested') {
      return t('tasks.workspace.actions.resubmit');
    }
    if (meta.action === 'advance_stage') {
      return nextStageLabel
        ? t('tasks.workspace.actions.advance_stage', { next: nextStageLabel })
        : t('tasks.workspace.actions.advance_stage_plain');
    }
    if (meta.action === 'approve' && task?.status === 'Completed' && !task?.verifiedApproved) {
      return t('tasks.workspace.actions.verify');
    }
    if (
      meta.action === 'approve' &&
      task &&
      allowMultiLevelApproval &&
      hasNextApprovalStage(task)
    ) {
      return t('tasks.workspace.actions.final_approve');
    }
    return t(`tasks.workspace.actions.${meta.action}`);
  }

  function openActionModal(meta: WorkflowActionMeta) {
    setPendingAction(meta);
    setActionNote('');
    setActionError(null);
  }

  function submitWorkflowModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingAction || !task) {
      return;
    }
    const mustProvideReason =
      pendingAction.action === 'close_incomplete' ||
      (pendingAction.action === 'return' && requireReturnReason);
    if (mustProvideReason && !actionNote.trim()) {
      setActionError(
        pendingAction.action === 'close_incomplete'
          ? 'Please enter a clear reason before closing this task as Closed But Incomplete.'
          : 'Please enter a clear reason before returning this task for correction.'
      );
      return;
    }
    if (pendingAction.action === 'approve') {
      if (!subtaskCheck.allowed) {
        setActionError(t('p13.subtasks.guardNote', { count: subtaskCheck.remaining }));
        return;
      }
      if (depState.isBlocked) {
        setActionError(
          t('p13.deps.blockedActionError', {
            ids: depState.blockingTasks.map((b) => b.id).join(', '),
          })
        );
        return;
      }
    }
    onWorkflowAction(task.id, pendingAction.action, actionNote);
    setPendingAction(null);
    setActionNote('');
    setActionError(null);
  }

  function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task) {
      return;
    }
    const mentionedEmployeeIds = extractMentionedEmployeeIds(commentText, dataset.employees);
    const attachmentRefs = buildCommentAttachmentRefs(task, linkedAttachmentIds);
    const res = onAddComment(task.id, commentText, {
      parentCommentId: replyTo?.id ?? null,
      mentionedEmployeeIds,
      attachmentRefs,
    });
    if (!res.ok) {
      setCommentError(res.error ?? 'Unable to post comment.');
      return;
    }
    setCommentText('');
    setReplyTo(null);
    setLinkedAttachmentIds([]);
    setAttachPickerOpen(false);
    setCommentError(null);
  }

  function toggleLinkedAttachment(attId: string) {
    setLinkedAttachmentIds((prev) =>
      prev.includes(attId) ? prev.filter((id) => id !== attId) : [...prev, attId]
    );
    if (commentError) {
      setCommentError(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          onClick={onBack}
        >
          {t('tasks.common.backToTasks')}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {onTogglePin && (
            <Button
              variant={isPinned ? 'primary' : 'secondary'}
              size="sm"
              icon={
                isPinned ? (
                  <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                )
              }
              onClick={() => onTogglePin(task.id)}
            >
              {isPinned ? t('p15.quickAccess.unpinTask') : t('p15.quickAccess.pinTask')}
            </Button>
          )}
          {canEdit && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => onEdit(task)}
            >
              {t('tasks.common.editTask')}
            </Button>
          )}
          {canCreate && onDuplicate && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => onDuplicate(task)}
            >
              {t('tasks.workspace.duplicateTask')}
            </Button>
          )}
          {canDelete && !task.archived && (
            <Button
              variant="orange"
              size="sm"
              icon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => {
                setArchiveReason('');
                setConfirmDeleteOpen(true);
              }}
            >
              {t('tasks.common.delete')}
            </Button>
          )}
        </div>
      </div>

      {/* Main 2-Column Workspace Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Primary Column (2/3 width on desktop) */}
        <div className="flex flex-col gap-5 lg:col-span-2">
          {/* Task Overview Card */}
          <Surface className="overflow-hidden">
            <div className="bg-grad-leaf h-[3px] w-full" aria-hidden="true" />
            <div className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                    {task.id}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-sage-900">
                    {task.title}
                  </h2>
                </div>
                {task.verifiedApproved && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-green">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    {t('tasks.workspace.verifiedApproved')}
                  </span>
                )}
              </div>

              {task.archived && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-dusad-warm-500/40 bg-brand-orange-soft/70 px-3 py-2 text-xs text-[#7A3B08]">
                  <Archive className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {language === 'hi'
                        ? 'यह कार्य रद्द / संग्रहित है (इतिहास सुरक्षित)'
                        : 'Cancelled / Archived (History Preserved)'}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed">
                      {[
                        task.archivedByName
                          ? `${language === 'hi' ? 'द्वारा' : 'By'} ${task.archivedByName}`
                          : '',
                        task.archivedAt || '',
                        task.archiveReason ? `— ${task.archiveReason}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <PriorityText priority={task.priority} />
                <span className="text-sage-500" aria-hidden="true">·</span>
                <StatusText
                  status={task.status}
                  overdue={overdue}
                  closedIncomplete={task.closedIncomplete}
                />
                <span className="text-sage-500" aria-hidden="true">·</span>
                <span className="text-sage-700">
                  {getTaskCategoryLabel(language, task.category)}
                </span>
                <span className="text-sage-500" aria-hidden="true">·</span>
                <span className="text-sage-700">
                  {dept}
                  {task.subDepartment ? ` / ${task.subDepartment}` : ''}
                </span>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-sage-800">{task.instructions}</p>

              {depState.isBlocked && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-status-danger/35 bg-status-danger/8 px-4 py-3 text-xs text-status-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{t('p13.deps.blockedBadge')}</p>
                    <p className="mt-0.5 leading-relaxed">
                      {t('p13.deps.blockedActionError', {
                        ids: depState.blockingTasks.map((b) => b.id).join(', '),
                      })}
                    </p>
                  </div>
                </div>
              )}

              {task.returnReason && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-4 py-3 text-xs text-[#7A3B08]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{t('tasks.workspace.returnedTitle')}</p>
                    <p className="mt-0.5 leading-relaxed">{task.returnReason}</p>
                  </div>
                </div>
              )}

              {isClosedIncomplete && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-status-danger/35 bg-status-danger/8 px-4 py-3 text-xs text-status-danger"
                >
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold">{t('tasks.workspace.closedIncompleteTitle')}</p>
                    {(task.closureReason || task.rejectedReason) && (
                      <p className="mt-0.5 leading-relaxed">
                        {task.closureReason ?? task.rejectedReason}
                      </p>
                    )}
                    {closureSummary && (
                      <p className="mt-1 font-mono text-[11px] tabular-nums text-sage-800">
                        {t('tasks.workspace.closureByLabel')} {formatClosureValue(closureSummary.closedByName)} ·{' '}
                        {formatClosureValue(closureSummary.closedDate)}{' '}
                        {formatClosureValue(closureSummary.closedTime)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Approval Chain Stepper */}
              <div className="mt-5 border-t border-sage-500/60 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-sage-800">
                    {t('tasks.workspace.approvalSequence')}
                  </p>
                  <span className="rounded border border-sage-400/80 bg-sage-100 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-sage-800">
                    {t('tasks.workspace.stageProgressLabel', {
                      current: task.verifiedApproved ? approvalChain.length : activeStageIndex + 1,
                      total: approvalChain.length,
                    })}
                  </span>
                </div>
                <ol className="mt-3 flex flex-wrap items-center gap-2">
                  {stages.map((stage, idx) => (
                    <li key={`${stage.label}-${idx}`} className="flex items-center gap-2">
                      <div
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          stage.state === 'done'
                            ? 'border-brand-green/30 bg-dusad-green-100 text-dusad-green-700'
                            : stage.state === 'active'
                              ? 'border-dusad-warm-500 bg-brand-orange-soft text-[#7A3B08]'
                              : stage.state === 'returned' || stage.state === 'closed_incomplete'
                                ? 'border-status-danger/35 bg-status-danger/8 text-status-danger'
                                : 'border-sage-500 bg-sage-100 text-sage-700'
                        }`}
                      >
                        {stage.state === 'done' && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {stage.state === 'returned' && (
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {stage.state === 'closed_incomplete' && (
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{stage.label}</span>
                      </div>
                      {idx < stages.length - 1 && (
                        <span className="text-xs text-sage-500" aria-hidden="true">→</span>
                      )}
                    </li>
                  ))}
                </ol>

                {/* Approval Stage Decision History */}
                <div className="mt-4 border-t border-sage-400/50 pt-3.5" data-testid="stage-decision-history">
                  <p className="text-[11px] font-semibold text-sage-800">
                    {t('tasks.workspace.stageHistoryTitle', { count: stageHistory.length })}
                  </p>
                  {stageHistory.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-sage-700">
                      {t('tasks.workspace.stageHistoryEmpty')}
                    </p>
                  ) : (
                    <ol className="mt-2 space-y-1.5">
                      {stageHistory.map((ev) => (
                        <li
                          key={ev.id}
                          className="rounded-lg border border-sage-400/70 bg-sage-100/55 px-3 py-2 text-[11px]"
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
                              {formatStageDecisionLabel(ev.decision)} · {ev.stageLabel}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-sage-700">
                              {ev.decidedAt}
                            </span>
                          </div>
                          <p className="mt-0.5 text-sage-800">
                            {ev.actorName}
                            {ev.note ? ` — ${ev.note}` : ''}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </div>
          </Surface>

          {/* Interactive Workflow Actions & Progress Control */}
          <Surface className="p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-sage-900">
                  {t('tasks.workspace.workflowTitle')}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {t('tasks.workspace.workflowDesc', {
                    role: getRoleLabel(language, currentUser.role, currentUser.roleLabel),
                  })}
                </p>
              </div>
              <span className="shrink-0 font-mono text-lg font-semibold tabular-nums text-sage-900">
                {progressDraft}%
              </span>
            </div>

            {/* Progress Slider */}
            <div className="mt-4">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="ws-progress-range" className="sr-only">
                  Completion progress percentage
                </label>
                <input
                  id="ws-progress-range"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={progressLocked}
                  value={progressDraft}
                  onChange={(e) => setProgressDraft(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-brand-green disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[0, 25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={progressLocked}
                      onClick={() => setProgressDraft(pct)}
                      className={`min-h-8 rounded-md border px-2.5 font-mono text-xs tabular-nums transition-colors disabled:opacity-50 ${
                        progressDraft === pct
                          ? 'border-brand-green bg-dusad-green-100 font-semibold text-dusad-green-700'
                          : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={progressLocked || progressDraft === task.progressPercent}
                  onClick={() => onUpdateProgress(task.id, progressDraft)}
                >
                  {t('tasks.workspace.saveProgress')}
                </Button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 border-t border-sage-500/60 pt-4">
              {actions.length === 0 ? (
                <p className="text-xs text-sage-700">{t('tasks.workspace.noWorkflowActions')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {actions.map((meta) => (
                    <Button
                      key={meta.action}
                      variant={
                        meta.tone === 'danger'
                          ? 'danger'
                          : meta.tone === 'secondary'
                            ? 'secondary'
                            : 'primary'
                      }
                      size="sm"
                      icon={<ActionIcon action={meta.action} />}
                      onClick={() => openActionModal(meta)}
                    >
                      {getLocalizedActionLabel(meta)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </Surface>

          {/* Bilingual Discussion & Comments */}
          <Surface className="p-6">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 shrink-0 text-sage-700" aria-hidden="true" />
                <h3 className="text-base font-semibold text-sage-900">
                  {t('tasks.workspace.discussionTitle', { count: comments.length })}
                </h3>
              </div>
              <span className="shrink-0 whitespace-nowrap text-[11px] text-sage-700">
                {t('tasks.workspace.discussionLangNote')}
              </span>
            </div>

            {commentThreads.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 py-4 text-xs text-sage-700">
                {t('tasks.workspace.discussionEmpty')}
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {commentThreads.map(({ comment, replies }) => (
                  <div key={comment.id} className="flex flex-col gap-2">
                    <article className="rounded-lg border border-sage-400 bg-sage-100/70 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-sage-900">
                          {comment.authorName}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-sage-700">
                            {comment.createdAt}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTo(comment)}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-dusad-green-700 transition-colors hover:bg-dusad-green-100"
                          >
                            <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                            <span>{t('comm.discussion.replyBtn')}</span>
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5">
                        <CommentBody
                          body={comment.body}
                          employees={dataset.employees}
                          attachmentRefs={comment.attachmentRefs}
                          taskAttachments={taskAttachments}
                          onPreviewAttachment={setPreviewAttachment}
                        />
                      </div>
                    </article>

                    {replies.length > 0 && (
                      <div className="ml-4 flex flex-col gap-2 border-l-2 border-sage-400 pl-3 sm:ml-7">
                        {replies.map((reply) => (
                          <article
                            key={reply.id}
                            className="rounded-lg border border-sage-400 bg-white px-3.5 py-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage-900">
                                <CornerDownRight
                                  className="h-3 w-3 text-sage-600"
                                  aria-hidden="true"
                                />
                                <span>{reply.authorName}</span>
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-sage-700">
                                {reply.createdAt}
                              </span>
                            </div>
                            <div className="mt-1">
                              <CommentBody
                                body={reply.body}
                                employees={dataset.employees}
                                attachmentRefs={reply.attachmentRefs}
                                taskAttachments={taskAttachments}
                                onPreviewAttachment={setPreviewAttachment}
                              />
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleCommentSubmit}
              noValidate
              className="mt-4 border-t border-sage-400/70 pt-4"
            >
              {replyTo && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-brand-green/30 bg-dusad-green-100/60 px-3 py-1.5 text-xs text-dusad-green-700">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate font-medium">
                      {t('comm.discussion.replyingTo', {
                        name: replyTo.authorName.replace(' (Demo)', ''),
                      })}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={t('comm.discussion.cancelReply')}
                    onClick={() => setReplyTo(null)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-brand-green/15"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <label htmlFor="ws-comment-input" className="sr-only">
                {t('tasks.workspace.commentPlaceholder')}
              </label>
              <MentionTextarea
                id="ws-comment-input"
                rows={3}
                value={commentText}
                employees={dataset.employees}
                departments={dataset.departments}
                excludeEmployeeId={actorId}
                onChange={(nextVal) => {
                  setCommentText(nextVal);
                  if (commentError) {
                    setCommentError(null);
                  }
                }}
                placeholder={t('comm.discussion.composerPlaceholder')}
                className="w-full rounded-lg border border-sage-500 bg-white px-3 py-2.5 text-sm text-sage-900 placeholder:text-sage-700/75 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />

              {linkedAttachmentIds.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {taskAttachments
                    .filter((att) => linkedAttachmentIds.includes(att.id))
                    .map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 rounded-md border border-brand-green/30 bg-dusad-green-100/60 px-2 py-0.5 text-[11px] font-medium text-dusad-green-700"
                      >
                        <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="max-w-[160px] truncate">{att.name}</span>
                        <button
                          type="button"
                          aria-label={t('comm.discussion.removeLinkAria', { name: att.name })}
                          onClick={() => toggleLinkedAttachment(att.id)}
                          className="ml-0.5 rounded p-0.5 hover:bg-brand-green/15"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                </div>
              )}

              {attachPickerOpen && (
                <div className="mt-2 rounded-lg border border-sage-400 bg-sage-100/80 p-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-sage-800">
                      {t('comm.discussion.attachPickerTitle')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAttachPickerOpen(false)}
                      className="rounded p-0.5 text-sage-600 hover:text-sage-900"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  {taskAttachments.length === 0 ? (
                    <p className="text-[11px] text-sage-700">
                      {t('comm.discussion.noTaskFiles')}
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {taskAttachments.map((att) => (
                        <li key={att.id}>
                          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-sage-400/70 bg-white px-2.5 py-1.5 text-xs">
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={linkedAttachmentIds.includes(att.id)}
                                onChange={() => toggleLinkedAttachment(att.id)}
                                className="h-3.5 w-3.5 accent-brand-green"
                              />
                              <span className="truncate font-medium text-sage-900">{att.name}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-sage-600">
                              {formatFileSize(att.sizeBytes)}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {commentError && (
                <p role="alert" className="mt-1.5 text-xs text-status-danger">
                  {commentError}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {BILINGUAL_QUICK_REPLIES.map((snippet, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCommentText(snippet)}
                      className="rounded-md border border-sage-400 bg-white px-2 py-1 text-[11px] text-sage-800 transition-colors hover:bg-sage-100 hover:text-sage-900"
                    >
                      {t('tasks.workspace.quickReply', { num: idx + 1 })}
                    </button>
                  ))}
                  {taskAttachments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAttachPickerOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-md border border-sage-400 bg-white px-2 py-1 text-[11px] font-medium text-dusad-green-700 transition-colors hover:bg-dusad-green-100/60"
                    >
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      <span>{t('comm.discussion.linkFileBtn')}</span>
                    </button>
                  )}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {replyTo ? t('comm.discussion.sendReply') : t('tasks.workspace.postComment')}
                </Button>
              </div>
              <p className="mt-1.5 text-[11px] text-sage-600">
                {t('comm.discussion.mentionHint')}
              </p>
            </form>

            <AttachmentPreviewModal
              attachment={previewAttachment}
              taskId={task.id}
              onClose={() => setPreviewAttachment(null)}
            />
          </Surface>

          {/* Closing Identity & Append-Only Closure History (Phase 5 C-03 / C-05) */}
          <Surface className="p-6" data-testid="task-closure-history">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="text-base font-semibold text-sage-900">
                {t('tasks.workspace.closureHistoryTitle', { count: closureHistory.length })}
              </h3>
            </div>

            {closureSummary && (
              <div
                className={`mt-3 rounded-lg border px-4 py-3 text-xs ${
                  closureSummary.status === 'Closed But Incomplete'
                    ? 'border-status-danger/30 bg-status-danger/6'
                    : 'border-brand-green/25 bg-dusad-green-100/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sage-900">
                    {t('tasks.workspace.closureCurrentLabel')}
                  </span>
                  <span
                    className={`font-semibold ${
                      closureSummary.status === 'Closed But Incomplete'
                        ? 'text-status-danger'
                        : 'text-dusad-green-700'
                    }`}
                  >
                    {getTaskStatusLabel(language, closureSummary.status)}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <div>
                    <dt className="text-[11px] text-sage-700">{t('tasks.workspace.closureByLabel')}</dt>
                    <dd className="font-semibold text-sage-900">
                      {formatClosureValue(closureSummary.closedByName)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">{t('tasks.workspace.closureDateLabel')}</dt>
                    <dd className="font-mono font-medium tabular-nums text-sage-900">
                      {formatClosureValue(closureSummary.closedDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">{t('tasks.workspace.closureTimeLabel')}</dt>
                    <dd className="font-mono font-medium tabular-nums text-sage-900">
                      {formatClosureValue(closureSummary.closedTime)}
                    </dd>
                  </div>
                </dl>
                {closureSummary.closureReason && (
                  <p className="mt-2 text-sage-800">
                    <span className="font-semibold">{t('tasks.workspace.closureReasonLabel')}</span>{' '}
                    {closureSummary.closureReason}
                  </p>
                )}
                {closureSummary.isHistoricalUnknown && (
                  <p className="mt-2 text-[11px] italic text-sage-700">
                    {t('tasks.workspace.closureLegacyNotice')}
                  </p>
                )}
              </div>
            )}

            {closureHistory.length === 0 ? (
              !closureSummary && (
                <p className="mt-3 rounded-lg border border-dashed border-sage-500 bg-sage-100/60 px-4 py-3 text-xs text-sage-700">
                  {t('tasks.workspace.closureHistoryEmpty')}
                </p>
              )
            ) : (
              <ol className="mt-4 space-y-2.5">
                {closureHistory.map((ev, idx) => (
                  <li
                    key={ev.id}
                    className="rounded-lg border border-sage-500/70 bg-sage-100/50 px-4 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sage-900">
                        {t('tasks.workspace.closureEntryLabel', { num: idx + 1 })} ·{' '}
                        {formatClosureValue(ev.closedByName)}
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
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-sage-700">
                      {formatClosureValue(ev.closedDate)} · {formatClosureValue(ev.closedTime)}
                    </p>
                    {ev.closureReason && (
                      <p className="mt-1 text-sage-800">
                        <span className="font-semibold">{t('tasks.workspace.closureReasonLabel')}</span>{' '}
                        {ev.closureReason}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Surface>

          {/* Field-Level Edit History (Phase 4 Audited Editing) */}
          <Surface className="p-6" data-testid="task-edit-history">
            <div className="flex items-center gap-2">
              <FileDiff className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="text-base font-semibold text-sage-900">
                {t('tasks.workspace.editHistoryTitle', { count: editHistory.length })}
              </h3>
            </div>
            {editHistory.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-sage-500 bg-sage-100/60 px-4 py-3 text-xs text-sage-700">
                {t('tasks.workspace.editHistoryEmpty')}
              </p>
            ) : (
              <ol className="mt-4 space-y-3">
                {editHistory.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-lg border border-sage-500/70 bg-sage-100/50 px-4 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sage-900">{ev.editorName}</span>
                      <span className="font-mono text-[11px] tabular-nums text-sage-700">
                        {ev.changedAt}
                      </span>
                    </div>
                    {ev.reason && (
                      <p className="mt-1 text-sage-800">
                        <span className="font-semibold">
                          {t('tasks.workspace.editReasonPrefix')}
                        </span>{' '}
                        {ev.reason}
                      </p>
                    )}
                    <ul className="mt-2 space-y-1 border-t border-sage-400/60 pt-2">
                      {ev.changes.map((chg) => (
                        <li
                          key={`${ev.id}-${chg.field}`}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span className="font-semibold text-sage-800">{chg.label}:</span>
                          <span className="text-sage-700 line-through">{chg.oldValue}</span>
                          <span aria-hidden="true" className="text-sage-500">→</span>
                          <span className="font-semibold text-dusad-green-700">
                            {chg.newValue}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </Surface>

          {/* Phase 14 Primary Cards (Evidence, Delay Reasons, Mgmt Notes, Mock AI) */}
          {onAcceptTask &&
            onAddDelayReason &&
            onAddWorkEvidence &&
            onRemoveWorkEvidence &&
            onAddManagementNote &&
            onToggleEmergency &&
            onApplySuggestedPriority && (
              <TaskIntelligencePanels
                section="primary"
                task={task}
                dataset={dataset}
                todayIso={todayIso}
                canManageOps={canManageOps}
                onAcceptTask={onAcceptTask}
                onAddDelayReason={onAddDelayReason}
                onAddWorkEvidence={onAddWorkEvidence}
                onRemoveWorkEvidence={onRemoveWorkEvidence}
                onAddManagementNote={onAddManagementNote}
                onToggleEmergency={onToggleEmergency}
                onApplySuggestedPriority={onApplySuggestedPriority}
              />
            )}
        </div>

        {/* Side Column (1/3 width on desktop) */}
        <div className="flex flex-col gap-5">
          {/* Task Specification Summary */}
          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-sage-900">
              {t('tasks.workspace.detailsTitle')}
            </h3>
            <dl className="mt-3.5 space-y-3 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-sage-700">{t('tasks.workspace.primaryAssignee')}</dt>
                <dd className="text-right font-medium text-sage-900">{empName(task.assigneeId)}</dd>
              </div>
              {task.additionalAssigneeIds.length > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sage-700">{t('tasks.workspace.additional')}</dt>
                  <dd className="text-right text-sage-900">
                    {task.additionalAssigneeIds.map((id) => empName(id)).join(', ')}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-sage-700">{t('tasks.workspace.reviewer')}</dt>
                <dd className="text-right font-medium text-sage-900">{empName(task.reviewerId)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-sage-700">{t('tasks.workspace.createdBy')}</dt>
                <dd className="text-right text-sage-800">{empName(task.creatorId)}</dd>
              </div>
              {(() => {
                const latestEdit =
                  task.editHistory && task.editHistory.length > 0
                    ? task.editHistory[task.editHistory.length - 1]
                    : null;
                const latestApproval = task.approvalStageHistory
                  ? [...task.approvalStageHistory]
                      .reverse()
                      .find((entry) => entry.decision === 'approved')
                  : undefined;
                return (
                  <>
                    {latestEdit && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-sage-700">Last Edited By</dt>
                        <dd className="text-right text-sage-800">
                          {latestEdit.editorName}
                          <span className="block font-mono text-[10px] text-sage-600">
                            {latestEdit.changedAt}
                          </span>
                        </dd>
                      </div>
                    )}
                    {(latestApproval || task.verifiedApproved) && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-sage-700">Approved By</dt>
                        <dd className="text-right font-medium text-dusad-green-800">
                          {latestApproval ? latestApproval.actorName : empName(task.reviewerId)}
                          {latestApproval?.decidedAt && (
                            <span className="block font-mono text-[10px] font-normal text-sage-600">
                              {latestApproval.decidedAt}
                            </span>
                          )}
                        </dd>
                      </div>
                    )}
                    {closureSummary && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-sage-700">Closed By</dt>
                        <dd
                          className={`text-right font-medium ${
                            closureSummary.status === 'Closed But Incomplete'
                              ? 'text-dusad-warm-700'
                              : 'text-sage-900'
                          }`}
                        >
                          {formatClosureValue(closureSummary.closedByName)}
                          <span className="block text-[10px] font-normal text-sage-700">
                            {getTaskStatusLabel(language, closureSummary.status)}
                          </span>
                        </dd>
                      </div>
                    )}
                  </>
                );
              })()}
              <div className="flex justify-between gap-3 border-t border-sage-500/60 pt-3">
                <dt className="text-sage-700">{t('tasks.workspace.startDate')}</dt>
                <dd className="font-mono tabular-nums text-sage-900">{task.startDate}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-sage-700">{t('tasks.workspace.deadline')}</dt>
                <dd className="font-mono tabular-nums text-sage-900">
                  {task.dueDate} {task.dueTime}
                </dd>
              </div>
              {task.submittedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sage-700">{t('tasks.workspace.submitted')}</dt>
                  <dd className="font-mono tabular-nums text-sage-900">{task.submittedAt}</dd>
                </div>
              )}
              {task.completedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sage-700">{t('tasks.workspace.completed')}</dt>
                  <dd className="font-mono tabular-nums text-sage-900">{task.completedAt}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-sage-500/60 pt-3">
                <dt className="text-sage-700">{t('tasks.workspace.assignment')}</dt>
                <dd className="capitalize text-sage-900">{task.assignmentModel}</dd>
              </div>
              {task.taskType && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sage-700">{t('tasks.workspace.taskType')}</dt>
                  <dd className="text-sage-900">{task.taskType}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-sage-700">{t('tasks.workspace.recurrence')}</dt>
                <dd className="text-sage-900">
                  {task.recurrenceFrequency && task.recurrenceFrequency !== 'None'
                    ? getRecurrenceFrequencyLabel(language, task.recurrenceFrequency)
                    : t('tasks.form.recurrenceNone')}
                </dd>
              </div>
              {task.requiredEvidence && (
                <div className="flex justify-between gap-3">
                  <dt className="text-sage-700">{t('tasks.workspace.evidence')}</dt>
                  <dd className="text-right text-sage-900">{task.requiredEvidence}</dd>
                </div>
              )}
              {task.notes && (
                <div className="border-t border-sage-500/60 pt-3">
                  <dt className="text-sage-700">{t('tasks.workspace.additionalNotes')}</dt>
                  <dd className="mt-1 leading-relaxed text-sage-800">{task.notes}</dd>
                </div>
              )}
            </dl>
          </Surface>

          {/* Attachments Panel */}
          <TaskAttachmentsPanel
            task={task}
            actorId={actorId}
            actorName={actorName}
            timestamp={timestamp}
            onAddAttachment={(att) => onAddAttachment(task.id, att)}
            onRemoveAttachment={(attId) => onRemoveAttachment(task.id, attId)}
          />

          {/* Phase 13 Productivity Panels (Subtasks, Dependencies, Extensions, Handover History) */}
          {onAddSubtask &&
            onToggleSubtask &&
            onRemoveSubtask &&
            onAddDependency &&
            onRemoveDependency &&
            onRequestExtension &&
            onDecideExtension && (
              <TaskProductivityPanels
                task={task}
                dataset={dataset}
                canDecideExtension={canDecideExtension}
                canModifyChecklist={canModifyChecklist}
                onAddSubtask={(title, description) => onAddSubtask(task.id, title, description)}
                onUpdateSubtask={
                  onUpdateSubtask
                    ? (subId, title, description) =>
                        onUpdateSubtask(task.id, subId, title, description)
                    : undefined
                }
                onToggleSubtask={(subId) => onToggleSubtask(task.id, subId)}
                onRemoveSubtask={(subId) => onRemoveSubtask(task.id, subId)}
                onAddDependency={(depId) => onAddDependency(task.id, depId)}
                onRemoveDependency={(depId) => onRemoveDependency(task.id, depId)}
                onRequestExtension={(date, reason) => onRequestExtension(task.id, date, reason)}
                onDecideExtension={(reqId, decision, note) =>
                  onDecideExtension(task.id, reqId, decision, note)
                }
                onOpenTask={(targetId) => {
                  const found = dataset.tasks.find((item) => item.id === targetId);
                  if (found) onSelectTask(found);
                }}
              />
            )}

          {/* Phase 14 Sidebar Cards (Risk/Priority/Emergency, Acceptance, Ownership History) */}
          {onAcceptTask &&
            onAddDelayReason &&
            onAddWorkEvidence &&
            onRemoveWorkEvidence &&
            onAddManagementNote &&
            onToggleEmergency &&
            onApplySuggestedPriority && (
              <TaskIntelligencePanels
                section="sidebar"
                task={task}
                dataset={dataset}
                todayIso={todayIso}
                canManageOps={canManageOps}
                onAcceptTask={onAcceptTask}
                onAddDelayReason={onAddDelayReason}
                onAddWorkEvidence={onAddWorkEvidence}
                onRemoveWorkEvidence={onRemoveWorkEvidence}
                onAddManagementNote={onAddManagementNote}
                onToggleEmergency={onToggleEmergency}
                onApplySuggestedPriority={onApplySuggestedPriority}
              />
            )}

          {/* Full Activity Timeline */}
          <Surface className="p-5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-sage-700" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-sage-900">
                {t('tasks.workspace.activityTitle', { count: activities.length })}
              </h3>
            </div>
            {activities.length === 0 ? (
              <p className="mt-3 text-xs text-sage-700">{t('tasks.workspace.activityEmpty')}</p>
            ) : (
              <ol className="mt-4 space-y-3 border-l border-sage-500 pl-4">
                {activities.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand-green"
                    />
                    <p className="text-xs font-semibold text-sage-900">{entry.action}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-sage-700">
                      {entry.detail}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-sage-700">
                      {entry.actorName} · {entry.timestamp}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Surface>
        </div>
      </div>

      {/* Workflow Action Modal */}
      <Modal
        open={Boolean(pendingAction)}
        title={pendingAction ? getLocalizedActionLabel(pendingAction) : 'Confirm Action'}
        subtitle={`${task.id} · ${task.title}`}
        onClose={() => setPendingAction(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingAction(null)}>
              {t('tasks.common.cancel')}
            </Button>
            <Button
              type="submit"
              form="ws-action-form"
              variant={pendingAction?.tone === 'danger' ? 'danger' : 'primary'}
              size="sm"
            >
              {t('tasks.workspace.actionConfirm', {
                label: pendingAction ? getLocalizedActionLabel(pendingAction) : '',
              })}
            </Button>
          </>
        }
      >
        {pendingAction && (
          <form id="ws-action-form" onSubmit={submitWorkflowModal} noValidate>
            <label
              htmlFor="ws-action-note"
              className="block text-sm font-medium text-sage-900"
            >
              {pendingAction.action === 'close_incomplete'
                ? t('tasks.workspace.actionCloseIncompleteRequired')
                : pendingAction.action === 'return'
                  ? requireReturnReason
                    ? t('tasks.workspace.actionReturnRequired')
                    : t('tasks.workspace.actionOptionalNote')
                  : t('tasks.workspace.actionOptionalNote')}
            </label>
            <textarea
              id="ws-action-note"
              rows={3}
              value={actionNote}
              onChange={(e) => {
                setActionNote(e.target.value);
                if (actionError) {
                  setActionError(null);
                }
              }}
              placeholder={pendingAction.notePlaceholder}
              className="mt-1.5 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/75 transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
            {actionError && (
              <p role="alert" className="mt-1.5 text-xs text-status-danger">
                {actionError}
              </p>
            )}
          </form>
        )}
      </Modal>

      {/* Cancel / Archive Confirmation Modal (G-02: Permanent delete disabled) */}
      <Modal
        open={confirmDeleteOpen}
        title={t('tasks.workspace.deleteTitle', { id: task.id })}
        onClose={() => {
          setConfirmDeleteOpen(false);
          setArchiveReason('');
        }}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setConfirmDeleteOpen(false);
                setArchiveReason('');
              }}
            >
              {t('tasks.common.cancel')}
            </Button>
            <Button
              variant="orange"
              size="sm"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDelete(task, archiveReason.trim() || undefined);
                setArchiveReason('');
              }}
            >
              {t('tasks.common.confirmDelete')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-sage-800">
            {t('tasks.workspace.deleteBody', { title: task.title })}
          </p>
          <div>
            <label
              htmlFor="ws-archive-reason"
              className="block text-xs font-semibold text-sage-800"
            >
              {language === 'hi' ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}
            </label>
            <textarea
              id="ws-archive-reason"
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
      </Modal>
    </div>
  );
}
