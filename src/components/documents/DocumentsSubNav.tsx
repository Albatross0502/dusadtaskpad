import type { DocumentsRouteId } from '../../utils/documents';

interface DocumentsSubNavProps {
  activeRouteId: DocumentsRouteId;
  attachmentCount: number;
  linkedCount: number;
  onNavigate: (routeId: DocumentsRouteId) => void;
}

export function DocumentsSubNav({
  activeRouteId,
  attachmentCount,
  linkedCount,
  onNavigate,
}: DocumentsSubNavProps) {
  const tabs: { id: DocumentsRouteId; label: string; count: number }[] = [
    { id: 'docs-attachments', label: 'Task Attachments', count: attachmentCount },
    { id: 'docs-linked', label: 'Linked Documents', count: linkedCount },
  ];

  return (
    <div
      role="tablist"
      aria-label="Documents views"
      className="flex flex-wrap items-center gap-1.5 border-b border-charcoal-200 pb-3"
    >
      {tabs.map((tab) => {
        const active = activeRouteId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onNavigate(tab.id)}
            className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
              active
                ? 'border-brand-green bg-brand-green-soft text-brand-green-text'
                : 'border-charcoal-200 bg-white text-charcoal-600 hover:bg-charcoal-50 hover:text-charcoal-900'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                active ? 'text-brand-green-text' : 'text-charcoal-400'
              }`}
            >
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
