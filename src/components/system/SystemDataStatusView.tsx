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
import { SystemSubNav } from './SystemSubNav';

interface SystemDataStatusViewProps {
  dataset: DemoDataset;
  operationsState?: OperationsStateRecord;
  escalationRules?: EscalationRuleRecord[];
  todayIso?: string;
  onNavigate: (routeId: SystemRouteId) => void;
  onResetAllDemoData: (clearIndexedDb: boolean) => Promise<void>;
}

export function SystemDataStatusView({
  dataset,
  operationsState,
  escalationRules,
  todayIso,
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
    { label: 'Tasks', value: counts.tasks },
    { label: 'Employees', value: counts.employees },
    { label: 'Departments', value: counts.departments },
    { label: 'Recurring Templates', value: counts.recurringTemplates },
    { label: 'Task Templates', value: counts.taskTemplates },
    { label: 'Task Comments', value: counts.comments },
    { label: 'Linked Documents', value: counts.linkedDocuments },
    { label: 'Activity / Audit Events', value: counts.activities },
    { label: 'Notifications', value: counts.notifications },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            System
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Browser Data Status
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Inspect client-side <span className="font-mono">LocalStorage</span> keys,{' '}
            <span className="font-mono">IndexedDB</span> file usage, and demonstration dataset
            record counts.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => void handleRefresh()}
        >
          Refresh Snapshot
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">Frontend-only storage:</span> All records live inside
          this browser (<span className="font-mono">LocalStorage</span> and{' '}
          <span className="font-mono">IndexedDB</span>). There is no central server database, cloud
          sync, or cross-device persistence. Quota percentages use a conservative 5 MB estimate.
        </p>
      </div>

      <SystemSubNav activeRouteId="system-data" onNavigate={onNavigate} />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs text-sage-700">LocalStorage Used</p>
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
            {lsSnapshot.usagePercent}% of est. {formatBytes(lsSnapshot.estimatedQuotaBytes)} cap
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs text-sage-700">IndexedDB Attachments</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {loadingIdb ? '…' : idbStats.supported ? idbStats.count : 'N/A'}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {loadingIdb
              ? 'Inspecting browser store…'
              : idbStats.supported
                ? `${formatBytes(idbStats.totalBytes)} stored locally`
                : 'IndexedDB unavailable in this browser'}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs text-sage-700">Workspace Records</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {counts.tasks}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            Tasks · {counts.employees} employees · {counts.departments} depts
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-xs text-sage-700">Task Attachments</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {counts.attachmentsTotal}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {counts.attachmentsLocal} local · {counts.attachmentsIndexedDb} IDB ·{' '}
            {counts.attachmentsMetadata} meta
          </p>
        </Surface>
      </div>

      {/* Record Counts Breakdown */}
      <Surface className="p-5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold text-sage-900">
            Dataset Record Breakdown
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-sage-700">
          Live counts loaded from your active browser demonstration dataset.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {recordTiles.map((tile) => (
            <div
              key={tile.label}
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
            Browser Storage Keys
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Known <span className="font-mono">LocalStorage</span> entries and the{' '}
            <span className="font-mono">IndexedDB</span> attachment store managed by DUSAD TASKPAD.
          </p>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-5 py-2.5">Store / Key</th>
                <th className="px-4 py-2.5">Contents</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/45">
              {lsSnapshot.keys.map((item) => (
                <tr key={item.key} className="transition-colors hover:bg-sage-100/70">
                  <td className="px-5 py-3 align-top">
                    <p className="text-xs font-semibold text-sage-900">{item.label}</p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">
                      {item.key}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-sage-800">
                    {item.description}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top text-xs">
                    <span
                      className={`font-medium ${
                        item.present ? 'text-dusad-green-700' : 'text-sage-700'
                      }`}
                    >
                      {item.present ? 'Present' : 'Not Set'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right align-top font-mono text-xs tabular-nums text-sage-900">
                    {item.present ? formatBytes(item.bytes) : '—'}
                  </td>
                </tr>
              ))}
              <tr className="transition-colors hover:bg-sage-100/70">
                <td className="px-5 py-3 align-top">
                  <p className="text-xs font-semibold text-sage-900">IndexedDB File Store</p>
                  <p className="mt-0.5 font-mono text-[11px] text-sage-700">
                    dusad_taskpad_files_v1
                  </p>
                </td>
                <td className="px-4 py-3 align-top text-xs text-sage-800">
                  Larger binary task attachments (&gt; 350 KB, up to 5 MB each). Excluded from JSON
                  backup exports.
                </td>
                <td className="whitespace-nowrap px-4 py-3 align-top text-xs">
                  <span
                    className={`font-medium ${
                      idbStats.supported ? 'text-dusad-green-700' : 'text-status-danger'
                    }`}
                  >
                    {idbStats.supported ? `${idbStats.count} file(s)` : 'Unavailable'}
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
                <p className="text-xs font-semibold text-sage-900">{item.label}</p>
                <span className="shrink-0 font-mono text-xs tabular-nums text-sage-800">
                  {item.present ? formatBytes(item.bytes) : 'Not Set'}
                </span>
              </div>
              <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">{item.key}</p>
              <p className="mt-1.5 text-xs text-sage-800">{item.description}</p>
            </div>
          ))}
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-sage-900">IndexedDB File Store</p>
              <span className="shrink-0 font-mono text-xs tabular-nums text-sage-800">
                {idbStats.supported ? formatBytes(idbStats.totalBytes) : 'N/A'}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-sage-700">
              dusad_taskpad_files_v1
            </p>
            <p className="mt-1.5 text-xs text-sage-800">
              {idbStats.supported
                ? `${idbStats.count} binary attachment(s) stored on this device.`
                : 'IndexedDB is unavailable in this browser.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Phase 15 Attachment Access Control Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500 bg-sage-100 px-3.5 py-3 text-xs text-sage-800">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <div>
          <p className="font-semibold text-sage-900">
            {t('p15.reliability.attachmentNoticeTitle')}
          </p>
          <p className="mt-0.5 leading-relaxed">{t('p15.reliability.attachmentNoticeBody')}</p>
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
          todayIso={todayIso ?? new Date().toISOString().slice(0, 10)}
        />
      )}

      {/* Reset Demo Data Section */}
      <Surface className="relative overflow-hidden border-status-danger/35 p-5">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-sage-900">
              <AlertTriangle className="h-4 w-4 text-status-danger" aria-hidden="true" />
              Reset Demonstration Data
            </h3>
            <p className="mt-1 text-xs text-sage-800">
              Restore the initial sample tasks, organisation directory, permissions, settings, and
              notification preferences in this browser. Export a manual JSON backup first if you
              want to keep current changes.
            </p>
          </div>
          {!confirmOpen && (
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setConfirmOpen(true)}
            >
              Reset Demo Data
            </Button>
          )}
        </div>

        {confirmOpen && (
          <div className="mt-4 rounded-lg border border-status-danger/30 bg-status-danger/8 p-4">
            <p className="text-xs font-semibold text-status-danger">
              Confirm resetting all local workspace data?
            </p>
            <p className="mt-1 text-xs text-sage-800">
              This overwrites your current browser records with the original seeded demonstration
              dataset and resets permissions, settings, and notification preferences to defaults.
            </p>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-sage-900">
              <input
                type="checkbox"
                checked={clearFilesToo}
                onChange={(e) => setClearFilesToo(e.target.checked)}
                className="h-4 w-4 rounded border-status-danger/45 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
              />
              Also delete binary attachments stored in browser IndexedDB
            </label>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                variant="danger"
                size="sm"
                disabled={resetting}
                onClick={() => void handleConfirmReset()}
              >
                {resetting ? 'Resetting…' : 'Confirm Reset'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={resetting}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Surface>
    </div>
  );
}
