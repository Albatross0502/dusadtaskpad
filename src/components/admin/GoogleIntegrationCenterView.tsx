import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Link2,
  Link2Off,
  Lock,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  connectCentralGoogle,
  disconnectGoogle,
  fetchGoogleArchitectureStatus,
  reconnectCentralGoogle,
  requestGoogleConnectionTest,
  retryGoogleJob,
  updateGooglePolicy,
  type GoogleArchitectureSnapshot,
} from '../../lib/google/architectureClient';
import type { DemoDataset, DemoUser, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import type { AdminRouteId } from '../../utils/admin';
import {
  CENTRAL_COMPANY_GOOGLE_EMAIL,
  GOOGLE_SERVICE_DEFINITIONS,
  isServiceAvailableForAccount,
  type GoogleConnectionStatus,
  type GoogleServiceId,
} from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';
import { AdminSubNav } from './AdminSubNav';

interface GoogleIntegrationCenterViewProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
  onNavigate: (routeId: AdminRouteId) => void;
}

const STATUS_DISPLAY: Record<
  GoogleConnectionStatus,
  { label: string; colorClass: string; icon: typeof CheckCircle2 }
> = {
  connected: { label: 'Connected', colorClass: 'text-dusad-green-700', icon: CheckCircle2 },
  disconnected: { label: 'Disconnected', colorClass: 'text-sage-700', icon: Link2Off },
  expired: { label: 'Session Expired', colorClass: 'text-dusad-warm-700', icon: AlertTriangle },
  error: { label: 'Needs Attention', colorClass: 'text-status-danger', icon: XCircle },
  unavailable: { label: 'Workspace Required', colorClass: 'text-sage-600', icon: Lock },
};

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All Services',
  communication: 'Communication',
  files: 'Files & Sheets',
  planning: 'Planning',
  automation: 'Automation',
  admin: 'Admin SDK',
};

const ALL_ROLES: readonly UserRole[] = [
  'super_admin',
  'director',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
];

function buildPreviewSnapshot(): GoogleArchitectureSnapshot {
  const services = GOOGLE_SERVICE_DEFINITIONS.map((def) => {
    const avail = isServiceAvailableForAccount(def.id, CENTRAL_COMPANY_GOOGLE_EMAIL);
    return {
      id: def.id,
      name: def.name,
      phase: def.phase,
      category: def.category,
      enabled: def.id === 'drive' || def.id === 'sheets',
      status: (avail.available ? 'disconnected' : 'unavailable') as GoogleConnectionStatus,
      allowedRoles: [...def.defaultAllowedRoles],
      allowedDepartmentIds: [],
      requiredScopes: [...def.requiredScopes],
      grantedScopes: [],
      workspaceOnly: def.workspaceOnly,
      availabilityNote: def.availabilityNote,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: avail.available ? null : avail.reason ?? null,
    };
  });
  const unavailableCount = services.filter((s) => s.status === 'unavailable').length;
  return {
    ok: true,
    centralAccount: {
      email: CENTRAL_COMPANY_GOOGLE_EMAIL,
      status: 'disconnected',
      mfaAttested: false,
      connectedAt: null,
      disconnectedAt: null,
      lastCheckedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      grantedScopes: [],
      backendOAuthReady: false,
      driveServiceAccountReady: false,
      missingEnvKeys: [
        'GOOGLE_OAUTH_CLIENT_ID',
        'GOOGLE_OAUTH_CLIENT_SECRET',
        'GOOGLE_OAUTH_REFRESH_TOKEN',
      ],
    },
    summary: {
      totalServices: services.length,
      connectedCount: 0,
      disconnectedCount: services.length - unavailableCount,
      attentionCount: 0,
      unavailableCount,
      pendingSyncCount: 0,
      failedSyncCount: 0,
      lastSuccessAt: null,
    },
    services,
    syncJobs: [],
    auditLogs: [],
  };
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  return iso.slice(0, 16).replace('T', ' ');
}

export function GoogleIntegrationCenterView({
  dataset,
  currentUser,
  onNavigate,
}: GoogleIntegrationCenterViewProps) {
  const canView = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const canManage = currentUser.role === 'super_admin';
  const liveAuth = hasLiveAdminAuth();

  const [snapshot, setSnapshot] = useState<GoogleArchitectureSnapshot>(() => buildPreviewSnapshot());
  const [liveLoaded, setLiveLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [mfaChecked, setMfaChecked] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedServiceId, setExpandedServiceId] = useState<GoogleServiceId | null>(null);
  const [showTechLogs, setShowTechLogs] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<{
    serviceId?: GoogleServiceId;
    label: string;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!canView || !hasLiveAdminAuth()) {
      setLiveLoaded(false);
      return;
    }
    setLoading(true);
    const res = await fetchGoogleArchitectureStatus();
    setLoading(false);
    if (res.ok && res.snapshot) {
      setSnapshot(res.snapshot);
      setLiveLoaded(true);
      setMfaChecked(res.snapshot.centralAccount.mfaAttested);
    } else if (res.message) {
      setNotice({ type: 'error', message: res.message });
    }
  }, [canView]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const filteredServices = useMemo(() => {
    if (categoryFilter === 'all') return snapshot.services;
    return snapshot.services.filter((s) => s.category === categoryFilter);
  }, [categoryFilter, snapshot.services]);

  const failedJobs = useMemo(
    () => snapshot.syncJobs.filter((j) => j.status === 'failed'),
    [snapshot.syncJobs]
  );

  // Hard guard: employees and non-admin roles can NEVER view the Integration Center.
  if (!canView) {
    return (
      <Surface className="p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-semibold text-sage-900">
              Restricted to Super Admin
            </h2>
            <p className="mt-1 text-sm text-sage-700">
              Google integration controls, credentials, and logs are never accessible to standard
              employee accounts.
            </p>
          </div>
        </div>
      </Surface>
    );
  }

  async function handleConnect(isReconnect = false) {
    setNotice(null);
    setBusyKey(isReconnect ? 'reconnect' : 'connect');
    const res = isReconnect
      ? await reconnectCentralGoogle({ mfaVerified: mfaChecked })
      : await connectCentralGoogle({
          email: CENTRAL_COMPANY_GOOGLE_EMAIL,
          mfaVerified: mfaChecked,
        });
    setBusyKey(null);
    setNotice({ type: res.ok ? 'success' : 'error', message: res.message });
    if (res.snapshot) setSnapshot(res.snapshot);
    else void loadStatus();
  }

  async function handleTest(serviceId?: GoogleServiceId) {
    setNotice(null);
    setBusyKey(serviceId ? `test:${serviceId}` : 'test:all');
    const res = await requestGoogleConnectionTest(serviceId);
    setBusyKey(null);
    setNotice({ type: res.ok && res.healthy ? 'success' : 'error', message: res.message });
    void loadStatus();
  }

  async function handleConfirmDisconnect() {
    if (!disconnectTarget) return;
    const target = disconnectTarget;
    setDisconnectTarget(null);
    setNotice(null);
    setBusyKey(target.serviceId ? `disc:${target.serviceId}` : 'disc:all');
    const res = await disconnectGoogle(target.serviceId);
    setBusyKey(null);
    setNotice({ type: res.ok ? 'success' : 'error', message: res.message });
    if (res.snapshot) setSnapshot(res.snapshot);
    else void loadStatus();
  }

  async function handlePolicyToggle(
    serviceId: GoogleServiceId,
    patch: { enabled?: boolean; allowedRoles?: string[]; allowedDepartmentIds?: string[] }
  ) {
    setNotice(null);
    setBusyKey(`policy:${serviceId}`);
    const res = await updateGooglePolicy(serviceId, patch);
    setBusyKey(null);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.message ?? 'Could not update policy.' });
      return;
    }
    setNotice({ type: 'success', message: 'Service policy updated.' });
    void loadStatus();
  }

  async function handleRetryJob(jobId: string) {
    setNotice(null);
    setBusyKey(`retry:${jobId}`);
    const res = await retryGoogleJob(jobId);
    setBusyKey(null);
    setNotice({
      type: res.ok ? 'success' : 'error',
      message: res.ok ? 'Job queued safely for retry (no duplicate created).' : res.message ?? 'Retry failed.',
    });
    void loadStatus();
  }

  const centralStatus = STATUS_DISPLAY[snapshot.centralAccount.status];
  const CentralIcon = centralStatus.icon;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Super Admin Control
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Google Integration Center
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Monitor, authorize, configure, and audit all 12 modular Google services from one central
            company account.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap shrink-0">
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadStatus()}
            disabled={!liveAuth}
          >
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<History className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setShowTechLogs((v) => !v)}
          >
            {showTechLogs ? 'Hide Tech Log' : 'Error & Change Log'}
          </Button>
        </div>
      </div>

      <AdminSubNav activeRouteId="admin-google-hub" onNavigate={onNavigate} />

      {!liveAuth && (
        <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>
            <span className="font-semibold">Preview mode:</span> Sign in with verified Super Admin
            Gmail (<span className="font-mono font-semibold">{CENTRAL_COMPANY_GOOGLE_EMAIL}</span>)
            to run live connection tests, change policies, disconnect services, or retry sync jobs.
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            notice.type === 'error'
              ? 'border-status-danger/30 bg-status-danger/8 text-status-danger'
              : 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* KPI Dashboard Strip (7 metrics required by Phase 36) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-[11px] font-medium text-sage-700">Total Integrations</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {snapshot.summary.totalServices}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-600">Modular services</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-[11px] font-medium text-sage-700">Connected</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-dusad-green-700">
            {snapshot.summary.connectedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-600">Healthy &amp; active</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-500" />
          <p className="text-[11px] font-medium text-sage-700">Disconnected</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {snapshot.summary.disconnectedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-600">{snapshot.summary.unavailableCount} Workspace-only</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-[11px] font-medium text-sage-700">Needs Attention</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {snapshot.summary.attentionCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-600">Expired or error</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
          <p className="text-[11px] font-medium text-sage-700">Failed Sync Jobs</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sage-900">
            {snapshot.summary.failedSyncCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-600">{snapshot.summary.pendingSyncCount} pending</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-green-700" />
          <p className="text-[11px] font-medium text-sage-700">Last Success</p>
          <p className="mt-1.5 font-mono text-xs font-semibold tabular-nums text-sage-900">
            {formatShortTime(snapshot.summary.lastSuccessAt)}
          </p>
          <p className="mt-1 text-[11px] text-sage-600">API quota: live only</p>
        </Surface>
      </div>

      {/* Central Company Account Panel */}
      <Surface className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-sage-900">
                Central Company Google Account
              </h3>
              <span className={`inline-flex items-center gap-1 text-xs font-semibold ${centralStatus.colorClass}`}>
                <CentralIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {centralStatus.label}
              </span>
            </div>
            <p className="text-xs text-sage-800">
              Identity: <span className="font-mono font-semibold">{snapshot.centralAccount.email}</span>
              {' · '}Tokens: <span className="font-medium text-dusad-green-700">Server-only (never shown in UI)</span>
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-sage-700">
              <span>Last check: {formatShortTime(snapshot.centralAccount.lastCheckedAt)}</span>
              <span>Last failure: {formatShortTime(snapshot.centralAccount.lastFailureAt)}</span>
              <span>
                Quota telemetry: Available inside Google Cloud Console once live OAuth is active
              </span>
            </div>
            {snapshot.centralAccount.missingEnvKeys.length > 0 && (
              <p className="text-[11px] text-dusad-warm-700">
                Missing server environment keys:{' '}
                <span className="font-mono">{snapshot.centralAccount.missingEnvKeys.join(', ')}</span>
              </p>
            )}
            {snapshot.centralAccount.lastError && (
              <p className="text-xs text-status-danger">{snapshot.centralAccount.lastError}</p>
            )}
            {canManage && (
              <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs text-sage-800">
                <input
                  type="checkbox"
                  checked={mfaChecked}
                  onChange={(e) => setMfaChecked(e.target.checked)}
                  className="h-4 w-4 rounded border-sage-500 accent-brand-green"
                />
                <span>I confirm 2-Step Verification (MFA) is active on this Google account</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap shrink-0">
            {canManage && snapshot.centralAccount.status !== 'connected' && (
              <Button
                variant="primary"
                size="sm"
                loading={busyKey === 'connect'}
                disabled={!liveAuth || !liveLoaded}
                icon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleConnect(false)}
              >
                Connect
              </Button>
            )}
            {canManage && (
              <Button
                variant="secondary"
                size="sm"
                loading={busyKey === 'reconnect'}
                disabled={!liveAuth || !liveLoaded}
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleConnect(true)}
              >
                Reconnect
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              loading={busyKey === 'test:all'}
              disabled={!liveAuth || !liveLoaded}
              icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleTest()}
            >
              Test Connection
            </Button>
            {canManage && (
              <Button
                variant="danger"
                size="sm"
                loading={busyKey === 'disc:all'}
                disabled={!liveAuth || !liveLoaded || snapshot.centralAccount.status === 'disconnected'}
                icon={<Link2Off className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setDisconnectTarget({ label: snapshot.centralAccount.email })}
              >
                Disconnect
              </Button>
            )}
          </div>
        </div>
      </Surface>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategoryFilter(key)}
            className={`min-h-8 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
              categoryFilter === key
                ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700'
                : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 12 Modular Google Integration Cards */}
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredServices.map((svc) => {
          const st = STATUS_DISPLAY[svc.status];
          const StIcon = st.icon;
          const expanded = expandedServiceId === svc.id;
          return (
            <Surface key={svc.id} className="flex flex-col justify-between p-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-sage-600">
                      {svc.phase}
                    </p>
                    <h4 className="font-display text-sm font-semibold text-sage-900">{svc.name}</h4>
                  </div>
                  <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold ${st.colorClass}`}>
                    <StIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {st.label}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-sage-700">{svc.availabilityNote}</p>

                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-sage-600">
                  <span>Success: {formatShortTime(svc.lastSuccessAt)}</span>
                  <span>Failure: {formatShortTime(svc.lastFailureAt)}</span>
                </div>

                {svc.lastError && (
                  <p className="rounded-md border border-sage-300 bg-sage-100/70 px-2.5 py-1.5 text-[11px] text-sage-800">
                    {svc.lastError}
                  </p>
                )}

                {expanded && (
                  <div className="space-y-3 border-t border-sage-300 pt-3 text-xs">
                    <div>
                      <p className="font-semibold text-sage-900">Required OAuth Scopes</p>
                      <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-sage-700">
                        {svc.requiredScopes.map((scope) => (
                          <li key={scope} className="break-all">
                            {svc.grantedScopes.includes(scope) ? '[Granted] ' : '[Needed] '}
                            {scope}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {canManage && !svc.workspaceOnly && (
                      <>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-900">
                          <input
                            type="checkbox"
                            checked={svc.enabled}
                            disabled={!liveAuth || busyKey === `policy:${svc.id}`}
                            onChange={(e) =>
                              void handlePolicyToggle(svc.id, { enabled: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-sage-500 accent-brand-green"
                          />
                          <span>Enable module for authorized roles</span>
                        </label>

                        <div>
                          <p className="mb-1 font-semibold text-sage-900">Authorized Roles</p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {ALL_ROLES.map((r) => {
                              const checked = svc.allowedRoles.includes(r);
                              return (
                                <label
                                  key={r}
                                  className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-sage-800"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!liveAuth || r === 'super_admin' || busyKey === `policy:${svc.id}`}
                                    onChange={() => {
                                      const next = checked
                                        ? svc.allowedRoles.filter((x) => x !== r)
                                        : [...svc.allowedRoles, r];
                                      void handlePolicyToggle(svc.id, { allowedRoles: next });
                                    }}
                                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                                  />
                                  <span>{ROLE_DISPLAY_LABELS[r]}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <p className="mb-1 font-semibold text-sage-900">
                            Department Scope (leave empty for all departments)
                          </p>
                          <select
                            aria-label={`Add department restriction for ${svc.name}`}
                            disabled={!liveAuth || busyKey === `policy:${svc.id}`}
                            value=""
                            onChange={(e) => {
                              const id = e.target.value;
                              if (!id || svc.allowedDepartmentIds.includes(id)) return;
                              void handlePolicyToggle(svc.id, {
                                allowedDepartmentIds: [...svc.allowedDepartmentIds, id],
                              });
                            }}
                            className="h-8 w-full rounded border border-sage-400 bg-white px-2 text-[11px]"
                          >
                            <option value="">All departments (click to restrict)</option>
                            {dataset.departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                          {svc.allowedDepartmentIds.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {svc.allowedDepartmentIds.map((deptId) => {
                                const name =
                                  dataset.departments.find((d) => d.id === deptId)?.name ?? deptId;
                                return (
                                  <button
                                    key={deptId}
                                    type="button"
                                    disabled={!liveAuth}
                                    onClick={() =>
                                      void handlePolicyToggle(svc.id, {
                                        allowedDepartmentIds: svc.allowedDepartmentIds.filter(
                                          (x) => x !== deptId
                                        ),
                                      })
                                    }
                                    className="rounded border border-sage-400 bg-sage-100 px-2 py-0.5 text-[10px] text-sage-800 hover:border-status-danger"
                                  >
                                    {name} ×
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-sage-200 pt-3">
                <button
                  type="button"
                  onClick={() => setExpandedServiceId(expanded ? null : svc.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-dusad-green-700 hover:underline"
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{expanded ? 'Hide Config' : 'Configure & Scopes'}</span>
                  {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!liveAuth || !liveLoaded || busyKey === `test:${svc.id}`}
                    onClick={() => void handleTest(svc.id)}
                    className="text-xs font-semibold text-sage-800 hover:text-dusad-green-700 disabled:opacity-45"
                  >
                    Test
                  </button>
                  {canManage && svc.enabled && !svc.workspaceOnly && (
                    <button
                      type="button"
                      disabled={!liveAuth || !liveLoaded}
                      onClick={() => setDisconnectTarget({ serviceId: svc.id, label: svc.name })}
                      className="text-xs font-semibold text-status-danger hover:underline disabled:opacity-45"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              </div>
            </Surface>
          );
        })}
      </div>

      {/* Sync Queue & Failed Operations */}
      <Surface className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sage-300 pb-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-sage-900">
              Synchronization Queue &amp; Failed Operations
            </h3>
            <p className="text-[11px] text-sage-700">
              Pending: {snapshot.summary.pendingSyncCount} · Failed: {snapshot.summary.failedSyncCount}{' '}
              · Retries use deterministic idempotency keys to avoid duplicate records.
            </p>
          </div>
        </div>
        {failedJobs.length === 0 ? (
          <p className="pt-3 text-xs text-sage-700">
            No failed Google synchronization operations recorded.
          </p>
        ) : (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-300 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                  <th className="py-2 pr-3">Service</th>
                  <th className="py-2 pr-3">Operation</th>
                  <th className="py-2 pr-3">Attempts</th>
                  <th className="py-2 pr-3">Error</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-200">
                {failedJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="py-2 pr-3 font-medium text-sage-900">{job.serviceId}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-sage-800">{job.operation}</td>
                    <td className="py-2 pr-3 tabular-nums text-sage-700">
                      {job.attempts}/{job.maxAttempts}
                    </td>
                    <td className="py-2 pr-3 text-status-danger">{job.lastError ?? 'Failed'}</td>
                    <td className="py-2 text-right">
                      {canManage && (
                        <button
                          type="button"
                          disabled={!liveAuth || busyKey === `retry:${job.id}`}
                          onClick={() => void handleRetryJob(job.id)}
                          className="font-semibold text-dusad-green-700 hover:underline disabled:opacity-45"
                        >
                          Retry Safely
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Detailed Technical Error & Config Change Log */}
      {showTechLogs && (
        <Surface className="overflow-hidden">
          <div className="border-b border-sage-300 px-4 py-3">
            <h3 className="font-display text-sm font-semibold text-sage-900">
              Configuration History &amp; Technical Audit Log
            </h3>
            <p className="text-[11px] text-sage-700">
              All tokens, client secrets, and authorization headers are automatically redacted.
            </p>
          </div>
          {snapshot.auditLogs.length === 0 ? (
            <p className="px-4 py-4 text-xs text-sage-700">No integration events logged yet.</p>
          ) : (
            <div className="max-h-72 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sage-300 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                    <th className="px-4 py-2">Time</th>
                    <th className="px-3 py-2">Event</th>
                    <th className="px-3 py-2">Service</th>
                    <th className="px-3 py-2">Actor</th>
                    <th className="px-4 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-200">
                  {snapshot.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-sage-700">
                        {formatShortTime(log.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-sage-900">
                        {log.eventType}
                      </td>
                      <td className="px-3 py-2 text-sage-700">{log.serviceId ?? 'central'}</td>
                      <td className="px-3 py-2 text-sage-700">{log.actorName}</td>
                      <td className="px-4 py-2 text-sage-700">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      <ConfirmDialog
        open={Boolean(disconnectTarget)}
        title={`Disconnect ${disconnectTarget?.label ?? 'Google integration'}?`}
        description="Disconnecting will stop future synchronization for this service only. All Firebase data, tasks, audit logs, and employee logins remain completely safe and intact."
        confirmLabel="Disconnect"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => void handleConfirmDisconnect()}
        onClose={() => setDisconnectTarget(null)}
      />
    </div>
  );
}
