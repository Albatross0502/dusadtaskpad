import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  History,
  Info,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldBan,
  Users,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  DepartmentRecord,
  SubDepartmentRecord,
  UserRole,
} from '../../types/domain';
import {
  canManageOrganisation,
  getDepartmentHistoricalRefCount,
  getDepartmentMetrics,
  getSubDepartmentHistoricalRefCount,
  getSubDepartmentRecords,
  validateDepartmentForm,
  type DepartmentFormErrors,
  type DepartmentFormInput,
} from '../../utils/organisation';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';

interface DepartmentsViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  canManage?: boolean;
  todayIso: string;
  onSaveDepartment: (input: DepartmentFormInput, editingId?: string | null) => boolean;
  onToggleDepartmentActive: (departmentId: string) => void;
  onAddSubDepartment: (departmentId: string, name: string) => boolean;
  onToggleSubDepartmentActive: (departmentId: string, subDepartmentId: string) => void;
  onViewDepartmentEmployees: (departmentId: string) => void;
}

type StatusFilter = 'active' | 'restricted' | 'all';

function makeInitialForm(
  dataset: DemoDataset,
  editing?: DepartmentRecord | null
): DepartmentFormInput {
  if (editing) {
    return {
      name: editing.name,
      managerId: editing.managerId,
      subDepartments: getSubDepartmentRecords(editing).map((r) => r.name),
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
  canManage,
  todayIso,
  onSaveDepartment,
  onToggleDepartmentActive,
  onAddSubDepartment,
  onToggleSubDepartmentActive,
  onViewDepartmentEmployees,
}: DepartmentsViewProps) {
  const { t } = useLanguage();
  const canEdit = canManage ?? canManageOrganisation(currentRole);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DepartmentRecord | null>(null);
  const [form, setForm] = useState<DepartmentFormInput>(() => makeInitialForm(dataset));
  const [newSubDept, setNewSubDept] = useState('');
  const [subDeptError, setSubDeptError] = useState('');
  const [errors, setErrors] = useState<DepartmentFormErrors>({});

  const [pendingDeptToggle, setPendingDeptToggle] = useState<DepartmentRecord | null>(null);
  const [pendingSubToggle, setPendingSubToggle] = useState<{
    dept: DepartmentRecord;
    sub: SubDepartmentRecord;
  } | null>(null);

  useEscapeKey(modalOpen || Boolean(pendingDeptToggle) || Boolean(pendingSubToggle), () => {
    setModalOpen(false);
    setPendingDeptToggle(null);
    setPendingSubToggle(null);
  });

  useEffect(() => {
    if (!canEdit) {
      setModalOpen(false);
      setEditing(null);
      setPendingDeptToggle(null);
      setPendingSubToggle(null);
    }
  }, [canEdit]);

  // Keep editing reference fresh if a sub-department was added or restricted while modal is open
  const activeEditingDept = editing
    ? dataset.departments.find((d) => d.id === editing.id) ?? editing
    : null;

  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? t('org.departments.unassigned');

  const counts = useMemo(() => {
    let activeDepts = 0;
    let restrictedDepts = 0;
    let totalSubs = 0;
    let restrictedSubs = 0;
    let legacyCount = 0;
    for (const d of dataset.departments) {
      if (d.active) activeDepts += 1;
      else restrictedDepts += 1;
      if (d.isLegacyDemo) legacyCount += 1;
      const subs = getSubDepartmentRecords(d);
      totalSubs += subs.length;
      restrictedSubs += subs.filter((s) => !s.active).length;
    }
    return {
      totalDepts: dataset.departments.length,
      activeDepts,
      restrictedDepts,
      totalSubs,
      restrictedSubs,
      legacyCount,
    };
  }, [dataset.departments]);

  const filteredDepartments = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return dataset.departments.filter((dept) => {
      if (statusFilter === 'active' && !dept.active) {
        return false;
      }
      if (statusFilter === 'restricted' && dept.active) {
        return false;
      }
      if (!needle) {
        return true;
      }
      const subs = getSubDepartmentRecords(dept);
      return (
        dept.name.toLowerCase().includes(needle) ||
        empName(dept.managerId).toLowerCase().includes(needle) ||
        subs.some((s) => s.name.toLowerCase().includes(needle))
      );
    });
  }, [dataset.departments, dataset.employees, searchQuery, statusFilter]);

  function openCreate() {
    setEditing(null);
    setForm(makeInitialForm(dataset));
    setNewSubDept('');
    setSubDeptError('');
    setErrors({});
    setModalOpen(true);
  }

  function openEdit(dept: DepartmentRecord) {
    setEditing(dept);
    setForm(makeInitialForm(dataset, dept));
    setNewSubDept('');
    setSubDeptError('');
    setErrors({});
    setModalOpen(true);
  }

  function handleAddSubDepartment() {
    const trimmed = newSubDept.trim();
    if (!trimmed) {
      return;
    }
    if (activeEditingDept) {
      // Directly add via Add & Restrict handler for existing departments
      if (trimmed.length < 2) {
        setSubDeptError(t('org.departments.subDeptMinError'));
        return;
      }
      const exists = getSubDepartmentRecords(activeEditingDept).some(
        (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (exists) {
        setSubDeptError(t('org.departments.subDeptDuplicateError'));
        return;
      }
      const ok = onAddSubDepartment(activeEditingDept.id, trimmed);
      if (ok) {
        setNewSubDept('');
        setSubDeptError('');
      }
      return;
    }
    // New department draft: add to local list (no delete on saved records; unsaved draft can clear only via Cancel)
    const existsInDraft = form.subDepartments.some(
      (s) => s.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existsInDraft) {
      setSubDeptError(t('org.departments.subDeptDuplicateError'));
      return;
    }
    setForm((prev) => ({
      ...prev,
      subDepartments: [...prev.subDepartments, trimmed],
    }));
    setNewSubDept('');
    setSubDeptError('');
    setErrors((prev) => ({ ...prev, subDepartments: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate: DepartmentFormInput =
      !activeEditingDept && newSubDept.trim()
        ? { ...form, subDepartments: [...form.subDepartments, newSubDept.trim()] }
        : form;
    const validation = validateDepartmentForm(
      candidate,
      dataset.departments,
      dataset.employees,
      activeEditingDept?.id
    );
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    const ok = onSaveDepartment(candidate, activeEditingDept?.id);
    if (ok) {
      setNewSubDept('');
      setSubDeptError('');
      setModalOpen(false);
      setEditing(null);
    }
  }

  return (
    <div className="flex flex-col gap-5" data-testid="departments-view">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-dusad-green-700">
            {counts.totalDepts} {t('org.departments.departmentsWord')} ({counts.activeDepts}{' '}
            {t('org.departments.statusActive')} · {counts.restrictedDepts}{' '}
            {t('org.departments.statusRestricted')}) · {counts.totalSubs}{' '}
            {t('org.departments.subDepartmentsWord')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('org.departments.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {t('org.departments.subtitle')}
            {!canEdit && ` ${t('org.departments.readOnlySuffix')}`}
          </p>
        </div>
        {canEdit && (
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openCreate}
            className="self-start sm:self-auto"
          >
            {t('org.departments.newDepartment')}
          </Button>
        )}
      </div>

      {/* Add & Restrict Only Policy Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-green-700/20 bg-dusad-green-100/45 px-3.5 py-2.5 text-xs text-sage-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">{t('org.departments.policyTitle')}:</span>{' '}
          {t('org.departments.policyBody')}
          {counts.legacyCount > 0 && ` ${t('org.departments.legacyNotice', { count: counts.legacyCount })}`}
        </p>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label={t('org.departments.filterAriaLabel')}
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-sage-500/70 bg-white p-1"
        >
          {(
            [
              { id: 'all', label: t('org.departments.tabAll'), count: counts.totalDepts },
              { id: 'active', label: t('org.departments.tabActive'), count: counts.activeDepts },
              { id: 'restricted', label: t('org.departments.tabRestricted'), count: counts.restrictedDepts },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-brand-green text-white'
                    : 'text-sage-800 hover:bg-sage-300/60'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('org.departments.searchPlaceholder')}
            aria-label={t('org.departments.searchPlaceholder')}
            className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>
      </div>

      {/* Department Grid */}
      {filteredDepartments.length === 0 ? (
        <Surface className="p-8 text-center">
          <p className="text-sm font-medium text-sage-900">{t('org.departments.emptyTitle')}</p>
          <p className="mt-1 text-xs text-sage-700">{t('org.departments.emptyDesc')}</p>
        </Surface>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredDepartments.map((dept) => {
            const metrics = getDepartmentMetrics(dept, dataset.employees, dataset.tasks, todayIso);
            const refs = getDepartmentHistoricalRefCount(dataset, dept.id);
            const subRecords = getSubDepartmentRecords(dept);
            const restrictedSubCount = subRecords.filter((s) => !s.active).length;

            return (
              <Surface
                key={dept.id}
                data-testid={`dept-card-${dept.id}`}
                className={`flex flex-col justify-between p-5 ${
                  dept.active ? '' : 'border-status-warning/50 bg-sage-100/70'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          dept.active
                            ? 'bg-dusad-green-100/80 text-dusad-green-700'
                            : 'bg-dusad-warm-100 text-[#9E470A]'
                        }`}
                      >
                        {dept.active ? (
                          <Building2 className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Lock className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold leading-snug text-sage-900">
                          {dept.name}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-sage-700">
                          {t('org.departments.headLabel')}: {empName(dept.managerId)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          dept.active
                            ? 'bg-dusad-green-100/80 text-dusad-green-700'
                            : 'bg-dusad-warm-100 text-[#9E470A]'
                        }`}
                      >
                        {dept.active
                          ? t('org.departments.statusActive')
                          : t('org.departments.statusRestricted')}
                      </span>
                      {dept.isLegacyDemo && (
                        <span className="rounded-md bg-sage-300/70 px-2 py-0.5 text-[10px] font-medium text-sage-800">
                          {t('org.departments.legacyBadge')}
                        </span>
                      )}
                    </div>
                  </div>

                  {!dept.active && dept.restrictedAt && (
                    <p className="mt-2 rounded-md border border-dusad-warm-200 bg-brand-orange-soft/60 px-2.5 py-1 text-[11px] text-[#7A3B08]">
                      {t('org.departments.restrictedSince', { date: dept.restrictedAt })}
                    </p>
                  )}

                  {/* Numeric Workload Summary */}
                  <dl className="mt-4 grid grid-cols-4 gap-2 border-y border-sage-500/60 py-3 text-center">
                    <div>
                      <dt className="text-[11px] text-sage-700">{t('org.departments.statStaff')}</dt>
                      <dd className="font-display text-base font-semibold tabular-nums text-sage-900">
                        {metrics.activeEmployees}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-sage-700">{t('org.departments.statOpen')}</dt>
                      <dd className="font-display text-base font-semibold tabular-nums text-sage-900">
                        {metrics.openTasks}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-sage-700">{t('org.departments.statOverdue')}</dt>
                      <dd
                        className={`font-display text-base font-semibold tabular-nums ${
                          metrics.overdueTasks > 0 ? 'text-status-danger' : 'text-sage-800'
                        }`}
                      >
                        {metrics.overdueTasks}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-sage-700">{t('org.departments.statDone')}</dt>
                      <dd className="font-display text-base font-semibold tabular-nums text-dusad-green-700">
                        {metrics.completedTasks}
                      </dd>
                    </div>
                  </dl>

                  {/* Historical Reference Preservation Count */}
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-sage-700">
                    <History className="h-3.5 w-3.5 shrink-0 text-sage-600" aria-hidden="true" />
                    <span>
                      {t('org.departments.historicalRefs', {
                        tasks: refs.tasks,
                        employees: refs.employees,
                      })}
                    </span>
                  </p>

                  {/* Sub-Departments */}
                  <div className="mt-3">
                    <p className="text-xs font-medium text-sage-800">
                      {t('org.departments.subDeptCountLabel', { count: subRecords.length })}
                      {restrictedSubCount > 0 && (
                        <span className="ml-1.5 text-[11px] text-[#9E470A]">
                          ({restrictedSubCount} {t('org.departments.statusRestricted')})
                        </span>
                      )}
                    </p>
                    {subRecords.length === 0 ? (
                      <p className="mt-1 text-xs text-sage-700/80">
                        {t('org.departments.noSubDepts')}
                      </p>
                    ) : (
                      <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {subRecords.map((sub) => (
                          <li
                            key={sub.id}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              sub.active
                                ? 'border-sage-500/70 bg-white text-sage-900'
                                : 'border-dusad-warm-200 bg-brand-orange-soft/70 text-[#9E470A] line-through decoration-[#9E470A]/60'
                            }`}
                          >
                            <span>{sub.name}</span>
                            {!sub.active && (
                              <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            )}
                          </li>
                        ))}
                      </ul>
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
                    <span>
                      {t('org.departments.viewEmployees')} ({metrics.totalEmployees})
                    </span>
                  </button>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${t('org.departments.manageAction')} ${dept.name}`}
                        title={`${t('org.departments.manageAction')} ${dept.name}`}
                        onClick={() => openEdit(dept)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70 hover:text-sage-900"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={
                          dept.active
                            ? `${t('org.departments.restrictAction')} ${dept.name}`
                            : `${t('org.departments.reactivateAction')} ${dept.name}`
                        }
                        title={
                          dept.active
                            ? t('org.departments.restrictAction')
                            : t('org.departments.reactivateAction')
                        }
                        onClick={() => setPendingDeptToggle(dept)}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${
                          dept.active
                            ? 'text-sage-700 hover:bg-brand-orange-soft hover:text-[#9E470A]'
                            : 'text-[#9E470A] hover:bg-dusad-green-100/80 hover:text-dusad-green-700'
                        }`}
                      >
                        {dept.active ? (
                          <ShieldBan className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Create / Manage Department & Sub-Departments Modal (Add & Restrict Only — Zero Delete) */}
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
                  {activeEditingDept
                    ? `${t('org.departments.manageAction')}: ${activeEditingDept.name}`
                    : t('org.departments.newDepartment')}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {t('org.departments.modalSubtitle')}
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
                label={t('org.departments.departmentNameLabel')}
                required
                value={form.name}
                error={errors.name}
                onChange={(e) => {
                  setForm((p) => ({ ...p, name: e.target.value }));
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="e.g. Export Documentation"
              />

              <SelectInput
                id="dept-manager"
                label={t('org.departments.departmentHeadLabel')}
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
                  {t('org.departments.subDeptSectionLabel')}
                </label>
                <p className="mt-0.5 text-[11px] text-sage-700">
                  {t('org.departments.subDeptAddRestrictHint')}
                </p>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="subdept-input"
                    type="text"
                    value={newSubDept}
                    onChange={(e) => {
                      setNewSubDept(e.target.value);
                      if (subDeptError) setSubDeptError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubDepartment();
                      }
                    }}
                    placeholder={t('org.departments.subDeptPlaceholder')}
                    className="min-h-10 flex-1 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  />
                  <Button variant="secondary" size="md" onClick={handleAddSubDepartment}>
                    {t('org.departments.addButton')}
                  </Button>
                </div>
                {(subDeptError || errors.subDepartments) && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger">
                    {subDeptError || errors.subDepartments}
                  </p>
                )}

                {activeEditingDept ? (
                  getSubDepartmentRecords(activeEditingDept).length > 0 && (
                    <ul className="mt-3 divide-y divide-sage-500/60 rounded-lg border border-sage-500/70">
                      {getSubDepartmentRecords(activeEditingDept).map((sub) => {
                        const subRefs = getSubDepartmentHistoricalRefCount(
                          dataset,
                          activeEditingDept.id,
                          sub.name
                        );
                        return (
                          <li
                            key={sub.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                          >
                            <div className="min-w-0">
                              <p
                                className={`truncate font-medium ${
                                  sub.active
                                    ? 'text-sage-900'
                                    : 'text-[#9E470A] line-through decoration-[#9E470A]/60'
                                }`}
                              >
                                {sub.name}
                              </p>
                              <p className="text-[11px] text-sage-700">
                                {sub.active
                                  ? t('org.departments.statusActive')
                                  : `${t('org.departments.statusRestricted')}${
                                      sub.restrictedAt ? ` · ${sub.restrictedAt}` : ''
                                    }`}
                                {` · ${t('org.departments.subDeptRefs', {
                                  tasks: subRefs.tasks,
                                  employees: subRefs.employees,
                                })}`}
                              </p>
                            </div>
                            <Button
                              variant={sub.active ? 'secondary' : 'primary'}
                              size="sm"
                              icon={
                                sub.active ? (
                                  <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                )
                              }
                              onClick={() =>
                                setPendingSubToggle({ dept: activeEditingDept, sub })
                              }
                            >
                              {sub.active
                                ? t('org.departments.restrictButton')
                                : t('org.departments.reactivateButton')}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : (
                  form.subDepartments.length > 0 && (
                    <ul className="mt-3 divide-y divide-sage-500/60 rounded-lg border border-sage-500/70">
                      {form.subDepartments.map((sub, idx) => (
                        <li
                          key={`${sub}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-sage-900"
                        >
                          <span>{sub}</span>
                          <span className="rounded bg-dusad-green-100/80 px-2 py-0.5 text-[10px] font-medium text-dusad-green-700">
                            {t('org.departments.statusActive')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                {t('tasks.common.cancel')}
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {activeEditingDept
                  ? t('org.departments.saveDepartment')
                  : t('org.departments.createDepartment')}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Restrict / Reactivate Department Confirmation Modal */}
      {pendingDeptToggle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-toggle-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="dept-toggle-title" className="font-display text-lg font-semibold text-sage-900">
              {pendingDeptToggle.active
                ? `${t('org.departments.restrictAction')} ${pendingDeptToggle.name}?`
                : `${t('org.departments.reactivateAction')} ${pendingDeptToggle.name}?`}
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              {pendingDeptToggle.active
                ? t('org.departments.restrictConfirmBody')
                : t('org.departments.reactivateConfirmBody')}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingDeptToggle(null)}>
                {t('tasks.common.cancel')}
              </Button>
              <Button
                variant={pendingDeptToggle.active ? 'danger' : 'primary'}
                size="sm"
                onClick={() => {
                  onToggleDepartmentActive(pendingDeptToggle.id);
                  setPendingDeptToggle(null);
                }}
              >
                {pendingDeptToggle.active
                  ? t('org.departments.confirmRestrict')
                  : t('org.departments.confirmReactivate')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Restrict / Reactivate Sub-Department Confirmation Modal */}
      {pendingSubToggle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="subdept-toggle-title"
          className="anim-backdrop-enter fixed inset-0 z-[60] flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="subdept-toggle-title" className="font-display text-lg font-semibold text-sage-900">
              {pendingSubToggle.sub.active
                ? `${t('org.departments.restrictAction')} "${pendingSubToggle.sub.name}"?`
                : `${t('org.departments.reactivateAction')} "${pendingSubToggle.sub.name}"?`}
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              {pendingSubToggle.sub.active
                ? t('org.departments.subRestrictConfirmBody')
                : t('org.departments.subReactivateConfirmBody')}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingSubToggle(null)}>
                {t('tasks.common.cancel')}
              </Button>
              <Button
                variant={pendingSubToggle.sub.active ? 'danger' : 'primary'}
                size="sm"
                onClick={() => {
                  onToggleSubDepartmentActive(pendingSubToggle.dept.id, pendingSubToggle.sub.id);
                  setPendingSubToggle(null);
                }}
              >
                {pendingSubToggle.sub.active
                  ? t('org.departments.confirmRestrict')
                  : t('org.departments.confirmReactivate')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
