import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  Eye,
  History,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  EmployeeRecord,
  UserRole,
} from '../../types/domain';
import { ROLE_SHORT_LABELS } from '../../constants/demoUsers';
import {
  canManageOrganisation,
  generateNextEmployeeCode,
  getDirectReports,
  getEmployeeTransferImpact,
  getEmployeeWorkload,
  getInvalidManagerIds,
  getSubDepartmentRecords,
  validateEmployeeForm,
  type EmployeeFormErrors,
  type EmployeeFormInput,
} from '../../utils/organisation';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { RowActionsMenu, type RowActionItem } from '../ui/RowActionsMenu';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { EmployeeImportModal } from './EmployeeImportModal';

interface EmployeesDirectoryViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  canManage?: boolean;
  todayIso: string;
  initialDepartmentFilter?: string;
  onClearDepartmentFilter?: () => void;
  onSaveEmployee: (input: EmployeeFormInput, editingId?: string | null) => boolean;
  onImportEmployees?: (employees: EmployeeRecord[]) => void;
  onToggleEmployeeActive: (employeeId: string) => void;
  onArchiveEmployee?: (employeeId: string, reason?: string) => boolean;
  onRestoreEmployee?: (employeeId: string) => boolean;
  onResetPassword?: (employee: EmployeeRecord) => void;
  onNavigateHierarchy: () => void;
}

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'director', label: 'Director' },
  { value: 'super_admin', label: 'Super Administrator' },
  { value: 'department_manager', label: 'Department Manager' },
  { value: 'team_leader', label: 'Team Leader' },
  { value: 'reviewer', label: 'Authorised Reviewer' },
  { value: 'employee', label: 'Employee' },
];

function getInitials(name: string): string {
  const cleaned = name.replace(/\(Demo\)/gi, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function makeInitialForm(
  dataset: DemoDataset,
  editing?: EmployeeRecord | null
): EmployeeFormInput {
  if (editing) {
    return {
      employeeCode: editing.employeeCode,
      name: editing.name,
      email: editing.email,
      phone: editing.phone,
      departmentId: editing.departmentId,
      subDepartment: editing.subDepartment ?? '',
      designation: editing.designation,
      role: editing.role,
      managerId: editing.managerId ?? '',
      teamLeaderId: editing.teamLeaderId ?? '',
      active: editing.active,
      transferReason: '',
    };
  }
  const defaultDept = dataset.departments.find((d) => d.id === 'dept-acc') ?? dataset.departments[0];
  return {
    employeeCode: generateNextEmployeeCode(dataset.employees),
    name: '',
    email: '',
    phone: '',
    departmentId: defaultDept?.id ?? '',
    subDepartment: '',
    designation: '',
    role: 'employee',
    managerId: dataset.employees[0]?.id ?? '',
    teamLeaderId: '',
    active: true,
    transferReason: '',
  };
}

export function EmployeesDirectoryView({
  dataset,
  currentRole,
  canManage,
  todayIso,
  initialDepartmentFilter = 'All',
  onClearDepartmentFilter,
  onSaveEmployee,
  onImportEmployees,
  onToggleEmployeeActive,
  onArchiveEmployee,
  onRestoreEmployee,
  onResetPassword,
  onNavigateHierarchy,
}: EmployeesDirectoryViewProps) {
  const canEdit = canManage ?? canManageOrganisation(currentRole);

  const [query, setQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState(initialDepartmentFilter);
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive' | 'Archived'>('All');

  const [selectedProfile, setSelectedProfile] = useState<EmployeeRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);
  const [form, setForm] = useState<EmployeeFormInput>(() => makeInitialForm(dataset));
  const [errors, setErrors] = useState<EmployeeFormErrors>({});
  const [pendingToggle, setPendingToggle] = useState<EmployeeRecord | null>(null);
  const [pendingArchive, setPendingArchive] = useState<EmployeeRecord | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [pendingRestore, setPendingRestore] = useState<EmployeeRecord | null>(null);

  useEscapeKey(
    Boolean(selectedProfile) ||
      formOpen ||
      Boolean(pendingToggle) ||
      Boolean(pendingArchive) ||
      Boolean(pendingRestore),
    () => {
      setSelectedProfile(null);
      setFormOpen(false);
      setPendingToggle(null);
      setPendingArchive(null);
      setPendingRestore(null);
    }
  );

  useEffect(() => {
    setDepartmentFilter(initialDepartmentFilter);
  }, [initialDepartmentFilter]);

  useEffect(() => {
    if (!canEdit) {
      setFormOpen(false);
      setEditing(null);
      setPendingToggle(null);
      setPendingArchive(null);
      setPendingRestore(null);
    }
  }, [canEdit]);

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d])),
    [dataset.departments]
  );
  const empById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );

  const summary = useMemo(() => {
    const archived = dataset.employees.filter((e) => e.archived).length;
    const active = dataset.employees.filter((e) => e.active && !e.archived).length;
    const inactive = dataset.employees.filter((e) => !e.active && !e.archived).length;
    const leads = dataset.employees.filter(
      (e) =>
        e.active &&
        !e.archived &&
        (e.role === 'director' ||
          e.role === 'department_manager' ||
          e.role === 'team_leader' ||
          e.role === 'reviewer')
    ).length;
    return { total: dataset.employees.length, active, inactive, archived, leads };
  }, [dataset.employees]);

  const effectiveDepartmentFilter =
    departmentFilter !== 'All' && deptById.has(departmentFilter)
      ? departmentFilter
      : 'All';

  const filteredEmployees = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return dataset.employees.filter((emp) => {
      if (effectiveDepartmentFilter !== 'All' && emp.departmentId !== effectiveDepartmentFilter) {
        return false;
      }
      if (roleFilter !== 'All' && emp.role !== roleFilter) {
        return false;
      }
      if (statusFilter === 'Active' && (!emp.active || emp.archived)) {
        return false;
      }
      if (statusFilter === 'Inactive' && (emp.active || emp.archived)) {
        return false;
      }
      if (statusFilter === 'Archived' && !emp.archived) {
        return false;
      }
      if (!needle) {
        return true;
      }
      const deptName = deptById.get(emp.departmentId)?.name ?? '';
      return (
        emp.name.toLowerCase().includes(needle) ||
        emp.employeeCode.toLowerCase().includes(needle) ||
        emp.email.toLowerCase().includes(needle) ||
        emp.phone.toLowerCase().includes(needle) ||
        emp.designation.toLowerCase().includes(needle) ||
        deptName.toLowerCase().includes(needle) ||
        (emp.subDepartment ?? '').toLowerCase().includes(needle)
      );
    });
  }, [dataset.employees, effectiveDepartmentFilter, roleFilter, statusFilter, query, deptById]);

  const activeFormDept = deptById.get(form.departmentId);
  const selectableFormDepts = dataset.departments.filter(
    (d) => (d.active && !d.isLegacyDemo) || (editing && d.id === editing.departmentId)
  );
  const subDeptOptions = activeFormDept
    ? getSubDepartmentRecords(activeFormDept).filter(
        (s) => s.active || (editing && editing.departmentId === activeFormDept.id && editing.subDepartment === s.name)
      )
    : [];
  const invalidManagerIds = useMemo(
    () => (editing ? getInvalidManagerIds(dataset.employees, editing.id) : new Set<string>()),
    [dataset.employees, editing]
  );
  const isEditingTransfer = Boolean(
    editing &&
      (form.departmentId !== editing.departmentId ||
        form.subDepartment.trim() !== (editing.subDepartment ?? '').trim())
  );
  const editingTransferImpact = useMemo(
    () => (editing && isEditingTransfer ? getEmployeeTransferImpact(dataset, editing.id) : null),
    [dataset, editing, isEditingTransfer]
  );

  function openCreate() {
    setEditing(null);
    setForm(makeInitialForm(dataset));
    setErrors({});
    setFormOpen(true);
  }

  function openEdit(emp: EmployeeRecord) {
    setSelectedProfile(null);
    setEditing(emp);
    setForm(makeInitialForm(dataset, emp));
    setErrors({});
    setFormOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateEmployeeForm(
      form,
      dataset.employees,
      dataset.departments,
      editing?.id
    );
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    const ok = onSaveEmployee(form, editing?.id);
    if (ok) {
      setFormOpen(false);
      setEditing(null);
    }
  }

  function resetFilters() {
    setQuery('');
    setDepartmentFilter('All');
    setRoleFilter('All');
    setStatusFilter('All');
    onClearDepartmentFilter?.();
  }

  const profileWorkload = selectedProfile
    ? getEmployeeWorkload(dataset.tasks, selectedProfile.id, todayIso)
    : null;
  const profileReports = selectedProfile
    ? getDirectReports(dataset.employees, selectedProfile.id)
    : [];

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-dusad-green-700">
            {filteredEmployees.length} of {dataset.employees.length} employees
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Employee Directory
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Company employee records, roles, and reporting links.
            {!canEdit && ' Read-only view for your current role.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" onClick={onNavigateHierarchy}>
            Reporting Hierarchy
          </Button>
          {canEdit && onImportEmployees && (
            <Button
              variant="secondary"
              size="md"
              icon={<Upload className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setImportOpen(true)}
            >
              Import Excel / CSV
            </Button>
          )}
          {canEdit && (
            <Button
              variant="primary"
              size="md"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreate}
            >
              Add Employee
            </Button>
          )}
        </div>
      </div>

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-500" />
          <p className="text-xs font-medium text-sage-700">Total Employees</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
            {summary.total}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs font-medium text-sage-700">Active Staff</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
            {summary.active}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700/45" />
          <p className="text-xs font-medium text-sage-700">Inactive</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-800">
            {summary.inactive}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-warning" />
          <p className="text-xs font-medium text-sage-700">Archived</p>
          <p
            data-testid="emp-kpi-archived"
            className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#9E470A]"
          >
            {summary.archived}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs font-medium text-sage-700">Managers &amp; Leads</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
            {summary.leads}
          </p>
        </Surface>
      </div>

      {/* Filters */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <label htmlFor="emp-search" className="sr-only">
              Search employees
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="emp-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, code, email, role…"
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <label className="sr-only" htmlFor="emp-dept-filter">
            Filter by department
          </label>
          <select
            id="emp-dept-filter"
            value={effectiveDepartmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              if (e.target.value === 'All') {
                onClearDepartmentFilter?.();
              }
            }}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Departments</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="emp-role-filter">
            Filter by role
          </label>
          <select
            id="emp-role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Roles</option>
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="emp-status-filter">
            Filter by status
          </label>
          <select
            id="emp-status-filter"
            data-testid="emp-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive' | 'Archived')}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
            <option value="Archived">Archived Only</option>
          </select>
        </div>

        {(query || effectiveDepartmentFilter !== 'All' || roleFilter !== 'All' || statusFilter !== 'All') && (
          <div className="mt-3 flex items-center justify-between border-t border-sage-500/60 pt-3 text-xs text-sage-700">
            <span>
              Filters active · {filteredEmployees.length}{' '}
              {filteredEmployees.length === 1 ? 'record' : 'records'} matched
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-medium text-dusad-green-700 hover:underline"
            >
              Reset filters
            </button>
          </div>
        )}
      </Surface>

      {/* Directory Table / Mobile Cards */}
      <Surface className="overflow-hidden">
        {filteredEmployees.length === 0 ? (
          <EmptyState
            title="No employees match these filters"
            description="Try clearing the search query or switching department, role, and status filters."
            actionLabel="Reset filters"
            onAction={resetFilters}
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-xs font-semibold text-sage-800">
                    <th className="whitespace-nowrap pl-4 pr-2 py-3">Code</th>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="whitespace-nowrap px-3 py-3">Role</th>
                    <th className="px-3 py-3">Reports To</th>
                    <th className="whitespace-nowrap px-3 py-3">Status</th>
                    <th className="whitespace-nowrap pl-2 pr-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/50">
                  {filteredEmployees.map((emp) => {
                    const dept = deptById.get(emp.departmentId);
                    const manager = emp.managerId ? empById.get(emp.managerId) : undefined;
                    const workload = getEmployeeWorkload(dataset.tasks, emp.id, todayIso);

                    return (
                      <tr key={emp.id} className="transition-colors hover:bg-sage-100/70">
                        <td className="whitespace-nowrap pl-4 pr-2 py-3 font-mono text-xs tabular-nums text-sage-700">
                          {emp.employeeCode}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-dusad-green-100/80 font-display text-xs font-semibold text-dusad-green-700">
                              {getInitials(emp.name)}
                            </span>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedProfile(emp)}
                                className="truncate text-left font-medium text-sage-900 hover:text-dusad-green-700 hover:underline"
                              >
                                {emp.name}
                              </button>
                              <p className="truncate text-[11px] text-sage-700">
                                {emp.designation}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          <div>{dept?.name ?? 'Unassigned'}</div>
                          {emp.subDepartment && (
                            <div className="text-[11px] text-sage-700">{emp.subDepartment}</div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-sage-800">
                          {ROLE_SHORT_LABELS[emp.role]}
                        </td>
                        <td className="px-3 py-3 text-xs text-sage-800">
                          <div>{manager ? manager.name : 'Top-Level'}</div>
                          <div className="tabular-nums text-[11px] text-sage-700">
                            {workload.open} open · {workload.overdue} overdue
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              emp.archived
                                ? 'bg-dusad-warm-100 text-[#9E470A]'
                                : emp.active
                                ? 'bg-dusad-green-100/80 text-dusad-green-700'
                                : 'bg-sage-300/70 text-sage-700'
                            }`}
                          >
                            {emp.archived ? 'Archived' : emp.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap pl-2 pr-4 py-3 text-right">
                          {(() => {
                            const items: RowActionItem[] = [
                              {
                                key: 'view',
                                label: 'View Profile',
                                icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
                                onSelect: () => setSelectedProfile(emp),
                              },
                            ];
                            if (canEdit) {
                              items.push({
                                key: 'edit',
                                label: 'Edit Employee',
                                icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                                onSelect: () => openEdit(emp),
                              });
                              if (onResetPassword && !emp.archived) {
                                items.push({
                                  key: 'reset-password',
                                  label: 'Reset Password',
                                  icon: <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />,
                                  testId: `emp-reset-pwd-btn-${emp.id}`,
                                  onSelect: () => onResetPassword(emp),
                                });
                              }
                              if (!emp.archived) {
                                items.push({
                                  key: 'toggle',
                                  label: emp.active ? 'Deactivate' : 'Reactivate',
                                  icon: emp.active ? (
                                    <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  ),
                                  tone: emp.active ? 'danger' : 'success',
                                  dividerBefore: true,
                                  onSelect: () => setPendingToggle(emp),
                                });
                              }
                              if (emp.archived && onRestoreEmployee) {
                                items.push({
                                  key: 'restore',
                                  label: 'Restore Employee',
                                  icon: <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />,
                                  tone: 'success',
                                  dividerBefore: true,
                                  testId: `emp-restore-btn-${emp.id}`,
                                  onSelect: () => setPendingRestore(emp),
                                });
                              } else if (!emp.archived && onArchiveEmployee) {
                                items.push({
                                  key: 'archive',
                                  label: 'Archive Employee',
                                  icon: <Archive className="h-3.5 w-3.5" aria-hidden="true" />,
                                  tone: 'warning',
                                  testId: `emp-archive-btn-${emp.id}`,
                                  onSelect: () => {
                                    setArchiveReason('');
                                    setPendingArchive(emp);
                                  },
                                });
                              }
                            }
                            return (
                              <RowActionsMenu
                                ariaLabel={`Actions for ${emp.name}`}
                                triggerTestId={`emp-actions-menu-${emp.id}`}
                                items={items}
                              />
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-sage-500/50 md:hidden">
              {filteredEmployees.map((emp) => {
                const dept = deptById.get(emp.departmentId);
                const manager = emp.managerId ? empById.get(emp.managerId) : undefined;
                return (
                  <li key={emp.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] tabular-nums text-sage-700">
                          {emp.employeeCode} · {ROLE_SHORT_LABELS[emp.role]}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedProfile(emp)}
                          className="mt-0.5 text-left text-sm font-semibold text-sage-900 hover:text-dusad-green-700"
                        >
                          {emp.name}
                        </button>
                        <p className="text-xs text-sage-800">{emp.designation}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          emp.archived
                            ? 'bg-dusad-warm-100 text-[#9E470A]'
                            : emp.active
                            ? 'bg-dusad-green-100/80 text-dusad-green-700'
                            : 'bg-sage-300/70 text-sage-700'
                        }`}
                      >
                        {emp.archived ? 'Archived' : emp.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-sage-800">
                      {dept?.name ?? 'Unassigned'}
                      {emp.subDepartment ? ` / ${emp.subDepartment}` : ''} · Manager:{' '}
                      {manager ? manager.name : 'Top-Level'}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => setSelectedProfile(emp)}
                      >
                        View Profile
                      </Button>
                      {canEdit && (
                        <RowActionsMenu
                          ariaLabel={`Actions for ${emp.name}`}
                          triggerLabel="Actions"
                          items={[
                            {
                              key: 'edit',
                              label: 'Edit Employee',
                              icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                              onSelect: () => openEdit(emp),
                            },
                            ...(onResetPassword && !emp.archived
                              ? [
                                  {
                                    key: 'reset-password',
                                    label: 'Reset Password',
                                    icon: <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />,
                                    testId: `emp-mobile-reset-pwd-btn-${emp.id}`,
                                    onSelect: () => onResetPassword(emp),
                                  },
                                ]
                              : []),
                            ...(!emp.archived
                              ? [
                                  {
                                    key: 'toggle',
                                    label: emp.active ? 'Deactivate' : 'Reactivate',
                                    icon: emp.active ? (
                                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    ),
                                    tone: (emp.active ? 'danger' : 'success') as 'danger' | 'success',
                                    dividerBefore: true,
                                    onSelect: () => setPendingToggle(emp),
                                  },
                                ]
                              : []),
                            ...(emp.archived && onRestoreEmployee
                              ? [
                                  {
                                    key: 'restore',
                                    label: 'Restore Employee',
                                    icon: <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />,
                                    tone: 'success' as const,
                                    dividerBefore: true,
                                    onSelect: () => setPendingRestore(emp),
                                  },
                                ]
                              : !emp.archived && onArchiveEmployee
                                ? [
                                    {
                                      key: 'archive',
                                      label: 'Archive Employee',
                                      icon: <Archive className="h-3.5 w-3.5" aria-hidden="true" />,
                                      tone: 'warning' as const,
                                      onSelect: () => {
                                        setArchiveReason('');
                                        setPendingArchive(emp);
                                      },
                                    },
                                  ]
                                : []),
                          ]}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Surface>

      {/* Profile Detail Modal */}
      {selectedProfile && profileWorkload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-profile-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-dusad-green-100/80 font-display text-sm font-semibold text-dusad-green-700">
                  {getInitials(selectedProfile.name)}
                </span>
                <div>
                  <h3 id="emp-profile-title" className="font-display text-lg font-semibold text-sage-900">
                    {selectedProfile.name}
                  </h3>
                  <p className="text-xs text-sage-700">
                    {selectedProfile.employeeCode} · {selectedProfile.designation} ·{' '}
                    <span
                      className={
                        selectedProfile.archived
                          ? 'font-medium text-[#9E470A]'
                          : selectedProfile.active
                          ? 'font-medium text-dusad-green-700'
                          : 'font-medium text-sage-700'
                      }
                    >
                      {selectedProfile.archived
                        ? 'Archived'
                        : selectedProfile.active
                        ? 'Active'
                        : 'Inactive'}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close profile"
                onClick={() => setSelectedProfile(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {selectedProfile.archived && (
              <div className="mt-4 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/70 px-3.5 py-2.5 text-xs text-[#7A3B08]">
                <p className="font-semibold">Archived Employee — New Task Assignments Blocked</p>
                <p className="mt-0.5">
                  Archived {selectedProfile.archivedAt ?? 'earlier'}
                  {selectedProfile.archivedByName ? ` by ${selectedProfile.archivedByName}` : ''}
                  {selectedProfile.archiveReason ? ` · Reason: ${selectedProfile.archiveReason}` : ''}
                  . All historical tasks, approvals, and reports remain preserved.
                </p>
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-sage-500/60 bg-sage-100/80 p-3.5 text-center sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-sage-700">Open</p>
                <p className="font-display text-lg font-semibold tabular-nums text-sage-900">
                  {profileWorkload.open}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-sage-700">Review</p>
                <p className="font-display text-lg font-semibold tabular-nums text-dusad-warm-700">
                  {profileWorkload.underReview}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-sage-700">Overdue</p>
                <p className="font-display text-lg font-semibold tabular-nums text-status-danger">
                  {profileWorkload.overdue}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-sage-700">Completed</p>
                <p className="font-display text-lg font-semibold tabular-nums text-dusad-green-700">
                  {profileWorkload.completed}
                </p>
              </div>
            </div>

            <dl className="mt-5 divide-y divide-sage-500/50 text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-sage-700">Login ID</dt>
                <dd className="text-right font-mono text-xs font-semibold text-sage-900">
                  {selectedProfile.loginId || selectedProfile.employeeCode}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-sage-700">Department</dt>
                <dd className="text-right font-medium text-sage-900">
                  {deptById.get(selectedProfile.departmentId)?.name ?? 'Unassigned'}
                  {selectedProfile.subDepartment ? ` / ${selectedProfile.subDepartment}` : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-sage-700">Simulated Role</dt>
                <dd className="text-right font-medium text-sage-900">
                  {ROLE_SHORT_LABELS[selectedProfile.role]}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-sage-700">Reporting Manager</dt>
                <dd className="text-right font-medium text-sage-900">
                  {selectedProfile.managerId
                    ? empById.get(selectedProfile.managerId)?.name ?? 'Unknown'
                    : 'Top-Level (No Manager)'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-sage-700">Team Leader</dt>
                <dd className="text-right font-medium text-sage-900">
                  {selectedProfile.teamLeaderId
                    ? empById.get(selectedProfile.teamLeaderId)?.name ?? 'Unknown'
                    : 'Not assigned'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="flex items-center gap-1.5 text-sage-700">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Email
                </dt>
                <dd className="text-right font-mono text-xs text-sage-800">
                  {selectedProfile.email}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="flex items-center gap-1.5 text-sage-700">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Phone
                </dt>
                <dd className="text-right font-mono text-xs tabular-nums text-sage-800">
                  {selectedProfile.phone}
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-sage-700">
                  Direct Reports ({profileReports.length})
                </dt>
                <dd className="mt-1.5 text-xs text-sage-800">
                  {profileReports.length === 0
                    ? 'No employees currently report directly to this person.'
                    : profileReports.map((r) => r.name).join(' · ')}
                </dd>
              </div>
              <div className="py-2.5" data-testid="emp-transfer-history">
                <dt className="flex items-center gap-1.5 text-sage-700">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  Department Transfer History ({selectedProfile.departmentTransferHistory?.length ?? 0})
                </dt>
                <dd className="mt-2">
                  {!selectedProfile.departmentTransferHistory ||
                  selectedProfile.departmentTransferHistory.length === 0 ? (
                    <p className="text-xs text-sage-700">
                      No department transfers recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedProfile.departmentTransferHistory.map((trn) => (
                        <li
                          key={trn.id}
                          className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3 py-2 text-xs text-sage-800"
                        >
                          <p className="font-medium text-sage-900">
                            {trn.fromDepartmentName}
                            {trn.fromSubDepartment ? ` / ${trn.fromSubDepartment}` : ''} →{' '}
                            {trn.toDepartmentName}
                            {trn.toSubDepartment ? ` / ${trn.toSubDepartment}` : ''}
                          </p>
                          <p className="mt-0.5 text-[11px] text-sage-700">
                            {trn.transferredAt} · By {trn.transferredByName} ·{' '}
                            {trn.preservedTotalTasks} task(s) ({trn.preservedOpenTasks} open) preserved
                          </p>
                          {trn.reason && (
                            <p className="mt-0.5 text-[11px] text-sage-800">
                              Reason: {trn.reason}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setSelectedProfile(null)}>
                Close
              </Button>
              {canEdit && onResetPassword && !selectedProfile.archived && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    const target = selectedProfile;
                    setSelectedProfile(null);
                    onResetPassword(target);
                  }}
                >
                  Reset Password
                </Button>
              )}
              {canEdit && (
                <Button variant="primary" size="sm" onClick={() => openEdit(selectedProfile)}>
                  Edit Profile
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Employee Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSubmit}
            noValidate
            className="anim-modal-enter max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="emp-modal-title" className="font-display text-lg font-semibold text-sage-900">
                  {editing ? `Edit Employee ${editing.employeeCode}` : 'Add Employee'}
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  Saved in local browser storage with role and reporting structure.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setFormOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                id="emp-code"
                label="Employee Code"
                required
                value={form.employeeCode}
                error={errors.employeeCode}
                onChange={(e) => {
                  setForm((p) => ({ ...p, employeeCode: e.target.value }));
                  if (errors.employeeCode) setErrors((prev) => ({ ...prev, employeeCode: undefined }));
                }}
                placeholder="DEMO-011"
              />
              <TextInput
                id="emp-name"
                label="Full Name"
                required
                value={form.name}
                error={errors.name}
                onChange={(e) => {
                  setForm((p) => ({ ...p, name: e.target.value }));
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="e.g. Kiran Patel (Demo)"
              />
              <TextInput
                id="emp-email"
                label="Contact Email (Optional)"
                type="email"
                value={form.email}
                error={errors.email}
                onChange={(e) => {
                  setForm((p) => ({ ...p, email: e.target.value }));
                  if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                }}
                placeholder="Optional — notifications only"
              />
              <TextInput
                id="emp-phone"
                label="Phone Number"
                type="tel"
                required
                value={form.phone}
                error={errors.phone}
                onChange={(e) => {
                  setForm((p) => ({ ...p, phone: e.target.value }));
                  if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                placeholder="9800000111"
              />
              <SelectInput
                id="emp-dept"
                label="Department"
                required
                value={form.departmentId}
                error={errors.departmentId}
                onChange={(e) => {
                  setForm((p) => ({ ...p, departmentId: e.target.value, subDepartment: '' }));
                  if (errors.departmentId) setErrors((prev) => ({ ...prev, departmentId: undefined }));
                }}
                options={selectableFormDepts.map((d) => ({
                  value: d.id,
                  label: d.active ? d.name : `${d.name} (Restricted — historical)`,
                }))}
              />
              {subDeptOptions.length > 0 ? (
                <SelectInput
                  id="emp-subdept"
                  label="Sub-Department"
                  value={form.subDepartment}
                  error={errors.subDepartment}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, subDepartment: e.target.value }));
                    if (errors.subDepartment) setErrors((prev) => ({ ...prev, subDepartment: undefined }));
                  }}
                  options={[
                    { value: '', label: 'None / General' },
                    ...subDeptOptions.map((s) => ({
                      value: s.name,
                      label: s.active ? s.name : `${s.name} (Restricted — historical)`,
                    })),
                  ]}
                />
              ) : (
                <TextInput
                  id="emp-designation"
                  label="Designation"
                  required
                  value={form.designation}
                  error={errors.designation}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, designation: e.target.value }));
                    if (errors.designation) setErrors((prev) => ({ ...prev, designation: undefined }));
                  }}
                  placeholder="e.g. Quality Executive (Sample)"
                />
              )}

              {subDeptOptions.length > 0 && (
                <TextInput
                  id="emp-designation"
                  label="Designation"
                  required
                  value={form.designation}
                  error={errors.designation}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, designation: e.target.value }));
                    if (errors.designation) setErrors((prev) => ({ ...prev, designation: undefined }));
                  }}
                  placeholder="e.g. GST Analyst (Sample)"
                />
              )}

              <SelectInput
                id="emp-role"
                label="Simulated Role"
                required
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                options={ROLE_OPTIONS}
              />

              <SelectInput
                id="emp-manager"
                label="Reporting Manager"
                value={form.managerId}
                error={errors.managerId}
                helperText="Self and direct/indirect reports are disabled to prevent circular loops."
                onChange={(e) => {
                  setForm((p) => ({ ...p, managerId: e.target.value }));
                  if (errors.managerId) setErrors((prev) => ({ ...prev, managerId: undefined }));
                }}
                options={[
                  { value: '', label: 'Top-Level (No Manager)' },
                  ...dataset.employees
                    .filter((e) => !invalidManagerIds.has(e.id))
                    .map((e) => ({
                      value: e.id,
                      label: `${e.name} — ${deptById.get(e.departmentId)?.name ?? ''}`,
                    })),
                ]}
              />

              <SelectInput
                id="emp-tl"
                label="Team Leader (Optional)"
                value={form.teamLeaderId}
                error={errors.teamLeaderId}
                onChange={(e) => {
                  setForm((p) => ({ ...p, teamLeaderId: e.target.value }));
                  if (errors.teamLeaderId) setErrors((prev) => ({ ...prev, teamLeaderId: undefined }));
                }}
                options={[
                  { value: '', label: 'None' },
                  ...dataset.employees
                    .filter((e) => e.id !== editing?.id)
                    .map((e) => ({ value: e.id, label: e.name })),
                ]}
              />
            </div>

            {editing && isEditingTransfer && editingTransferImpact && (
              <div
                data-testid="emp-transfer-impact-banner"
                className="mt-4 space-y-3 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/65 p-3.5 text-xs text-[#7A3B08]"
              >
                <div>
                  <p className="font-semibold text-sage-900">
                    Department transfer detected — historical records stay preserved
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Moving from{' '}
                    <span className="font-medium">
                      {deptById.get(editing.departmentId)?.name ?? editing.departmentId}
                      {editing.subDepartment ? ` / ${editing.subDepartment}` : ''}
                    </span>{' '}
                    to{' '}
                    <span className="font-medium">
                      {deptById.get(form.departmentId)?.name ?? form.departmentId}
                      {form.subDepartment ? ` / ${form.subDepartment}` : ''}
                    </span>
                    . {editingTransferImpact.totalTasks} existing task(s) (
                    {editingTransferImpact.openTasks} open, {editingTransferImpact.completedTasks}{' '}
                    completed) stay linked to their original department. Department-scoped access
                    updates immediately.
                  </p>
                </div>
                <TextInput
                  id="emp-transfer-reason"
                  label="Transfer Reason (Optional)"
                  value={form.transferReason ?? ''}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, transferReason: e.target.value }))
                  }
                  placeholder="e.g. Shift reallocation or role rotation"
                />
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {editing ? 'Save Changes' : 'Create Employee'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Deactivate / Reactivate Confirmation Modal */}
      {pendingToggle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-toggle-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="emp-toggle-title" className="font-display text-lg font-semibold text-sage-900">
              {pendingToggle.active ? 'Deactivate' : 'Reactivate'} {pendingToggle.name}?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              {pendingToggle.active
                ? 'Existing tasks, comments, and reporting links stay preserved for history. You can reactivate this employee anytime.'
                : 'This employee will return to active status across directories and reporting warnings.'}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingToggle(null)}>
                Cancel
              </Button>
              <Button
                variant={pendingToggle.active ? 'danger' : 'primary'}
                size="sm"
                onClick={() => {
                  onToggleEmployeeActive(pendingToggle.id);
                  setPendingToggle(null);
                }}
              >
                {pendingToggle.active ? 'Confirm Deactivate' : 'Confirm Reactivate'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Archive Employee Confirmation Modal */}
      {pendingArchive && onArchiveEmployee && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-archive-title"
          data-testid="emp-archive-modal"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="emp-archive-title" className="font-display text-lg font-semibold text-sage-900">
              Archive {pendingArchive.name}?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              This safely archives {pendingArchive.name} ({pendingArchive.employeeCode}). Their
              record, task history, approvals, reports, and activity logs stay preserved, and they
              will be blocked from receiving new task assignments until restored.
            </p>
            <label
              htmlFor="emp-archive-reason"
              className="mt-4 block text-xs font-semibold text-sage-800"
            >
              Archive Reason (Optional)
            </label>
            <textarea
              id="emp-archive-reason"
              rows={2}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="e.g. Resigned, transferred, or seasonal contract completed..."
              className="mt-1.5 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingArchive(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                data-testid="emp-confirm-archive-btn"
                onClick={() => {
                  const ok = onArchiveEmployee(pendingArchive.id, archiveReason.trim() || undefined);
                  if (ok) {
                    setPendingArchive(null);
                    setArchiveReason('');
                  }
                }}
              >
                Confirm Archive
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Archived Employee Confirmation Modal */}
      {pendingRestore && onRestoreEmployee && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-restore-title"
          data-testid="emp-restore-modal"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="emp-restore-title" className="font-display text-lg font-semibold text-sage-900">
              Restore {pendingRestore.name}?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              {pendingRestore.name} will return to Active status and become eligible for new task
              assignments again. Prior archive details remain logged in Activity History.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPendingRestore(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                data-testid="emp-confirm-restore-btn"
                onClick={() => {
                  const ok = onRestoreEmployee(pendingRestore.id);
                  if (ok) {
                    setPendingRestore(null);
                  }
                }}
              >
                Confirm Restore
              </Button>
            </div>
          </div>
        </div>
      )}

      {onImportEmployees && (
        <EmployeeImportModal
          open={importOpen}
          dataset={dataset}
          onClose={() => setImportOpen(false)}
          onImport={onImportEmployees}
        />
      )}
    </div>
  );
}
