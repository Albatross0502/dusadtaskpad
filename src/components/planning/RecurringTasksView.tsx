import { useState, type FormEvent } from 'react';
import {
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  RecurrenceFrequency,
  RecurringTemplateRecord,
  TaskCategory,
} from '../../types/domain';
import {
  validateRecurringTemplateForm,
  type RecurringTemplateErrors,
  type RecurringTemplateInput,
} from '../../utils/planning';
import { getSubDepartmentRecords } from '../../utils/organisation';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface RecurringTasksViewProps {
  dataset: DemoDataset;
  todayIso: string;
  onSaveTemplate: (
    input: RecurringTemplateInput,
    editingTemplate?: RecurringTemplateRecord | null
  ) => void;
  onToggleTemplate: (templateId: string) => void;
  onDeleteTemplate: (templateId: string) => void;
  onGenerateNow: (templateId: string) => void;
}

function makeInitialForm(
  dataset: DemoDataset,
  todayIso: string,
  editing?: RecurringTemplateRecord | null
): RecurringTemplateInput {
  if (editing) {
    return {
      title: editing.title,
      departmentId: editing.departmentId,
      subDepartment: editing.subDepartment ?? '',
      assigneeId: editing.assigneeId,
      category: editing.category,
      frequency: editing.frequency,
      nextOccurrence: editing.nextOccurrence,
      dueTime: editing.dueTime,
      active: editing.active,
    };
  }
  return {
    title: '',
    departmentId:
      dataset.departments.find((d) => d.id === 'dept-acc')?.id ??
      dataset.departments[0]?.id ??
      '',
    subDepartment: '',
    assigneeId: dataset.employees[0]?.id ?? '',
    category: 'Monthly',
    frequency: 'Monthly',
    nextOccurrence: todayIso,
    dueTime: '17:00',
    active: true,
  };
}

export function RecurringTasksView({
  dataset,
  todayIso,
  onSaveTemplate,
  onToggleTemplate,
  onDeleteTemplate,
  onGenerateNow,
}: RecurringTasksViewProps) {
  const [frequencyFilter, setFrequencyFilter] = useState<'All' | RecurrenceFrequency>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringTemplateRecord | null>(null);
  const [form, setForm] = useState<RecurringTemplateInput>(() => makeInitialForm(dataset, todayIso));
  const [errors, setErrors] = useState<RecurringTemplateErrors>({});
  const [pendingDelete, setPendingDelete] = useState<RecurringTemplateRecord | null>(null);

  useEscapeKey(modalOpen || Boolean(pendingDelete), () => {
    setModalOpen(false);
    setPendingDelete(null);
  });

  const deptName = (id: string) =>
    dataset.departments.find((d) => d.id === id)?.name ?? 'Department';
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';

  const visibleTemplates = dataset.recurringTemplates.filter((t) =>
    frequencyFilter === 'All' ? true : t.frequency === frequencyFilter
  );

  const selectedDept = dataset.departments.find((d) => d.id === form.departmentId);
  const selectableDepartments = dataset.departments.filter(
    (d) => d.active || (editing && d.id === editing.departmentId)
  );
  const subDeptOptions = selectedDept
    ? getSubDepartmentRecords(selectedDept).filter(
        (s) =>
          s.active ||
          (editing && editing.departmentId === selectedDept.id && editing.subDepartment === s.name)
      )
    : [];
  const subDepartments = subDeptOptions.map((s) => s.name);

  function openCreate() {
    setEditing(null);
    setForm(makeInitialForm(dataset, todayIso));
    setErrors({});
    setModalOpen(true);
  }

  function openEdit(tpl: RecurringTemplateRecord) {
    setEditing(tpl);
    setForm(makeInitialForm(dataset, todayIso, tpl));
    setErrors({});
    setModalOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateRecurringTemplateForm(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    onSaveTemplate(form, editing);
    setModalOpen(false);
    setEditing(null);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {visibleTemplates.length} {visibleTemplates.length === 1 ? 'template' : 'templates'} shown
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Recurring Task Templates
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Manual duplicate-safe task generation for Daily, Weekly, Monthly, and Yearly schedules.
            Automatic background scheduling requires a future server.
          </p>
        </div>
        <Button
          variant="primary"
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={openCreate}
          className="self-start sm:self-auto"
        >
          New Template
        </Button>
      </div>

      {/* Frequency Filter Strip */}
      <Surface className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Daily', 'Weekly', 'Monthly', 'Yearly'] as const).map((freq) => {
            const active = frequencyFilter === freq;
            return (
              <button
                key={freq}
                type="button"
                onClick={() => setFrequencyFilter(freq)}
                className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                    : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                }`}
              >
                {freq === 'All' ? 'All Frequencies' : freq}
              </button>
            );
          })}
        </div>
      </Surface>

      {/* Templates Table / Mobile Cards */}
      <Surface className="overflow-hidden">
        {visibleTemplates.length === 0 ? (
          <EmptyState
            title="No recurring templates found"
            description={
              frequencyFilter === 'All'
                ? 'Create a recurring template (for example GST filings, safety checks, or weekly reports) to generate tasks without duplicates.'
                : `No ${frequencyFilter} recurring templates match the current filter.`
            }
            actionLabel={frequencyFilter === 'All' ? 'New Template' : 'Show All Frequencies'}
            onAction={
              frequencyFilter === 'All'
                ? openCreate
                : () => setFrequencyFilter('All')
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100/80 text-xs font-semibold text-sage-800">
                    <th className="whitespace-nowrap pl-4 pr-2 py-3">ID</th>
                    <th className="px-3 py-3">Template</th>
                    <th className="whitespace-nowrap px-3 py-3">Assignee</th>
                    <th className="whitespace-nowrap px-3 py-3">Category / Freq.</th>
                    <th className="whitespace-nowrap px-3 py-3">Next Due</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap pl-2 pr-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300/70">
                  {visibleTemplates.map((tpl) => (
                    <tr key={tpl.id} className="transition-colors hover:bg-sage-100/60">
                      <td className="whitespace-nowrap pl-4 pr-2 py-3 font-mono text-xs tabular-nums text-dusad-green-700">
                        {tpl.id}
                      </td>
                      <td className="max-w-[260px] px-3 py-3">
                        <p className="truncate font-medium text-sage-900">{tpl.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-sage-700">
                          {deptName(tpl.departmentId)}
                          {tpl.subDepartment ? ` / ${tpl.subDepartment}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                        {empName(tpl.assigneeId)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-700">
                        {tpl.category} · <span className="font-semibold text-sage-900">{tpl.frequency}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs tabular-nums text-sage-800">
                        <div>{tpl.nextOccurrence}</div>
                        <div className="text-[11px] text-sage-700">{tpl.dueTime}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            tpl.active
                              ? 'bg-dusad-green-100 text-dusad-green-700'
                              : 'bg-sage-300/80 text-sage-700'
                          }`}
                        >
                          {tpl.active ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap pl-2 pr-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!tpl.active}
                            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => onGenerateNow(tpl.id)}
                          >
                            Generate
                          </Button>
                          <button
                            type="button"
                            aria-label={tpl.active ? `Pause template ${tpl.id}` : `Resume template ${tpl.id}`}
                            onClick={() => onToggleTemplate(tpl.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                          >
                            {tpl.active ? (
                              <Pause className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Play className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit template ${tpl.id}`}
                            onClick={() => openEdit(tpl)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete template ${tpl.id}`}
                            onClick={() => setPendingDelete(tpl)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-sage-300/70 md:hidden">
              {visibleTemplates.map((tpl) => (
                <li key={tpl.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] tabular-nums text-dusad-green-700">
                        {tpl.id} · {tpl.category} · {tpl.frequency}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-sage-900">{tpl.title}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        tpl.active
                          ? 'bg-dusad-green-100 text-dusad-green-700'
                          : 'bg-sage-300/80 text-sage-700'
                      }`}
                    >
                      {tpl.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-sage-700">
                    {empName(tpl.assigneeId)} · Next:{' '}
                    <span className="font-mono tabular-nums text-sage-800">
                      {tpl.nextOccurrence} {tpl.dueTime}
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!tpl.active}
                      icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => onGenerateNow(tpl.id)}
                    >
                      Generate Now
                    </Button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={tpl.active ? `Pause template ${tpl.id}` : `Resume template ${tpl.id}`}
                        onClick={() => onToggleTemplate(tpl.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                      >
                        {tpl.active ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit template ${tpl.id}`}
                        onClick={() => openEdit(tpl)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete template ${tpl.id}`}
                        onClick={() => setPendingDelete(tpl)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-status-danger hover:bg-status-danger/8"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Surface>

      {/* Create / Edit Template Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tpl-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSubmit}
            noValidate
            className="anim-modal-enter max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="tpl-modal-title" className="font-display text-lg font-semibold text-sage-900">
                  {editing ? `Edit Template ${editing.id}` : 'New Recurring Template'}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  Task Category remains independent from Recurrence Frequency.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <TextInput
                  id="tpl-title"
                  label="Template Title"
                  required
                  value={form.title}
                  error={errors.title}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, title: e.target.value }));
                    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="e.g. Monthly PF & ESI Challan Filing"
                />
              </div>

              <SelectInput
                id="tpl-dept"
                label="Department"
                required
                value={form.departmentId}
                error={errors.departmentId}
                onChange={(e) => {
                  setForm((p) => ({ ...p, departmentId: e.target.value, subDepartment: '' }));
                  if (errors.departmentId) setErrors((prev) => ({ ...prev, departmentId: undefined }));
                }}
                options={selectableDepartments.map((d) => ({
                  value: d.id,
                  label: d.active ? d.name : `${d.name} (Restricted — historical)`,
                }))}
              />

              {subDeptOptions.length > 0 ? (
                <SelectInput
                  id="tpl-subdept"
                  label="Sub-Department"
                  value={form.subDepartment}
                  onChange={(e) => setForm((p) => ({ ...p, subDepartment: e.target.value }))}
                  options={[
                    { value: '', label: 'None / General' },
                    ...subDeptOptions.map((s) => ({
                      value: s.name,
                      label: s.active ? s.name : `${s.name} (Restricted — historical)`,
                    })),
                  ]}
                />
              ) : (
                <SelectInput
                  id="tpl-assignee"
                  label="Assignee"
                  required
                  value={form.assigneeId}
                  error={errors.assigneeId}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, assigneeId: e.target.value }));
                    if (errors.assigneeId) setErrors((prev) => ({ ...prev, assigneeId: undefined }));
                  }}
                  options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
                />
              )}

              {subDepartments.length > 0 && (
                <div className="sm:col-span-2">
                  <SelectInput
                    id="tpl-assignee"
                    label="Assignee"
                    required
                    value={form.assigneeId}
                    error={errors.assigneeId}
                    onChange={(e) => {
                      setForm((p) => ({ ...p, assigneeId: e.target.value }));
                      if (errors.assigneeId) setErrors((prev) => ({ ...prev, assigneeId: undefined }));
                    }}
                    options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
                  />
                </div>
              )}

              <SelectInput
                id="tpl-category"
                label="Task Category"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as TaskCategory }))}
                options={[
                  { value: 'Daily', label: 'Daily' },
                  { value: 'Weekly', label: 'Weekly' },
                  { value: 'Monthly', label: 'Monthly' },
                  { value: 'Other', label: 'Other' },
                ]}
              />

              <SelectInput
                id="tpl-frequency"
                label="Recurrence Frequency"
                value={form.frequency}
                onChange={(e) =>
                  setForm((p) => ({ ...p, frequency: e.target.value as RecurrenceFrequency }))
                }
                options={[
                  { value: 'Daily', label: 'Daily' },
                  { value: 'Weekly', label: 'Weekly' },
                  { value: 'Monthly', label: 'Monthly' },
                  { value: 'Yearly', label: 'Yearly' },
                ]}
              />

              <TextInput
                id="tpl-next"
                label="Next Occurrence"
                type="date"
                required
                value={form.nextOccurrence}
                error={errors.nextOccurrence}
                onChange={(e) => {
                  setForm((p) => ({ ...p, nextOccurrence: e.target.value }));
                  if (errors.nextOccurrence) setErrors((prev) => ({ ...prev, nextOccurrence: undefined }));
                }}
              />

              <TextInput
                id="tpl-time"
                label="Due Time"
                type="time"
                required
                value={form.dueTime}
                error={errors.dueTime}
                onChange={(e) => {
                  setForm((p) => ({ ...p, dueTime: e.target.value }));
                  if (errors.dueTime) setErrors((prev) => ({ ...prev, dueTime: undefined }));
                }}
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {editing ? 'Save Template' : 'Create Template'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tpl-delete-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="tpl-delete-title" className="font-display text-lg font-semibold text-sage-900">
              Delete Template {pendingDelete.id}?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              Remove <span className="font-semibold text-sage-900">&ldquo;{pendingDelete.title}&rdquo;</span>?
              Previously generated tasks remain untouched.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingDelete(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  onDeleteTemplate(pendingDelete.id);
                  setPendingDelete(null);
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
