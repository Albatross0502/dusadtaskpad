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
      className="no-print flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-sage-300 pb-3 sm:flex-wrap sm:overflow-visible"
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
                ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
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
