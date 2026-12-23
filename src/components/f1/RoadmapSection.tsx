import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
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
            <h2 className="text-lg font-semibold text-sage-900">
              Controlled 16-Phase Development Plan
            </h2>
            <p className="mt-1 text-sm text-sage-700">
              {summary.queued === 0
                ? 'All 16 frontend demonstration phases (F1–F16) are implemented and verified in browser-local storage.'
                : `${summary.complete} of ${summary.total} phases complete. ${summary.queued} remain queued for future approval.`}
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="font-mono text-2xl font-semibold tabular-nums text-sage-900">
              {summary.complete} / {summary.total}
            </p>
            <p className="text-xs text-sage-700">Phases completed ({summary.percentComplete}%)</p>
          </div>
        </div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-sage-300">
          <div
            className="h-full rounded-full bg-brand-green transition-all duration-300"
            style={{ width: `${summary.percentComplete}%` }}
          />
        </div>
      </Surface>

      {/* Filterable Phase List */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-sage-500/60 p-6 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-sage-900">Phase Sequence (F1–F16)</h3>
          <div
            role="group"
            aria-label="Filter phases"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sage-300/70 p-1"
          >
            {(['all', 'complete', 'queued'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  filter === option
                    ? 'bg-white text-dusad-green-700 shadow-xs'
                    : 'text-sage-800 hover:text-sage-900'
                }`}
              >
                {option === 'all' ? 'All Phases' : option}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-sage-500/45">
          {visiblePhases.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-sage-700">
              No phases currently match the &ldquo;{filter}&rdquo; filter.
            </p>
          ) : (
            visiblePhases.map((phase) => {
              const isExpanded = expandedId === phase.id;
              return (
                <div key={phase.id}>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? '' : phase.id)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-sage-100/70"
                  >
                    <div className="flex min-w-0 items-baseline gap-4">
                      <span className="w-8 shrink-0 font-mono text-xs font-semibold tabular-nums text-brand-orange-text">
                        {phase.code}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-sage-900">{phase.title}</p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-sage-700">
                          {phase.objective}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <span
                        className={`text-xs font-semibold ${
                          phase.status === 'complete'
                            ? 'text-status-success'
                            : 'text-sage-700'
                        }`}
                      >
                        {phase.status === 'complete' ? 'Complete' : 'Queued'}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-sage-700 transition-transform duration-150 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="anim-collapse-enter border-t border-sage-500/45 bg-sage-100/70 px-6 py-4 sm:pl-[4.5rem]">
                      <p className="text-sm text-sage-800">{phase.objective}</p>
                      <p className="mt-3 text-xs font-semibold text-sage-900">
                        {phase.status === 'complete' ? 'Delivered Scope' : 'Planned Deliverables'}
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-sage-800">
                        {phase.deliverables.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Surface>
    </div>
  );
}
