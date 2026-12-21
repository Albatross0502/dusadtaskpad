import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { APP_NAME } from '../../constants/foundation';
import { Button } from '../ui/Button';
import { CompanyLogo } from '../ui/CompanyLogo';
import { AuditSection } from './AuditSection';
import { DesignSystemSection } from './DesignSystemSection';
import { ArchitectureSection } from './ArchitectureSection';
import { RoadmapSection } from './RoadmapSection';

type ArchiveTab = 'audit' | 'design-system' | 'architecture' | 'roadmap';

const TABS: { id: ArchiveTab; label: string }[] = [
  { id: 'audit', label: 'Project Audit' },
  { id: 'design-system', label: 'Design System' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'roadmap', label: '16-Phase Plan' },
];

export function FoundationArchive({ onBack }: { onBack: () => void }) {
  const [activeTab, setActiveTab] = useState<ArchiveTab>('audit');

  return (
    <div className="min-h-screen bg-sage-200 text-sage-900">
      <header className="sticky top-0 z-20 border-b border-sage-500 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <CompanyLogo size="sm" />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-sage-900">
                {APP_NAME} · Phase F1 Foundation
              </p>
              <p className="truncate text-[11px] text-sage-700">
                Preserved inspection report &amp; design system reference
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            onClick={onBack}
          >
            Back to Workspace
          </Button>
        </div>
        <div className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto border-t border-sage-500/60 px-4 py-2 sm:px-6">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700 shadow-xs'
                  : 'border-transparent text-sage-800 hover:bg-sage-100 hover:text-sage-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        {activeTab === 'audit' && <AuditSection />}
        {activeTab === 'design-system' && <DesignSystemSection />}
        {activeTab === 'architecture' && <ArchitectureSection />}
        {activeTab === 'roadmap' && <RoadmapSection />}
      </main>
    </div>
  );
}
