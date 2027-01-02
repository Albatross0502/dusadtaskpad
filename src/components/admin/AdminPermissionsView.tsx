import { useState } from 'react';
import { Info, Lock, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type {
  PermissionPolicyConfig,
  PermissionScopeLevel,
  UserRole,
} from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  ADMIN_ROLES_ORDER,
  countEnabledPermissions,
  isPermissionLocked,
  PERMISSION_DEFINITIONS,
  PERMISSION_SCOPE_OPTIONS,
  type AdminRouteId,
  type PermissionKey,
  type PermissionMatrix,
} from '../../utils/admin';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { AdminSubNav } from './AdminSubNav';
import { SixRolePermissionAuditCard } from './SixRolePermissionAuditCard';

interface AdminPermissionsViewProps {
  matrix: PermissionMatrix;
  policy: PermissionPolicyConfig;
  onNavigate: (routeId: AdminRouteId) => void;
  onTogglePermission: (role: UserRole, key: PermissionKey) => void;
  onResetPermissions: () => void;
  onUpdatePolicy: (next: PermissionPolicyConfig) => void;
}

export function AdminPermissionsView({
  matrix,
  policy,
  onNavigate,
  onTogglePermission,
  onResetPermissions,
  onUpdatePolicy,
}: AdminPermissionsViewProps) {
  const { t } = useLanguage();
  const supabaseEnabled = isSupabaseClientEnabled();
  const [mobileRole, setMobileRole] = useState<UserRole>('department_manager');

  function handleScopeChange(role: UserRole, scope: PermissionScopeLevel) {
    onUpdatePolicy({
      ...policy,
      roleScopes: {
        ...policy.roleScopes,
        [role]: scope,
      },
    });
  }

  return (
    <div className="flex flex-col gap-5" data-testid="admin-permissions-view">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('admin.permissions.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('admin.permissions.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {t('admin.permissions.subtitle')}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onResetPermissions}
        >
          {t('admin.permissions.resetDefaults')}
        </Button>
      </div>

      <div
        className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
          supabaseEnabled
            ? 'border-dusad-green-600/30 bg-dusad-green-100/50 text-sage-900'
            : 'border-dusad-warm-200 bg-brand-orange-soft/75 text-[#7A3B08]'
        }`}
      >
        {supabaseEnabled ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        ) : (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        )}
        <p>
          <span className="font-semibold">
            {t(
              supabaseEnabled
                ? 'admin.permissions.liveNoticeTitle'
                : 'admin.permissions.simulatedNoticeTitle'
            )}
            :
          </span>{' '}
          {t(
            supabaseEnabled
              ? 'admin.permissions.liveNoticeBody'
              : 'admin.permissions.simulatedNoticeBody'
          )}
        </p>
      </div>

      {/* E-02 Confirmed Policy: Director Full Control Matching Super Admin */}
      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-green-700/20 bg-dusad-green-100/45 px-3.5 py-2.5 text-xs text-sage-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">{t('admin.permissions.authorityClarificationTitle')}:</span>{' '}
          {t('admin.permissions.authorityClarificationBody')}
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-permissions" onNavigate={onNavigate} />

      {/* Desktop Matrix Table */}
      <Surface className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                <th className="px-4 py-3">{t('admin.permissions.colCapability')}</th>
                {ADMIN_ROLES_ORDER.map((role) => (
                  <th key={role} className="whitespace-nowrap px-2.5 py-3 text-center">
                    <span className="block text-sage-900">{ROLE_DISPLAY_LABELS[role]}</span>
                    <span className="block font-mono text-[10px] font-normal tabular-nums text-sage-700">
                      {countEnabledPermissions(matrix, role)}/{PERMISSION_DEFINITIONS.length}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-500/45">
              {PERMISSION_DEFINITIONS.map((def) => (
                <tr key={def.key} className="transition-colors hover:bg-sage-100/70">
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-sage-900">{def.label}</p>
                    <p className="text-[11px] text-sage-700">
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
                              ? 'Required for Administration access'
                              : `${ROLE_DISPLAY_LABELS[role]}: ${def.label}`
                          }
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                            locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-sage-300/60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() => onTogglePermission(role, def.key)}
                            aria-label={`${ROLE_DISPLAY_LABELS[role]} — ${def.label}`}
                            className="h-4 w-4 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
                          />
                          {locked && (
                            <Lock
                              className="ml-0.5 h-3 w-3 text-sage-700"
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
            className="block text-[11px] font-semibold text-sage-800"
          >
            {t('admin.permissions.selectRole')}
          </label>
          <select
            id="mobile-perm-role"
            value={mobileRole}
            onChange={(e) => setMobileRole(e.target.value as UserRole)}
            className="mt-1.5 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            {ADMIN_ROLES_ORDER.map((role) => (
              <option key={role} value={role}>
                {ROLE_DISPLAY_LABELS[role]} ({countEnabledPermissions(matrix, role)}/
                {PERMISSION_DEFINITIONS.length})
              </option>
            ))}
          </select>
        </Surface>

        <Surface className="divide-y divide-sage-500/45">
          {PERMISSION_DEFINITIONS.map((def) => {
            const checked = matrix[mobileRole][def.key];
            const locked = isPermissionLocked(mobileRole, def.key);
            return (
              <label
                key={def.key}
                className={`flex items-start justify-between gap-3 p-4 ${
                  locked ? 'opacity-75' : 'cursor-pointer hover:bg-sage-100/60'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-sage-900">{def.label}</p>
                  <p className="mt-0.5 text-[11px] text-sage-700">{def.description}</p>
                  {locked && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-sage-700">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      {t('admin.permissions.lockedLabel')}
                    </p>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={locked}
                  onChange={() => onTogglePermission(mobileRole, def.key)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
                />
              </label>
            );
          })}
        </Surface>
      </div>

      {/* Phase 6: 6-Level Permission Scopes & Cross-Department Policy */}
      <Surface className="p-5" data-testid="permission-scopes-panel">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-dusad-green-700" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-sage-900">
              {t('admin.permissions.scopesTitle')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              {t('admin.permissions.scopesSubtitle')}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ADMIN_ROLES_ORDER.map((role) => (
            <div
              key={role}
              className="rounded-lg border border-sage-500/70 bg-sage-100/50 p-3"
            >
              <label
                htmlFor={`scope-${role}`}
                className="block text-xs font-semibold text-sage-900"
              >
                {ROLE_DISPLAY_LABELS[role]}
              </label>
              <select
                id={`scope-${role}`}
                value={policy.roleScopes[role]}
                onChange={(e) =>
                  handleScopeChange(role, e.target.value as PermissionScopeLevel)
                }
                className="mt-1.5 h-9 w-full rounded-md border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {PERMISSION_SCOPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-sage-700">
                {
                  PERMISSION_SCOPE_OPTIONS.find((o) => o.value === policy.roleScopes[role])
                    ?.description
                }
              </p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-sage-500/60 pt-4 md:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-sage-500/60 bg-white p-3">
            <input
              type="checkbox"
              checked={policy.allowCrossDepartmentAssignment}
              onChange={(e) =>
                onUpdatePolicy({
                  ...policy,
                  allowCrossDepartmentAssignment: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('admin.permissions.crossDeptAssignTitle')}
              </p>
              <p className="mt-0.5 text-[11px] text-sage-700">
                {t('admin.permissions.crossDeptAssignDesc')}
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-sage-500/60 bg-white p-3">
            <input
              type="checkbox"
              checked={policy.receivingManagerMonitorsCrossDept}
              onChange={(e) =>
                onUpdatePolicy({
                  ...policy,
                  receivingManagerMonitorsCrossDept: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('admin.permissions.receivingMgrMonitorTitle')}
              </p>
              <p className="mt-0.5 text-[11px] text-sage-700">
                {t('admin.permissions.receivingMgrMonitorDesc')}
              </p>
            </div>
          </label>
        </div>

        {/* Delegation Authority Placeholder Config */}
        <div className="mt-4 rounded-lg border border-sage-500/60 bg-white p-3.5">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={policy.delegationEnabled}
              onChange={(e) =>
                onUpdatePolicy({
                  ...policy,
                  delegationEnabled: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-sage-900">
                {t('admin.permissions.delegationTitle')}
              </p>
              <p className="mt-0.5 text-[11px] text-sage-700">
                {t('admin.permissions.delegationDesc')}
              </p>
              <input
                type="text"
                value={policy.delegationNote}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    delegationNote: e.target.value,
                  })
                }
                aria-label={t('admin.permissions.delegationNoteLabel')}
                placeholder={t('admin.permissions.delegationNoteLabel')}
                className="mt-2 h-9 w-full rounded-md border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </label>
        </div>

        <p className="mt-3 text-[11px] text-sage-700">
          {t('admin.permissions.lastUpdated', {
            at: policy.updatedAt,
            by: policy.updatedBy,
          })}
        </p>
      </Surface>

      <SixRolePermissionAuditCard matrix={matrix} policy={policy} />
    </div>
  );
}
