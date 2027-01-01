import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  FolderTree,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  checkDriveConnectionHealth,
  fetchStorageStatus,
  type DriveHealthResponse,
  type StorageStatusResponse,
} from '../../lib/supabase/storage';
import { formatBytes } from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

const PROVIDER_LABELS: Record<StorageStatusResponse['activeProvider'], string> = {
  google_drive: 'Google Drive (Active)',
  supabase: 'Supabase Storage (Fallback)',
  local_preview: 'Browser-Local Preview',
};

export function GoogleDriveStatusCard() {
  const [status, setStatus] = useState<StorageStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<DriveHealthResponse | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchStorageStatus();
      setStatus(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleTestConnection() {
    if (!status?.driveConfigured) return;
    setTesting(true);
    try {
      const result = await checkDriveConnectionHealth();
      setHealth(result);
    } finally {
      setTesting(false);
    }
  }

  const configured = Boolean(status?.driveConfigured);
  const activeProvider = status?.activeProvider ?? 'local_preview';
  const missingKeys = status?.missingDriveConfig ?? [];
  const maxBytes = status?.maxFileSizeBytes ?? 25 * 1024 * 1024;
  const folderPattern = status?.folderPattern ?? 'DUSAD TASKPAD/<Department>/<Task ID>';

  return (
    <Surface className="relative overflow-hidden p-5" data-testid="drive-status-card">
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[3px] ${
          configured && status?.supabaseConfigured
            ? 'bg-brand-green'
            : configured
              ? 'bg-dusad-warm-500'
              : 'bg-sage-500'
        }`}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Document Storage · Google Drive
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            {configured ? (
              <Cloud className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            ) : (
              <CloudOff className="h-4 w-4 text-sage-700" aria-hidden="true" />
            )}
            {loading
              ? 'Checking Google Drive Status…'
              : configured
                ? 'Google Drive Connected'
                : 'Google Drive Not Configured'}
          </h3>
          <p className="mt-1 text-xs text-sage-700">
            {configured
              ? 'Uploaded task files are routed to the company Google Drive folder through the server; file metadata and audit history stay in Supabase. Employees keep signing in with Company Login ID (no Gmail login required).'
              : 'Server-side Google Drive credentials are not configured in this environment yet. No fake uploads are performed; files fall back to Supabase Storage when signed in, or browser-local preview.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            icon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void loadStatus()}
            data-testid="drive-refresh-btn"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
          {configured && (
            <Button
              variant="secondary"
              size="sm"
              disabled={testing}
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleTestConnection()}
              data-testid="drive-test-btn"
            >
              {testing ? 'Testing…' : 'Test Drive Connection'}
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="text-[11px] text-sage-700">Active Upload Provider</p>
          <p
            className="mt-1 font-semibold text-sage-900"
            data-testid="drive-active-provider"
          >
            {loading ? 'Checking…' : PROVIDER_LABELS[activeProvider]}
          </p>
          <p className="mt-0.5 text-[10px] text-sage-700">
            {activeProvider === 'google_drive'
              ? 'Drive binaries + Supabase metadata'
              : activeProvider === 'supabase'
                ? 'Private task-attachments bucket'
                : 'Local browser preview only'}
          </p>
        </div>

        <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="flex items-center gap-1 text-[11px] text-sage-700">
            <FolderTree className="h-3 w-3 text-dusad-green-700" aria-hidden="true" />
            Folder Organization
          </p>
          <p
            className="mt-1 flex flex-wrap font-mono text-[11px] font-semibold text-sage-900"
            data-testid="drive-folder-pattern"
          >
            {folderPattern.split('/').map((segment, idx, arr) => (
              <span key={`${segment}-${idx}`} className="whitespace-nowrap">
                {segment}
                {idx < arr.length - 1 ? '/' : ''}
              </span>
            ))}
          </p>
          <p className="mt-0.5 text-[10px] text-sage-700">
            Subfolders auto-created per department &amp; task
          </p>
        </div>

        <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="flex items-center gap-1 text-[11px] text-sage-700">
            <HardDrive className="h-3 w-3 text-dusad-green-700" aria-hidden="true" />
            Max Upload Size
          </p>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-sage-900">
            {formatBytes(maxBytes)}
          </p>
          <p className="mt-0.5 text-[10px] text-sage-700">
            PDF, images, CSV, TXT, Excel, Word (scripts blocked)
          </p>
        </div>

        <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="flex items-center gap-1 text-[11px] text-sage-700">
            <ShieldCheck className="h-3 w-3 text-dusad-green-700" aria-hidden="true" />
            Access &amp; Retention
          </p>
          <p className="mt-1 font-semibold text-sage-900">
            Company Login ID + Soft-Delete
          </p>
          <p className="mt-0.5 text-[10px] text-sage-700">
            Server-side credentials only; originals preserved on removal
          </p>
        </div>
      </div>

      {health && (
        <div
          role={health.ok ? 'status' : 'alert'}
          className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
            health.ok
              ? 'border-dusad-green-700/30 bg-dusad-green-100/50 text-dusad-green-700'
              : 'border-status-danger/30 bg-status-danger/8 text-status-danger'
          }`}
        >
          {health.ok ? (
            <>
              <span className="font-semibold">Live Drive check passed:</span> Root folder{' '}
              <span className="font-mono font-semibold">{health.rootFolderName ?? 'DUSAD TASKPAD'}</span>{' '}
              is reachable.
            </>
          ) : (
            <>
              <span className="font-semibold">Drive check failed:</span>{' '}
              {health.message ?? 'Could not reach the configured Google Drive root folder.'}
            </>
          )}
        </div>
      )}

      {!configured && (
        <div className="mt-4 rounded-lg border border-sage-500/50 bg-sage-100/50 px-3.5 py-2.5 text-xs text-sage-800">
          <p className="font-semibold text-sage-900">
            Setup steps to activate live Google Drive storage:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-sage-700">
            <li>
              Apply database migration{' '}
              <span className="font-mono font-medium text-sage-900">0007_google_drive_storage.sql</span>{' '}
              in Supabase so Drive file IDs, folder paths, and soft-delete fields are tracked.
            </li>
            <li>
              Create a Google Cloud service account and share the company{' '}
              <span className="font-mono font-medium text-sage-900">DUSAD TASKPAD</span> root Drive
              folder with that service account email as Editor.
            </li>
            {missingKeys.length > 0 && (
              <li>
                Configure missing server environment variables:{' '}
                <span className="font-mono font-medium text-sage-900">
                  {missingKeys.join(', ')}
                </span>
                .
              </li>
            )}
          </ul>
        </div>
      )}
    </Surface>
  );
}
