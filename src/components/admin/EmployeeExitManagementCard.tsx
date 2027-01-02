import { useMemo, useState } from 'react';
import { ArchiveRestore, ShieldAlert, UserMinus } from 'lucide-react';
import type { DemoDataset, DemoUser, EmployeeRecord } from '../../types/domain';
import {
  buildFormerEmployeeReportRows,
  getPendingTasksForEmployee,
  isExitManagerRole,
} from '../../utils/employeeExit';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface EmployeeExitManagementCardProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
  todayIso: string;
  onProcessExit: (input: {
    employeeId: string;
    exitDate: string;
    reason: string;
    reassignToEmployeeId?: string | null;
  }) => { ok: boolean; error?: string };
  onReactivate: (employeeId: string) => { ok: boolean; error?: string };
}

export function EmployeeExitManagementCard({
  dataset,
  currentUser,
  todayIso,
  onProcessExit,
  onReactivate,
}: EmployeeExitManagementCardProps) {
  const allowed = isExitManagerRole(currentUser.role);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [exitDate, setExitDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [reassignToEmployeeId, setReassignToEmployeeId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeCandidates = useMemo(
    () =>
      dataset.employees.filter(
        (e) => e.active && !e.archived && e.id !== currentUser.id
      ),
    [dataset.employees, currentUser.id]
  );

  const selectedPendingTasks = useMemo(
    () =>
      selectedEmployeeId
        ? getPendingTasksForEmployee(dataset.tasks, selectedEmployeeId)
        : [],
    [dataset.tasks, selectedEmployeeId]
  );

  const reassignOptions = useMemo(
    () =>
      dataset.employees.filter(
        (e) => e.active && !e.archived && e.id !== selectedEmployeeId
      ),
    [dataset.employees, selectedEmployeeId]
  );

  const formerRows = useMemo(
    () => buildFormerEmployeeReportRows(dataset),
    [dataset]
  );

  if (!allowed) return null;

  function handleExitSubmit() {
    setError(null);
    if (!selectedEmployeeId) {
      setError('Select an employee to process exit / deactivation.');
      return;
    }
    const result = onProcessExit({
      employeeId: selectedEmployeeId,
      exitDate,
      reason,
      reassignToEmployeeId: reassignToEmployeeId || null,
    });
    if (!result.ok) {
      setError(result.error ?? 'Could not complete employee exit.');
      return;
    }
    setSelectedEmployeeId('');
    setReason('');
    setReassignToEmployeeId('');
  }

  return (
    <Surface className="p-5" data-testid="employee-exit-card">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Employee Lifecycle &amp; Retention
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <UserMinus className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
            Employee Exit Management
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Safely deactivate departing employees, reassign pending tasks, and preserve complete
            department, reporting, task, and report history. Permanent deletion is disabled.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sage-400 bg-sage-100 px-2.5 py-1 text-[11px] font-semibold text-sage-800">
          {formerRows.length} former employee{formerRows.length === 1 ? '' : 's'} preserved
        </span>
      </div>

      {/* Exit Form */}
      <div className="mt-4 rounded-xl border border-sage-400/70 bg-sage-50/60 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="exit-employee-select"
              className="block text-xs font-semibold text-sage-800"
            >
              Employee Leaving
            </label>
            <select
              id="exit-employee-select"
              value={selectedEmployeeId}
              onChange={(e) => {
                setSelectedEmployeeId(e.target.value);
                setReassignToEmployeeId('');
                setError(null);
              }}
              className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="">Select active employee...</option>
              {activeCandidates.map((emp: EmployeeRecord) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="exit-date-input"
              className="block text-xs font-semibold text-sage-800"
            >
              Exit Date
            </label>
            <input
              id="exit-date-input"
              type="date"
              value={exitDate}
              onChange={(e) => setExitDate(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <div>
            <label
              htmlFor="exit-reason-input"
              className="block text-xs font-semibold text-sage-800"
            >
              Deactivation Reason *
            </label>
            <input
              id="exit-reason-input"
              type="text"
              placeholder="e.g. Resignation, End of contract"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <div>
            <label
              htmlFor="exit-reassign-select"
              className="block text-xs font-semibold text-sage-800"
            >
              Reassign Pending Tasks ({selectedPendingTasks.length})
            </label>
            <select
              id="exit-reassign-select"
              value={reassignToEmployeeId}
              onChange={(e) => setReassignToEmployeeId(e.target.value)}
              disabled={!selectedEmployeeId || selectedPendingTasks.length === 0}
              className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="">Leave for later reassignment</option>
              {reassignOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.employeeCode})
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-status-danger/35 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-sage-700">
            Login is disabled immediately after deactivation. Reports, tasks, and activity logs
            remain intact.
          </p>
          <Button variant="secondary" size="sm" onClick={handleExitSubmit}>
            Process Exit &amp; Deactivate
          </Button>
        </div>
      </div>

      {/* Former Employees Report Table */}
      <div className="mt-4">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-sage-700">
          Former / Deactivated Employees Report
        </h4>
        {formerRows.length === 0 ? (
          <p className="mt-2 rounded-lg border border-sage-300/70 bg-sage-50/50 px-3 py-3 text-xs text-sage-700">
            No deactivated or exited employees yet. Former employees and their preserved task
            counts will appear here automatically.
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-lg border border-sage-400/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Dept / Manager</th>
                  <th className="px-3 py-2">Exit Date</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Tasks (Done/Pending)</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-300/70">
                {formerRows.map((row) => (
                  <tr key={row.employeeId} className="hover:bg-sage-50/80">
                    <td className="px-3 py-2.5 font-medium text-sage-900">
                      {row.name}
                      <span className="block font-mono text-[11px] text-sage-600">
                        {row.employeeCode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-sage-800">
                      {row.departmentName}
                      <span className="block text-[11px] text-sage-600">
                        Mgr: {row.managerName}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-sage-800">{row.exitDate}</td>
                    <td className="px-3 py-2.5 text-sage-800">{row.exitReason}</td>
                    <td className="px-3 py-2.5 font-mono text-sage-800">
                      {row.completedTasks} / {row.pendingTasks}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => onReactivate(row.employeeId)}
                      >
                        Reactivate
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Surface>
  );
}
