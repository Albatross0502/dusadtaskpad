import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  DatabaseZap,
  ShieldAlert,
  Trash2,
  UserX,
} from 'lucide-react';
import type { DemoDataset, OperationsStateRecord } from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { collectLeafKeys, getDictionaryForLocale } from '../../utils/i18n';
import type { EscalationRuleRecord } from '../../utils/notificationChannels';
import {
  buildAppHealthReport,
  buildAutomationMonitorItems,
  buildMigrationReadinessReport,
  clearClientErrors,
  clearFailedLogins,
  detectDuplicateRecords,
  loadClientErrors,
  loadFailedLogins,
  type ClientErrorRecord,
  type FailedLoginRecord,
} from '../../utils/reliability';
import type { LocalStorageSnapshot } from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

type ReliabilityTab =
  | 'health'
  | 'duplicates'
  | 'logins'
  | 'automations'
  | 'errors'
  | 'migrations';

interface ReliabilityCenterPanelProps {
  dataset: DemoDataset;
  operationsState: OperationsStateRecord;
  escalationRules?: EscalationRuleRecord[];
  storageSnapshot: LocalStorageSnapshot;
  idbSupported: boolean;
  todayIso: string;
}

export function ReliabilityCenterPanel({
  dataset,
  operationsState,
  escalationRules = [],
  storageSnapshot,
  idbSupported,
  todayIso,
}: ReliabilityCenterPanelProps) {
  const { language, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ReliabilityTab>('health');
  const [failedLogins, setFailedLogins] = useState<FailedLoginRecord[]>(() => loadFailedLogins());
  const [clientErrors, setClientErrors] = useState<ClientErrorRecord[]>(() => loadClientErrors());

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const enKeyCount = useMemo(() => collectLeafKeys(getDictionaryForLocale('en')).length, []);
  const hiKeyCount = useMemo(() => collectLeafKeys(getDictionaryForLocale('hi')).length, []);

  const healthItems = useMemo(
    () =>
      buildAppHealthReport({
        dataset,
        storageSnapshot,
        idbSupported,
        isOnline,
        enKeyCount,
        hiKeyCount,
        failedLoginsCount: failedLogins.length,
        errorLogCount: clientErrors.length,
        todayIso,
        language,
      }),
    [
      dataset,
      storageSnapshot,
      idbSupported,
      isOnline,
      enKeyCount,
      hiKeyCount,
      failedLogins.length,
      clientErrors.length,
      todayIso,
      language,
    ]
  );

  const duplicates = useMemo(() => detectDuplicateRecords(dataset), [dataset]);
  const automations = useMemo(
    () => buildAutomationMonitorItems(dataset, operationsState, escalationRules),
    [dataset, operationsState, escalationRules]
  );
  const migrations = useMemo(
    () => buildMigrationReadinessReport(dataset, language),
    [dataset, language]
  );

  const tabs: { id: ReliabilityTab; label: string; icon: typeof Activity; badge?: number }[] = [
    { id: 'health', label: t('p15.reliability.tabHealth'), icon: Activity },
    {
      id: 'duplicates',
      label: t('p15.reliability.tabDuplicates'),
      icon: Copy,
      badge: duplicates.length || undefined,
    },
    {
      id: 'logins',
      label: t('p15.reliability.tabLogins'),
      icon: UserX,
      badge: failedLogins.length || undefined,
    },
    { id: 'automations', label: t('p15.reliability.tabAutomations'), icon: Cpu },
    {
      id: 'errors',
      label: t('p15.reliability.tabErrors'),
      icon: AlertTriangle,
      badge: clientErrors.length || undefined,
    },
    { id: 'migrations', label: t('p15.reliability.tabMigrations'), icon: DatabaseZap },
  ];

  function statusTone(status: 'ok' | 'warn' | 'error' | 'ready' | 'attention') {
    if (status === 'ok' || status === 'ready') {
      return 'bg-dusad-green-100 text-dusad-green-700 border-brand-green/25';
    }
    if (status === 'error') {
      return 'bg-status-danger/10 text-status-danger border-status-danger/30';
    }
    return 'bg-brand-orange-soft text-[#7A3B08] border-dusad-warm-200';
  }

  function statusLabel(status: 'ok' | 'warn' | 'error' | 'ready' | 'attention') {
    switch (status) {
      case 'ok':
        return t('p15.reliability.statusOk');
      case 'warn':
        return t('p15.reliability.statusWarn');
      case 'error':
        return t('p15.reliability.statusError');
      case 'ready':
        return t('p15.reliability.statusReady');
      case 'attention':
        return t('p15.reliability.statusAttention');
    }
  }

  return (
    <Surface className="overflow-hidden">
      <div className="border-b border-sage-500/60 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-sage-900">
              {t('p15.reliability.title')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">{t('p15.reliability.subtitle')}</p>
          </div>
          <span className="inline-flex items-center rounded-md border border-dusad-warm-200 bg-brand-orange-soft px-2 py-0.5 text-[11px] font-semibold text-[#7A3B08]">
            {t('p15.reliability.simOnlyBadge')}
          </span>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-lg border border-dusad-warm-200/80 bg-brand-orange-soft/55 px-3 py-2 text-[11px] text-[#7A3B08]">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>{t('p15.reliability.disclaimer')}</p>
        </div>

        {/* Tab Strip */}
        <div role="tablist" aria-label={t('p15.reliability.title')} className="mt-4 flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-brand-green bg-brand-green text-white'
                    : 'border-sage-500/80 bg-white text-sage-800 hover:bg-sage-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`rounded px-1 font-mono text-[10px] font-semibold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-brand-orange-soft text-[#7A3B08]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5">
        {activeTab === 'health' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {healthItems.map((item, idx) => {
              const spanFull = healthItems.length % 2 === 1 && idx === healthItems.length - 1;
              return (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-3 rounded-lg border border-sage-400/80 bg-sage-100/55 p-3.5 ${
                    spanFull ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-sage-900">{item.label}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-sage-700">{item.detail}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusTone(
                      item.status
                    )}`}
                  >
                    {statusLabel(item.status)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'duplicates' && (
          <div>
            {duplicates.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-brand-green/25 bg-dusad-green-100/60 px-4 py-3 text-xs text-dusad-green-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('p15.reliability.noDuplicates')}</span>
              </div>
            ) : (
              <ul className="divide-y divide-sage-300 rounded-lg border border-sage-400/80">
                {duplicates.map((dup) => (
                  <li key={dup.id} className="p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sage-900">
                        [{dup.entityType.toUpperCase()}] {dup.matchedValue}
                      </span>
                      <span className="font-mono text-[11px] text-brand-orange-text">
                        {dup.recordIds.join(', ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-sage-700">{dup.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'logins' && (
          <div className="flex flex-col gap-3">
            {failedLogins.length > 0 && (
              <div className="flex justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    clearFailedLogins();
                    setFailedLogins([]);
                  }}
                >
                  {t('p15.reliability.clearLog')}
                </Button>
              </div>
            )}
            {failedLogins.length === 0 ? (
              <p className="rounded-lg border border-sage-300 bg-sage-100/60 px-4 py-3 text-xs text-sage-700">
                {t('p15.reliability.noFailedLogins')}
              </p>
            ) : (
              <ul className="divide-y divide-sage-300 rounded-lg border border-sage-400/80">
                {failedLogins.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-sage-900">{entry.email}</p>
                      <p className="mt-0.5 text-[11px] text-sage-700">{entry.reason}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-sage-600">
                      {entry.timestamp}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'automations' && (
          <div>
            {automations.length === 0 ? (
              <p className="rounded-lg border border-sage-300 bg-sage-100/60 px-4 py-3 text-xs text-sage-700">
                {t('p15.reliability.noAutomations')}
              </p>
            ) : (
              <ul className="divide-y divide-sage-300 rounded-lg border border-sage-400/80">
                {automations.map((auto) => (
                  <li key={auto.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-sage-900">{auto.name}</p>
                      <p className="mt-0.5 text-[11px] text-sage-700">
                        {auto.type.replace('_', ' ')} · {auto.scheduleOrTrigger}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                        auto.active
                          ? 'border-brand-green/25 bg-dusad-green-100 text-dusad-green-700'
                          : 'border-sage-400 bg-sage-100 text-sage-700'
                      }`}
                    >
                      {auto.active ? t('p15.reliability.activeLabel') : t('p15.reliability.pausedLabel')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'errors' && (
          <div className="flex flex-col gap-3">
            {clientErrors.length > 0 && (
              <div className="flex justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    clearClientErrors();
                    setClientErrors([]);
                  }}
                >
                  {t('p15.reliability.clearLog')}
                </Button>
              </div>
            )}
            {clientErrors.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-brand-green/25 bg-dusad-green-100/60 px-4 py-3 text-xs text-dusad-green-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('p15.reliability.noErrors')}</span>
              </div>
            ) : (
              <ul className="divide-y divide-sage-300 rounded-lg border border-sage-400/80">
                {clientErrors.map((err) => (
                  <li key={err.id} className="p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-status-danger">
                        [{err.source}] {err.message}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-sage-600">
                        {err.timestamp}
                      </span>
                    </div>
                    {err.detail && (
                      <p className="mt-1 break-all font-mono text-[10px] text-sage-700">
                        {err.detail}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'migrations' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {migrations.map((mig) => (
              <div
                key={mig.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-sage-400/80 bg-sage-100/55 p-3.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-sage-900">{mig.label}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-sage-700">{mig.detail}</p>
                </div>
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusTone(
                    mig.status
                  )}`}
                >
                  {statusLabel(mig.status)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Surface>
  );
}
