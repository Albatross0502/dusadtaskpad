import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  ExternalLink,
  History,
  Info,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldBan,
  ShieldCheck,
  UserPlus,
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
  PERMISSION_DEFINITIONS,
  type PermissionKey,
  type PermissionMatrix,
} from '../../utils/admin';
import {
  canManageOrganisation,
  getDepartmentHistoricalRefCount,
  getDepartmentMetrics,
  getEmployeeTransferImpact,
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
import { RowActionsMenu, type RowActionItem } from '../ui/RowActionsMenu';
import { Surface } from '../ui/StateDisplay';

interface DepartmentsViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  permissionMatrix?: PermissionMatrix;
  canManage?: boolean;
  todayIso: string;
  onSaveDepartment: (input: DepartmentFormInput, editingId?: string | null) => boolean;
  onToggleDepartmentActive: (departmentId: string) => void;
  onAddSubDepartment: (departmentId: string, name: string) => boolean;
  onRenameSubDepartment?: (departmentId: string, subDepartmentId: string, newName: string) => boolean;
  onToggleSubDepartmentActive: (departmentId: string, subDepartmentId: string) => void;
  onAssignEmployeesToDepartment?: (
    departmentId: string,
    employeeIds: string[],
    subDepartment?: string,
    reason?: string
  ) => boolean;
  onSetDepartmentPermission?: (
    departmentId: string,
    role: UserRole,
    permissionKey: PermissionKey,
    allowed: boolean | null
  ) => void;
  onViewDepartmentEmployees: (departmentId: string) => void;
  onOpenDepartmentPanel?: (departmentId: string) => void;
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
  permissionMatrix,
  canManage,
  todayIso,
  onSaveDepartment,
  onToggleDepartmentActive,
  onAddSubDepartment,
  onRenameSubDepartment,
  onToggleSubDepartmentActive,
  onAssignEmployeesToDepartment,
  onSetDepartmentPermission,
  onViewDepartmentEmployees,
  onOpenDepartmentPanel,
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

  // Inline sub-department rename state
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubName, setEditingSubName] = useState('');
  const [editingSubError, setEditingSubError] = useState('');

  // Assign employees modal state
  const [assignDept, setAssignDept] = useState<DepartmentRecord | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignSelectedIds, setAssignSelectedIds] = useState<string[]>([]);
  const [assignSubDept, setAssignSubDept] = useState('');
  const [assignReason, setAssignReason] = useState('');

  // Department-level permissions modal state
  const [permDeptId, setPermDeptId] = useState<string | null>(null);
  const [permRole, setPermRole] = useState<UserRole>('department_manager');

  const [pendingDeptToggle, setPendingDeptToggle] = useState<DepartmentRecord | null>(null);
  const [pendingSubToggle, setPendingSubToggle] = useState<{
    dept: DepartmentRecord;
    sub: SubDepartmentRecord;
  } | null>(null);

  const permDept = permDeptId
    ? dataset.departments.find((d) => d.id === permDeptId) ?? null
    : null;

  useEscapeKey(
    modalOpen ||
      Boolean(pendingDeptToggle) ||
      Boolean(pendingSubToggle) ||
      Boolean(assignDept) ||
      Boolean(permDept),
    () => {
      setModalOpen(false);
      setPendingDeptToggle(null);
      setPendingSubToggle(null);
      setAssignDept(null);
      setPermDeptId(null);
      setEditingSubId(null);
    }
  );

  useEffect(() => {
    if (!canEdit) {
      setModalOpen(false);
      setEditing(null);
      setPendingDeptToggle(null);
      setPendingSubToggle(null);
      setAssignDept(null);
      setPermDeptId(null);
      setEditingSubId(null);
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
    setEditingSubId(null);
    setEditingSubName('');
    setEditingSubError('');
    setErrors({});
    setModalOpen(true);
  }

  function openAssignModal(dept: DepartmentRecord) {
    setAssignDept(dept);
    setAssignSearch('');
    setAssignSelectedIds([]);
    setAssignSubDept('');
    setAssignReason('');
  }

  function handleSaveSubRename(dept: DepartmentRecord, sub: SubDepartmentRecord) {
    if (!onRenameSubDepartment) return;
    const clean = editingSubName.trim();
    if (clean.length < 2) {
      setEditingSubError(t('org.departments.subDeptMinError'));
      return;
    }
    const duplicate = getSubDepartmentRecords(dept).some(
      (r) => r.id !== sub.id && r.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      setEditingSubError(t('org.departments.subDeptDuplicateError'));
      return;
    }
    const ok = onRenameSubDepartment(dept.id, sub.id, clean);
    if (ok) {
      setEditingSubId(null);
      setEditingSubName('');
      setEditingSubError('');
    }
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
                  <div className="flex items-center gap-2">
                    {onOpenDepartmentPanel && (
                      <button
                        type="button"
                        data-testid={`dept-open-panel-btn-${dept.id}`}
                        onClick={() => onOpenDepartmentPanel(dept.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-brand-green/40 bg-dusad-green-100/60 px-2.5 text-[11px] font-semibold text-dusad-green-700 transition-colors hover:bg-brand-green hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>{t('org.departments.openPanel')}</span>
                      </button>
                    )}
                    {canEdit && (() => {
                      const hasOverrides = Boolean(
                        dept.rolePermissionOverrides &&
                          Object.keys(dept.rolePermissionOverrides).length > 0
                      );
                      const items: RowActionItem[] = [
                        {
                          key: 'edit',
                          label: t('org.departments.manageAction'),
                          icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                          testId: `dept-edit-btn-${dept.id}`,
                          onSelect: () => openEdit(dept),
                        },
                      ];
                      if (onAssignEmployeesToDepartment) {
                        items.push({
                          key: 'assign',
                          label: t('org.departments.assignEmployeesAction'),
                          icon: <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />,
                          testId: `dept-assign-btn-${dept.id}`,
                          onSelect: () => openAssignModal(dept),
                        });
                      }
                      if (onSetDepartmentPermission) {
                        items.push({
                          key: 'perms',
                          label: t('org.departments.permissionsAction'),
                          icon: <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />,
                          dotIndicator: hasOverrides,
                          testId: `dept-perms-btn-${dept.id}`,
                          onSelect: () => {
                            setPermDeptId(dept.id);
                            setPermRole('department_manager');
                          },
                        });
                      }
                      items.push({
                        key: 'toggle',
                        label: dept.active
                          ? t('org.departments.restrictAction')
                          : t('org.departments.reactivateAction'),
                        icon: dept.active ? (
                          <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        ),
                        tone: dept.active ? 'warning' : 'success',
                        dividerBefore: true,
                        onSelect: () => setPendingDeptToggle(dept),
                      });
                      return (
                        <RowActionsMenu
                          ariaLabel={`${t('org.departments.manageAction')} ${dept.name}`}
                          triggerLabel="Manage"
                          triggerTestId={`dept-actions-menu-${dept.id}`}
                          items={items}
                        />
                      );
                    })()}
                  </div>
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
                        const isRenaming = editingSubId === sub.id;
                        return (
                          <li
                            key={sub.id}
                            className="flex flex-col gap-2 px-3 py-2 text-sm"
                          >
                            {isRenaming ? (
                              <div className="flex flex-col gap-1.5">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={editingSubName}
                                    data-testid={`rename-subdept-input-${sub.id}`}
                                    onChange={(e) => {
                                      setEditingSubName(e.target.value);
                                      if (editingSubError) setEditingSubError('');
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveSubRename(activeEditingDept, sub);
                                      }
                                    }}
                                    className="min-h-8 flex-1 rounded-md border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                                  />
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() => handleSaveSubRename(activeEditingDept, sub)}
                                  >
                                    {t('org.departments.saveSubDept')}
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                      setEditingSubId(null);
                                      setEditingSubError('');
                                    }}
                                  >
                                    {t('tasks.common.cancel')}
                                  </Button>
                                </div>
                                {editingSubError && (
                                  <p role="alert" className="text-[11px] font-medium text-status-danger">
                                    {editingSubError}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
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
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {onRenameSubDepartment && (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      data-testid={`edit-subdept-${sub.id}`}
                                      icon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                                      onClick={() => {
                                        setEditingSubId(sub.id);
                                        setEditingSubName(sub.name);
                                        setEditingSubError('');
                                      }}
                                    >
                                      {t('org.departments.editSubDept')}
                                    </Button>
                                  )}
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
                                </div>
                              </div>
                            )}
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
      {/* Assign Employees to Department Modal */}
      {assignDept && onAssignEmployeesToDepartment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-assign-title"
          data-testid="dept-assign-modal"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAssignDept(null);
          }}
        >
          <div className="anim-modal-enter max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="dept-assign-title" className="font-display text-lg font-semibold text-sage-900">
                  {t('org.departments.assignEmployeesTitle', { name: assignDept.name })}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {t('org.departments.assignEmployeesDesc')}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setAssignDept(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {!assignDept.active && (
              <div className="mt-4 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/70 px-3 py-2 text-xs font-medium text-[#7A3B08]">
                {t('org.departments.assignEmployeesRestrictedWarning')}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-3">
              {getSubDepartmentRecords(assignDept).filter((s) => s.active).length > 0 && (
                <SelectInput
                  id="assign-subdept"
                  label={t('org.departments.assignSubDeptLabel')}
                  value={assignSubDept}
                  onChange={(e) => setAssignSubDept(e.target.value)}
                  options={[
                    { value: '', label: t('org.departments.assignSubDeptNone') },
                    ...getSubDepartmentRecords(assignDept)
                      .filter((s) => s.active)
                      .map((s) => ({ value: s.name, label: s.name })),
                  ]}
                />
              )}

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder={t('org.departments.assignEmployeesSearch')}
                  className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
              </div>

              <ul className="max-h-60 divide-y divide-sage-500/50 overflow-y-auto rounded-lg border border-sage-500/70">
                {(() => {
                  const needle = assignSearch.trim().toLowerCase();
                  const rows = dataset.employees.filter((emp) => {
                    if (!needle) return true;
                    return (
                      emp.name.toLowerCase().includes(needle) ||
                      emp.employeeCode.toLowerCase().includes(needle) ||
                      emp.role.toLowerCase().includes(needle)
                    );
                  });
                  if (rows.length === 0) {
                    return (
                      <li className="px-3 py-4 text-center text-xs text-sage-700">
                        {t('org.departments.assignEmployeesEmpty')}
                      </li>
                    );
                  }
                  return rows.map((emp) => {
                    const checked = assignSelectedIds.includes(emp.id);
                    const currentDeptName =
                      dataset.departments.find((d) => d.id === emp.departmentId)?.name ??
                      emp.departmentId;
                    return (
                      <li key={emp.id}>
                        <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-sage-100">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!assignDept.active || Boolean(emp.archived)}
                              onChange={(e) =>
                                setAssignSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, emp.id]
                                    : prev.filter((id) => id !== emp.id)
                                )
                              }
                              className="h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green disabled:opacity-50"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-sage-900">
                                {emp.name}
                                {emp.archived && (
                                  <span className="ml-1.5 rounded bg-dusad-warm-100 px-1.5 py-0.5 text-[10px] font-medium text-[#9E470A]">
                                    Archived
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-[11px] text-sage-700">
                                {emp.employeeCode} · {currentDeptName}
                                {emp.subDepartment ? ` / ${emp.subDepartment}` : ''}
                              </p>
                            </div>
                          </div>
                          {emp.departmentId === assignDept.id && (
                            <span className="shrink-0 rounded bg-dusad-green-100/80 px-1.5 py-0.5 text-[10px] font-medium text-dusad-green-700">
                              Current
                            </span>
                          )}
                        </label>
                      </li>
                    );
                  });
                })()}
              </ul>

              {assignSelectedIds.length > 0 && (() => {
                const moving = dataset.employees.filter(
                  (e) =>
                    assignSelectedIds.includes(e.id) &&
                    (e.departmentId !== assignDept.id ||
                      (e.subDepartment ?? '').trim() !== assignSubDept.trim())
                );
                const totals = moving.reduce(
                  (acc, emp) => {
                    const impact = getEmployeeTransferImpact(dataset, emp.id);
                    return {
                      open: acc.open + impact.openTasks,
                      total: acc.total + impact.totalTasks,
                    };
                  },
                  { open: 0, total: 0 }
                );
                if (moving.length === 0) return null;
                return (
                  <div className="space-y-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/65 p-3 text-xs text-[#7A3B08]">
                    <p className="leading-relaxed">
                      <span className="font-semibold text-sage-900">
                        Transfer audit active:
                      </span>{' '}
                      {moving.length} employee(s) moving into {assignDept.name}. {totals.total}{' '}
                      historical task(s) ({totals.open} open) remain preserved in their original
                      departments.
                    </p>
                    <TextInput
                      id="assign-transfer-reason"
                      label="Transfer Reason (Optional)"
                      value={assignReason}
                      onChange={(e) => setAssignReason(e.target.value)}
                      placeholder="e.g. Department restructuring or shift reassignment"
                    />
                  </div>
                );
              })()}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setAssignDept(null)}>
                {t('tasks.common.cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!assignDept.active || assignSelectedIds.length === 0}
                onClick={() => {
                  const ok = onAssignEmployeesToDepartment(
                    assignDept.id,
                    assignSelectedIds,
                    assignSubDept || undefined,
                    assignReason.trim() || undefined
                  );
                  if (ok) {
                    setAssignDept(null);
                  }
                }}
              >
                {t('org.departments.assignEmployeesSubmit', { count: assignSelectedIds.length })}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Department-Level Permissions Modal */}
      {permDept && onSetDepartmentPermission && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-perms-title"
          data-testid="dept-permissions-modal"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPermDeptId(null);
          }}
        >
          <div className="anim-modal-enter flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-sage-500 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-2 px-6 pt-6">
              <div>
                <h3 id="dept-perms-title" className="font-display text-lg font-semibold text-sage-900">
                  {t('org.departments.permissionsTitle', { name: permDept.name })}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {t('org.departments.permissionsDesc')}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setPermDeptId(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 px-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:w-64">
                <SelectInput
                  id="dept-perm-role"
                  label={t('org.departments.permissionsRoleLabel')}
                  value={permRole}
                  onChange={(e) => setPermRole(e.target.value as UserRole)}
                  options={[
                    { value: 'department_manager', label: 'Department Manager' },
                    { value: 'team_leader', label: 'Team Leader' },
                    { value: 'employee', label: 'Employee' },
                    { value: 'reviewer', label: 'Authorised Reviewer' },
                  ]}
                />
              </div>
              <p className="text-[11px] text-sage-700">
                {t('org.departments.permissionsAdminLockNote')}
              </p>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto px-6">
              <ul className="divide-y divide-sage-500/60 rounded-lg border border-sage-500/70">
                {PERMISSION_DEFINITIONS.filter(
                  (def) => def.key !== 'manage_admin_settings' && def.key !== 'manage_organisation'
                ).map((def) => {
                  const overrideVal = permDept.rolePermissionOverrides?.[permRole]?.[def.key];
                  const currentState =
                    overrideVal === true ? 'allow' : overrideVal === false ? 'deny' : 'inherit';
                  const globalAllowed = Boolean(permissionMatrix?.[permRole]?.[def.key]);

                  return (
                    <li
                      key={def.key}
                      className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-sage-900">{def.label}</p>
                        <p className="text-[11px] text-sage-700">
                          {def.description} (Global: {globalAllowed ? 'Allow' : 'Deny'})
                        </p>
                      </div>
                      <select
                        aria-label={`${def.label} override`}
                        value={currentState}
                        onChange={(e) => {
                          const v = e.target.value;
                          const nextAllowed = v === 'allow' ? true : v === 'deny' ? false : null;
                          onSetDepartmentPermission(permDept.id, permRole, def.key, nextAllowed);
                        }}
                        className="h-8 shrink-0 rounded-md border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                      >
                        <option value="inherit">{t('org.departments.permissionsInherit')}</option>
                        <option value="allow">{t('org.departments.permissionsAllow')}</option>
                        <option value="deny">{t('org.departments.permissionsDeny')}</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-4 flex flex-col gap-2 border-t border-sage-500/50 bg-sage-50/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-sage-700">{t('org.departments.permissionsSavedHint')}</p>
              <Button variant="primary" size="sm" onClick={() => setPermDeptId(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
