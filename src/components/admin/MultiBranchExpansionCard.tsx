import { useMemo, useState } from 'react';
import { Building, GitBranch, Plus, ShieldCheck } from 'lucide-react';
import type { DemoDataset, UserRole } from '../../types/domain';
import {
  buildBranchSummaryReports,
  canAdministerCrossBranch,
  CAPACITY_TARGETS,
  loadBranches,
  saveBranches,
  validateBranchRecord,
  validateOrgWideUniquenessAcrossBranches,
  type BranchRecord,
} from '../../utils/branches';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface MultiBranchExpansionCardProps {
  dataset: DemoDataset;
  currentRole?: UserRole;
  onBranchAdded?: (branch: BranchRecord) => void;
}

export function MultiBranchExpansionCard({
  dataset,
  currentRole,
  onBranchAdded,
}: MultiBranchExpansionCardProps) {
  const [branches, setBranches] = useState<BranchRecord[]>(() => loadBranches());
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canManage = currentRole ? canAdministerCrossBranch(currentRole) : false;

  const reports = useMemo(
    () =>
      buildBranchSummaryReports(
        branches,
        dataset.departments,
        dataset.employees,
        dataset.tasks
      ),
    [branches, dataset.departments, dataset.employees, dataset.tasks]
  );

  const uniqueness = useMemo(
    () => validateOrgWideUniquenessAcrossBranches(dataset.employees, dataset.tasks),
    [dataset.employees, dataset.tasks]
  );

  function handleAddBranch() {
    setSuccess(null);
    const check = validateBranchRecord({ code, name, city }, branches);
    if (!check.valid) {
      setError(check.error ?? 'Could not add branch.');
      return;
    }
    const cleanCode = code.trim().toUpperCase();
    const newBranch: BranchRecord = {
      id: `br-${cleanCode.toLowerCase()}`,
      code: cleanCode,
      name: name.trim(),
      city: city.trim(),
      active: true,
      isPrimary: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const next = [...branches, newBranch];
    setBranches(next);
    saveBranches(next);
    setCode('');
    setName('');
    setCity('');
    setError(null);
    setSuccess(`Added branch "${newBranch.name}" (${newBranch.code}).`);
    onBranchAdded?.(newBranch);
  }

  return (
    <Surface className="p-5" data-testid="multi-branch-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Future Expansion &amp; Scale Readiness
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <GitBranch className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Multi-Branch Architecture &amp; Capacity Targets
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Supports 150 active employees initially and scales to 500 employees across future
            branches with zero redesign. Employee and Task IDs stay globally unique across all
            locations.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-brand-green/35 bg-dusad-green-100/70 px-2.5 py-1 text-[11px] font-semibold text-dusad-green-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {uniqueness.unique ? 'Org-Wide IDs Unique' : 'ID Collision Detected'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Initial Capacity</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-sage-900">
            {CAPACITY_TARGETS.initialEmployees}
          </p>
          <p className="text-[11px] text-sage-600">simultaneous users</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Scale-Ready Target</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {CAPACITY_TARGETS.futureEmployees}
          </p>
          <p className="text-[11px] text-sage-600">employees ready</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Daily Task Volume</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-sage-900">
            {CAPACITY_TARGETS.dailyTasks}
          </p>
          <p className="text-[11px] text-sage-600">tasks / day target</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Active Branches</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {branches.length}
          </p>
          <p className="text-[11px] text-sage-600">isolation verified locally</p>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-sage-400/60">
        <div className="flex flex-col gap-1 bg-sage-100 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
            <Building className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            Branch Directory &amp; Level Reporting
          </span>
          <span className="text-[11px] text-sage-600">
            Cross-branch access: Director &amp; Super Admin only
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-t border-sage-300/70 bg-sage-50 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
              <tr>
                <th className="px-3 py-2">Branch</th>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Depts</th>
                <th className="px-3 py-2">Staff</th>
                <th className="px-3 py-2">Open</th>
                <th className="px-3 py-2">Completed</th>
                <th className="px-3 py-2">Closed But Incomplete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/70">
              {reports.map((row) => (
                <tr key={row.branchId}>
                  <td className="px-3 py-2 font-medium text-sage-900">
                    {row.name}
                    {row.isPrimary && (
                      <span className="ml-2 rounded bg-dusad-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-dusad-green-800">
                        Primary
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-sage-800">{row.code}</td>
                  <td className="px-3 py-2 text-sage-700">{row.city}</td>
                  <td className="px-3 py-2 font-mono text-sage-800">{row.departmentCount}</td>
                  <td className="px-3 py-2 font-mono text-sage-800">{row.employeeCount}</td>
                  <td className="px-3 py-2 font-mono text-dusad-warm-700">{row.openTaskCount}</td>
                  <td className="px-3 py-2 font-mono text-dusad-green-700">
                    {row.completedTaskCount}
                  </td>
                  <td className="px-3 py-2 font-mono text-status-danger">
                    {row.closedIncompleteCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {canManage && (
        <div className="mt-4 rounded-xl border border-sage-400/70 bg-sage-50/60 p-4">
          <p className="text-xs font-semibold text-sage-900">Register Future Branch Location</p>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              placeholder="Code (e.g. JPR2)"
              aria-label="Branch code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
            <input
              type="text"
              placeholder="Branch name"
              aria-label="Branch name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20 sm:col-span-2"
            />
            <input
              type="text"
              placeholder="City / Location"
              aria-label="Branch city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
              {error}
            </p>
          )}
          {success && (
            <p role="status" className="mt-2 text-xs font-medium text-dusad-green-800">
              {success}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-sage-600">
              Local registry preview — live cloud isolation and 150–500 user load test pending cutover.
            </p>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleAddBranch}
            >
              Add Branch
            </Button>
          </div>
        </div>
      )}
    </Surface>
  );
}
