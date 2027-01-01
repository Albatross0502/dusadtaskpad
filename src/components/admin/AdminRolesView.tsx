import { useMemo } from 'react';
import { ArrowRight, Info, UserCheck } from 'lucide-react';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type { DemoDataset, DemoUser } from '../../types/domain';
import {
  getRoleAccountSummaries,
  type AdminRouteId,
  type PermissionMatrix,
} from '../../utils/admin';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { AdminSubNav } from './AdminSubNav';

interface AdminRolesViewProps {
  dataset: DemoDataset;
  permissionMatrix: PermissionMatrix;
  currentUser: DemoUser;
  onNavigate: (routeId: AdminRouteId) => void;
}

export function AdminRolesView({
  dataset,
  permissionMatrix,
  currentUser,
  onNavigate,
}: AdminRolesViewProps) {
  const supabaseEnabled = isSupabaseClientEnabled();
  const roleSummaries = useMemo(
    () => getRoleAccountSummaries(dataset, permissionMatrix),
    [dataset, permissionMatrix]
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          Administration
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
          Roles Overview
        </h2>
        <p className="mt-1 text-sm text-sage-700">
          {supabaseEnabled
            ? 'Compare all 6 workspace roles, their landing dashboards, assigned headcount, and permission-matrix capabilities.'
            : 'Compare all 6 frontend demonstration roles, their landing dashboards, assigned directory headcount, and enabled simulated capabilities.'}
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          {supabaseEnabled ? (
            <>
              <span className="font-semibold text-sage-900">Live access enforcement:</span> Role
              permissions are enforced by Supabase PostgreSQL Row Level Security (RLS) in addition
              to sidebar navigation scoping.
            </>
          ) : (
            <>
              <span className="font-semibold text-sage-900">Role simulation notice:</span> Role
              scoping controls sidebar navigation and view filters inside this browser demo. It does
              not enforce backend authorization.
            </>
          )}
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-roles" onNavigate={onNavigate} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {roleSummaries.map((roleInfo) => {
          const isCurrent = currentUser.role === roleInfo.role;

          return (
            <Surface
              key={roleInfo.role}
              className={`relative flex flex-col justify-between gap-4 overflow-hidden p-5 ${
                isCurrent ? 'border-brand-green/50' : ''
              }`}
            >
              {isCurrent && (
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
              )}
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-sage-900">
                      {roleInfo.label}
                    </h3>
                    <p className="mt-0.5 text-xs text-sage-700">
                      Default landing: <span className="font-medium text-sage-800">{roleInfo.primaryDashboard}</span>
                    </p>
                  </div>
                  {isCurrent && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-dusad-green-700">
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Active
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-sage-800">
                  {roleInfo.scopeNote}
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-sage-500/55 pt-3 text-xs">
                  <div>
                    <dt className="text-[11px] text-sage-700">Profiles</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-sage-900">
                      {roleInfo.activeEmployeeCount} / {roleInfo.employeeCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-sage-700">Permissions</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-sage-900">
                      {roleInfo.enabledPermissions} / {roleInfo.totalPermissions}
                    </dd>
                  </div>
                  {!supabaseEnabled && (
                    <div className="col-span-2 min-w-0">
                      <dt className="text-[11px] text-sage-700">Demo Login</dt>
                      <dd className="mt-0.5 break-all font-mono text-[11px] text-sage-800">
                        {roleInfo.demoEmail}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-sage-500/55 pt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => onNavigate('admin-permissions')}
                >
                  Edit Permissions
                </Button>
              </div>
            </Surface>
          );
        })}
      </div>
    </div>
  );
}
