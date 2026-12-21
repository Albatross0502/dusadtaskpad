import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, Paperclip, Save, UserPlus, X } from 'lucide-react';
import type {
  AssignmentModel,
  DemoDataset,
  EmployeeRecord,
  RecurrenceFrequency,
  TaskCategory,
  TaskPriority,
  TaskRecord,
} from '../../types/domain';
import {
  APPROVAL_CHAIN_OPTIONS,
  EVIDENCE_OPTIONS,
  TASK_TYPE_OPTIONS,
  validateTaskForm,
  type TaskFormErrors,
  type TaskFormInput,
} from '../../utils/tasks';
import { Button } from '../ui/Button';
import { SelectInput, TextArea, TextInput } from '../ui/FormField';
import { Surface } from '../ui/StateDisplay';

interface TaskFormProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  editingTask?: TaskRecord | null;
  onSave: (input: TaskFormInput, editingTask?: TaskRecord | null) => void;
  onCancel: () => void;
}

function buildInitialInput(
  dataset: DemoDataset,
  todayIso: string,
  activeEmployee?: EmployeeRecord,
  editingTask?: TaskRecord | null
): TaskFormInput {
  if (editingTask) {
    return {
      title: editingTask.title,
      instructions: editingTask.instructions,
      departmentId: editingTask.departmentId,
      subDepartment: editingTask.subDepartment ?? '',
      category: editingTask.category,
      taskType: editingTask.taskType ?? 'Operational',
      priority: editingTask.priority,
      startDate: editingTask.startDate,
      dueDate: editingTask.dueDate,
      dueTime: editingTask.dueTime,
      assignmentModel: editingTask.assignmentModel,
      assigneeId: editingTask.assigneeId,
      additionalAssigneeIds: editingTask.additionalAssigneeIds,
      reviewerId: editingTask.reviewerId,
      approvalChain: editingTask.approvalChain ?? ['Department Manager'],
      recurrenceFrequency: editingTask.recurrenceFrequency ?? 'None',
      requiredEvidence: editingTask.requiredEvidence ?? 'Written Summary',
      attachmentMeta: editingTask.attachmentMeta ?? null,
      notes: editingTask.notes ?? '',
    };
  }

  return {
    title: '',
    instructions: '',
    departmentId: activeEmployee?.departmentId ?? dataset.departments[1]?.id ?? 'dept-acc',
    subDepartment: '',
    category: 'Daily',
    taskType: 'Operational',
    priority: 'Medium',
    startDate: todayIso,
    dueDate: todayIso,
    dueTime: '17:00',
    assignmentModel: 'single',
    assigneeId: activeEmployee?.id ?? dataset.employees[0]?.id ?? '',
    additionalAssigneeIds: [],
    reviewerId: activeEmployee?.managerId ?? dataset.employees[0]?.id ?? '',
    approvalChain: ['Department Manager'],
    recurrenceFrequency: 'None',
    requiredEvidence: 'Written Summary',
    attachmentMeta: null,
    notes: '',
  };
}

export function TaskForm({
  dataset,
  activeEmployee,
  todayIso,
  editingTask,
  onSave,
  onCancel,
}: TaskFormProps) {
  const [form, setForm] = useState<TaskFormInput>(() =>
    buildInitialInput(dataset, todayIso, activeEmployee, editingTask)
  );
  const [errors, setErrors] = useState<TaskFormErrors>({});

  const selectedDepartment = dataset.departments.find((d) => d.id === form.departmentId);
  const subDepartments = selectedDepartment?.subDepartments ?? [];
  const deptEmployees = dataset.employees.filter((e) => e.departmentId === form.departmentId);

  function updateField<K extends keyof TaskFormInput>(key: K, value: TaskFormInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key in errors) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function toggleAdditionalAssignee(empId: string) {
    setForm((prev) => {
      const exists = prev.additionalAssigneeIds.includes(empId);
      return {
        ...prev,
        additionalAssigneeIds: exists
          ? prev.additionalAssigneeIds.filter((id) => id !== empId)
          : [...prev.additionalAssigneeIds, empId],
      };
    });
  }

  function selectWholeDepartmentTeam() {
    const others = deptEmployees
      .map((e) => e.id)
      .filter((id) => id !== form.assigneeId);
    setForm((prev) => ({
      ...prev,
      assignmentModel: prev.assignmentModel === 'single' ? 'shared' : prev.assignmentModel,
      additionalAssigneeIds: others,
    }));
  }

  function toggleApprovalStep(step: string) {
    setForm((prev) => {
      const exists = prev.approvalChain.includes(step);
      return {
        ...prev,
        approvalChain: exists
          ? prev.approvalChain.filter((s) => s !== step)
          : [...prev.approvalChain, step],
      };
    });
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    updateField('attachmentMeta', {
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationErrors = validateTaskForm(form);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }
    onSave(form, editingTask);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-brand-gold-text">
            {editingTask ? `Editing ${editingTask.id}` : 'New Task Record'}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-charcoal-900">
            {editingTask ? 'Edit Task Details' : 'Create Task'}
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Saved directly in your browser LocalStorage and reflected immediately in dashboards.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          onClick={onCancel}
        >
          Back to Tasks
        </Button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        {/* Section 1: Core Task Info */}
        <Surface className="p-6">
          <h3 className="text-base font-semibold text-charcoal-900">
            01. Task Details &amp; Classification
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <TextInput
                id="task-title"
                label="Task Title"
                required
                value={form.title}
                onChange={(e) => updateField('title', e.target.value)}
                placeholder="e.g. Reconcile monthly TDS deduction register"
                error={errors.title}
              />
            </div>

            <div className="md:col-span-2">
              <TextArea
                id="task-instructions"
                label="Detailed Instructions"
                required
                rows={3}
                value={form.instructions}
                onChange={(e) => updateField('instructions', e.target.value)}
                placeholder="Describe expected deliverables, checks, and submission format..."
                error={errors.instructions}
              />
            </div>

            <SelectInput
              id="task-department"
              label="Department"
              required
              value={form.departmentId}
              error={errors.departmentId}
              onChange={(e) => {
                updateField('departmentId', e.target.value);
                updateField('subDepartment', '');
              }}
              options={dataset.departments.map((d) => ({ value: d.id, label: d.name }))}
            />

            {subDepartments.length > 0 ? (
              <SelectInput
                id="task-subdept"
                label="Sub-Department"
                value={form.subDepartment}
                onChange={(e) => updateField('subDepartment', e.target.value)}
                options={[
                  { value: '', label: 'None / General' },
                  ...subDepartments.map((sub) => ({ value: sub, label: sub })),
                ]}
              />
            ) : (
              <SelectInput
                id="task-type"
                label="Task Type"
                value={form.taskType}
                onChange={(e) => updateField('taskType', e.target.value)}
                options={TASK_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))}
              />
            )}

            {subDepartments.length > 0 && (
              <SelectInput
                id="task-type"
                label="Task Type"
                value={form.taskType}
                onChange={(e) => updateField('taskType', e.target.value)}
                options={TASK_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))}
              />
            )}

            <SelectInput
              id="task-category"
              label="Task Category"
              value={form.category}
              onChange={(e) => updateField('category', e.target.value as TaskCategory)}
              options={[
                { value: 'Daily', label: 'Daily' },
                { value: 'Weekly', label: 'Weekly' },
                { value: 'Monthly', label: 'Monthly' },
                { value: 'Other', label: 'Other' },
              ]}
              helperText="Separate from recurrence frequency."
            />

            <SelectInput
              id="task-priority"
              label="Priority"
              value={form.priority}
              onChange={(e) => updateField('priority', e.target.value as TaskPriority)}
              options={[
                { value: 'High', label: 'High' },
                { value: 'Medium', label: 'Medium' },
                { value: 'Low', label: 'Low' },
              ]}
              helperText="Urgent priority awaits company confirmation."
            />
          </div>
        </Surface>

        {/* Section 2: Schedule & Recurrence */}
        <Surface className="p-6">
          <h3 className="text-base font-semibold text-charcoal-900">
            02. Schedule &amp; Recurrence
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput
              id="task-start-date"
              label="Start Date"
              type="date"
              required
              value={form.startDate}
              error={errors.startDate}
              onChange={(e) => updateField('startDate', e.target.value)}
            />
            <TextInput
              id="task-due-date"
              label="Deadline Date"
              type="date"
              required
              value={form.dueDate}
              error={errors.dueDate}
              onChange={(e) => updateField('dueDate', e.target.value)}
            />
            <TextInput
              id="task-due-time"
              label="Exact Deadline Time"
              type="time"
              required
              value={form.dueTime}
              error={errors.dueTime}
              onChange={(e) => updateField('dueTime', e.target.value)}
            />
            <SelectInput
              id="task-recurrence"
              label="Recurrence Frequency"
              value={form.recurrenceFrequency}
              onChange={(e) =>
                updateField('recurrenceFrequency', e.target.value as 'None' | RecurrenceFrequency)
              }
              options={[
                { value: 'None', label: 'One-Time (None)' },
                { value: 'Daily', label: 'Daily' },
                { value: 'Weekly', label: 'Weekly' },
                { value: 'Monthly', label: 'Monthly' },
                { value: 'Yearly', label: 'Yearly' },
              ]}
              helperText="Independent of Task Category."
            />
          </div>
        </Surface>

        {/* Section 3: Assignment & Approval Chain */}
        <Surface className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-charcoal-900">
              03. Assignment Model &amp; Approval Chain
            </h3>
            {activeEmployee && (
              <Button
                variant="secondary"
                size="sm"
                icon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => updateField('assigneeId', activeEmployee.id)}
              >
                Assign to Myself
              </Button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <SelectInput
              id="task-assignee"
              label="Primary Assignee"
              required
              value={form.assigneeId}
              error={errors.assigneeId}
              onChange={(e) => updateField('assigneeId', e.target.value)}
              options={dataset.employees.map((e) => ({
                value: e.id,
                label: `${e.name} (${e.designation})`,
              }))}
            />

            <SelectInput
              id="task-reviewer"
              label="Primary Reviewer"
              required
              value={form.reviewerId}
              error={errors.reviewerId}
              onChange={(e) => updateField('reviewerId', e.target.value)}
              options={dataset.employees.map((e) => ({
                value: e.id,
                label: `${e.name} (${e.designation})`,
              }))}
            />
          </div>

          {/* Explicit Assignment Model Selector */}
          <div className="mt-5 border-t border-charcoal-100 pt-5">
            <p className="text-sm font-medium text-charcoal-900">Assignment Model</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    id: 'single',
                    label: 'Single Assignee',
                    desc: 'One employee owns the task.',
                  },
                  {
                    id: 'shared',
                    label: 'Shared Responsibility',
                    desc: 'One task shared across selected employees.',
                  },
                  {
                    id: 'individual',
                    label: 'Individual Tasks',
                    desc: 'Creates a separate tracked task per employee.',
                  },
                ] as { id: AssignmentModel; label: string; desc: string }[]
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={Boolean(editingTask) && option.id === 'individual'}
                  onClick={() => updateField('assignmentModel', option.id)}
                  className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-50 ${
                    form.assignmentModel === option.id
                      ? 'border-brand-green bg-brand-green-soft'
                      : 'border-charcoal-200 bg-white hover:border-charcoal-300'
                  }`}
                >
                  <p className="text-xs font-semibold text-charcoal-900">{option.label}</p>
                  <p className="mt-0.5 text-[11px] text-charcoal-600">{option.desc}</p>
                </button>
              ))}
            </div>

            {form.assignmentModel !== 'single' && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-charcoal-700">
                    Additional Assignees ({form.additionalAssigneeIds.length} selected)
                  </p>
                  {deptEmployees.length > 1 && (
                    <button
                      type="button"
                      onClick={selectWholeDepartmentTeam}
                      className="text-xs font-medium text-brand-green hover:underline"
                    >
                      Select {selectedDepartment?.name ?? 'Department'} Team
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {dataset.employees
                    .filter((e) => e.id !== form.assigneeId)
                    .map((emp) => {
                      const checked = form.additionalAssigneeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                            checked
                              ? 'border-brand-green bg-brand-green-soft/60 text-charcoal-900'
                              : 'border-charcoal-200 text-charcoal-700 hover:bg-charcoal-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAdditionalAssignee(emp.id)}
                            className="h-3.5 w-3.5 accent-brand-green"
                          />
                          <span className="truncate">{emp.name}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Approval Chain */}
          <div className="mt-5 border-t border-charcoal-100 pt-5">
            <p className="text-sm font-medium text-charcoal-900">Approval Sequence</p>
            <p className="mt-0.5 text-xs text-charcoal-500">
              Select the simulated review stages for this task (configurable example chain).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {APPROVAL_CHAIN_OPTIONS.map((stage) => {
                const active = form.approvalChain.includes(stage);
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => toggleApprovalStep(stage)}
                    className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-brand-gold bg-brand-gold-soft text-charcoal-900'
                        : 'border-charcoal-200 bg-white text-charcoal-600 hover:bg-charcoal-50'
                    }`}
                  >
                    {stage}
                  </button>
                );
              })}
            </div>
          </div>
        </Surface>

        {/* Section 4: Completion Evidence, Attachment & Notes */}
        <Surface className="p-6">
          <h3 className="text-base font-semibold text-charcoal-900">
            04. Evidence, Attachment &amp; Notes
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <SelectInput
              id="task-evidence"
              label="Required Completion Evidence"
              value={form.requiredEvidence}
              onChange={(e) => updateField('requiredEvidence', e.target.value)}
              options={EVIDENCE_OPTIONS.map((ev) => ({ value: ev, label: ev }))}
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="task-attachment" className="text-sm font-medium text-charcoal-900">
                Attachment (Metadata Only in F4)
              </label>
              <label
                htmlFor="task-attachment"
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-charcoal-300 bg-charcoal-50/70 px-3 text-xs text-charcoal-700 hover:border-charcoal-400"
              >
                <Paperclip className="h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
                <span className="truncate">
                  {form.attachmentMeta
                    ? `${form.attachmentMeta.name} (${(form.attachmentMeta.sizeBytes / 1024).toFixed(1)} KB)`
                    : 'Choose file (PDF, Excel, Word, Image)'}
                </span>
                <input
                  id="task-attachment"
                  type="file"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              {form.attachmentMeta && (
                <button
                  type="button"
                  onClick={() => updateField('attachmentMeta', null)}
                  className="inline-flex w-fit items-center gap-1 text-[11px] text-status-danger hover:underline"
                >
                  <X className="h-3 w-3" aria-hidden="true" /> Remove file reference
                </button>
              )}
              <p className="text-[11px] text-charcoal-500">
                Full browser file storage and previews arrive in Phases F5 &amp; F12.
              </p>
            </div>

            <div className="md:col-span-2">
              <TextArea
                id="task-notes"
                label="Additional Notes"
                rows={2}
                value={form.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="Optional internal notes or instructions..."
              />
            </div>
          </div>
        </Surface>

        {/* Actions Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon={<Save className="h-4 w-4" aria-hidden="true" />}
          >
            {editingTask ? 'Save Changes' : 'Create Task'}
          </Button>
        </div>
      </form>
    </div>
  );
}
