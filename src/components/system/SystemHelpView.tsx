import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  Search,
} from 'lucide-react';
import { DEMO_USERS } from '../../constants/demoUsers';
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
}

export function SystemHelpView({ onNavigate, onOpenFoundation }: SystemHelpViewProps) {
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
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            Help &amp; Instructions
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Practical usage guide, demonstration caveats, and frequently asked questions for DUSAD
            TASKPAD.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onOpenFoundation}
        >
          Open F1 Foundation
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-charcoal-200 bg-charcoal-50/70 px-3.5 py-2.5 text-xs text-charcoal-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
        <p>
          <span className="font-semibold text-charcoal-800">Frontend demonstration guide:</span>{' '}
          All examples operate locally inside this browser. Performance metrics remain labelled{' '}
          <span className="font-semibold">Provisional</span>, and no external email, database, or
          cloud backup services are connected.
        </p>
      </div>

      <SystemSubNav
        activeRouteId="system-help"
        onNavigate={(id: SystemRouteId) => onNavigate(id)}
      />

      {/* Search */}
      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search guides and FAQs..."
          aria-label="Search help guides and FAQs"
          className="h-10 w-full rounded-lg border border-charcoal-200 bg-white pl-9 pr-3 text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green"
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
              className={`p-5 ${isOrphanLast ? 'md:col-span-2' : ''}`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-green-text">
                {guide.category}
              </p>
              <h3 className="mt-1 font-display text-base font-semibold text-charcoal-900">
                {guide.title}
              </h3>
              <p className="mt-1 text-xs text-charcoal-500">{guide.summary}</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-charcoal-700">
                {guide.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </Surface>
          );
        })}
        {filteredGuides.length === 0 && (
          <Surface className="p-6 text-center text-xs text-charcoal-500 md:col-span-2">
            No guide sections matched &ldquo;{query}&rdquo;.
          </Surface>
        )}
      </div>

      {/* Demo Accounts Quick Reference */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-charcoal-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-charcoal-900">
              Demonstration Role Accounts
            </h3>
            <p className="mt-0.5 text-xs text-charcoal-500">
              All 6 demo logins share the placeholder password{' '}
              <span className="font-mono font-semibold text-charcoal-800">demo123</span> strictly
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
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">
                <th className="px-5 py-2.5">Role</th>
                <th className="px-4 py-2.5">Sample User</th>
                <th className="px-4 py-2.5">Demo Email</th>
                <th className="px-5 py-2.5">Department</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100 text-charcoal-700">
              {DEMO_USERS.map((user) => (
                <tr key={user.id} className="hover:bg-charcoal-50/40">
                  <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-charcoal-900">
                    {user.roleLabel}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">{user.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-charcoal-600">
                    {user.email}
                  </td>
                  <td className="px-5 py-2.5">{user.department}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-charcoal-100 md:hidden">
          {DEMO_USERS.map((user) => (
            <div key={user.id} className="p-4 text-xs">
              <p className="font-semibold text-charcoal-900">{user.roleLabel}</p>
              <p className="mt-0.5 text-charcoal-700">
                {user.name} · {user.department}
              </p>
              <p className="mt-0.5 break-all font-mono text-[11px] text-charcoal-500">
                {user.email}
              </p>
            </div>
          ))}
        </div>
      </Surface>

      {/* FAQ Accordion */}
      <Surface className="overflow-hidden">
        <div className="border-b border-charcoal-100 px-5 py-4">
          <h3 className="font-display text-base font-semibold text-charcoal-900">
            Frequently Asked Questions
          </h3>
        </div>
        <div className="divide-y divide-charcoal-100">
          {filteredFaqs.map((faq) => {
            const expanded = openFaqId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaqId(expanded ? '' : faq.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left text-sm font-medium text-charcoal-900 transition-colors hover:bg-charcoal-50/70"
                >
                  <span>{faq.question}</span>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
                  )}
                </button>
                {expanded && (
                  <div className="px-5 pb-4 text-xs leading-relaxed text-charcoal-600">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
          {filteredFaqs.length === 0 && (
            <p className="px-5 py-6 text-center text-xs text-charcoal-500">
              No FAQ entries matched &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </Surface>
    </div>
  );
}
