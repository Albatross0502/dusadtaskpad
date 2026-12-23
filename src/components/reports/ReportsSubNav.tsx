import { useLanguage } from '../../contexts/LanguageContext';
import type { ReportsRouteId } from '../../utils/reports';

interface ReportsSubNavProps {
  activeRouteId: ReportsRouteId;
  onNavigate: (routeId: ReportsRouteId) => void;
}

const REPORT_TABS: ReportsRouteId[] = [
  'reports-tasks',
  'reports-employees',
  'reports-departments',
  'reports-overdue',
  'reports-approvals',
];

export function ReportsSubNav({ activeRouteId, onNavigate }: ReportsSubNavProps) {
  const { t } = useLanguage();
  return (
    <div
      role="tablist"
      aria-label={t('reports.tabsAria')}
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-sage-500/70 pb-3"
    >
      {REPORT_TABS.map((id) => {
        const active = activeRouteId === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onNavigate(id)}
            className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 ${
              active
                ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700 shadow-xs'
                : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100 hover:text-sage-900'
            }`}
          >
            {t(`reports.tabs.${id}`)}
          </button>
        );
      })}
    </div>
  );
}
