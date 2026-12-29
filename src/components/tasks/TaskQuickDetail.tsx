import { useState } from 'react';
import { Archive, ArrowLeft, Pencil } from 'lucide-react';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface TaskQuickDetailProps {
  task: TaskRecord | null;
  dataset: DemoDataset;
  todayIso: string;
  onBack: () => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord, reason?: string) => void;
}

export function TaskQuickDetail({
  task,
  dataset,
  todayIso,
  onBack,
  onEdit,
  onDelete,
}: TaskQuickDetailProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');

  if (!task) {
    return (
      <Surface className="p-6">
        <EmptyState
          title="No task selected"
          description="Select a task from any task list or dashboard to inspect its details."
          actionLabel="Back to Tasks"
          onAction={onBack}
        />
      </Surface>
    );
  }

  const dept = dataset.departments.find((d) => d.id === task.departmentId)?.name ?? 'Department';
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';
  const overdue = isTaskOverdue(task, todayIso);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          onClick={onBack}
        >
          Back to Tasks
        </Button>
        <div className="flex items-center gap-2">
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
            icon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              setArchiveReason('');
              setConfirmOpen(true);
            }}
          >
            Cancel / Archive
          </Button>
        </div>
      </div>

      <Surface className="p-6">
        <p className="font-mono text-xs font-semibold tabular-nums text-dusad-green-700">{task.id}</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-sage-900">{task.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <PriorityText priority={task.priority} />
          <span className="text-sage-500" aria-hidden="true">
            ·
          </span>
          <StatusText status={task.status} overdue={overdue} />
          <span className="text-sage-500" aria-hidden="true">
            ·
          </span>
          <span className="text-sage-700">{task.category}</span>
          <span className="text-sage-500" aria-hidden="true">
            ·
          </span>
          <span className="text-sage-700">
            {dept}
            {task.subDepartment ? ` / ${task.subDepartment}` : ''}
          </span>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-sage-800">{task.instructions}</p>

        {task.returnReason && (
          <div className="mt-4 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-4 py-3 text-xs text-[#7A3B08]">
            <span className="font-semibold">Return reason:</span> {task.returnReason}
          </div>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-sage-500/60 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-sage-700">Primary Assignee</dt>
            <dd className="mt-0.5 font-medium text-sage-900">{empName(task.assigneeId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-sage-700">Reviewer</dt>
            <dd className="mt-0.5 font-medium text-sage-900">{empName(task.reviewerId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-sage-700">Created By</dt>
            <dd className="mt-0.5 font-medium text-sage-900">{empName(task.creatorId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-sage-700">Start Date</dt>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-sage-900">
              {task.startDate}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-sage-700">Deadline</dt>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-sage-900">
              {task.dueDate} at {task.dueTime}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-sage-700">Assignment Model</dt>
            <dd className="mt-0.5 capitalize text-sage-900">{task.assignmentModel}</dd>
          </div>
          {task.additionalAssigneeIds.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-sage-700">Additional Assignees</dt>
              <dd className="mt-0.5 text-sm text-sage-900">
                {task.additionalAssigneeIds.map((id) => empName(id)).join(', ')}
              </dd>
            </div>
          )}
          {task.taskType && (
            <div>
              <dt className="text-xs text-sage-700">Task Type</dt>
              <dd className="mt-0.5 text-sage-900">{task.taskType}</dd>
            </div>
          )}
          {task.recurrenceFrequency && (
            <div>
              <dt className="text-xs text-sage-700">Recurrence</dt>
              <dd className="mt-0.5 text-sage-900">{task.recurrenceFrequency}</dd>
            </div>
          )}
          {task.requiredEvidence && (
            <div>
              <dt className="text-xs text-sage-700">Required Evidence</dt>
              <dd className="mt-0.5 text-sage-900">{task.requiredEvidence}</dd>
            </div>
          )}
          {task.attachmentMeta && (
            <div>
              <dt className="text-xs text-sage-700">Attachment Reference</dt>
              <dd className="mt-0.5 text-xs text-sage-900">
                {task.attachmentMeta.name} ({(task.attachmentMeta.sizeBytes / 1024).toFixed(1)} KB)
              </dd>
            </div>
          )}
          {task.approvalChain && task.approvalChain.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-sage-700">Approval Sequence</dt>
              <dd className="mt-0.5 text-xs text-sage-900">
                {task.approvalChain.join(' → ')}
              </dd>
            </div>
          )}
          {task.notes && (
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-xs text-sage-700">Additional Notes</dt>
              <dd className="mt-0.5 text-xs text-sage-800">{task.notes}</dd>
            </div>
          )}
        </dl>
      </Surface>

      <div className="rounded-lg border border-sage-500 bg-sage-100/70 px-4 py-3 text-xs text-sage-800">
        Open this item in <strong className="text-sage-900">Task Details</strong> for interactive
        workflow actions (Start, Update Progress, Submit, Return, Approve), bilingual discussions,
        file previews, and the full activity timeline.
      </div>

      <Modal
        open={confirmOpen}
        title={`Cancel / Archive ${task.id}?`}
        onClose={() => setConfirmOpen(false)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Keep Task
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmOpen(false);
                onDelete(task, archiveReason.trim() || undefined);
                setArchiveReason('');
              }}
            >
              Confirm Archive
            </Button>
          </>
        }
      >
        <p className="text-sm text-sage-800">
          Archive <span className="font-medium text-sage-900">&ldquo;{task.title}&rdquo;</span> as{' '}
          <strong className="text-sage-900">Closed But Incomplete</strong>. History and activity
          records remain preserved.
        </p>
        <label htmlFor="quick-detail-archive-reason" className="mt-4 block text-xs font-semibold text-sage-800">
          Reason (optional)
        </label>
        <textarea
          id="quick-detail-archive-reason"
          rows={3}
          value={archiveReason}
          onChange={(e) => setArchiveReason(e.target.value)}
          placeholder="Explain why this task is being cancelled or archived..."
          className="mt-1.5 w-full rounded-lg border border-sage-500 px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
        />
      </Modal>
    </div>
  );
}
