import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  MessageSquare,
  PauseCircle,
  Pencil,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  DemoDataset,
  DemoUser,
  TaskAttachmentRecord,
  TaskRecord,
} from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import {
  getApprovalStages,
  getAvailableWorkflowActions,
  getTaskActivities,
  getTaskComments,
  type TaskWorkflowAction,
  type WorkflowActionMeta,
} from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';
import { TaskAttachmentsPanel } from './TaskAttachmentsPanel';

interface TaskWorkspaceProps {
  task: TaskRecord | null;
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentUser: DemoUser;
  actorId: string;
  actorName: string;
  todayIso: string;
  timestamp: string;
  onSelectTask: (task: TaskRecord) => void;
  onBack: () => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
  onWorkflowAction: (taskId: string, action: TaskWorkflowAction, note: string) => void;
  onUpdateProgress: (taskId: string, progressPercent: number) => void;
  onAddComment: (taskId: string, body: string) => { ok: boolean; error?: string };
  onAddAttachment: (taskId: string, attachment: TaskAttachmentRecord) => void;
  onRemoveAttachment: (taskId: string, attachmentId: string) => void;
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
    case 'approve':
      return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'return':
    case 'reopen':
      return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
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
  onSelectTask,
  onBack,
  onEdit,
  onDelete,
  onWorkflowAction,
  onUpdateProgress,
  onAddComment,
  onAddAttachment,
  onRemoveAttachment,
}: TaskWorkspaceProps) {
  const [progressDraft, setProgressDraft] = useState<number>(task?.progressPercent ?? 0);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<WorkflowActionMeta | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    setProgressDraft(task?.progressPercent ?? 0);
    setCommentText('');
    setCommentError(null);
    setPendingAction(null);
    setActionNote('');
    setActionError(null);
  }, [task?.id, task?.progressPercent]);

  if (!task) {
    return (
      <div className="flex flex-col gap-5">
        <Surface className="p-6">
          <EmptyState
            title="Select a task to open its workspace"
            description="Choose an authorised task below to update status, review approvals, post bilingual comments, and manage attachments."
            actionLabel="Back to Task List"
            onAction={onBack}
          />
          {authorisedTasks.length > 0 && (
            <div className="mt-6 border-t border-charcoal-100 pt-5">
              <p className="text-xs font-semibold text-charcoal-700">Quick Select</p>
              <ul className="mt-3 divide-y divide-charcoal-100 rounded-lg border border-charcoal-200">
                {authorisedTasks.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTask(item)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-charcoal-50"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] tabular-nums text-brand-gold-text">
                          {item.id}
                        </p>
                        <p className="truncate text-sm font-medium text-charcoal-900">
                          {item.title}
                        </p>
                      </div>
                      <StatusText status={item.status} overdue={isTaskOverdue(item, todayIso)} />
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

  const dept = dataset.departments.find((d) => d.id === task.departmentId)?.name ?? 'Department';
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';
  const overdue = isTaskOverdue(task, todayIso);
  const actions = getAvailableWorkflowActions(task, currentUser.role, actorId);
  const stages = getApprovalStages(task);
  const comments = getTaskComments(dataset, task.id);
  const activities = getTaskActivities(dataset, task.id);
  const progressLocked = task.status === 'Completed' && task.verifiedApproved;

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
    if (pendingAction.requiresReason && !actionNote.trim()) {
      setActionError('Please enter a clear reason before returning this task for correction.');
      return;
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
    const res = onAddComment(task.id, commentText);
    if (!res.ok) {
      setCommentError(res.error ?? 'Unable to post comment.');
      return;
    }
    setCommentText('');
    setCommentError(null);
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
          Back to Tasks
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onEdit(task)}
          >
            Edit Task
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Main 2-Column Workspace Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Primary Column (2/3 width on desktop) */}
        <div className="flex flex-col gap-5 lg:col-span-2">
          {/* Task Overview Card */}
          <Surface className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-xs tabular-nums text-brand-gold-text">{task.id}</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-charcoal-900">
                  {task.title}
                </h2>
              </div>
              {task.verifiedApproved && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-green">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Verified &amp; Approved
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <PriorityText priority={task.priority} />
              <span className="text-charcoal-300" aria-hidden="true">·</span>
              <StatusText status={task.status} overdue={overdue} />
              <span className="text-charcoal-300" aria-hidden="true">·</span>
              <span className="text-charcoal-600">{task.category}</span>
              <span className="text-charcoal-300" aria-hidden="true">·</span>
              <span className="text-charcoal-600">
                {dept}
                {task.subDepartment ? ` / ${task.subDepartment}` : ''}
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-charcoal-700">{task.instructions}</p>

            {task.returnReason && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Returned for Correction</p>
                  <p className="mt-0.5 leading-relaxed">{task.returnReason}</p>
                </div>
              </div>
            )}

            {/* Approval Chain Stepper */}
            <div className="mt-5 border-t border-charcoal-100 pt-5">
              <p className="text-xs font-semibold text-charcoal-700">Simulated Approval Sequence</p>
              <ol className="mt-3 flex flex-wrap items-center gap-2">
                {stages.map((stage, idx) => (
                  <li key={`${stage.label}-${idx}`} className="flex items-center gap-2">
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        stage.state === 'done'
                          ? 'border-brand-green/30 bg-brand-green-soft text-brand-green-text'
                          : stage.state === 'active'
                            ? 'border-brand-gold bg-brand-gold-soft text-charcoal-900'
                            : stage.state === 'returned'
                              ? 'border-red-200 bg-red-50 text-status-danger'
                              : 'border-charcoal-200 bg-charcoal-50 text-charcoal-500'
                      }`}
                    >
                      {stage.state === 'done' && (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {stage.state === 'returned' && (
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{stage.label}</span>
                    </div>
                    {idx < stages.length - 1 && (
                      <span className="text-xs text-charcoal-300" aria-hidden="true">→</span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </Surface>

          {/* Interactive Workflow Actions & Progress Control */}
          <Surface className="p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-charcoal-900">
                  Workflow Actions &amp; Progress
                </h3>
                <p className="mt-0.5 text-xs text-charcoal-500">
                  Simulated role controls for <strong className="text-charcoal-800">{currentUser.roleLabel}</strong>. Does not enforce real server security.
                </p>
              </div>
              <span className="shrink-0 font-mono text-lg font-semibold tabular-nums text-charcoal-900">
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
                          ? 'border-brand-green bg-brand-green-soft font-semibold text-brand-green-text'
                          : 'border-charcoal-200 bg-white text-charcoal-600 hover:bg-charcoal-50'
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
                  Save Progress
                </Button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 border-t border-charcoal-100 pt-4">
              {actions.length === 0 ? (
                <p className="text-xs text-charcoal-500">
                  No workflow transitions are currently available for your active demo role on this status.
                </p>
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
                      {meta.label}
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
                <MessageSquare className="h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
                <h3 className="text-base font-semibold text-charcoal-900">
                  Discussion &amp; Remarks ({comments.length})
                </h3>
              </div>
              <span className="text-[11px] text-charcoal-500">English / हिन्दी supported</span>
            </div>

            {comments.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-charcoal-200 bg-charcoal-50/60 px-4 py-4 text-xs text-charcoal-500">
                No discussion entries yet. Post an update, question, or review note below.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {comments.map((comment) => (
                  <li
                    key={comment.id}
                    className="rounded-lg border border-charcoal-100 bg-charcoal-50/60 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-charcoal-900">
                        {comment.authorName}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-charcoal-500">
                        {comment.createdAt}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-charcoal-700">
                      {comment.body}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleCommentSubmit} noValidate className="mt-4 border-t border-charcoal-100 pt-4">
              <label htmlFor="ws-comment-input" className="sr-only">
                Add comment in English or Hindi
              </label>
              <textarea
                id="ws-comment-input"
                rows={3}
                value={commentText}
                onChange={(e) => {
                  setCommentText(e.target.value);
                  if (commentError) {
                    setCommentError(null);
                  }
                }}
                placeholder="Write a comment or remark in English or Hindi... / अंग्रेजी या हिंदी में टिप्पणी लिखें..."
                className="w-full rounded-lg border border-charcoal-200 bg-white px-3 py-2.5 text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green"
              />
              {commentError && (
                <p role="alert" className="mt-1.5 text-xs text-status-danger">
                  {commentError}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {BILINGUAL_QUICK_REPLIES.map((snippet, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCommentText(snippet)}
                      className="rounded-md border border-charcoal-200 bg-white px-2 py-1 text-[11px] text-charcoal-600 hover:bg-charcoal-50 hover:text-charcoal-900"
                    >
                      Quick reply {idx + 1}
                    </button>
                  ))}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Post Comment
                </Button>
              </div>
            </form>
          </Surface>
        </div>

        {/* Side Column (1/3 width on desktop) */}
        <div className="flex flex-col gap-5">
          {/* Task Specification Summary */}
          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-charcoal-900">Task Details</h3>
            <dl className="mt-3.5 space-y-3 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-charcoal-500">Primary Assignee</dt>
                <dd className="text-right font-medium text-charcoal-900">{empName(task.assigneeId)}</dd>
              </div>
              {task.additionalAssigneeIds.length > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-charcoal-500">Additional</dt>
                  <dd className="text-right text-charcoal-900">
                    {task.additionalAssigneeIds.map((id) => empName(id)).join(', ')}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-charcoal-500">Reviewer</dt>
                <dd className="text-right font-medium text-charcoal-900">{empName(task.reviewerId)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-charcoal-500">Created By</dt>
                <dd className="text-right text-charcoal-800">{empName(task.creatorId)}</dd>
              </div>
              <div className="border-t border-charcoal-100 pt-3 flex justify-between gap-3">
                <dt className="text-charcoal-500">Start Date</dt>
                <dd className="font-mono tabular-nums text-charcoal-900">{task.startDate}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-charcoal-500">Deadline</dt>
                <dd className="font-mono tabular-nums text-charcoal-900">
                  {task.dueDate} {task.dueTime}
                </dd>
              </div>
              {task.submittedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-charcoal-500">Submitted</dt>
                  <dd className="font-mono tabular-nums text-charcoal-900">{task.submittedAt}</dd>
                </div>
              )}
              {task.completedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-charcoal-500">Completed</dt>
                  <dd className="font-mono tabular-nums text-charcoal-900">{task.completedAt}</dd>
                </div>
              )}
              <div className="border-t border-charcoal-100 pt-3 flex justify-between gap-3">
                <dt className="text-charcoal-500">Assignment</dt>
                <dd className="capitalize text-charcoal-900">{task.assignmentModel}</dd>
              </div>
              {task.taskType && (
                <div className="flex justify-between gap-3">
                  <dt className="text-charcoal-500">Task Type</dt>
                  <dd className="text-charcoal-900">{task.taskType}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-charcoal-500">Recurrence</dt>
                <dd className="text-charcoal-900">{task.recurrenceFrequency ?? 'None'}</dd>
              </div>
              {task.requiredEvidence && (
                <div className="flex justify-between gap-3">
                  <dt className="text-charcoal-500">Evidence</dt>
                  <dd className="text-right text-charcoal-900">{task.requiredEvidence}</dd>
                </div>
              )}
              {task.notes && (
                <div className="border-t border-charcoal-100 pt-3">
                  <dt className="text-charcoal-500">Additional Notes</dt>
                  <dd className="mt-1 leading-relaxed text-charcoal-700">{task.notes}</dd>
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

          {/* Full Activity Timeline */}
          <Surface className="p-5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-charcoal-500" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-charcoal-900">
                Activity Timeline ({activities.length})
              </h3>
            </div>
            {activities.length === 0 ? (
              <p className="mt-3 text-xs text-charcoal-500">
                No activity logged for this task yet. Status changes, comments, and edits will appear here.
              </p>
            ) : (
              <ol className="mt-4 space-y-3 border-l border-charcoal-200 pl-4">
                {activities.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand-green"
                    />
                    <p className="text-xs font-semibold text-charcoal-900">{entry.action}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-charcoal-600">
                      {entry.detail}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-charcoal-500">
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
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-action-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-950/60 p-4"
        >
          <form
            onSubmit={submitWorkflowModal}
            noValidate
            className="w-full max-w-md rounded-xl border border-charcoal-200 bg-white p-6 shadow-xl"
          >
            <h4
              id="ws-action-title"
              className="font-display text-lg font-semibold text-charcoal-900"
            >
              {pendingAction.label}
            </h4>
            <p className="mt-1 text-xs text-charcoal-600">
              {task.id} · {task.title}
            </p>
            <div className="mt-4">
              <label
                htmlFor="ws-action-note"
                className="block text-sm font-medium text-charcoal-900"
              >
                {pendingAction.requiresReason ? 'Return Reason (Required)' : 'Remark / Note (Optional)'}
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
                className="mt-1.5 w-full rounded-lg border border-charcoal-200 px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green"
              />
              {actionError && (
                <p role="alert" className="mt-1.5 text-xs text-status-danger">
                  {actionError}
                </p>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingAction(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={pendingAction.tone === 'danger' ? 'danger' : 'primary'}
                size="sm"
              >
                Confirm {pendingAction.label}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-charcoal-200 bg-white p-6 shadow-xl">
            <h4 id="ws-delete-title" className="font-display text-lg font-semibold text-charcoal-900">
              Delete Task {task.id}?
            </h4>
            <p className="mt-2 text-sm text-charcoal-600">
              Remove <span className="font-medium text-charcoal-900">&ldquo;{task.title}&rdquo;</span>{' '}
              from your local browser demonstration records? This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  onDelete(task);
                }}
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
