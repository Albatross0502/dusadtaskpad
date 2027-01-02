import { useMemo, useState } from 'react';
import { LogOut, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import type { DemoUser } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  canManageSessions,
  isSessionExpired,
  type SessionRegistryState,
} from '../../utils/sessionManagement';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface SessionManagementCardProps {
  registry: SessionRegistryState;
  currentUser: DemoUser;
  currentSessionId?: string;
  liveBackendEnabled?: boolean;
  onTerminateEmployee: (employeeId: string, employeeName: string) => void;
  onLogoutAllDevices: () => void;
}

export function SessionManagementCard({
  registry,
  currentUser,
  currentSessionId,
  liveBackendEnabled = false,
  onTerminateEmployee,
  onLogoutAllDevices,
}: SessionManagementCardProps) {
  const allowed = canManageSessions(currentUser.role);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const nowMs = Date.now();
  const activeSessions = useMemo(
    () =>
      registry.sessions.filter(
        (s) => s.status === 'active' && !isSessionExpired(s, nowMs)
      ),
    [registry.sessions, nowMs]
  );

  const revokedCount = useMemo(
    () => registry.sessions.filter((s) => s.status === 'revoked').length,
    [registry.sessions]
  );

  if (!allowed) return null;

  return (
    <Surface className="p-5" data-testid="session-management-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Session Security · {Math.round(registry.maxAgeMinutes / 60)}h Expiry
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <MonitorSmartphone className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Session Management
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Monitor active sessions, terminate selected employee access, or trigger global
            logout-from-all-devices. Terminated sessions lose access immediately.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sage-400 bg-sage-100 px-2.5 py-1 text-[11px] font-medium text-sage-800">
          {liveBackendEnabled
            ? 'Live Session Revocation Active'
            : 'Local Browser Registry (Server revoke activates on live cutover)'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2.5">
          <p className="text-[11px] font-medium text-sage-700">Active Sessions</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {activeSessions.length}
          </p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2.5">
          <p className="text-[11px] font-medium text-sage-700">Revoked Sessions</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-sage-900">{revokedCount}</p>
        </div>
        <div className="col-span-2 rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2.5 sm:col-span-1">
          <p className="text-[11px] font-medium text-sage-700">Max Session Age</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-sage-900">
            {registry.maxAgeMinutes} min
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-sage-400/50 pt-3">
        <p className="flex items-center gap-1.5 text-[11px] text-sage-700">
          <ShieldCheck className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
          Protected operations require an active, unrevoked, unexpired session.
        </p>

        {confirmLogoutAll ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-status-danger">
              Revoke all other active sessions?
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setConfirmLogoutAll(false);
                onLogoutAllDevices();
              }}
            >
              Confirm Logout All
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmLogoutAll(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setConfirmLogoutAll(true)}
          >
            Log Out All Devices
          </Button>
        )}
      </div>

      {/* Active Sessions Table */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-sage-400/60">
        <table className="w-full text-left text-xs">
          <thead className="bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
            <tr>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Device / Scope</th>
              <th className="px-3 py-2">Expires</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-300/70">
            {activeSessions.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-3 text-center text-sage-700">
                  No active sessions recorded yet in this browser.
                </td>
              </tr>
            ) : (
              activeSessions.map((ses) => {
                const isCurrent = ses.sessionId === currentSessionId;
                return (
                  <tr key={ses.sessionId} className="hover:bg-sage-50/70">
                    <td className="px-3 py-2.5 font-medium text-sage-900">
                      {ses.employeeName}
                      {isCurrent && (
                        <span className="ml-1.5 rounded bg-dusad-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-dusad-green-800">
                          Current
                        </span>
                      )}
                      <span className="block text-[11px] text-sage-600">
                        {ROLE_DISPLAY_LABELS[ses.role]}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-sage-800">{ses.deviceLabel}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-sage-700">
                      {ses.expiresAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isCurrent}
                        onClick={() => onTerminateEmployee(ses.employeeId, ses.employeeName)}
                      >
                        {isCurrent ? 'Active Here' : 'Terminate'}
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Termination Audit Events */}
      {registry.terminationEvents.length > 0 && (
        <div className="mt-4">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-sage-700">
            Recent Session Termination Events
          </h4>
          <ul className="mt-2 divide-y divide-sage-300/60 rounded-lg border border-sage-300/70 bg-sage-50/50 text-xs">
            {registry.terminationEvents.slice(0, 5).map((evt) => (
              <li
                key={evt.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <span className="text-sage-900">
                  <strong className="font-semibold">{evt.targetName}</strong> · {evt.reason} (
                  {evt.terminatedCount} revoked)
                </span>
                <span className="font-mono text-[11px] text-sage-600">
                  {evt.timestamp} · {evt.actorName}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Surface>
  );
}
