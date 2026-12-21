import { useState } from 'react';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface TaskQuickDetailProps {
  task: TaskRecord | null;
  dataset: DemoDataset;
  todayIso: string;
  onBack: () => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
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
            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setConfirmOpen(true)}
          >
            Delete
          </Button>
        </div>
      </div>

      <Surface className="p-6">
        <p className="font-mono text-xs tabular-nums text-brand-gold-text">{task.id}</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-charcoal-900">{task.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <PriorityText priority={task.priority} />
          <span className="text-charcoal-300" aria-hidden="true">
            ·
          </span>
          <StatusText status={task.status} overdue={overdue} />
          <span className="text-charcoal-300" aria-hidden="true">
            ·
          </span>
          <span className="text-charcoal-600">{task.category}</span>
          <span className="text-charcoal-300" aria-hidden="true">
            ·
          </span>
          <span className="text-charcoal-600">
            {dept}
            {task.subDepartment ? ` / ${task.subDepartment}` : ''}
          </span>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-charcoal-700">{task.instructions}</p>

        {task.returnReason && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span className="font-semibold">Return reason:</span> {task.returnReason}
          </div>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-charcoal-100 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-charcoal-500">Primary Assignee</dt>
            <dd className="mt-0.5 font-medium text-charcoal-900">{empName(task.assigneeId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-charcoal-500">Reviewer</dt>
            <dd className="mt-0.5 font-medium text-charcoal-900">{empName(task.reviewerId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-charcoal-500">Created By</dt>
            <dd className="mt-0.5 font-medium text-charcoal-900">{empName(task.creatorId)}</dd>
          </div>
          <div>
            <dt className="text-xs text-charcoal-500">Start Date</dt>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-charcoal-900">
              {task.startDate}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-charcoal-500">Deadline</dt>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-charcoal-900">
              {task.dueDate} at {task.dueTime}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-charcoal-500">Assignment Model</dt>
            <dd className="mt-0.5 capitalize text-charcoal-900">{task.assignmentModel}</dd>
          </div>
          {task.additionalAssigneeIds.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-charcoal-500">Additional Assignees</dt>
              <dd className="mt-0.5 text-sm text-charcoal-900">
                {task.additionalAssigneeIds.map((id) => empName(id)).join(', ')}
              </dd>
            </div>
          )}
          {task.taskType && (
            <div>
              <dt className="text-xs text-charcoal-500">Task Type</dt>
              <dd className="mt-0.5 text-charcoal-900">{task.taskType}</dd>
            </div>
          )}
          {task.recurrenceFrequency && (
            <div>
              <dt className="text-xs text-charcoal-500">Recurrence</dt>
              <dd className="mt-0.5 text-charcoal-900">{task.recurrenceFrequency}</dd>
            </div>
          )}
          {task.requiredEvidence && (
            <div>
              <dt className="text-xs text-charcoal-500">Required Evidence</dt>
              <dd className="mt-0.5 text-charcoal-900">{task.requiredEvidence}</dd>
            </div>
          )}
          {task.attachmentMeta && (
            <div>
              <dt className="text-xs text-charcoal-500">Attachment Reference</dt>
              <dd className="mt-0.5 text-xs text-charcoal-900">
                {task.attachmentMeta.name} ({(task.attachmentMeta.sizeBytes / 1024).toFixed(1)} KB)
              </dd>
            </div>
          )}
          {task.approvalChain && task.approvalChain.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-charcoal-500">Approval Sequence</dt>
              <dd className="mt-0.5 text-xs text-charcoal-900">
                {task.approvalChain.join(' → ')}
              </dd>
            </div>
          )}
          {task.notes && (
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-xs text-charcoal-500">Additional Notes</dt>
              <dd className="mt-0.5 text-xs text-charcoal-700">{task.notes}</dd>
            </div>
          )}
        </dl>
      </Surface>

      <div className="rounded-lg border border-charcoal-200 bg-white px-4 py-3 text-xs text-charcoal-600">
        Interactive status actions (Start, Update Progress, Submit, Return, Approve), bilingual
        discussions, file previews, and full activity timeline arrive in <strong className="text-charcoal-900">Phase F5</strong>.
      </div>

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-charcoal-200 bg-white p-6 shadow-xl">
            <h3 id="detail-delete-title" className="font-display text-lg font-semibold text-charcoal-900">
              Delete Task {task.id}?
            </h3>
            <p className="mt-2 text-sm text-charcoal-600">
              Remove <span className="font-medium text-charcoal-900">&ldquo;{task.title}&rdquo;</span>{' '}
              from your local browser demonstration records? This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setConfirmOpen(false);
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
