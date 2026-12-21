import type { AdminRouteId } from '../../utils/admin';

interface AdminSubNavProps {
  activeRouteId: AdminRouteId;
  onNavigate: (routeId: AdminRouteId) => void;
}

const ADMIN_TABS: { id: AdminRouteId; label: string }[] = [
  { id: 'admin-users', label: 'Users' },
  { id: 'admin-roles', label: 'Roles' },
  { id: 'admin-permissions', label: 'Permissions' },
  { id: 'admin-settings', label: 'System Settings' },
];

export function AdminSubNav({ activeRouteId, onNavigate }: AdminSubNavProps) {
  return (
    <div
      role="tablist"
      aria-label="Administration sections"
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-charcoal-200 pb-3"
    >
      {ADMIN_TABS.map((tab) => {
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
