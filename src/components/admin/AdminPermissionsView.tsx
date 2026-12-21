import { useState } from 'react';
import { Lock, RotateCcw, ShieldAlert } from 'lucide-react';
import type { UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  ADMIN_ROLES_ORDER,
  countEnabledPermissions,
  isPermissionLocked,
  PERMISSION_DEFINITIONS,
  type AdminRouteId,
  type PermissionKey,
  type PermissionMatrix,
} from '../../utils/admin';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { AdminSubNav } from './AdminSubNav';

interface AdminPermissionsViewProps {
  matrix: PermissionMatrix;
  onNavigate: (routeId: AdminRouteId) => void;
  onTogglePermission: (role: UserRole, key: PermissionKey) => void;
  onResetPermissions: () => void;
}

export function AdminPermissionsView({
  matrix,
  onNavigate,
  onTogglePermission,
  onResetPermissions,
}: AdminPermissionsViewProps) {
  const [mobileRole, setMobileRole] = useState<UserRole>('department_manager');

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            Simulated Permission Matrix
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Review and toggle UI capability flags across all 6 roles. Changes persist locally and
            log to Audit History.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onResetPermissions}
        >
          Reset Defaults
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
        <p>
          <span className="font-semibold">Simulated UI matrix only:</span> Checkboxes are stored in
          browser <span className="font-mono">LocalStorage</span> to demonstrate role planning. They
          do <span className="font-semibold">not</span> provide server-side security or real access
          enforcement.
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-permissions" onNavigate={onNavigate} />

      {/* Desktop Matrix Table */}
      <Surface className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">
                <th className="px-4 py-3">Capability</th>
                {ADMIN_ROLES_ORDER.map((role) => (
                  <th key={role} className="whitespace-nowrap px-2.5 py-3 text-center">
                    <span className="block text-charcoal-800">{ROLE_DISPLAY_LABELS[role]}</span>
                    <span className="block font-mono text-[10px] font-normal tabular-nums text-charcoal-500">
                      {countEnabledPermissions(matrix, role)}/{PERMISSION_DEFINITIONS.length}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {PERMISSION_DEFINITIONS.map((def) => (
                <tr key={def.key} className="hover:bg-charcoal-50/50">
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-charcoal-900">{def.label}</p>
                    <p className="text-[11px] text-charcoal-500">
                      {def.group} · {def.description}
                    </p>
                  </td>
                  {ADMIN_ROLES_ORDER.map((role) => {
                    const checked = matrix[role][def.key];
                    const locked = isPermissionLocked(role, def.key);
                    return (
                      <td key={role} className="px-2.5 py-3 text-center">
                        <label
                          title={
                            locked
                              ? 'Required for Administration access in the demo'
                              : `${ROLE_DISPLAY_LABELS[role]}: ${def.label}`
                          }
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${
                            locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-charcoal-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() => onTogglePermission(role, def.key)}
                            aria-label={`${ROLE_DISPLAY_LABELS[role]} — ${def.label}`}
                            className="h-4 w-4 rounded border-charcoal-300 accent-brand-green"
                          />
                          {locked && (
                            <Lock
                              className="ml-0.5 h-3 w-3 text-charcoal-400"
                              aria-hidden="true"
                            />
                          )}
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Mobile Role Selector Card View */}
      <div className="flex flex-col gap-3 md:hidden">
        <Surface className="p-3">
          <label
            htmlFor="mobile-perm-role"
            className="block text-[11px] font-semibold text-charcoal-600"
          >
            Select Role to Inspect
          </label>
          <select
            id="mobile-perm-role"
            value={mobileRole}
            onChange={(e) => setMobileRole(e.target.value as UserRole)}
            className="mt-1.5 h-9 w-full rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs font-medium text-charcoal-900 focus:border-brand-green"
          >
            {ADMIN_ROLES_ORDER.map((role) => (
              <option key={role} value={role}>
                {ROLE_DISPLAY_LABELS[role]} ({countEnabledPermissions(matrix, role)}/
                {PERMISSION_DEFINITIONS.length})
              </option>
            ))}
          </select>
        </Surface>

        <Surface className="divide-y divide-charcoal-100">
          {PERMISSION_DEFINITIONS.map((def) => {
            const checked = matrix[mobileRole][def.key];
            const locked = isPermissionLocked(mobileRole, def.key);
            return (
              <label
                key={def.key}
                className={`flex items-start justify-between gap-3 p-4 ${
                  locked ? 'opacity-75' : 'cursor-pointer'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-charcoal-900">{def.label}</p>
                  <p className="mt-0.5 text-[11px] text-charcoal-500">{def.description}</p>
                  {locked && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-charcoal-500">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Locked for Admin safety
                    </p>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={locked}
                  onChange={() => onTogglePermission(mobileRole, def.key)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-charcoal-300 accent-brand-green"
                />
              </label>
            );
          })}
        </Surface>
      </div>
    </div>
  );
}
