import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Pencil,
  Plus,
  Power,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  DepartmentRecord,
  UserRole,
} from '../../types/domain';
import {
  canManageOrganisation,
  getDepartmentMetrics,
  validateDepartmentForm,
  type DepartmentFormErrors,
  type DepartmentFormInput,
} from '../../utils/organisation';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';

interface DepartmentsViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  todayIso: string;
  onSaveDepartment: (input: DepartmentFormInput, editingId?: string | null) => boolean;
  onToggleDepartmentActive: (departmentId: string) => void;
  onViewDepartmentEmployees: (departmentId: string) => void;
}

function makeInitialForm(
  dataset: DemoDataset,
  editing?: DepartmentRecord | null
): DepartmentFormInput {
  if (editing) {
    return {
      name: editing.name,
      managerId: editing.managerId,
      subDepartments: [...editing.subDepartments],
      active: editing.active,
    };
  }
  return {
    name: '',
    managerId: dataset.employees[0]?.id ?? '',
    subDepartments: [],
    active: true,
  };
}

export function DepartmentsView({
  dataset,
  currentRole,
  todayIso,
  onSaveDepartment,
  onToggleDepartmentActive,
  onViewDepartmentEmployees,
}: DepartmentsViewProps) {
  const canEdit = canManageOrganisation(currentRole);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DepartmentRecord | null>(null);
  const [form, setForm] = useState<DepartmentFormInput>(() => makeInitialForm(dataset));
  const [newSubDept, setNewSubDept] = useState('');
  const [errors, setErrors] = useState<DepartmentFormErrors>({});
  const [pendingToggle, setPendingToggle] = useState<DepartmentRecord | null>(null);

  useEscapeKey(modalOpen || Boolean(pendingToggle), () => {
    setModalOpen(false);
    setPendingToggle(null);
  });

  useEffect(() => {
    if (!canEdit) {
      setModalOpen(false);
      setEditing(null);
      setPendingToggle(null);
    }
  }, [canEdit]);

  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';

  const totalSubDepartments = dataset.departments.reduce(
    (sum, d) => sum + d.subDepartments.length,
    0
  );

  function openCreate() {
    setEditing(null);
    setForm(makeInitialForm(dataset));
    setNewSubDept('');
    setErrors({});
    setModalOpen(true);
  }

  function openEdit(dept: DepartmentRecord) {
    setEditing(dept);
    setForm(makeInitialForm(dataset, dept));
    setNewSubDept('');
    setErrors({});
    setModalOpen(true);
  }

  function addSubDepartment() {
    const trimmed = newSubDept.trim();
    if (!trimmed) {
      return;
    }
    setForm((prev) => ({
      ...prev,
      subDepartments: [...prev.subDepartments, trimmed],
    }));
    setNewSubDept('');
    setErrors((prev) => ({ ...prev, subDepartments: undefined }));
  }

  function removeSubDepartment(index: number) {
    setForm((prev) => ({
      ...prev,
      subDepartments: prev.subDepartments.filter((_, idx) => idx !== index),
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate: DepartmentFormInput = newSubDept.trim()
      ? { ...form, subDepartments: [...form.subDepartments, newSubDept.trim()] }
      : form;
    const validation = validateDepartmentForm(
      candidate,
      dataset.departments,
      dataset.employees,
      editing?.id
    );
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    const ok = onSaveDepartment(candidate, editing?.id);
    if (ok) {
      setNewSubDept('');
      setModalOpen(false);
      setEditing(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-dusad-green-700">
            {dataset.departments.length} departments · {totalSubDepartments} sub-departments
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Departments &amp; Sub-Departments
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Core company structure including the Accounts sub-departments used in tasks and recurring schedules.
            {!canEdit && ' Read-only view for your current demonstration role.'}
          </p>
        </div>
        {canEdit && (
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openCreate}
            className="self-start sm:self-auto"
          >
            New Department
          </Button>
        )}
      </div>

      {/* Department Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {dataset.departments.map((dept) => {
          const metrics = getDepartmentMetrics(dept, dataset.employees, dataset.tasks, todayIso);
          return (
            <Surface key={dept.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-dusad-green-100/80 text-dusad-green-700">
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold leading-snug text-sage-900">
                        {dept.name}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-sage-700">
                        Head: {empName(dept.managerId)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      dept.active
                        ? 'bg-dusad-green-100/80 text-dusad-green-700'
                        : 'bg-sage-300/70 text-sage-700'
                    }`}
                  >
                    {dept.active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {/* Numeric Workload Summary */}
                <dl className="mt-4 grid grid-cols-4 gap-2 border-y border-sage-500/60 py-3 text-center">
                  <div>
                    <dt className="text-[11px] text-sage-700">Staff</dt>
                    <dd className="font-display text-base font-semibold tabular-nums text-sage-900">
                      {metrics.activeEmployees}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">Open</dt>
                    <dd className="font-display text-base font-semibold tabular-nums text-sage-900">
                      {metrics.openTasks}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">Overdue</dt>
                    <dd
                      className={`font-display text-base font-semibold tabular-nums ${
                        metrics.overdueTasks > 0 ? 'text-status-danger' : 'text-sage-800'
                      }`}
                    >
                      {metrics.overdueTasks}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">Done</dt>
                    <dd className="font-display text-base font-semibold tabular-nums text-dusad-green-700">
                      {metrics.completedTasks}
                    </dd>
                  </div>
                </dl>

                {/* Sub-Departments */}
                <div className="mt-3.5">
                  <p className="text-xs font-medium text-sage-800">
                    Sub-Departments ({dept.subDepartments.length})
                  </p>
                  {dept.subDepartments.length === 0 ? (
                    <p className="mt-1 text-xs text-sage-700/80">
                      No sub-departments configured.
                    </p>
                  ) : (
                    <p className="mt-1 text-xs leading-relaxed text-sage-800">
                      {dept.subDepartments.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-sage-500/60 pt-3">
                <button
                  type="button"
                  onClick={() => onViewDepartmentEmployees(dept.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-dusad-green-700 hover:underline"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>View Employees ({metrics.totalEmployees})</span>
                </button>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${dept.name}`}
                      onClick={() => openEdit(dept)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70 hover:text-sage-900"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={
                        dept.active ? `Deactivate ${dept.name}` : `Reactivate ${dept.name}`
                      }
                      onClick={() => setPendingToggle(dept)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${
                        dept.active
                          ? 'text-sage-700 hover:bg-status-danger/8 hover:text-status-danger'
                          : 'text-sage-700 hover:bg-dusad-green-100/80 hover:text-dusad-green-700'
                      }`}
                    >
                      <Power className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </Surface>
          );
        })}
      </div>

      {/* Create / Edit Department Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSubmit}
            noValidate
            className="anim-modal-enter max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="dept-modal-title" className="font-display text-lg font-semibold text-sage-900">
                  {editing ? `Edit ${editing.name}` : 'New Department'}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  Manage department head and optional sub-departments stored locally in browser storage.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-4">
              <TextInput
                id="dept-name"
                label="Department Name"
                required
                value={form.name}
                error={errors.name}
                onChange={(e) => {
                  setForm((p) => ({ ...p, name: e.target.value }));
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="e.g. Logistics & Dispatch"
              />

              <SelectInput
                id="dept-manager"
                label="Department Head"
                value={form.managerId}
                error={errors.managerId}
                onChange={(e) => {
                  setForm((p) => ({ ...p, managerId: e.target.value }));
                  if (errors.managerId) setErrors((prev) => ({ ...prev, managerId: undefined }));
                }}
                options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
              />

              <div>
                <label htmlFor="subdept-input" className="text-sm font-medium text-sage-900">
                  Sub-Departments
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="subdept-input"
                    type="text"
                    value={newSubDept}
                    onChange={(e) => setNewSubDept(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSubDepartment();
                      }
                    }}
                    placeholder="Add sub-department (e.g. Banking)"
                    className="min-h-10 flex-1 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  />
                  <Button variant="secondary" size="md" onClick={addSubDepartment}>
                    Add
                  </Button>
                </div>
                {errors.subDepartments && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger">
                    {errors.subDepartments}
                  </p>
                )}

                {form.subDepartments.length > 0 && (
                  <ul className="mt-3 divide-y divide-sage-500/60 rounded-lg border border-sage-500/70">
                    {form.subDepartments.map((sub, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <input
                          type="text"
                          aria-label={`Sub-department ${idx + 1}`}
                          value={sub}
                          onChange={(e) => {
                            setForm((p) => ({
                              ...p,
                              subDepartments: p.subDepartments.map((item, i) =>
                                i === idx ? e.target.value : item
                              ),
                            }));
                            if (errors.subDepartments) {
                              setErrors((prev) => ({ ...prev, subDepartments: undefined }));
                            }
                          }}
                          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sage-900 hover:border-sage-500 focus:border-brand-green focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Remove sub-department ${sub}`}
                          onClick={() => removeSubDepartment(idx)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-sage-700 hover:bg-status-danger/8 hover:text-status-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {editing ? 'Save Department' : 'Create Department'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Deactivate / Reactivate Modal */}
      {pendingToggle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-toggle-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="dept-toggle-title" className="font-display text-lg font-semibold text-sage-900">
              {pendingToggle.active ? 'Deactivate' : 'Reactivate'} {pendingToggle.name}?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              {pendingToggle.active
                ? 'Existing employees and tasks remain preserved. You can reactivate this department anytime.'
                : 'This department will be marked Active again across views.'}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingToggle(null)}>
                Cancel
              </Button>
              <Button
                variant={pendingToggle.active ? 'danger' : 'primary'}
                size="sm"
                onClick={() => {
                  onToggleDepartmentActive(pendingToggle.id);
                  setPendingToggle(null);
                }}
              >
                {pendingToggle.active ? 'Confirm Deactivate' : 'Confirm Reactivate'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
