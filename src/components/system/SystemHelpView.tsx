import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Info,
  Keyboard,
  Layers,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { DEMO_USERS } from '../../constants/demoUsers';
import { useLanguage } from '../../contexts/LanguageContext';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import { KEYBOARD_SHORTCUTS } from '../../utils/reliability';
import {
  getHelpFaqItems,
  getHelpGuideSections,
  type SystemRouteId,
} from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { SystemSubNav } from './SystemSubNav';

interface SystemHelpViewProps {
  onNavigate: (routeId: string) => void;
  onOpenFoundation: () => void;
  onOpenPreferences?: () => void;
  onOpenShortcuts?: () => void;
}

export function SystemHelpView({
  onNavigate,
  onOpenFoundation,
  onOpenPreferences,
  onOpenShortcuts,
}: SystemHelpViewProps) {
  const supabaseEnabled = isSupabaseClientEnabled();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string>('faq-reset');

  const guides = useMemo(() => getHelpGuideSections(), []);
  const faqs = useMemo(() => getHelpFaqItems(), []);

  const normalized = query.trim().toLowerCase();

  const filteredGuides = useMemo(() => {
    if (!normalized) {
      return guides;
    }
    return guides.filter(
      (g) =>
        g.title.toLowerCase().includes(normalized) ||
        g.summary.toLowerCase().includes(normalized) ||
        g.category.toLowerCase().includes(normalized) ||
        g.points.some((p) => p.toLowerCase().includes(normalized))
    );
  }, [guides, normalized]);

  const filteredFaqs = useMemo(() => {
    if (!normalized) {
      return faqs;
    }
    return faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(normalized) ||
        f.answer.toLowerCase().includes(normalized)
    );
  }, [faqs, normalized]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            System
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Help &amp; Instructions
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {supabaseEnabled
              ? 'Practical usage guide, access notes, and frequently asked questions for DUSAD TASKPAD.'
              : 'Practical usage guide, demonstration caveats, and frequently asked questions for DUSAD TASKPAD.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenPreferences && (
            <Button
              variant="secondary"
              size="sm"
              icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onOpenPreferences}
            >
              {t('p15.prefs.menuItem')}
            </Button>
          )}
          {onOpenShortcuts && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Keyboard className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onOpenShortcuts}
            >
              {t('p15.shortcuts.openBtn')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onOpenFoundation}
          >
            Open F1 Foundation
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          {supabaseEnabled ? (
            <>
              <span className="font-semibold text-sage-900">Live Supabase workspace:</span>{' '}
              Authentication, tasks, organisation records, templates, settings, and private file
              uploads sync to Supabase under Row Level Security. External Gmail/WhatsApp dispatch
              and automated cross-user alert jobs still require backend configuration.
            </>
          ) : (
            <>
              <span className="font-semibold text-sage-900">Frontend demonstration guide:</span>{' '}
              All examples operate locally inside this browser. Performance metrics remain labelled{' '}
              <span className="font-semibold">Provisional</span>, and no external email, database,
              or cloud backup services are connected.
            </>
          )}
        </p>
      </div>

      <SystemSubNav
        activeRouteId="system-help"
        onNavigate={(id: SystemRouteId) => onNavigate(id)}
      />

      {/* Search */}
      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search guides and FAQs..."
          aria-label="Search help guides and FAQs"
          className="h-10 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-sm text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
        />
      </div>

      {/* Guide Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filteredGuides.map((guide, index) => {
          const isOrphanLast =
            filteredGuides.length % 2 === 1 && index === filteredGuides.length - 1;
          return (
            <Surface
              key={guide.id}
              className={`relative overflow-hidden p-5 ${isOrphanLast ? 'md:col-span-2' : ''}`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px] bg-brand-green/80"
              />
              <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
                {guide.category}
              </p>
              <h3 className="mt-1 font-display text-base font-semibold text-sage-900">
                {guide.title}
              </h3>
              <p className="mt-1 text-xs text-sage-700">{guide.summary}</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-sage-800">
                {guide.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </Surface>
          );
        })}
        {filteredGuides.length === 0 && (
          <Surface className="p-6 text-center text-xs text-sage-700 md:col-span-2">
            No guide sections matched &ldquo;{query}&rdquo;.
          </Surface>
        )}
      </div>

      {/* Keyboard Shortcuts Reference */}
      <Surface className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-sage-900">
              <Keyboard className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              {t('p15.shortcuts.title')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">{t('p15.shortcuts.subtitle')}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {KEYBOARD_SHORTCUTS.map((sc) => (
            <div
              key={sc.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-sage-400/75 bg-sage-100/60 px-3 py-2 text-xs"
            >
              <span className="min-w-0 truncate text-sage-800">{t(sc.descriptionKey)}</span>
              <kbd className="inline-flex min-w-[26px] shrink-0 items-center justify-center rounded border border-sage-500 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sage-900">
                {sc.keyLabel}
              </kbd>
            </div>
          ))}
        </div>
      </Surface>

      {/* Demo Accounts Quick Reference — hidden when live Supabase Auth is connected */}
      {!supabaseEnabled && (
        <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-sage-500/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-sage-900">
              Demonstration Role Accounts
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              All 6 demo logins share the placeholder password{' '}
              <span className="font-mono font-semibold text-sage-900">demo123</span> strictly
              for frontend role testing.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('admin-users')}
          >
            Manage Demo Users
          </Button>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-5 py-2.5">Role</th>
                <th className="px-4 py-2.5">Sample User</th>
                <th className="px-4 py-2.5">Demo Email</th>
                <th className="px-5 py-2.5">Department</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/45 text-sage-800">
              {DEMO_USERS.map((user) => (
                <tr key={user.id} className="transition-colors hover:bg-sage-100/70">
                  <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-sage-900">
                    {user.roleLabel}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">{user.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-sage-800">
                    {user.email}
                  </td>
                  <td className="px-5 py-2.5">{user.department}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-sage-500/45 md:hidden">
          {DEMO_USERS.map((user) => (
            <div key={user.id} className="p-4 text-xs">
              <p className="font-semibold text-sage-900">{user.roleLabel}</p>
              <p className="mt-0.5 text-sage-800">
                {user.name} · {user.department}
              </p>
              <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">
                {user.email}
              </p>
            </div>
          ))}
        </div>
        </Surface>
      )}

      {/* FAQ Accordion */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-500/60 px-5 py-4">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Frequently Asked Questions
          </h3>
        </div>
        <div className="divide-y divide-sage-500/45">
          {filteredFaqs.map((faq) => {
            const expanded = openFaqId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaqId(expanded ? '' : faq.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left text-sm font-medium text-sage-900 transition-colors hover:bg-sage-100/70 focus:outline-none focus-visible:bg-sage-100/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green/30"
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                      expanded ? 'rotate-180 text-dusad-green-700' : 'text-sage-700'
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {expanded && (
                  <div className="anim-collapse-enter bg-sage-100/45 px-5 pb-4 pt-2 text-xs leading-relaxed text-sage-800">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
          {filteredFaqs.length === 0 && (
            <p className="px-5 py-6 text-center text-xs text-sage-700">
              No FAQ entries matched &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </Surface>
    </div>
  );
}
