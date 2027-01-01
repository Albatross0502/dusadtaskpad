import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { DemoDataset } from '../../types/domain';
import type { PermissionMatrix, SystemSettings } from '../../utils/admin';
import type { NotificationPrefs } from '../../utils/communication';
import {
  buildSystemBackupPayload,
  downloadJsonFile,
  formatBytes,
  parseAndValidateBackupJson,
  serializeSystemBackup,
  summarizeDatasetCounts,
  type LastBackupMeta,
  type SystemBackupPayload,
  type SystemRouteId,
} from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { SystemSubNav } from './SystemSubNav';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';

interface SystemBackupStatusViewProps {
  dataset: DemoDataset;
  permissionMatrix: PermissionMatrix;
  systemSettings: SystemSettings;
  notificationPrefs: NotificationPrefs;
  lastBackupMeta: LastBackupMeta;
  currentUserName: string;
  todayIso: string;
  timestamp: string;
  onNavigate: (routeId: SystemRouteId) => void;
  onExportRecorded: (filename: string) => void;
  onRestoreBackup: (payload: SystemBackupPayload) => void;
}

export function SystemBackupStatusView({
  dataset,
  permissionMatrix,
  systemSettings,
  notificationPrefs,
  lastBackupMeta,
  currentUserName,
  todayIso,
  timestamp,
  onNavigate,
  onExportRecorded,
  onRestoreBackup,
}: SystemBackupStatusViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    sizeBytes: number;
    payload: SystemBackupPayload;
  } | null>(null);

  const supabaseEnabled = isSupabaseClientEnabled();
  const counts = summarizeDatasetCounts(dataset);

  function handleExport() {
    const filename = `dusad-taskpad-backup-${todayIso}.json`;
    const payload = buildSystemBackupPayload({
      dataset,
      permissionMatrix,
      systemSettings,
      notificationPrefs,
      exportedAt: timestamp,
      exportedBy: currentUserName,
    });
    const json = serializeSystemBackup(payload);
    downloadJsonFile(filename, json);
    onExportRecorded(filename);
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImportError(null);
    setPendingRestore(null);
    if (!file) {
      return;
    }
    try {
      const raw = await file.text();
      const result = parseAndValidateBackupJson(raw);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingRestore({
        filename: file.name,
        sizeBytes: file.size,
        payload: result.payload,
      });
    } catch {
      setImportError('Unable to read the selected file in this browser.');
    }
  }

  function handleConfirmRestore() {
    if (!pendingRestore) {
      return;
    }
    onRestoreBackup(pendingRestore.payload);
    setPendingRestore(null);
    setImportError(null);
  }

  const pendingCounts = pendingRestore
    ? summarizeDatasetCounts(pendingRestore.payload.dataset)
    : null;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          System
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          Backup &amp; Restore Status
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          Export or restore manual JSON snapshots stored on your own device.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          {supabaseEnabled ? (
            <>
              <span className="font-semibold">Live Supabase connected:</span> Manual JSON exports
              still work as downloadable snapshots of your current view, but automated PostgreSQL
              backups and point-in-time recovery (PITR) must be configured in your{' '}
              <span className="font-semibold">Supabase Dashboard</span>. Local JSON restore is
              disabled to protect live records.
            </>
          ) : (
            <>
              <span className="font-semibold">No automated server backups exist:</span> Because
              DUSAD TASKPAD runs strictly inside the browser with no backend server, scheduled cloud
              backups, point-in-time recovery, and off-device sync are{' '}
              <span className="font-semibold">not</span> active. Always download a manual JSON
              snapshot before clearing browser data.
            </>
          )}
        </p>
      </div>

      <SystemSubNav activeRouteId="system-backup" onNavigate={onNavigate} />

      {/* Status Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs text-sage-700">Automated Backups</p>
          <p className="mt-1 font-display text-lg font-semibold text-sage-900">
            {supabaseEnabled ? 'Manage in Supabase' : 'Disabled'}
          </p>
          <p className="mt-1 text-[11px] text-sage-700">
            {supabaseEnabled ? 'Enable daily backups / PITR in dashboard' : 'Frontend demo mode only'}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs text-sage-700">Last Manual Export</p>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-sage-900">
            {lastBackupMeta.lastExportAt ?? 'Never'}
          </p>
          <p className="mt-1 truncate text-[11px] text-sage-700">
            {lastBackupMeta.lastExportFilename ?? 'No local JSON download recorded'}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-xs text-sage-700">Last Manual Restore</p>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-sage-900">
            {lastBackupMeta.lastRestoreAt ?? 'Never'}
          </p>
          <p className="mt-1 truncate text-[11px] text-sage-700">
            {lastBackupMeta.lastRestoreBy
              ? `By ${lastBackupMeta.lastRestoreBy}`
              : 'No restore performed yet'}
          </p>
        </Surface>

        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs text-sage-700">IndexedDB File Blobs</p>
          <p className="mt-1 font-display text-lg font-semibold text-sage-900">Excluded</p>
          <p className="mt-1 text-[11px] text-sage-700">
            {counts.attachmentsIndexedDb} attachment(s) stay metadata-only
          </p>
        </Surface>
      </div>

      {/* Export + Restore Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Surface className="flex flex-col justify-between gap-4 p-5">
          <div>
            <div className="flex items-center gap-2">
              <Download className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-sage-900">
                Export Manual JSON Backup
              </h3>
            </div>
            <p className="mt-1 text-xs text-sage-800">
              Downloads a versioned <span className="font-mono">.json</span> file containing your
              current browser workspace state:
            </p>
            <ul className="mt-3 space-y-1.5 text-xs text-sage-800">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>
                  {counts.tasks} tasks, {counts.employees} employees, {counts.departments}{' '}
                  departments
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>
                  {counts.recurringTemplates} recurring templates, {counts.comments} comments,{' '}
                  {counts.linkedDocuments} linked docs
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>
                  {counts.activities} activity/audit events, {counts.notifications} notifications
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>Simulated permission matrix, system settings, and notification preferences</span>
              </li>
            </ul>
            <p className="mt-3 rounded-lg border border-sage-500/60 bg-sage-100/80 px-3 py-2 text-[11px] text-sage-800">
              Not included: Binary file blobs inside browser <span className="font-mono">IndexedDB</span>{' '}
              (&gt; 350 KB) and your remembered demo login session.
            </p>
          </div>
          <div>
            <Button
              variant="primary"
              size="sm"
              icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleExport}
            >
              Download JSON Backup
            </Button>
          </div>
        </Surface>

        <Surface className="flex flex-col justify-between gap-4 p-5">
          <div>
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-sage-800" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-sage-900">
                Restore from JSON Backup
              </h3>
            </div>
            {supabaseEnabled ? (
              <p className="mt-2 rounded-lg border border-dusad-green-600/35 bg-dusad-green-100/50 px-3 py-2.5 text-xs leading-relaxed text-sage-900">
                Disabled while live Supabase is connected to prevent overwriting synced company
                records with an older local snapshot. Restore the database via Supabase backups /
                PITR, or import approved CSV/Excel sheets through{' '}
                <span className="font-semibold">System → Data Status → Master Data Import</span>.
              </p>
            ) : (
              <>
                <p className="mt-1 text-xs text-sage-800">
                  Select a previously exported DUSAD TASKPAD <span className="font-mono">.json</span>{' '}
                  file. Contents are validated and previewed before replacing local state.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleFileSelected(e)}
                  className="hidden"
                  aria-label="Choose JSON backup file"
                />

                {importError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2.5 text-xs text-sage-900"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
                    <span>{importError}</span>
                  </div>
                )}

                {pendingRestore && pendingCounts && (
                  <div className="mt-3 rounded-lg border border-brand-green/45 bg-dusad-green-100/55 p-3.5 text-xs text-sage-900">
                    <div className="flex items-center gap-1.5 font-semibold text-sage-900">
                      <FileJson className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
                      <span className="break-all">{pendingRestore.filename}</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-sage-700">
                      {formatBytes(pendingRestore.sizeBytes)} · Exported{' '}
                      {pendingRestore.payload.exportedAt} by {pendingRestore.payload.exportedBy}
                    </p>
                    <p className="mt-2 text-xs text-sage-800">
                      Ready to restore{' '}
                      <span className="font-mono font-semibold">{pendingCounts.tasks}</span> tasks,{' '}
                      <span className="font-mono font-semibold">{pendingCounts.employees}</span>{' '}
                      employees,{' '}
                      <span className="font-mono font-semibold">{pendingCounts.departments}</span>{' '}
                      departments, and{' '}
                      <span className="font-mono font-semibold">{pendingCounts.activities}</span> audit
                      events.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button variant="primary" size="sm" onClick={handleConfirmRestore}>
                        Confirm &amp; Restore Backup
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPendingRestore(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
                {!pendingRestore && !importError && (
                  <p className="mt-3 rounded-lg border border-sage-500/60 bg-sage-100/80 px-3 py-2 text-[11px] leading-relaxed text-sage-800">
                    Accepts <span className="font-mono">.json</span> exports (format{' '}
                    <span className="font-mono">dusad-taskpad-backup</span>, schema v1). Restoring
                    replaces your active browser dataset, permissions, settings, and notification
                    preferences after you confirm.
                  </p>
                )}
              </>
            )}
          </div>

          {!supabaseEnabled && !pendingRestore && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose Backup File
              </Button>
            </div>
          )}
        </Surface>
      </div>

      {/* Honest Demo vs Production Table */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-500/60 px-5 py-4">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Demonstration Mode vs Real Production Rollout
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Transparent summary of what this frontend demo provides versus what a live company
            deployment requires.
          </p>
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-5 py-2.5">Capability</th>
                <th className="px-4 py-2.5">
                  {supabaseEnabled ? 'Current Live Setup' : 'Current Browser Demo'}
                </th>
                <th className="px-5 py-2.5">Live Production Requirement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/45 text-sage-800">
              <tr className="transition-colors hover:bg-sage-100/60">
                <td className="px-5 py-3 font-semibold text-sage-900">Automated Backups</td>
                <td className="px-4 py-3">
                  {supabaseEnabled
                    ? 'Configure daily backups / PITR in Supabase Dashboard'
                    : 'Not available (manual JSON download only)'}
                </td>
                <td className="px-5 py-3">Scheduled encrypted server snapshots &amp; retention</td>
              </tr>
              <tr className="transition-colors hover:bg-sage-100/60">
                <td className="px-5 py-3 font-semibold text-sage-900">File Attachment Safety</td>
                <td className="px-4 py-3">
                  {supabaseEnabled
                    ? 'Private Supabase Storage bucket + local fallback metadata'
                    : 'Browser IndexedDB (excluded from JSON backups)'}
                </td>
                <td className="px-5 py-3">Versioned cloud object storage with access rules</td>
              </tr>
              <tr className="transition-colors hover:bg-sage-100/60">
                <td className="px-5 py-3 font-semibold text-sage-900">Multi-Device Sync</td>
                <td className="px-4 py-3">
                  {supabaseEnabled
                    ? 'Active via Supabase PostgreSQL + RLS'
                    : 'None — isolated per browser profile'}
                </td>
                <td className="px-5 py-3">Central API &amp; relational/document database</td>
              </tr>
              <tr className="transition-colors hover:bg-sage-100/60">
                <td className="px-5 py-3 font-semibold text-sage-900">Authentication &amp; Audit</td>
                <td className="px-4 py-3">
                  {supabaseEnabled
                    ? 'Verified via Supabase Auth (RLS active; demo switcher disabled)'
                    : 'Local sign-in mode (disabled when Supabase is connected)'}
                </td>
                <td className="px-5 py-3">Server-verified auth, RBAC, and immutable audit trail</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="divide-y divide-sage-500/45 md:hidden">
          {[
            {
              title: 'Automated Backups',
              demo: supabaseEnabled
                ? 'Configure daily backups / PITR in Supabase Dashboard'
                : 'Not available (manual JSON download only)',
              prod: 'Scheduled encrypted server snapshots & retention',
            },
            {
              title: 'File Attachment Safety',
              demo: supabaseEnabled
                ? 'Private Supabase Storage bucket + local fallback metadata'
                : 'Browser IndexedDB (excluded from JSON backups)',
              prod: 'Versioned cloud object storage with access rules',
            },
            {
              title: 'Multi-Device Sync',
              demo: supabaseEnabled
                ? 'Active via Supabase PostgreSQL + RLS'
                : 'None — isolated per browser profile',
              prod: 'Central API & relational/document database',
            },
            {
              title: 'Authentication & Audit',
              demo: supabaseEnabled
                ? 'Verified via Supabase Auth (RLS active; demo switcher disabled)'
                : 'Local sign-in mode (disabled when Supabase is connected)',
              prod: 'Server-verified auth, RBAC, and immutable audit trail',
            },
          ].map((row) => (
            <div key={row.title} className="space-y-1.5 p-4 text-xs">
              <p className="font-semibold text-sage-900">{row.title}</p>
              <p className="text-sage-800">
                <span className="font-medium text-sage-900">Demo:</span> {row.demo}
              </p>
              <p className="text-sage-800">
                <span className="font-medium text-dusad-green-700">Production:</span> {row.prod}
              </p>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}
