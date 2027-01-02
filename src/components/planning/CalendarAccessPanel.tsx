import { useState } from 'react';
import { History, ShieldCheck } from 'lucide-react';
import { saveCalendarPolicy, type CalendarAuditLogItem } from '../../lib/google/calendarClient';
import type { DemoDataset, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import type { CalendarPolicyConfig } from '../../utils/calendarIntegration';
import { Surface } from '../ui/StateDisplay';

interface CalendarAccessPanelProps {
  dataset: DemoDataset;
  policy: CalendarPolicyConfig;
  auditLogs: CalendarAuditLogItem[];
  liveAuth: boolean;
  canManage: boolean;
  onPolicyUpdated: (policy: CalendarPolicyConfig, message: string) => void;
  onError: (message: string) => void;
}

const ALL_ROLES: readonly UserRole[] = [
  'super_admin',
  'director',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
];

function formatShortTime(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

export function CalendarAccessPanel({
  dataset,
  policy,
  auditLogs,
  liveAuth,
  canManage,
  onPolicyUpdated,
  onError,
}: CalendarAccessPanelProps) {
  const [busy, setBusy] = useState(false);

  async function applyPatch(patch: Partial<CalendarPolicyConfig>) {
    setBusy(true);
    const res = await saveCalendarPolicy(patch);
    setBusy(false);
    if (!res.ok || !res.policy) {
      onError(res.message ?? 'Could not update Calendar policy.');
      return;
    }
    onPolicyUpdated(res.policy, 'Company Calendar access policy updated and logged.');
  }

  return (
    <div className="flex flex-col gap-4">
      <Surface className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sage-300 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-sage-900">
                Company Calendar Access Controls (Super Admin)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-sage-700">
              Control which roles and departments can view company events or schedule team meetings.
              Default time zone is locked to <span className="font-mono font-medium">Asia/Kolkata</span>.
            </p>
          </div>
          {canManage && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-sage-900">
              <input
                type="checkbox"
                checked={policy.enabled}
                disabled={!liveAuth || busy}
                onChange={(e) => void applyPatch({ enabled: e.target.checked })}
                className="h-4 w-4 rounded border-sage-500 accent-brand-green"
              />
              <span>Enable Shared Calendar for Approved Roles</span>
            </label>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-sage-900">Authorized Roles</p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_ROLES.map((role) => {
                const checked = policy.allowedRoles.includes(role);
                return (
                  <label key={role} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-sage-800">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!liveAuth || !canManage || busy || role === 'super_admin'}
                      onChange={() => {
                        const next = checked
                          ? policy.allowedRoles.filter((r) => r !== role)
                          : [...policy.allowedRoles, role];
                        void applyPatch({ allowedRoles: next });
                      }}
                      className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                    />
                    <span>{ROLE_DISPLAY_LABELS[role]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-sage-900">Scheduling Permissions</p>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={policy.allowManagersToSchedule}
                disabled={!liveAuth || !canManage || busy}
                onChange={(e) => void applyPatch({ allowManagersToSchedule: e.target.checked })}
                className="h-4 w-4 rounded border-sage-500 accent-brand-green"
              />
              <span>Allow Dept. Managers &amp; Team Leaders to schedule team meetings</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={policy.allowEmployeesToCreate}
                disabled={!liveAuth || !canManage || busy}
                onChange={(e) => void applyPatch({ allowEmployeesToCreate: e.target.checked })}
                className="h-4 w-4 rounded border-sage-500 accent-brand-green"
              />
              <span>Allow Employees to create/edit events (cancel remains restricted)</span>
            </label>

            <div>
              <p className="mb-1 text-xs font-semibold text-sage-900">
                Department Restriction (leave empty for all)
              </p>
              <select
                aria-label="Restrict Calendar to department"
                disabled={!liveAuth || !canManage || busy}
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id || policy.allowedDepartmentIds.includes(id)) return;
                  void applyPatch({ allowedDepartmentIds: [...policy.allowedDepartmentIds, id] });
                }}
                className="h-8 w-full rounded border border-sage-400 bg-white px-2 text-xs"
              >
                <option value="">All departments (click to restrict)</option>
                {dataset.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {policy.allowedDepartmentIds.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {policy.allowedDepartmentIds.map((id) => {
                    const name = dataset.departments.find((d) => d.id === id)?.name ?? id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={!liveAuth || !canManage}
                        onClick={() =>
                          void applyPatch({
                            allowedDepartmentIds: policy.allowedDepartmentIds.filter((d) => d !== id),
                          })
                        }
                        className="rounded border border-sage-400 bg-sage-100 px-2 py-0.5 text-[11px] text-sage-800 hover:border-status-danger"
                      >
                        {name} ×
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </Surface>

      <Surface className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-sage-300 px-4 py-3">
          <History className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          <div>
            <h3 className="font-display text-sm font-semibold text-sage-900">
              Calendar Action Audit Log
            </h3>
            <p className="text-[11px] text-sage-700">
              Records event syncs, edits, cancellations, conflict alerts, and blocked access attempts.
            </p>
          </div>
        </div>
        {auditLogs.length === 0 ? (
          <p className="px-4 py-4 text-xs text-sage-700">No calendar actions recorded yet.</p>
        ) : (
          <div className="max-h-60 overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-300 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                  <th className="px-4 py-2">Time</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-4 py-2">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-200">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-sage-700">
                      {formatShortTime(log.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-sage-900">
                      {log.eventType}
                    </td>
                    <td className="px-3 py-2 text-sage-700">{log.actorName}</td>
                    <td className="px-4 py-2 text-sage-700">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
