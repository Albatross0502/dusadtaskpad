import { useState } from 'react';
import { History, ShieldCheck } from 'lucide-react';
import { saveGmailPolicy, type GmailAuditLogItem } from '../../lib/google/gmailClient';
import type { DemoDataset, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  GMAIL_FUNCTION_KEYS,
  GMAIL_FUNCTION_LABELS,
  createEmptyDepartmentGmailPermissions,
  type GmailFunctionKey,
  type GmailPolicyConfig,
} from '../../utils/gmailIntegration';
import { Surface } from '../ui/StateDisplay';

interface EmailPermissionsPanelProps {
  dataset: DemoDataset;
  policy: GmailPolicyConfig;
  auditLogs: GmailAuditLogItem[];
  liveAuth: boolean;
  canManage: boolean;
  onPolicyUpdated: (policy: GmailPolicyConfig, message: string) => void;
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

export function EmailPermissionsPanel({
  dataset,
  policy,
  auditLogs,
  liveAuth,
  canManage,
  onPolicyUpdated,
  onError,
}: EmailPermissionsPanelProps) {
  const [busy, setBusy] = useState(false);

  async function applyPatch(patch: {
    enabled?: boolean;
    allowedRoles?: string[];
    departmentPermissions?: Record<string, Partial<Record<GmailFunctionKey, boolean>>>;
  }) {
    setBusy(true);
    const res = await saveGmailPolicy(patch);
    setBusy(false);
    if (!res.ok || !res.policy) {
      onError(res.message ?? 'Could not update Gmail permissions.');
      return;
    }
    onPolicyUpdated(res.policy, 'Company Gmail department permissions updated and logged.');
  }

  return (
    <div className="flex flex-col gap-4">
      <Surface className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sage-300 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-sage-900">
                Department Email Access Controls (Super Admin)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-sage-700">
              Employees never get unrestricted access to the shared company mailbox. Enable only
              specific functions per department.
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
              <span>Enable Shared Mailbox for Approved Departments</span>
            </label>
          )}
        </div>

        <div className="mt-3 space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-sage-900">Authorized Roles</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {ALL_ROLES.map((role) => {
                const checked = policy.allowedRoles.includes(role);
                return (
                  <label
                    key={role}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-sage-800"
                  >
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

          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead>
                <tr className="border-b border-sage-300 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                  <th className="px-3 py-2">Department</th>
                  {GMAIL_FUNCTION_KEYS.map((fn) => (
                    <th key={fn} className="px-3 py-2 text-center">
                      {GMAIL_FUNCTION_LABELS[fn]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-200">
                {dataset.departments.map((dept) => {
                  const deptPerm =
                    policy.departmentPermissions[dept.id] ??
                    createEmptyDepartmentGmailPermissions();
                  return (
                    <tr key={dept.id}>
                      <td className="px-3 py-2 font-medium text-sage-900">{dept.name}</td>
                      {GMAIL_FUNCTION_KEYS.map((fn) => (
                        <td key={fn} className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${dept.name}: ${GMAIL_FUNCTION_LABELS[fn]}`}
                            checked={Boolean(deptPerm[fn])}
                            disabled={!liveAuth || !canManage || busy}
                            onChange={(e) =>
                              void applyPatch({
                                departmentPermissions: {
                                  [dept.id]: { [fn]: e.target.checked },
                                },
                              })
                            }
                            className="h-4 w-4 cursor-pointer rounded border-sage-500 accent-brand-green"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Surface>

      <Surface className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-sage-300 px-4 py-3">
          <History className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          <div>
            <h3 className="font-display text-sm font-semibold text-sage-900">
              Email Action Audit Log
            </h3>
            <p className="text-[11px] text-sage-700">
              Tracks reads, sends, replies, downloads, archive/trash, task conversions, and blocked access attempts.
            </p>
          </div>
        </div>
        {auditLogs.length === 0 ? (
          <p className="px-4 py-4 text-xs text-sage-700">No email operations recorded yet.</p>
        ) : (
          <div className="max-h-64 overflow-x-auto overflow-y-auto">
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
