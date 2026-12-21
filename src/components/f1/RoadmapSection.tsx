import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PHASE_ROADMAP } from '../../constants/foundation';
import { filterPhases, summarizePhases } from '../../utils/foundation';
import type { PhaseStatus } from '../../types/domain';
import { Surface } from '../ui/StateDisplay';

export function RoadmapSection() {
  const [filter, setFilter] = useState<'all' | PhaseStatus>('all');
  const [expandedId, setExpandedId] = useState<string>('f1');

  const summary = summarizePhases(PHASE_ROADMAP);
  const visiblePhases = filterPhases(PHASE_ROADMAP, filter);

  return (
    <div className="flex flex-col gap-6">
      {/* Phase Progress Overview */}
      <Surface className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-charcoal-900">
              Controlled 16-Phase Development Plan
            </h2>
            <p className="mt-1 text-sm text-charcoal-500">
              Only Phase F1 is active and complete. Phases F2–F16 remain queued until you give
              explicit approval after each phase report.
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
              {summary.complete} / {summary.total}
            </p>
            <p className="text-xs text-charcoal-500">Phases completed ({summary.percentComplete}%)</p>
          </div>
        </div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-charcoal-100">
          <div
            className="h-full rounded-full bg-brand-green transition-all duration-300"
            style={{ width: `${summary.percentComplete}%` }}
          />
        </div>
      </Surface>

      {/* Filterable Phase List */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-charcoal-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-charcoal-900">Phase Sequence (F1–F16)</h3>
          <div
            role="group"
            aria-label="Filter phases"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-charcoal-50 p-1"
          >
            {(['all', 'complete', 'queued'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  filter === option
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-600 hover:text-charcoal-900'
                }`}
              >
                {option === 'all' ? 'All Phases' : option}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-charcoal-100">
          {visiblePhases.map((phase) => {
            const isExpanded = expandedId === phase.id;
            return (
              <div key={phase.id}>
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedId(isExpanded ? '' : phase.id)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-charcoal-50/70"
                >
                  <div className="flex min-w-0 items-baseline gap-4">
                    <span className="w-8 shrink-0 font-mono text-xs font-semibold tabular-nums text-brand-gold-text">
                      {phase.code}
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-charcoal-900">{phase.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-charcoal-500">
                        {phase.objective}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <span
                      className={`text-xs font-semibold ${
                        phase.status === 'complete'
                          ? 'text-status-success'
                          : 'text-charcoal-500'
                      }`}
                    >
                      {phase.status === 'complete' ? 'Complete' : 'Queued'}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-charcoal-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-charcoal-400" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-charcoal-100 bg-charcoal-50/40 px-6 py-4 sm:pl-[4.5rem]">
                    <p className="text-sm text-charcoal-700">{phase.objective}</p>
                    <p className="mt-3 text-xs font-semibold text-charcoal-800">
                      Planned Deliverables
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-charcoal-600">
                      {phase.deliverables.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Surface>
    </div>
  );
}
