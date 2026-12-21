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
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-charcoal-200 pb-3"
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
