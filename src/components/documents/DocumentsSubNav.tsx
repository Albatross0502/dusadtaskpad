import type { DocumentsRouteId } from '../../utils/documents';
import { useLanguage } from '../../contexts/LanguageContext';

interface DocumentsSubNavProps {
  activeRouteId: DocumentsRouteId;
  attachmentCount: number;
  linkedCount: number;
  onNavigate: (routeId: DocumentsRouteId) => void;
}

export function DocumentsSubNav({
  activeRouteId,
  attachmentCount,
  linkedCount,
  onNavigate,
}: DocumentsSubNavProps) {
  const { t } = useLanguage();
  const tabs: { id: DocumentsRouteId; label: string; count: number }[] = [
    { id: 'docs-attachments', label: t('docs.subNav.attachments'), count: attachmentCount },
    { id: 'docs-linked', label: t('docs.subNav.linked'), count: linkedCount },
  ];

  return (
    <div
      role="tablist"
      aria-label={t('docs.subNav.ariaLabel')}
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
                active ? 'text-dusad-green-700' : 'text-sage-700'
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
