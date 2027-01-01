import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, CloudOff, HardDrive, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  checkSupabaseConnectionHealth,
  getSupabaseConnectionStatus,
  type SupabaseHealthCheckResult,
} from '../../lib/supabase/client';
import {
  fetchLiveSupabaseCounts,
  getActiveSupabaseAuthUser,
  type LiveTableCounts,
} from '../../lib/supabase/service';
import { formatBytes } from '../../utils/system';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

export function SupabaseStatusCard() {
  const status = getSupabaseConnectionStatus();
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<SupabaseHealthCheckResult | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [counts, setCounts] = useState<LiveTableCounts | null>(null);

  async function runCheck() {
    if (!status.configured) return;
    setChecking(true);
    try {
      const [h, u] = await Promise.all([
        checkSupabaseConnectionHealth(),
        getActiveSupabaseAuthUser(),
      ]);
      setHealth(h);
      setAuthUser(u);
      if (u) {
        const c = await fetchLiveSupabaseCounts();
        setCounts(c);
      } else {
        setCounts(null);
      }
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    void runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.configured]);

  return (
    <Surface className="relative overflow-hidden p-5" data-testid="supabase-status-card">
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[3px] ${
          status.configured ? 'bg-brand-green' : 'bg-sage-500'
        }`}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Production Backend · Supabase
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            {status.configured ? (
              <Cloud className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            ) : (
              <CloudOff className="h-4 w-4 text-sage-700" aria-hidden="true" />
            )}
            {status.configured ? 'Supabase Backend Connected' : 'Browser-Local Mode'}
          </h3>
          <p className="mt-1 text-xs text-sage-700">{status.message}</p>
        </div>

        {status.configured && (
          <Button
            variant="secondary"
            size="sm"
            disabled={checking}
            icon={<RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void runCheck()}
            data-testid="supabase-check-btn"
          >
            {checking ? 'Checking…' : 'Check Connection'}
          </Button>
        )}
      </div>

      {status.configured && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
            <p className="text-[11px] text-sage-700">API & Auth Health</p>
            <p className="mt-1 flex items-center gap-1.5 font-semibold text-sage-900">
              {health?.reachable ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
                  Online ({health.latencyMs} ms)
                </>
              ) : health ? (
                <span className="text-status-danger">{health.message}</span>
              ) : (
                'Checking…'
              )}
            </p>
            {health?.authVersion && (
              <p className="mt-0.5 font-mono text-[10px] text-sage-700">{health.authVersion}</p>
            )}
          </div>

          <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
            <p className="text-[11px] text-sage-700">Project Endpoint</p>
            <p className="mt-1 break-all font-mono text-[11px] font-semibold text-sage-900">
              {health?.projectUrl ?? 'Configured'}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[10px] text-dusad-green-700">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Public publishable key only
            </p>
          </div>

          <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs">
            <p className="text-[11px] text-sage-700">Active Auth Session</p>
            <p className="mt-1 break-all font-semibold text-sage-900">
              {authUser ? authUser.email : 'Demo local session'}
            </p>
            <p className="mt-0.5 text-[10px] text-sage-700">
              {authUser
                ? counts
                  ? `RLS rows: ${counts.departments ?? '—'} depts · ${counts.employees ?? '—'} staff · ${counts.tasks ?? '—'} tasks · ${counts.importBatches ?? '—'} imports`
                  : 'Authenticated via Supabase JWT'
                : 'Sign in with a linked Supabase Auth account for live DB writes'}
            </p>
          </div>

          <div className="rounded-lg border border-sage-500/60 bg-sage-100/70 px-3.5 py-2.5 text-xs" data-testid="supabase-storage-tile">
            <p className="flex items-center gap-1 text-[11px] text-sage-700">
              <HardDrive className="h-3 w-3 text-dusad-green-700" aria-hidden="true" />
              Supabase Storage Used
            </p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-sage-900">
              {authUser
                ? counts && counts.attachmentBytes !== null
                  ? formatBytes(counts.attachmentBytes)
                  : checking
                    ? 'Checking…'
                    : '—'
                : 'Sign in required'}
            </p>
            <p className="mt-0.5 text-[10px] text-sage-700">
              {authUser
                ? counts && counts.attachmentFiles !== null
                  ? `${counts.attachmentFiles} file(s) in task-attachments · full plan quota in Supabase Dashboard → Usage`
                  : 'task-attachments private bucket'
                : 'Full plan quota is shown in Supabase Dashboard → Usage'}
            </p>
          </div>
        </div>
      )}

      {status.awaitingItems.length > 0 && (
        <div className="mt-4 rounded-lg border border-sage-500/50 bg-sage-100/50 px-3.5 py-2.5 text-xs text-sage-800">
          <p className="font-semibold text-sage-900">Next steps to complete team cutover:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-sage-700">
            {status.awaitingItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </Surface>
  );
}
