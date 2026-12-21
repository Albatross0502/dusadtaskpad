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
      className="flex flex-wrap items-center gap-1.5 border-b border-sage-500/70 pb-3"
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
            className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
              active
                ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700 shadow-xs'
                : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100 hover:text-sage-900'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                tab.highlight
                  ? 'rounded-full bg-status-danger/10 px-1.5 py-0.5 font-semibold text-status-danger'
                  : active
                    ? 'text-dusad-green-700'
                    : 'text-sage-700'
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
