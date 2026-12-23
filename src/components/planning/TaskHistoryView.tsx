import { useMemo, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import type { CustomDateSelection, DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import type { ActivityRouteId } from '../../utils/activity';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
} from '../../utils/customDates';
import { ActivitySubNav } from '../activity/ActivitySubNav';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface TaskHistoryViewProps {
  dataset: DemoDataset;
  currentRole?: UserRole;
  onNavigate?: (routeId: ActivityRouteId) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function TaskHistoryView({
  dataset,
  currentRole,
  onNavigate,
  onViewTask,
}: TaskHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );

  const deptName = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const taskById = useMemo(
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
  );

  const uniqueActions = useMemo(
    () => Array.from(new Set(dataset.activities.map((a) => a.action))).sort(),
    [dataset.activities]
  );

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    actionFilter !== 'All' ||
    departmentFilter !== 'all' ||
    isCustomDateSelectionActive(customDates);

  function resetFilters() {
    setSearchQuery('');
    setActionFilter('All');
    setDepartmentFilter('all');
    setCustomDates(createEmptyCustomDateSelection());
  }

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.activities.filter((entry) => {
      if (actionFilter !== 'All' && entry.action !== actionFilter) {
        return false;
      }
      if (departmentFilter !== 'all' && entry.departmentId !== departmentFilter) {
        return false;
      }
      if (!matchesCustomDateSelection(entry.timestamp, customDates)) {
        return false;
      }
      if (q) {
        const hay = `${entry.taskId ?? ''} ${entry.action} ${entry.detail} ${entry.actorName}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [dataset.activities, actionFilter, departmentFilter, customDates, searchQuery]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          {filtered.length} {filtered.length === 1 ? 'event' : 'events'} recorded
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          Task History
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          Chronological browser-side log of creation, workflow transitions, comments, attachments, and
          recurring generation. Not a tamper-proof server audit log.
        </p>
      </div>

      {currentRole && onNavigate && (
        <ActivitySubNav
          activeRouteId="activity-task"
          currentRole={currentRole}
          onNavigate={onNavigate}
        />
      )}

      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <label htmlFor="history-search" className="sr-only">
              Search task history
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="history-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search task ID, actor, or detail..."
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="All">All Actions</option>
            {uniqueActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter history by department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="all">All Departments</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
          <CustomDateFilter
            idPrefix="task-history-custom-dates"
            value={customDates}
            onApply={setCustomDates}
            onReset={() => setCustomDates(createEmptyCustomDateSelection())}
          />
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-dusad-green-700 hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>
      </Surface>

      <Surface className="p-5">
        {filtered.length === 0 ? (
          <EmptyState
            title="No matching history records"
            description="Adjust your filters or perform task actions to populate this local demonstration timeline."
          />
        ) : (
          <ol className="divide-y divide-sage-300/80">
            {filtered.map((entry, idx) => {
              const linkedTask = entry.taskId ? taskById.get(entry.taskId) : undefined;
              const dotClass = idx % 2 === 0 ? 'bg-brand-green' : 'bg-brand-lime';
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ring-dusad-green-100/80 ${dotClass}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-sage-900">{entry.action}</span>
                        {entry.taskId && (
                          linkedTask ? (
                            <button
                              type="button"
                              onClick={() => onViewTask(linkedTask)}
                              className="font-mono text-xs font-medium tabular-nums text-dusad-green-700 hover:text-brand-green hover:underline"
                            >
                              {entry.taskId}
                            </button>
                          ) : (
                            <span className="font-mono text-xs tabular-nums text-sage-700">
                              {entry.taskId}
                            </span>
                          )
                        )}
                        {entry.departmentId && (
                          <span className="text-xs text-sage-700">
                            · {deptName.get(entry.departmentId) ?? 'Department'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-sage-800">{entry.detail}</p>
                      <p className="mt-1 text-[11px] font-medium text-sage-700">{entry.actorName}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pl-5 font-mono text-[11px] tabular-nums text-sage-700 sm:pl-0">
                    <Clock className="h-3 w-3 text-dusad-green-700/70" aria-hidden="true" />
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
