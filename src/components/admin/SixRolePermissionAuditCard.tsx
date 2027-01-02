import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { PermissionPolicyConfig } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import { ADMIN_ROLES_ORDER, type PermissionMatrix } from '../../utils/admin';
import { auditPermissionMatrix } from '../../utils/permissionAudit';
import { Surface } from '../ui/StateDisplay';

interface SixRolePermissionAuditCardProps {
  matrix: PermissionMatrix;
  policy: PermissionPolicyConfig;
}

/**
 * Phase 10 — Interactive 13-domain permission & backend-enforcement audit table.
 * Confirms that all 6 original roles remain preserved and that hiding a button
 * is never the sole security layer.
 */
export function SixRolePermissionAuditCard({
  matrix,
  policy,
}: SixRolePermissionAuditCardProps) {
  const report = useMemo(() => auditPermissionMatrix(matrix, policy), [matrix, policy]);

  return (
    <Surface className="overflow-hidden">
      <div className="border-b border-sage-500/60 px-5 py-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
              Phase 10 · Security Audit &amp; Enforcement Matrix
            </p>
            <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              All 6 Preserved Roles × 13 Capability Domains
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              Hiding a button in the interface is never enough — every sensitive action is
              independently verified by backend security rules.
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold ${
              report.violations.length === 0
                ? 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
                : 'border-status-danger/30 bg-status-danger/8 text-status-danger'
            }`}
          >
            {report.violations.length === 0 ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Audit Passed (0 issues)
              </>
            ) : (
              <>
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {report.violations.length} Warning(s)
              </>
            )}
          </span>
        </div>

        {report.violations.length > 0 && (
          <ul
            role="alert"
            className="mt-3 space-y-1 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3.5 py-2.5 text-xs text-status-danger"
          >
            {report.violations.map((v, idx) => (
              <li key={`${v.role}-${idx}`} className="font-medium">
                • [{v.severity.toUpperCase()}] {v.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-sage-500/60 bg-sage-100/90 text-[10px] font-semibold uppercase tracking-wide text-sage-800">
              <th className="px-4 py-2.5">Capability Domain</th>
              {ADMIN_ROLES_ORDER.map((role) => (
                <th key={role} className="whitespace-nowrap px-2.5 py-2.5 text-center">
                  {ROLE_DISPLAY_LABELS[role]}
                </th>
              ))}
              <th className="min-w-52 px-4 py-2.5">Independent Server Rule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-500/40">
            {report.rows.map((row) => (
              <tr key={row.id} className="hover:bg-sage-50/70">
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-sage-900">
                  {row.label}
                </td>
                {ADMIN_ROLES_ORDER.map((role) => {
                  const value = row.byRole[role];
                  const isBlocked = value.includes('Blocked');
                  const isElevated = value.includes('Elevated!');
                  return (
                    <td
                      key={role}
                      className={`whitespace-nowrap px-2.5 py-2.5 text-center text-[11px] font-medium ${
                        isElevated
                          ? 'bg-status-danger/10 text-status-danger'
                          : isBlocked
                          ? 'text-sage-600'
                          : 'text-dusad-green-800'
                      }`}
                    >
                      {value}
                    </td>
                  );
                })}
                <td className="px-4 py-2.5 text-[11px] text-sage-700">
                  {row.backendEnforcement}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Surface>
  );
}
