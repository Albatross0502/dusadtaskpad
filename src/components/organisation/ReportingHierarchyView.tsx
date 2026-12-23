import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  GitBranch,
  ListTree,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import type { DemoDataset, EmployeeRecord, UserRole } from '../../types/domain';
import { ROLE_SHORT_LABELS } from '../../constants/demoUsers';
import {
  buildHierarchyForest,
  canManageOrganisation,
  getHierarchyStats,
  getInvalidManagerIds,
  type HierarchyNode,
} from '../../utils/organisation';
import { Button } from '../ui/Button';
import { SelectInput } from '../ui/FormField';
import { useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface ReportingHierarchyViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  canManage?: boolean;
  onUpdateReporting: (
    employeeId: string,
    managerId: string | null,
    teamLeaderId: string | null
  ) => boolean;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/\(Demo\)/gi, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function collectAllIds(nodes: HierarchyNode[], out: Set<string> = new Set()): Set<string> {
  for (const node of nodes) {
    if (node.children.length > 0) {
      out.add(node.employee.id);
      collectAllIds(node.children, out);
    }
  }
  return out;
}

export function ReportingHierarchyView({
  dataset,
  currentRole,
  canManage,
  onUpdateReporting,
}: ReportingHierarchyViewProps) {
  const canEdit = canManage ?? canManageOrganisation(currentRole);

  const [viewMode, setViewMode] = useState<'chart' | 'tree'>('tree');
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const [editingEmp, setEditingEmp] = useState<EmployeeRecord | null>(null);
  const [selectedManagerId, setSelectedManagerId] = useState('');
  const [selectedTeamLeaderId, setSelectedTeamLeaderId] = useState('');

  useEscapeKey(Boolean(editingEmp), () => setEditingEmp(null));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!canEdit) {
      setEditingEmp(null);
      setFormError(null);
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

  const forest = useMemo(
    () => buildHierarchyForest(dataset.employees),
    [dataset.employees]
  );
  const stats = useMemo(
    () => getHierarchyStats(dataset.employees),
    [dataset.employees]
  );

  const invalidManagerIds = useMemo(
    () =>
      editingEmp
        ? getInvalidManagerIds(dataset.employees, editingEmp.id)
        : new Set<string>(),
    [dataset.employees, editingEmp]
  );

  const effectiveDepartmentFilter =
    departmentFilter !== 'All' && deptById.has(departmentFilter)
      ? departmentFilter
      : 'All';

  const needle = searchQuery.trim().toLowerCase();
  const hasFilter = Boolean(needle) || effectiveDepartmentFilter !== 'All';

  function isMatch(emp: EmployeeRecord): boolean {
    if (effectiveDepartmentFilter !== 'All' && emp.departmentId !== effectiveDepartmentFilter) {
      return false;
    }
    if (!needle) {
      return true;
    }
    const deptName = deptById.get(emp.departmentId)?.name ?? '';
    return (
      emp.name.toLowerCase().includes(needle) ||
      emp.employeeCode.toLowerCase().includes(needle) ||
      emp.designation.toLowerCase().includes(needle) ||
      deptName.toLowerCase().includes(needle)
    );
  }

  const matchCount = useMemo(() => {
    if (!hasFilter) {
      return dataset.employees.length;
    }
    return dataset.employees.filter((emp) => isMatch(emp)).length;
  }, [dataset.employees, hasFilter, effectiveDepartmentFilter, needle, deptById]);

  function toggleCollapse(empId: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) {
        next.delete(empId);
      } else {
        next.add(empId);
      }
      return next;
    });
  }

  function expandAll() {
    setCollapsedIds(new Set());
  }

  function collapseBranches() {
    const allBranchIds = collectAllIds(forest);
    // Keep top-level roots expanded so the tree stays readable
    for (const root of forest) {
      allBranchIds.delete(root.employee.id);
    }
    setCollapsedIds(allBranchIds);
  }

  function openEditReporting(emp: EmployeeRecord) {
    setEditingEmp(emp);
    setSelectedManagerId(emp.managerId ?? '');
    setSelectedTeamLeaderId(emp.teamLeaderId ?? '');
    setFormError(null);
  }

  function handleSaveReporting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingEmp) {
      return;
    }
    if (selectedManagerId && invalidManagerIds.has(selectedManagerId)) {
      setFormError('Cannot assign this manager because it creates a circular reporting loop.');
      return;
    }
    if (selectedTeamLeaderId && selectedTeamLeaderId === editingEmp.id) {
      setFormError('An employee cannot be their own team leader.');
      return;
    }
    const ok = onUpdateReporting(
      editingEmp.id,
      selectedManagerId || null,
      selectedTeamLeaderId || null
    );
    if (ok) {
      setEditingEmp(null);
      setFormError(null);
    }
  }

  function renderNodeCard(node: HierarchyNode, compact = false) {
    const emp = node.employee;
    const dept = deptById.get(emp.departmentId);
    const teamLead = emp.teamLeaderId ? empById.get(emp.teamLeaderId) : undefined;
    const matched = hasFilter ? isMatch(emp) : true;
    const isCollapsed = collapsedIds.has(emp.id);

    return (
      <div
        data-employee-id={emp.id}
        className={`rounded-xl border bg-white text-left transition-colors ${
          compact ? 'w-full p-3.5' : 'w-64 shrink-0 p-3.5'
        } ${
          hasFilter && matched
            ? 'border-brand-green bg-dusad-green-100/40'
            : hasFilter && !matched
            ? 'border-sage-500/40 opacity-55'
            : emp.active
            ? 'border-sage-500/80 hover:border-brand-green/60'
            : 'border-sage-500/70 bg-sage-100/80 opacity-80'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-semibold ${
                node.depth === 0
                  ? 'bg-dusad-green-900 text-white'
                  : 'bg-dusad-green-100/80 text-dusad-green-700'
              }`}
            >
              {getInitials(emp.name)}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug text-sage-900">
                {emp.name}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-sage-700">
                {ROLE_SHORT_LABELS[emp.role]} ·{' '}
                <span className="whitespace-nowrap">{emp.employeeCode}</span>
              </p>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              aria-label={`Edit reporting for ${emp.name}`}
              onClick={() => openEditReporting(emp)}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70 hover:text-sage-900"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <p className="mt-2 text-xs leading-snug text-sage-800">{emp.designation}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-sage-700">
          {dept?.name ?? 'Unassigned'}
          {emp.subDepartment ? ` / ${emp.subDepartment}` : ''}
        </p>

        {teamLead && (
          <p className="mt-1 text-[11px] text-sage-700">
            Team Lead: <span className="text-sage-800">{teamLead.name}</span>
          </p>
        )}

        {(node.isOrphanRoot || node.hasInactiveManager || !emp.active) && (
          <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-dusad-warm-700">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {!emp.active
                ? 'Inactive employee'
                : node.isOrphanRoot
                ? 'Manager missing — reassign'
                : 'Reports to inactive manager'}
            </span>
          </div>
        )}

        {node.children.length > 0 && (
          <div className="mt-2.5 flex items-center justify-between border-t border-sage-500/50 pt-2">
            <span className="text-[11px] tabular-nums text-sage-700">
              {node.children.length} direct {node.children.length === 1 ? 'report' : 'reports'}
            </span>
            <button
              type="button"
              aria-expanded={!isCollapsed}
              aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} reports under ${emp.name}`}
              onClick={() => toggleCollapse(emp.id)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-dusad-green-700 hover:bg-dusad-green-100/80"
            >
              {isCollapsed ? (
                <>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Expand</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  }

  function renderChartBranch(
    node: HierarchyNode,
    connector?: { isOnly: boolean; isFirst: boolean; isLast: boolean }
  ) {
    const isCollapsed = collapsedIds.has(node.employee.id);
    const hasChildren = node.children.length > 0 && !isCollapsed;

    return (
      <li
        key={node.employee.id}
        className={`relative flex flex-col items-center px-2 ${connector ? 'pt-5' : ''}`}
      >
        {connector && !connector.isOnly && (
          <div
            aria-hidden="true"
            className={`absolute top-0 h-px bg-sage-500 ${
              connector.isFirst
                ? 'left-1/2 right-0'
                : connector.isLast
                ? 'left-0 right-1/2'
                : 'left-0 right-0'
            }`}
          />
        )}
        {connector && (
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-0 h-5 w-px -translate-x-1/2 bg-sage-500"
          />
        )}
        {renderNodeCard(node, false)}
        {hasChildren && (
          <div className="flex flex-col items-center">
            <div className="h-5 w-px bg-sage-500" aria-hidden="true" />
            <ul className="relative flex items-start justify-center">
              {node.children.map((child, idx) =>
                renderChartBranch(child, {
                  isOnly: node.children.length === 1,
                  isFirst: idx === 0,
                  isLast: idx === node.children.length - 1,
                })
              )}
            </ul>
          </div>
        )}
      </li>
    );
  }

  function renderTreeBranch(node: HierarchyNode, isChild = false) {
    const isCollapsed = collapsedIds.has(node.employee.id);
    const hasChildren = node.children.length > 0 && !isCollapsed;

    return (
      <li key={node.employee.id} className="relative flex flex-col gap-2.5">
        {isChild && (
          <span
            aria-hidden="true"
            className="absolute -left-5 top-7 h-px w-5 bg-sage-500"
          />
        )}
        {renderNodeCard(node, true)}
        {hasChildren && (
          <ul className="ml-5 flex flex-col gap-2.5 border-l border-sage-500 pl-5">
            {node.children.map((child) => renderTreeBranch(child, true))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-dusad-green-700">
            {stats.totalActive} active · {stats.maxDepth} levels · {stats.rootCount}{' '}
            {stats.rootCount === 1 ? 'root' : 'roots'}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Reporting Hierarchy
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Visual organisation structure with cycle-safe editable reporting lines.
            {!canEdit && ' Read-only view for your current demonstration role.'}
          </p>
        </div>

        {/* Desktop View Mode Toggle */}
        <div className="hidden items-center gap-1 self-start rounded-lg bg-sage-300/70 p-1 md:inline-flex sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('chart')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'chart'
                ? 'bg-white text-dusad-green-700 shadow-xs'
                : 'text-sage-800 hover:text-sage-900'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Chart View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'tree'
                ? 'bg-white text-dusad-green-700 shadow-xs'
                : 'text-sage-800 hover:text-sage-900'
            }`}
          >
            <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tree View</span>
          </button>
        </div>
      </div>

      {/* Integrity Warnings */}
      {(stats.orphanCount > 0 || stats.inactiveManagerCount > 0) && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-4 py-3 text-sm text-[#7A3B08]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Hierarchy check found{' '}
            {stats.orphanCount > 0 && (
              <span className="font-semibold">
                {stats.orphanCount} employee{stats.orphanCount === 1 ? '' : 's'} with a missing manager
              </span>
            )}
            {stats.orphanCount > 0 && stats.inactiveManagerCount > 0 && ' and '}
            {stats.inactiveManagerCount > 0 && (
              <span className="font-semibold">
                {stats.inactiveManagerCount} active employee
                {stats.inactiveManagerCount === 1 ? '' : 's'} reporting to an inactive manager
              </span>
            )}
            . Reassign reporting lines using the edit icon on flagged cards.
          </p>
        </div>
      )}

      {/* Search & Controls */}
      <Surface className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative">
              <label htmlFor="org-search" className="sr-only">
                Highlight employee in hierarchy
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="org-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Highlight employee, code, or role…"
                className="min-h-10 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <label htmlFor="org-dept-filter" className="sr-only">
              Highlight department in hierarchy
            </label>
            <select
              id="org-dept-filter"
              value={effectiveDepartmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">All Departments (Full Tree)</option>
              {dataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  Highlight: {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" size="sm" onClick={expandAll}>
              Expand All
            </Button>
            <Button variant="secondary" size="sm" onClick={collapseBranches}>
              Collapse Branches
            </Button>
          </div>
        </div>

        {hasFilter && (
          <div className="mt-3 flex items-center justify-between border-t border-sage-500/60 pt-3 text-xs text-sage-700">
            <span>
              {matchCount} {matchCount === 1 ? 'employee' : 'employees'} highlighted
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDepartmentFilter('All');
              }}
              className="font-medium text-dusad-green-700 hover:underline"
            >
              Clear highlight
            </button>
          </div>
        )}
      </Surface>

      {/* Hierarchy Canvas */}
      <Surface className="p-5">
        {forest.length === 0 ? (
          <EmptyState
            title="No employees in hierarchy"
            description="Add sample employees in the Employee Directory to populate the reporting tree."
          />
        ) : (
          <>
            {/* Desktop Chart View */}
            <div className={viewMode === 'chart' ? 'hidden md:block' : 'hidden'}>
              <p className="mb-3 text-xs text-sage-700">
                Scroll horizontally inside this panel if wide branches extend past your screen width.
              </p>
              <div className="overflow-x-auto pb-4">
                <ul className="flex w-max min-w-full items-start justify-center gap-6 px-4 pt-2">
                  {forest.map((root) => renderChartBranch(root))}
                </ul>
              </div>
            </div>

            {/* Desktop Tree View */}
            <div className={viewMode === 'tree' ? 'hidden md:block' : 'hidden'}>
              <ul className="flex flex-col gap-3">
                {forest.map((root) => renderTreeBranch(root, false))}
              </ul>
            </div>

            {/* Mobile Always Uses Clean Vertical Indented Tree */}
            <div className="md:hidden">
              <ul className="flex flex-col gap-3">
                {forest.map((root) => renderTreeBranch(root, false))}
              </ul>
            </div>
          </>
        )}
      </Surface>

      {/* Edit Reporting Relationship Modal */}
      {editingEmp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rep-modal-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={handleSaveReporting}
            noValidate
            className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="rep-modal-title" className="font-display text-lg font-semibold text-sage-900">
                  Edit Reporting Line
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {editingEmp.name} ({editingEmp.employeeCode})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingEmp(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-4">
              <SelectInput
                id="rep-manager"
                label="Reports To (Direct Manager)"
                value={selectedManagerId}
                error={formError}
                helperText="This employee and everyone reporting beneath them are excluded to prevent circular loops."
                onChange={(e) => {
                  setSelectedManagerId(e.target.value);
                  setFormError(null);
                }}
                options={[
                  { value: '', label: 'Top-Level (No Manager)' },
                  ...dataset.employees
                    .filter((e) => !invalidManagerIds.has(e.id))
                    .map((e) => ({
                      value: e.id,
                      label: `${e.name} — ${deptById.get(e.departmentId)?.name ?? ''}${
                        e.active ? '' : ' (Inactive)'
                      }`,
                    })),
                ]}
              />

              <SelectInput
                id="rep-tl"
                label="Team Leader (Optional)"
                value={selectedTeamLeaderId}
                onChange={(e) => {
                  setSelectedTeamLeaderId(e.target.value);
                  setFormError(null);
                }}
                options={[
                  { value: '', label: 'None' },
                  ...dataset.employees
                    .filter((e) => e.id !== editingEmp.id)
                    .map((e) => ({
                      value: e.id,
                      label: `${e.name}${e.active ? '' : ' (Inactive)'}`,
                    })),
                ]}
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditingEmp(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save Reporting Line
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
