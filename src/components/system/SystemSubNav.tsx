import type { SystemRouteId } from '../../utils/system';

interface SystemSubNavProps {
  activeRouteId: SystemRouteId;
  onNavigate: (routeId: SystemRouteId) => void;
}

const SYSTEM_TABS: { id: SystemRouteId; label: string }[] = [
  { id: 'system-data', label: 'Data Status' },
  { id: 'system-backup', label: 'Backup Status' },
  { id: 'system-help', label: 'Help and Instructions' },
];

export function SystemSubNav({ activeRouteId, onNavigate }: SystemSubNavProps) {
  return (
    <div
      role="tablist"
      aria-label="System sections"
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-sage-500/70 pb-3"
    >
      {SYSTEM_TABS.map((tab) => {
        const active = activeRouteId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onNavigate(tab.id)}
            className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
              active
                ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700 shadow-xs'
                : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100 hover:text-sage-900'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
