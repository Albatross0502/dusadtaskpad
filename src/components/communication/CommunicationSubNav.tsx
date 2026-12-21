import type { CommunicationRouteId } from '../../utils/communication';

interface CommunicationSubNavProps {
  activeRouteId: CommunicationRouteId;
  unreadCount: number;
  commentCount: number;
  onNavigate: (routeId: CommunicationRouteId) => void;
}

export function CommunicationSubNav({
  activeRouteId,
  unreadCount,
  commentCount,
  onNavigate,
}: CommunicationSubNavProps) {
  const tabs: { id: CommunicationRouteId; label: string; count: number; highlight?: boolean }[] = [
    { id: 'comm-discussion', label: 'Task Discussion', count: commentCount },
    { id: 'comm-notifications', label: 'Notifications', count: unreadCount, highlight: unreadCount > 0 },
  ];

  return (
    <div
      role="tablist"
      aria-label="Communication views"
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
                tab.highlight
                  ? 'font-semibold text-status-danger'
                  : active
                    ? 'text-brand-green-text'
                    : 'text-charcoal-400'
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
