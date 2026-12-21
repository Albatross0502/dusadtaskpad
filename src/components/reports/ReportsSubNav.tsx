import type { ReportsRouteId } from '../../utils/reports';

interface ReportsSubNavProps {
  activeRouteId: ReportsRouteId;
  onNavigate: (routeId: ReportsRouteId) => void;
}

const REPORT_TABS: { id: ReportsRouteId; label: string }[] = [
  { id: 'reports-tasks', label: 'Task Reports' },
  { id: 'reports-employees', label: 'Employee Reports' },
  { id: 'reports-departments', label: 'Department Reports' },
  { id: 'reports-overdue', label: 'Overdue Reports' },
  { id: 'reports-approvals', label: 'Approval Reports' },
];

export function ReportsSubNav({ activeRouteId, onNavigate }: ReportsSubNavProps) {
  return (
    <div
      role="tablist"
      aria-label="Report types"
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-sage-500/70 pb-3"
    >
      {REPORT_TABS.map((tab) => {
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
