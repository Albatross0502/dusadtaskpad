import type { UserRole } from '../../types/domain';
import type { ActivityRouteId } from '../../utils/activity';

interface ActivitySubNavProps {
  activeRouteId: ActivityRouteId;
  currentRole: UserRole;
  onNavigate: (routeId: ActivityRouteId) => void;
}

const ACTIVITY_TABS: {
  id: ActivityRouteId;
  label: string;
  allowedRoles?: UserRole[];
}[] = [
  { id: 'activity-task', label: 'Task History' },
  {
    id: 'activity-user',
    label: 'User Activity',
    allowedRoles: ['director', 'super_admin', 'department_manager'],
  },
  {
    id: 'activity-audit',
    label: 'Audit History',
    allowedRoles: ['director', 'super_admin'],
  },
];

export function ActivitySubNav({
  activeRouteId,
  currentRole,
  onNavigate,
}: ActivitySubNavProps) {
  const visibleTabs = ACTIVITY_TABS.filter(
    (tab) => !tab.allowedRoles || tab.allowedRoles.includes(currentRole)
  );

  return (
    <div
      role="tablist"
      aria-label="Activity sections"
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-charcoal-200 pb-3"
    >
      {visibleTabs.map((tab) => {
        const active = activeRouteId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onNavigate(tab.id)}
            className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
              active
                ? 'border-brand-green bg-brand-green-soft text-brand-green-text'
                : 'border-charcoal-200 bg-white text-charcoal-600 hover:bg-charcoal-50 hover:text-charcoal-900'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
