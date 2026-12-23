import { useMemo, useState } from 'react';
import { Clock, Search } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { CustomDateSelection, DemoDataset, TaskRecord, UserRole } from '../../types/domain';
import {
  APPROVAL_ACTION_LABELS,
  getApprovalCounts,
  getApprovalHistoryEntries,
  type ApprovalRouteId,
} from '../../utils/approvals';
import {
  createEmptyCustomDateSelection,
  isCustomDateSelectionActive,
} from '../../utils/customDates';
import { CustomDateFilter } from '../ui/CustomDateFilter';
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
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('All');
  const [departmentId, setDepartmentId] = useState('all');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );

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
    () => new Map(dataset.tasks.map((task) => [task.id, task])),
    [dataset.tasks]
  );

  const effectiveDepartmentId =
    departmentId !== 'all' && deptName.has(departmentId) ? departmentId : 'all';

  const hasFilters =
    Boolean(query.trim()) ||
    actionFilter !== 'All' ||
    effectiveDepartmentId !== 'all' ||
    isCustomDateSelectionActive(customDates);

  function resetFilters() {
    setQuery('');
    setActionFilter('All');
    setDepartmentId('all');
    setCustomDates(createEmptyCustomDateSelection());
  }

  function formatActionLabel(action: string): string {
    const key = `approvals.actionLabels.${action}`;
    const translated = t(key);
    return translated === key ? action : translated;
  }

  const entries = useMemo(
    () =>
      getApprovalHistoryEntries(dataset.activities, {
        query,
        action: actionFilter,
        departmentId: effectiveDepartmentId,
        customDates,
      }),
    [dataset.activities, query, actionFilter, effectiveDepartmentId, customDates]
  );

  const actionOptions = Array.from(APPROVAL_ACTION_LABELS);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          {t(
            entries.length === 1
              ? 'approvals.history.countSingular'
              : 'approvals.history.countPlural',
            { count: entries.length }
          )}
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          {t('approvals.history.title')}
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          {t('approvals.history.subtitle')}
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
              {t('approvals.history.searchLabel')}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="approval-hist-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('approvals.history.searchPlaceholder')}
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
          </div>

          <select
            aria-label={t('approvals.history.actionAria')}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="All">{t('approvals.history.allDecisions')}</option>
            {actionOptions.map((act) => (
              <option key={act} value={act}>
                {formatActionLabel(act)}
              </option>
            ))}
          </select>

          <select
            aria-label={t('approvals.history.deptAria')}
            value={effectiveDepartmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="all">{t('approvals.history.allDepts')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 pt-3">
          <CustomDateFilter
            idPrefix="approval-hist-custom-dates"
            value={customDates}
            onApply={setCustomDates}
            onReset={() => setCustomDates(createEmptyCustomDateSelection())}
          />
          {hasFilters && (
            <div className="flex items-center gap-3 text-xs text-sage-700">
              <span>{t('approvals.filters.activeSummary', { count: entries.length })}</span>
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-dusad-green-700 hover:underline"
              >
                {t('approvals.history.reset')}
              </button>
            </div>
          )}
        </div>
      </Surface>

      <Surface className="p-5">
        {entries.length === 0 ? (
          <EmptyState
            title={t('approvals.history.emptyTitle')}
            description={t('approvals.history.emptyDesc')}
            actionLabel={hasFilters ? t('approvals.history.reset') : undefined}
            onAction={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <ol className="divide-y divide-sage-300/80">
            {entries.map((entry) => {
              const linked = entry.taskId ? taskById.get(entry.taskId) : undefined;
              const isDanger =
                entry.action === 'Closed But Incomplete' ||
                entry.action === 'Rejected / Marked Incomplete' ||
                entry.action === 'Returned for Correction';
              const isSuccess =
                entry.action === 'Approved & Verified' || entry.action === 'Approved';
              const isStageAdvance = entry.action === 'Approval Stage Advanced';
              const dotClass = isDanger
                ? 'bg-status-danger ring-status-danger/15'
                : isSuccess
                ? 'bg-brand-green ring-dusad-green-100'
                : isStageAdvance
                ? 'bg-dusad-warm-500 ring-brand-orange-soft'
                : 'bg-dusad-warm-500 ring-brand-orange-soft';

              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ring-4 ${dotClass}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`text-sm font-semibold ${
                            isDanger
                              ? 'text-status-danger'
                              : isSuccess
                              ? 'text-dusad-green-700'
                              : isStageAdvance
                              ? 'text-dusad-warm-700'
                              : 'text-sage-900'
                          }`}
                        >
                          {formatActionLabel(entry.action)}
                        </span>
                        {entry.taskId &&
                          (linked ? (
                            <button
                              type="button"
                              onClick={() => onViewTask(linked)}
                              className="font-mono text-xs font-medium tabular-nums text-dusad-green-700 hover:text-brand-green hover:underline"
                            >
                              {entry.taskId}
                            </button>
                          ) : (
                            <span className="font-mono text-xs tabular-nums text-sage-700">
                              {entry.taskId}
                            </span>
                          ))}
                        {entry.departmentId && (
                          <span className="text-xs text-sage-700">
                            · {deptName.get(entry.departmentId) ?? t('tasks.common.department')}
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
