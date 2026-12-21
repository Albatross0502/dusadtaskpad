import { useMemo } from 'react';
import { ArrowRight, Info, UserCheck } from 'lucide-react';
import { DEMO_USERS } from '../../constants/demoUsers';
import type { DemoDataset, DemoUser, UserRole } from '../../types/domain';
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
  onSwitchUser: (user: DemoUser) => void;
}

export function AdminRolesView({
  dataset,
  permissionMatrix,
  currentUser,
  onNavigate,
  onSwitchUser,
}: AdminRolesViewProps) {
  const roleSummaries = useMemo(
    () => getRoleAccountSummaries(dataset, permissionMatrix),
    [dataset, permissionMatrix]
  );

  const demoByRole = useMemo(
    () => new Map<UserRole, DemoUser>(DEMO_USERS.map((u) => [u.role, u])),
    []
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-semibold text-charcoal-900">
          Roles Overview
        </h2>
        <p className="mt-1 text-sm text-charcoal-500">
          Compare all 6 frontend demonstration roles, their landing dashboards, assigned directory
          headcount, and enabled simulated capabilities.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-charcoal-200 bg-charcoal-50/70 px-3.5 py-2.5 text-xs text-charcoal-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
        <p>
          <span className="font-semibold text-charcoal-800">Role simulation notice:</span> Role
          scoping controls sidebar navigation and view filters inside this browser demo. It does not
          enforce backend authorization.
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-roles" onNavigate={onNavigate} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {roleSummaries.map((roleInfo) => {
          const demoUser = demoByRole.get(roleInfo.role);
          const isCurrent = currentUser.role === roleInfo.role;

          return (
            <Surface key={roleInfo.role} className="flex flex-col justify-between gap-4 p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-charcoal-900">
                      {roleInfo.label}
                    </h3>
                    <p className="mt-0.5 text-xs text-charcoal-500">
                      Default landing: <span className="font-medium text-charcoal-700">{roleInfo.primaryDashboard}</span>
                    </p>
                  </div>
                  {isCurrent && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-green-text">
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Active
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-charcoal-600">
                  {roleInfo.scopeNote}
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-charcoal-100 pt-3 text-xs">
                  <div>
                    <dt className="text-[11px] text-charcoal-500">Profiles</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-charcoal-900">
                      {roleInfo.activeEmployeeCount} / {roleInfo.employeeCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-charcoal-500">Permissions</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-charcoal-900">
                      {roleInfo.enabledPermissions} / {roleInfo.totalPermissions}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-[11px] text-charcoal-500">Demo Login</dt>
                    <dd className="mt-0.5 break-all font-mono text-[11px] text-charcoal-700">
                      {roleInfo.demoEmail}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-charcoal-100 pt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => onNavigate('admin-permissions')}
                >
                  Edit Permissions
                </Button>
                {demoUser && !isCurrent && (
                  <Button
                    variant="dark"
                    size="sm"
                    onClick={() => onSwitchUser(demoUser)}
                  >
                    Switch Role
                  </Button>
                )}
              </div>
            </Surface>
          );
        })}
      </div>
    </div>
  );
}
