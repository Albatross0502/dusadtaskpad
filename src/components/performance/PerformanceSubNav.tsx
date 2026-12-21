import type { UserRole } from '../../types/domain';
import type { PerformanceRouteId } from '../../utils/performance';

interface PerformanceSubNavProps {
  activeRouteId: PerformanceRouteId;
  currentRole: UserRole;
  onNavigate: (routeId: PerformanceRouteId) => void;
}

const TABS: {
  id: PerformanceRouteId;
  label: string;
  allowedRoles?: UserRole[];
}[] = [
  { id: 'perf-my', label: 'My Performance' },
  {
    id: 'perf-employee',
    label: 'Employee Performance',
    allowedRoles: ['director', 'super_admin', 'department_manager', 'team_leader'],
  },
  {
    id: 'perf-department',
    label: 'Department Performance',
    allowedRoles: ['director', 'super_admin', 'department_manager'],
  },
  {
    id: 'perf-company',
    label: 'Company Performance',
    allowedRoles: ['director', 'super_admin'],
  },
];

export function PerformanceSubNav({
  activeRouteId,
  currentRole,
  onNavigate,
}: PerformanceSubNavProps) {
  const visibleTabs = TABS.filter(
    (tab) => !tab.allowedRoles || tab.allowedRoles.includes(currentRole)
  );

  return (
    <div
      role="tablist"
      aria-label="Performance views"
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
