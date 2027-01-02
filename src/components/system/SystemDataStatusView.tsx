import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type { DemoDataset, OperationsStateRecord } from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { toIsoDate } from '../../utils/dashboard';
import { getIndexedDbStats, type IndexedDbStats } from '../../utils/fileStore';
import type { EscalationRuleRecord } from '../../utils/notificationChannels';
import {
  formatBytes,
  measureLocalStorageKeys,
  summarizeDatasetCounts,
  type SystemRouteId,
} from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { ReliabilityCenterPanel } from './ReliabilityCenterPanel';
import { MasterDataImportPanel } from './MasterDataImportPanel';
import { GoogleDriveStatusCard } from './GoogleDriveStatusCard';
import { FirebaseMigrationStatusCard } from './FirebaseMigrationStatusCard';
import { SupabaseStatusCard } from './SupabaseStatusCard';
import { SystemSubNav } from './SystemSubNav';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type { MasterImportPreviewResult } from '../../utils/masterDataImport';

interface SystemDataStatusViewProps {
  dataset: DemoDataset;
  operationsState?: OperationsStateRecord;
  escalationRules?: EscalationRuleRecord[];
  todayIso?: string;
  canImportMasterData?: boolean;
  onCommitMasterImport?: (
    preview: MasterImportPreviewResult,
    approvedRowNumbers: number[],
    notes: string
  ) => void;
  onNavigate: (routeId: SystemRouteId) => void;
  onResetAllDemoData: (clearIndexedDb: boolean) => Promise<void>;
}

export function SystemDataStatusView({
  dataset,
  operationsState,
  escalationRules,
  todayIso,
  canImportMasterData = false,
  onCommitMasterImport,
  onNavigate,
  onResetAllDemoData,
}: SystemDataStatusViewProps) {
  const { t } = useLanguage();
  const [snapshotTick, setSnapshotTick] = useState(0);
  const [idbStats, setIdbStats] = useState<IndexedDbStats>({
    supported: true,
    count: 0,
    totalBytes: 0,
  });
  const [loadingIdb, setLoadingIdb] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearFilesToo, setClearFilesToo] = useState(true);
  const [resetting, setResetting] = useState(false);

  const lsSnapshot = useMemo(() => {
    void snapshotTick;
    return measureLocalStorageKeys();
  }, [snapshotTick, dataset]);

  const counts = useMemo(() => summarizeDatasetCounts(dataset), [dataset]);

  const loadIdb = useCallback(async () => {
    setLoadingIdb(true);
    const stats = await getIndexedDbStats();
    setIdbStats(stats);
    setLoadingIdb(false);
  }, []);

  useEffect(() => {
    void loadIdb();
  }, [loadIdb, snapshotTick]);

  async function handleRefresh() {
    setSnapshotTick((n) => n + 1);
  }

  async function handleConfirmReset() {
    setResetting(true);
    try {
      await onResetAllDemoData(clearFilesToo);
      setConfirmOpen(false);
      setSnapshotTick((n) => n + 1);
    } finally {
      setResetting(false);
    }
  }

  const recordTiles = [
    { key: 'tasks', label: t('systemData.tileTasks'), value: counts.tasks },
    { key: 'employees', label: t('systemData.tileEmployees'), value: counts.employees },
    { key: 'departments', label: t('systemData.tileDepartments'), value: counts.departments },
    { key: 'recurringTemplates', label: t('systemData.tileRecurringTemplates'), value: counts.recurringTemplates },
    { key: 'taskTemplates', label: t('systemData.tileTaskTemplates'), value: counts.taskTemplates },
    { key: 'comments', label: t('systemData.tileComments'), value: counts.comments },
    { key: 'linkedDocuments', label: t('systemData.tileLinkedDocuments'), value: counts.linkedDocuments },
    { key: 'activities', label: t('systemData.tileActivities'), value: counts.activities },
    { key: 'notifications', label: t('systemData.tileNotifications'), value: counts.notifications },
  ];

  const getKeyLabel = (key: string, fallback: string) => {
    const k = `systemData.keys.${key}.label`;
    const val = t(k);
    return val === k ? fallback : val;
  };
  const getKeyDesc = (key: string, fallback: string) => {
    const k = `systemData.keys.${key}.description`;
    const val = t(k);
    return val === k ? fallback : val;
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('systemData.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('systemData.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('systemData.subtitle')}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => void handleRefresh()}
        >
          {t('systemData.refreshBtn')}
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          {isSupabaseClientEnabled() ? (
            <>
              <span className="font-semibold">Live Supabase connected:</span>{' '}
              Sign-in, Organisation master data, Tasks, Checklists, Comments, Approvals, Activity
              Logs, Templates, Linked Documents (new links), Notification read-status &amp;
              preferences, Permission Matrix, Settings, Master Data Import, and private task file
              uploads sync to Supabase under RLS. External Gmail/WhatsApp dispatch, server-side
              alert generation, and local JSON backup exports still run in this browser.
            </>
          ) : (
            <>
              <span className="font-semibold">{t('systemData.noticeTitle')}</span>{' '}
              {t('systemData.noticeBody')}
            </>
          )}
        </p>
      </div>

      <SystemSubNav activeRouteId="system-data" onNavigate={onNavigate} />

      <FirebaseMigrationStatusCard />
      <SupabaseStatusCard />
      <GoogleDriveStatusCard />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs text-sage-700">{t('systemData.kpiLsLabel')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {formatBytes(lsSnapshot.knownBytes)}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sage-300/75">
            <div
              className="h-full rounded-full bg-brand-green transition-all"
              style={{ width: `${Math.max(lsSnapshot.knownBytes > 0 ? 2 : 0, lsSnapshot.usagePercent)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-sage-700">
            {t('systemData.kpiLsCap', {
              percent: lsSnapshot.usagePercent,
              quota: formatBytes(lsSnapshot.estimatedQuotaBytes),
            })}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs text-sage-700">{t('systemData.kpiIdbLabel')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {loadingIdb ? '…' : idbStats.supported ? idbStats.count : t('systemData.naLabel')}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {loadingIdb
              ? t('systemData.kpiIdbLoading')
              : idbStats.supported
                ? t('systemData.kpiIdbLocal', { size: formatBytes(idbStats.totalBytes) })
                : t('systemData.kpiIdbUnavailable')}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs text-sage-700">{t('systemData.kpiRecordsLabel')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {counts.tasks}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {t('systemData.kpiRecordsSub', {
              employees: counts.employees,
              departments: counts.departments,
            })}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-xs text-sage-700">{t('systemData.kpiAttachmentsLabel')}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {counts.attachmentsTotal}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {t('systemData.kpiAttachmentsSub', {
              local: counts.attachmentsLocal,
              idb: counts.attachmentsIndexedDb,
              meta: counts.attachmentsMetadata,
            })}
          </p>
        </Surface>
      </div>

      {/* Record Counts Breakdown */}
      <Surface className="p-5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold text-sage-900">
            {t('systemData.breakdownTitle')}
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-sage-700">{t('systemData.breakdownSubtitle')}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {recordTiles.map((tile) => (
            <div
              key={tile.key}
              className="rounded-lg border border-sage-500/60 bg-sage-100/80 px-3.5 py-3"
            >
              <p className="text-[11px] text-sage-700">{tile.label}</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-sage-900">
                {tile.value}
              </p>
            </div>
          ))}
        </div>
      </Surface>

      {/* Storage Keys Table (Desktop) + Cards (Mobile) */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-500/60 px-5 py-4">
          <h3 className="font-display text-base font-semibold text-sage-900">
            {t('systemData.keysTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            {t('systemData.keysSubtitle', { count: lsSnapshot.keys.length })}
          </p>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-5 py-2.5">{t('systemData.colStore')}</th>
                <th className="px-4 py-2.5">{t('systemData.colContents')}</th>
                <th className="px-4 py-2.5">{t('systemData.colStatus')}</th>
                <th className="px-5 py-2.5 text-right">{t('systemData.colSize')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/45">
              {lsSnapshot.keys.map((item) => (
                <tr key={item.key} className="transition-colors hover:bg-sage-100/70">
                  <td className="px-5 py-3 align-top">
                    <p className="text-xs font-semibold text-sage-900">
                      {getKeyLabel(item.key, item.label)}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">
                      {item.key}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-sage-800">
                    {getKeyDesc(item.key, item.description)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top text-xs">
                    <span
                      className={`font-medium ${
                        item.present ? 'text-dusad-green-700' : 'text-sage-700'
                      }`}
                    >
                      {item.present ? t('systemData.statusPresent') : t('systemData.statusNotSet')}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right align-top font-mono text-xs tabular-nums text-sage-900">
                    {item.present ? formatBytes(item.bytes) : '—'}
                  </td>
                </tr>
              ))}
              <tr className="transition-colors hover:bg-sage-100/70">
                <td className="px-5 py-3 align-top">
                  <p className="text-xs font-semibold text-sage-900">
                    {t('systemData.idbStoreLabel')}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-sage-700">
                    dusad_taskpad_files_v1
                  </p>
                </td>
                <td className="px-4 py-3 align-top text-xs text-sage-800">
                  {t('systemData.idbStoreDesc')}
                </td>
                <td className="whitespace-nowrap px-4 py-3 align-top text-xs">
                  <span
                    className={`font-medium ${
                      idbStats.supported ? 'text-dusad-green-700' : 'text-status-danger'
                    }`}
                  >
                    {idbStats.supported
                      ? t('systemData.statusFiles', { count: idbStats.count })
                      : t('systemData.statusUnavailable')}
                  </span>
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right align-top font-mono text-xs tabular-nums text-sage-900">
                  {idbStats.supported ? formatBytes(idbStats.totalBytes) : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-sage-500/45 md:hidden">
          {lsSnapshot.keys.map((item) => (
            <div key={item.key} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-sage-900">
                  {getKeyLabel(item.key, item.label)}
                </p>
                <span className="shrink-0 font-mono text-xs tabular-nums text-sage-800">
                  {item.present ? formatBytes(item.bytes) : t('systemData.statusNotSet')}
                </span>
              </div>
              <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">{item.key}</p>
              <p className="mt-1.5 text-xs text-sage-800">
                {getKeyDesc(item.key, item.description)}
              </p>
            </div>
          ))}
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-sage-900">
                {t('systemData.idbStoreLabel')}
              </p>
              <span className="shrink-0 font-mono text-xs tabular-nums text-sage-800">
                {idbStats.supported ? formatBytes(idbStats.totalBytes) : t('systemData.naLabel')}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-sage-700">
              dusad_taskpad_files_v1
            </p>
            <p className="mt-1.5 text-xs text-sage-800">
              {idbStats.supported
                ? t('systemData.idbStoreMobileDesc', { count: idbStats.count })
                : t('systemData.idbUnavailableDesc')}
            </p>
          </div>
        </div>
      </Surface>

      {/* Phase 15 Attachment Access Control Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500 bg-sage-100 px-3.5 py-3 text-xs text-sage-800">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <div>
          <p className="font-semibold text-sage-900">
            {t(
              isSupabaseClientEnabled()
                ? 'p15.reliability.attachmentNoticeLiveTitle'
                : 'p15.reliability.attachmentNoticeTitle'
            )}
          </p>
          <p className="mt-0.5 leading-relaxed">
            {t(
              isSupabaseClientEnabled()
                ? 'p15.reliability.attachmentNoticeLiveBody'
                : 'p15.reliability.attachmentNoticeBody'
            )}
          </p>
        </div>
      </div>

      {/* Phase 15 Reliability & Security Readiness Center */}
      {operationsState && (
        <ReliabilityCenterPanel
          dataset={dataset}
          operationsState={operationsState}
          escalationRules={escalationRules}
          storageSnapshot={lsSnapshot}
          idbSupported={idbStats.supported}
          todayIso={todayIso ?? toIsoDate(new Date())}
        />
      )}

      {/* Prod Phase 5 Master Data Import & Preservation */}
      {onCommitMasterImport && (
        <MasterDataImportPanel
          dataset={dataset}
          todayIso={todayIso ?? toIsoDate(new Date())}
          canCommit={canImportMasterData}
          onCommitBatch={onCommitMasterImport}
        />
      )}

      {/* Reset Demo Data Section */}
      {isSupabaseClientEnabled() ? (
        <Surface className="relative overflow-hidden border-dusad-green-600/35 p-5">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-green-600" />
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                {t('systemData.resetDisabledTitle')}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-sage-800">
                {t('systemData.resetDisabledBody')}
              </p>
            </div>
          </div>
        </Surface>
      ) : (
        <Surface className="relative overflow-hidden border-status-danger/35 p-5">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-sage-900">
                <AlertTriangle className="h-4 w-4 text-status-danger" aria-hidden="true" />
                {t('systemData.resetTitle')}
              </h3>
              <p className="mt-1 text-xs text-sage-800">{t('systemData.resetBody')}</p>
            </div>
            {!confirmOpen && (
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setConfirmOpen(true)}
              >
                {t('systemData.resetBtn')}
              </Button>
            )}
          </div>

          {confirmOpen && (
            <div className="mt-4 rounded-lg border border-status-danger/30 bg-status-danger/8 p-4">
              <p className="text-xs font-semibold text-status-danger">
                {t('systemData.confirmTitle')}
              </p>
              <p className="mt-1 text-xs text-sage-800">{t('systemData.confirmBody')}</p>
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-sage-900">
                <input
                  type="checkbox"
                  checked={clearFilesToo}
                  onChange={(e) => setClearFilesToo(e.target.checked)}
                  className="h-4 w-4 rounded border-status-danger/45 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
                />
                {t('systemData.confirmIdb')}
              </label>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={resetting}
                  onClick={() => void handleConfirmReset()}
                >
                  {resetting ? t('systemData.resettingBtn') : t('systemData.confirmBtn')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={resetting}
                  onClick={() => setConfirmOpen(false)}
                >
                  {t('systemData.cancelBtn')}
                </Button>
              </div>
            </div>
          )}
        </Surface>
      )}
    </div>
  );
}
