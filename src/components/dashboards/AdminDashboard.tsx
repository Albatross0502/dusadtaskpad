import { useMemo } from 'react';
import type { DemoDataset } from '../../types/domain';
import { computeTaskSummary, inspectLocalStorageHealth } from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import { DemoDataNote, KpiCard, PanelHeader } from './DashboardShared';

interface AdminDashboardProps {
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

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
  const unreadNotifications = dataset.notifications.filter((n) => !n.read).length;

  return (
    <div className="flex flex-col gap-6">
      <DemoDataNote scopeLabel="Administrator Console (Frontend-Only)." />

      {/* Admin KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label="Active Users"
          value={activeUsers}
          subtext={`${dataset.employees.length} total demo`}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label="Active Departments"
          value={activeDepartments}
          subtext="6 Accounts sub-units"
          onClick={() => onNavigate('org-departments')}
        />
        <KpiCard
          label="Total Tasks"
          value={summary.total}
          subtext={`${summary.completed} completed`}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label="Pending Tasks"
          value={summary.open}
          subtext={`${summary.awaitingApproval} awaiting review`}
          tone="warning"
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label="Overdue Tasks"
          value={summary.overdue}
          subtext="Past deadline"
          tone="danger"
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Browser Data Status & Demonstration Health */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title="Browser-Side Data Status"
            subtitle="Local browser storage only — no shared database or server backup exists."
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
          <dl className="divide-y divide-charcoal-100 text-sm">
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">LocalStorage Availability</dt>
              <dd className={`text-xs font-semibold ${storage.available ? 'text-status-success' : 'text-status-danger'}`}>
                {storage.available ? 'Available in this browser' : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Stored Browser Keys</dt>
              <dd className="font-mono text-xs tabular-nums text-charcoal-900">
                {storage.keysCount}
              </dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Estimated Storage Used</dt>
              <dd className="font-mono text-xs tabular-nums text-charcoal-900">
                {(storage.approxBytes / 1024).toFixed(2)} KB
              </dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Server Backup Status</dt>
              <dd className="text-xs font-semibold text-charcoal-500">
                Not connected (frontend-only)
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title="Notification & Demonstration Indicators"
            subtitle="In-session evaluation only — no background delivery when tab is closed."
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
          <dl className="divide-y divide-charcoal-100 text-sm">
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Unread Demo Notifications</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-status-warning">
                {unreadNotifications} / {dataset.notifications.length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Active Recurring Templates</dt>
              <dd className="font-mono text-xs tabular-nums text-charcoal-900">
                {dataset.recurringTemplates.filter((r) => r.active).length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">External Backend Integrations</dt>
              <dd className="text-xs font-semibold text-charcoal-500">Not connected</dd>
            </div>
            <div className="flex items-center justify-between px-6 py-3.5">
              <dt className="text-charcoal-600">Role Security Enforcement</dt>
              <dd className="text-xs font-semibold text-brand-gold-text">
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
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">User</th>
                <th className="px-6 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {dataset.activities.map((act) => (
                <tr key={act.id} className="hover:bg-charcoal-50/50">
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-xs tabular-nums text-charcoal-500">
                    {act.timestamp}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-charcoal-900">
                    {act.action}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-charcoal-600">
                    {act.actorName}
                  </td>
                  <td className="px-6 py-3 text-xs text-charcoal-600">{act.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
