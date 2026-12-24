import { useLanguage } from '../../contexts/LanguageContext';
import type { SystemRouteId } from '../../utils/system';

interface SystemSubNavProps {
  activeRouteId: SystemRouteId;
  onNavigate: (routeId: SystemRouteId) => void;
}

const SYSTEM_TABS: { id: SystemRouteId; labelKey: string }[] = [
  { id: 'system-data', labelKey: 'systemData.tabData' },
  { id: 'system-backup', labelKey: 'systemData.tabBackup' },
  { id: 'system-help', labelKey: 'systemData.tabHelp' },
];

export function SystemSubNav({ activeRouteId, onNavigate }: SystemSubNavProps) {
  const { t } = useLanguage();
  return (
    <div
      role="tablist"
      aria-label={t('systemData.navAria')}
      className="no-print flex flex-wrap items-center gap-1.5 border-b border-sage-500/70 pb-3"
    >
      {SYSTEM_TABS.map((tab) => {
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
            {t(tab.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
