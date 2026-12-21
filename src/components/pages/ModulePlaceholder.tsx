import { useState } from 'react';
import { ArrowRight, Layers } from 'lucide-react';
import type { NavGroupConfig, NavSubItemConfig } from '../../types/domain';
import { EmptyState, ErrorState, LoadingState, Surface } from '../ui/StateDisplay';
import { Button } from '../ui/Button';

type PreviewState = 'default' | 'loading' | 'empty' | 'error';

interface ModulePlaceholderProps {
  group: NavGroupConfig;
  item: NavSubItemConfig;
  onNavigate: (routeId: string) => void;
  onOpenFoundation: () => void;
}

export function ModulePlaceholder({
  group,
  item,
  onNavigate,
  onOpenFoundation,
}: ModulePlaceholderProps) {
  const [previewState, setPreviewState] = useState<PreviewState>('default');

  const siblingItems = group.items.filter((entry) => entry.id !== item.id);

  return (
    <div className="flex flex-col gap-6">
      {/* Main Upcoming-Phase Overview */}
      <Surface className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-medium text-brand-gold-text">
              Scheduled for Phase {item.phase}
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold text-charcoal-900">
              {item.label}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-charcoal-600">
              {item.description}
            </p>
          </div>
          {item.id === 'system-help' && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Layers className="h-4 w-4" aria-hidden="true" />}
              onClick={onOpenFoundation}
            >
              Open Phase F1 Foundation
            </Button>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-charcoal-100 pt-4 text-xs text-charcoal-500">
          <span>Module: {group.label}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">Route ID: {item.id}</span>
          <span aria-hidden="true">·</span>
          <span>Target: Phase {item.phase}</span>
          <span aria-hidden="true">·</span>
          <span>Frontend-only demonstration</span>
        </div>
      </Surface>

      {/* Reusable Loading / Empty / Error State Showcase */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-charcoal-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-charcoal-900">
              Reusable View States
            </h3>
            <p className="mt-0.5 text-xs text-charcoal-500">
              Preview the standard loading, empty, and error states wired for this route.
            </p>
          </div>
          <div
            role="group"
            aria-label="Preview route state"
            className="inline-flex shrink-0 flex-wrap items-center gap-1 rounded-lg bg-charcoal-50 p-1"
          >
            {(['default', 'loading', 'empty', 'error'] as const).map((state) => (
              <button
                key={state}
                type="button"
                onClick={() => setPreviewState(state)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  previewState === state
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-600 hover:text-charcoal-900'
                }`}
              >
                {state}
              </button>
            ))}
          </div>
        </div>

        <div className="px-6 py-4">
          {previewState === 'default' && (
            <div className="py-4 text-sm leading-relaxed text-charcoal-600">
              <p className="font-medium text-charcoal-900">
                Phase F2 shell navigation is active for this screen.
              </p>
              <p className="mt-1">
                Full interactive workflows, forms, and browser-side records for{' '}
                <span className="font-medium text-charcoal-900">{item.label}</span> will be added
                in Phase {item.phase} after your approval.
              </p>
            </div>
          )}
          {previewState === 'loading' && <LoadingState rows={3} />}
          {previewState === 'empty' && (
            <EmptyState
              title={`No ${item.label.toLowerCase()} records yet`}
              description="Once this module is built in its scheduled phase, browser-side demonstration records will appear here."
              actionLabel="Back to Placeholder Info"
              onAction={() => setPreviewState('default')}
            />
          )}
          {previewState === 'error' && (
            <ErrorState
              title="Demonstration state error preview"
              description="This preview confirms error states are styled and accessible across all routes when storage or validation errors occur."
              actionLabel="Dismiss Preview"
              onAction={() => setPreviewState('default')}
            />
          )}
        </div>
      </Surface>

      {/* Sibling Quick Navigation */}
      {siblingItems.length > 0 && (
        <Surface className="p-6">
          <h3 className="text-sm font-semibold text-charcoal-900">
            More in {group.label}
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {siblingItems.map((sibling) => (
              <button
                key={sibling.id}
                type="button"
                onClick={() => onNavigate(sibling.id)}
                className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-charcoal-100 bg-charcoal-50/50 px-3.5 py-2 text-left text-sm text-charcoal-800 transition-colors hover:border-charcoal-300 hover:bg-white"
              >
                <span className="truncate font-medium">{sibling.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-charcoal-400" aria-hidden="true" />
              </button>
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}
