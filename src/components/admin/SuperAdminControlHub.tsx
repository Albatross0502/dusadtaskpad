import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Search,
} from 'lucide-react';
import type { DemoDataset } from '../../types/domain';
import {
  buildSuperAdminModules,
  computeSuperAdminMetrics,
  filterSuperAdminModules,
  type SuperAdminGroup,
  type SuperAdminModuleCard,
  type SuperAdminTargetRouteId,
} from '../../utils/superAdminHub';
import { Surface } from '../ui/StateDisplay';

interface SuperAdminControlHubProps {
  dataset: DemoDataset;
  syncCounts: { pending: number; failed: number };
  onNavigate: (routeId: SuperAdminTargetRouteId) => void;
}

const GROUPS: Array<'All' | SuperAdminGroup> = [
  'All',
  'People & Access',
  'Work & Reporting',
  'Tracking & Safety',
  'Settings & Health',
];

/**
 * Phase 9 — One-stop Super Admin Control Center covering all 20 required
 * administration modules in plain business language.
 * Administrators never need to open database, SQL, Sheet, or Drive consoles
 * for day-to-day company management.
 */
export function SuperAdminControlHub({
  dataset,
  syncCounts,
  onNavigate,
}: SuperAdminControlHubProps) {
  const [expanded, setExpanded] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<'All' | SuperAdminGroup>('All');

  const metrics = useMemo(
    () => computeSuperAdminMetrics(dataset, syncCounts),
    [dataset, syncCounts]
  );

  const allModules = useMemo(() => buildSuperAdminModules(metrics), [metrics]);

  const filteredModules = useMemo(
    () => filterSuperAdminModules(allModules, query, selectedGroup),
    [allModules, query, selectedGroup]
  );

  function handleOpenModule(mod: SuperAdminModuleCard) {
    if (mod.inPageAnchor) {
      const target = document.getElementById(mod.inPageAnchor);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate(mod.routeId);
  }

  return (
    <Surface className="relative overflow-hidden p-4 sm:p-5">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Super Admin Control Center · 20 Areas
          </p>
          <h2 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <LayoutGrid className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Manage Everything in One Place
          </h2>
          <p className="mt-0.5 text-xs text-sage-700">
            Simple everyday controls for staff, tasks, reports, documents, backups, and security —
            no technical tools required.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sage-500/70 bg-white px-3 py-1.5 text-xs font-semibold text-sage-900 transition hover:bg-sage-100"
        >
          {expanded ? (
            <>
              Hide Hub <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          ) : (
            <>
              Show 20 Areas <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {metrics.failedSync > 0 && (
        <div
          role="alert"
          className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {metrics.failedSync} employee register update(s) need retry.
          </span>
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById('sync-panel');
              el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="font-semibold underline hover:no-underline"
          >
            Review Now
          </button>
        </div>
      )}

      {expanded && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {GROUPS.map((group) => {
                const active = selectedGroup === group;
                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setSelectedGroup(group)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-800'
                        : 'border-sage-500/60 bg-white text-sage-800 hover:bg-sage-100'
                    }`}
                  >
                    {group}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search admin tools…"
                aria-label="Search administration tools"
                className="w-full rounded-lg border border-sage-500/70 bg-white py-1.5 pl-8 pr-3 text-xs text-sage-900 placeholder:text-sage-600 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
              />
            </div>
          </div>

          {filteredModules.length === 0 ? (
            <p className="rounded-lg border border-sage-500/40 bg-sage-50/70 px-3.5 py-4 text-center text-xs text-sage-700">
              No admin areas matched "{query}". Try words like "password", "backup", "tasks", or "reports".
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => handleOpenModule(mod)}
                  className={`group flex flex-col justify-between rounded-lg border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35 ${
                    mod.attention
                      ? 'border-status-danger/35 bg-status-danger/5 hover:border-status-danger/60'
                      : 'border-sage-500/50 bg-white hover:border-brand-green hover:bg-sage-50/80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-medium text-sage-700">{mod.group}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-sage-500 transition group-hover:translate-x-0.5 group-hover:text-dusad-green-700"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-sage-900">{mod.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-sage-700">
                      {mod.description}
                    </p>
                  </div>

                  {mod.metricValue && (
                    <div className="mt-2.5 flex items-center justify-between border-t border-sage-500/30 pt-2 text-[11px]">
                      <span className="text-sage-700">{mod.metricLabel}</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          mod.attention ? 'text-status-danger' : 'text-sage-900'
                        }`}
                      >
                        {mod.metricValue}
                      </span>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Surface>
  );
}
