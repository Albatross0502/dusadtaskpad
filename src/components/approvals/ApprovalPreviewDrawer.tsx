import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { TaskPriority, TaskRecord } from '../../types/domain';
import { getPendingWaitInfo } from '../../utils/approvals';
import { isTaskOverdue } from '../../utils/dashboard';
import { isClosedIncompleteTask } from '../../utils/foundationSchema';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import { getApprovalStages } from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { useEscapeKey } from '../ui/Modal';
import { ProgressRing } from '../ui/ProgressRing';

const PRIORITY_CHIP: Record<TaskPriority, string> = {
  High: 'border border-status-danger/25 bg-status-danger/8 text-status-danger font-semibold',
  Medium: 'border border-dusad-warm-200 bg-brand-orange-soft text-brand-orange-text font-semibold',
  Low: 'border border-sage-500/80 bg-sage-100 text-sage-800 font-medium',
};

export interface ApprovalPreviewDrawerProps {
  task: TaskRecord | null;
  todayIso: string;
  departmentName: string;
  assigneeName: string;
  reviewerName: string;
  canAdvance: boolean;
  canApprove: boolean;
  canReturn: boolean;
  canReject: boolean;
  canReopen: boolean;
  onClose: () => void;
  onOpenFullWorkspace: (task: TaskRecord) => void;
  onAction: (
    type: 'advance_stage' | 'approve' | 'return' | 'reject' | 'reopen',
    task: TaskRecord
  ) => void;
}

export function ApprovalPreviewDrawer({
  task,
  todayIso,
  departmentName,
  assigneeName,
  reviewerName,
  canAdvance,
  canApprove,
  canReturn,
  canReject,
  canReopen,
  onClose,
  onOpenFullWorkspace,
  onAction,
}: ApprovalPreviewDrawerProps) {
  const { language, t } = useLanguage();
  useEscapeKey(Boolean(task), onClose);

  if (!task) {
    return null;
  }

  const overdue = isTaskOverdue(task, todayIso);
  const closedInc = isClosedIncompleteTask(task);
  const statusLabel = closedInc
    ? t('approvals.table.closedIncomplete')
    : task.status === 'Completed' && !task.verifiedApproved
      ? t('approvals.table.completedUnverified')
      : task.verifiedApproved
        ? t('approvals.table.approvedVerified')
        : getTaskStatusLabel(language, task.status);
  const stages = getApprovalStages(task);
  const waitInfo = getPendingWaitInfo(task, todayIso);
  const latestRemark = task.closureReason ?? task.rejectedReason ?? task.returnReason;

  return (
    <div
      className="anim-backdrop-enter fixed inset-0 z-50 flex justify-end bg-dusad-green-900/50 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-preview-title"
        data-testid="approval-preview-drawer"
        className="flex h-full w-full max-w-md flex-col border-l border-sage-400 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-sage-300 px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
              {t('approvals.preview.eyebrow')}
            </p>
            <h3
              id="approval-preview-title"
              className="mt-0.5 font-display text-base font-semibold leading-snug text-sage-900"
            >
              {task.title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-mono font-medium tabular-nums text-dusad-green-700">
                {task.id}
              </span>
              <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] ${PRIORITY_CHIP[task.priority]}`}>
                {getTaskPriorityLabel(language, task.priority)}
              </span>
              <span
                className={`font-semibold ${
                  closedInc
                    ? 'text-status-danger'
                    : task.verifiedApproved
                      ? 'text-dusad-green-700'
                      : 'text-dusad-warm-700'
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="approval-preview-close"
            aria-label={t('approvals.preview.closeAria')}
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 text-xs">
          {/* Progress & Metadata Grid */}
          <div className="flex items-center gap-4 rounded-xl border border-sage-300 bg-sage-100/70 p-3.5">
            <ProgressRing
              taskId={task.id}
              progressPercent={task.progressPercent}
              status={task.status}
              statusLabel={statusLabel}
              overdue={overdue}
              closedIncomplete={closedInc}
              size={48}
              strokeWidth={4.5}
              testId="approval-preview-progress-ring"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-semibold text-sage-900">
                {t('approvals.preview.progressLabel')}: {closedInc ? `${task.progressPercent}%` : task.status === 'Completed' ? '100%' : `${task.progressPercent}%`}
              </p>
              <p className={overdue ? 'font-semibold text-status-danger' : 'text-sage-700'}>
                {t('approvals.preview.dueLabel')}: {task.dueDate} · {task.dueTime}
                {overdue ? ` (${t('board.overdueSuffix')})` : ''}
              </p>
              {!closedInc && !task.verifiedApproved && waitInfo.bucket !== 'unknown' && (
                <p className={waitInfo.bucket === 'aging' ? 'font-medium text-status-danger' : 'text-dusad-warm-700'}>
                  {waitInfo.bucket === 'today'
                    ? t('approvals.table.waitToday')
                    : t('approvals.table.waitDays', { days: waitInfo.daysWaiting })}
                </p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-sage-300/80 bg-white p-3.5">
            <div>
              <dt className="text-[11px] font-medium text-sage-700">{t('approvals.preview.departmentLabel')}</dt>
              <dd className="mt-0.5 font-semibold text-sage-900">
                {departmentName}
                {task.subDepartment ? ` / ${task.subDepartment}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-sage-700">{t('approvals.preview.submittedLabel')}</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-sage-900">
                {task.submittedAt ?? t('approvals.table.notAvailable')}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-sage-700">{t('approvals.preview.assigneeLabel')}</dt>
              <dd className="mt-0.5 font-semibold text-sage-900">{assigneeName}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-sage-700">{t('approvals.preview.reviewerLabel')}</dt>
              <dd className="mt-0.5 font-semibold text-sage-900">{reviewerName}</dd>
            </div>
          </dl>

          {latestRemark && (
            <div className="rounded-lg border border-status-danger/30 bg-status-danger/6 px-3.5 py-2.5">
              <p className="font-semibold text-status-danger">{t('approvals.preview.latestRemark')}</p>
              <p className="mt-1 leading-relaxed text-sage-900">{latestRemark}</p>
            </div>
          )}

          <div>
            <p className="font-semibold text-sage-900">{t('approvals.preview.instructions')}</p>
            <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-sage-300/80 bg-sage-100/50 p-3 leading-relaxed text-sage-800">
              {task.instructions?.trim() || t('approvals.preview.noInstructions')}
            </p>
          </div>

          <div>
            <p className="font-semibold text-sage-900">{t('approvals.preview.stageHeading')}</p>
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
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300 bg-sage-100/60 px-5 py-3.5">
          <Button
            variant="secondary"
            size="sm"
            icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              onClose();
              onOpenFullWorkspace(task);
            }}
          >
            {t('approvals.preview.openFullWorkspace')}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {canReturn && (
              <Button
                variant="secondary"
                size="sm"
                icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onAction('return', task)}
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
                onClick={() => onAction('reject', task)}
              >
                {t('approvals.actions.reject')}
              </Button>
            )}
            {canReopen && (
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onAction('reopen', task)}
              >
                {t('approvals.actions.reopen')}
              </Button>
            )}
            {canAdvance && (
              <Button
                variant="primary"
                size="sm"
                icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onAction('advance_stage', task)}
              >
                {t('approvals.actions.advanceStage')}
              </Button>
            )}
            {canApprove && (
              <Button
                variant={canAdvance ? 'secondary' : 'primary'}
                size="sm"
                icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onAction('approve', task)}
              >
                {t('approvals.actions.approve')}
              </Button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
