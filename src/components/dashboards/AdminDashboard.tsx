import { useMemo } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  ClipboardList,
  Clock,
  HardDrive,
  Users,
} from 'lucide-react';
import type { DemoDataset } from '../../types/domain';
import { computeTaskSummary, inspectLocalStorageHealth } from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import { DashboardHero, KpiCard, PanelHeader } from './DashboardShared';

interface AdminDashboardProps {
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

const APPROX_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;

export function AdminDashboard({
  dataset,
  todayIso,
  onNavigate,
}: AdminDashboardProps) {
  const summary = useMemo(
    () => computeTaskSummary(dataset.tasks, todayIso),
    [dataset.tasks, todayIso]
  );

  const storage = useMemo(() => inspectLocalStorageHealth(), []);
  const activeUsers = dataset.employees.filter((e) => e.active).length;
  const activeDepartments = dataset.departments.filter((d) => d.active).length;
  const accountsSubDeptCount =
    dataset.departments.find((d) => d.id === 'dept-acc')?.subDepartments.length ?? 0;
  const unreadNotifications = dataset.notifications.filter((n) => !n.read).length;
  const storagePct = Math.min(
    100,
    Math.max(1, Math.round((storage.approxBytes / APPROX_STORAGE_QUOTA_BYTES) * 100))
  );

  return (
    <div className="flex flex-col gap-5">
      <DashboardHero
        eyebrow="Administrator Console (Frontend-Only)"
        title="System & Organisation Overview"
        description="Browser-local data health, active directory counts, and recent demonstration audit entries."
      />

      {/* Admin KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Active Users"
          value={activeUsers}
          subtext={`${dataset.employees.length} total demo`}
          icon={<Users className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label="Active Departments"
          value={activeDepartments}
          subtext={`${accountsSubDeptCount} Accounts sub-units`}
          icon={<Building2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-departments')}
        />
        <KpiCard
          label="Total Tasks"
          value={summary.total}
          subtext={`${summary.completed} completed`}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Pending Tasks"
          value={summary.open}
          subtext={`${summary.awaitingApproval} awaiting review`}
          tone="warning"
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label="Overdue Tasks"
          value={summary.overdue}
          subtext="Past deadline"
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Browser Data Status & Demonstration Health */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Browser-Side Data Status"
            subtitle="Local browser storage only — no shared database or server backup exists."
            icon={<HardDrive className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('system-data')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Data Status
              </button>
            }
          />
          <div className="px-5 pt-4">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-sage-800">Estimated Quota Usage</span>
              <span className="font-mono text-[11px] tabular-nums text-sage-700">
                {(storage.approxBytes / 1024).toFixed(2)} KB / 5,120 KB
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sage-300">
              <div
                className="bg-grad-leaf h-full rounded-full"
                style={{ width: `${storage.available ? storagePct : 0}%` }}
              />
            </div>
          </div>
          <dl className="mt-2 divide-y divide-sage-300/80 text-sm">
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">LocalStorage Availability</dt>
              <dd
                className={`text-xs font-semibold ${
                  storage.available ? 'text-status-success' : 'text-status-danger'
                }`}
              >
                {storage.available ? 'Available in this browser' : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">Stored Browser Keys</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {storage.keysCount}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">Estimated Storage Used</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {(storage.approxBytes / 1024).toFixed(2)} KB
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">Server Backup Status</dt>
              <dd className="text-xs font-semibold text-sage-700">
                Not connected (frontend-only)
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Notification & Demonstration Indicators"
            subtitle="In-session evaluation only — no background delivery when tab is closed."
            icon={<Bell className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('comm-notifications')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                Notifications
              </button>
            }
          />
          <dl className="divide-y divide-sage-300/80 text-sm">
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">Unread Demo Notifications</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-dusad-warm-700">
                {unreadNotifications} / {dataset.notifications.length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">Active Recurring Templates</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {dataset.recurringTemplates.filter((r) => r.active).length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">External Backend Integrations</dt>
              <dd className="text-xs font-semibold text-sage-700">Not connected</dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">Role Security Enforcement</dt>
              <dd className="text-xs font-semibold text-brand-orange-text">
                Simulated UI only
              </dd>
            </div>
          </dl>
        </Surface>
      </div>

      {/* System & Recent User Activity */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title="Recent System & User Activity"
          subtitle="Local demonstration activity entries across departments"
          action={
            <button
              type="button"
              onClick={() => onNavigate('activity-audit')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              Audit History
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">User</th>
                <th className="px-5 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {dataset.activities.map((act) => (
                <tr key={act.id} className="transition-colors hover:bg-sage-100/60">
                  <td className="whitespace-nowrap px-5 py-2.5 font-mono text-xs tabular-nums text-sage-700">
                    {act.timestamp}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-sage-900">
                    {act.action}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-sage-800">
                    {act.actorName}
                  </td>
                  <td className="px-5 py-2.5 text-xs text-sage-800">{act.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
