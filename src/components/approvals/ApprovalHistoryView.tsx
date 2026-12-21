import { useMemo, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import type { DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  APPROVAL_ACTION_LABELS,
  getApprovalCounts,
  getApprovalHistoryEntries,
  type ApprovalRouteId,
} from '../../utils/approvals';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { ApprovalsSubNav } from './ApprovalsSubNav';

interface ApprovalHistoryViewProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  actorId: string;
  onNavigate: (routeId: ApprovalRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function ApprovalHistoryView({
  dataset,
  currentRole,
  actorId,
  onNavigate,
  onViewTask,
}: ApprovalHistoryViewProps) {
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('All');
  const [departmentId, setDepartmentId] = useState('all');

  const activeEmployee = useMemo(
    () => dataset.employees.find((e) => e.id === actorId),
    [dataset.employees, actorId]
  );

  const counts = useMemo(
    () => getApprovalCounts(dataset.tasks, dataset.activities, currentRole, actorId, activeEmployee),
    [dataset.tasks, dataset.activities, currentRole, actorId, activeEmployee]
  );

  const deptName = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const taskById = useMemo(
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
  );

  const entries = useMemo(
    () => getApprovalHistoryEntries(dataset.activities, { query, action: actionFilter, departmentId }),
    [dataset.activities, query, actionFilter, departmentId]
  );

  const actionOptions = Array.from(APPROVAL_ACTION_LABELS);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-medium text-brand-gold-text">
          {entries.length} approval {entries.length === 1 ? 'event' : 'events'} logged
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-charcoal-900">
          Approval History
        </h2>
        <p className="mt-1 text-sm text-charcoal-500">
          Chronological browser-side record of submissions, approvals, returns, rejections, and reopens.
          Not a tamper-proof server audit log.
        </p>
      </div>

      <ApprovalsSubNav
        activeRouteId="approvals-history"
        counts={counts}
        currentRole={currentRole}
        onNavigate={onNavigate}
      />

      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="approval-hist-search" className="sr-only">
              Search approval history
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
              aria-hidden="true"
            />
            <input
              id="approval-hist-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search task ID, reviewer, reason…"
              className="min-h-10 w-full rounded-lg border border-charcoal-200 bg-white pl-9 pr-3 text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green"
            />
          </div>

          <select
            aria-label="Filter by approval decision"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="min-h-10 rounded-lg border border-charcoal-200 bg-white px-3 text-sm text-charcoal-900 focus:border-brand-green"
          >
            <option value="All">All Decisions</option>
            {actionOptions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter approval history by department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="min-h-10 rounded-lg border border-charcoal-200 bg-white px-3 text-sm text-charcoal-900 focus:border-brand-green"
          >
            <option value="all">All Departments</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </Surface>

      <Surface className="p-5">
        {entries.length === 0 ? (
          <EmptyState
            title="No matching approval events"
            description="Try adjusting your filters or take review actions in the approval queues."
          />
        ) : (
          <ol className="divide-y divide-charcoal-100">
            {entries.map((entry) => {
              const linked = entry.taskId ? taskById.get(entry.taskId) : undefined;
              const isDanger =
                entry.action === 'Rejected / Marked Incomplete' ||
                entry.action === 'Returned for Correction';
              const isSuccess =
                entry.action === 'Approved & Verified' || entry.action === 'Approved';

              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`text-sm font-semibold ${
                          isDanger
                            ? 'text-status-danger'
                            : isSuccess
                            ? 'text-brand-green'
                            : 'text-charcoal-900'
                        }`}
                      >
                        {entry.action}
                      </span>
                      {entry.taskId &&
                        (linked ? (
                          <button
                            type="button"
                            onClick={() => onViewTask(linked)}
                            className="font-mono text-xs tabular-nums text-brand-green hover:underline"
                          >
                            {entry.taskId}
                          </button>
                        ) : (
                          <span className="font-mono text-xs tabular-nums text-charcoal-500">
                            {entry.taskId}
                          </span>
                        ))}
                      {entry.departmentId && (
                        <span className="text-xs text-charcoal-500">
                          · {deptName.get(entry.departmentId) ?? 'Department'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-charcoal-600">{entry.detail}</p>
                    <p className="mt-1 text-[11px] text-charcoal-500">{entry.actorName}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-charcoal-500">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{entry.timestamp}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Surface>
    </div>
  );
}
