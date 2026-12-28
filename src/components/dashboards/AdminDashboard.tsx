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
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoDataset } from '../../types/domain';
import {
  computeDepartmentSummaries,
  computeTaskSummary,
  inspectLocalStorageHealth,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import { DepartmentComparisonChart } from '../charts/AnalyticsCharts';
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
  const { t } = useLanguage();
  const summary = useMemo(
    () => computeTaskSummary(dataset.tasks, todayIso),
    [dataset.tasks, todayIso]
  );

  const departmentRows = useMemo(
    () => computeDepartmentSummaries(dataset.departments, dataset.tasks, todayIso),
    [dataset.departments, dataset.tasks, todayIso]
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
        eyebrow={t('dashboard.admin.eyebrow')}
        title={t('dashboard.admin.title')}
        description={t('dashboard.admin.description')}
      />

      {/* Admin KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard
          label={t('dashboard.admin.kpiActiveUsers')}
          value={activeUsers}
          subtext={t('dashboard.admin.kpiActiveUsersSub', { count: dataset.employees.length })}
          icon={<Users className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiActiveDepts')}
          value={activeDepartments}
          subtext={t('dashboard.admin.kpiActiveDeptsSub', { count: accountsSubDeptCount })}
          icon={<Building2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-departments')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiTotalTasks')}
          value={summary.total}
          subtext={t('dashboard.admin.kpiTotalTasksSub', { count: summary.completed })}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiPendingTasks')}
          value={summary.open}
          subtext={t('dashboard.admin.kpiPendingTasksSub', {
            review: summary.awaitingApproval,
            incomplete: summary.closedIncomplete,
          })}
          tone="warning"
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiOverdueTasks')}
          value={summary.overdue}
          subtext={t('dashboard.admin.kpiOverdueTasksSub')}
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Department Workload & Completion Chart */}
      <DepartmentComparisonChart
        title={t('charts.deptComparisonTitle')}
        subtitle={t('charts.deptComparisonSub')}
        data={departmentRows.map((d) => ({
          name: d.departmentName,
          completed: d.completed,
          open: d.open,
          overdue: d.overdue,
          completionRate: d.completionPercent,
        }))}
        action={
          <button
            type="button"
            onClick={() => onNavigate('perf-department')}
            className="text-xs font-semibold text-brand-green hover:underline"
          >
            {t('dashboard.director.viewDeptPerf')}
          </button>
        }
      />

      {/* Browser Data Status & Demonstration Health */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.admin.storageTitle')}
            subtitle={t('dashboard.admin.storageSubtitle')}
            icon={<HardDrive className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('system-data')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.admin.storageLink')}
              </button>
            }
          />
          <div className="px-5 pt-4">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-sage-800">{t('dashboard.admin.quotaLabel')}</span>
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
              <dt className="text-sage-700">{t('dashboard.admin.lsAvailability')}</dt>
              <dd
                className={`text-xs font-semibold ${
                  storage.available ? 'text-status-success' : 'text-status-danger'
                }`}
              >
                {storage.available
                  ? t('dashboard.admin.lsAvailable')
                  : t('dashboard.admin.lsUnavailable')}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.storedKeys')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {storage.keysCount}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.storageUsed')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {(storage.approxBytes / 1024).toFixed(2)} KB
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.serverBackup')}</dt>
              <dd className="text-xs font-semibold text-sage-700">
                {t('dashboard.admin.notConnectedFrontend')}
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="overflow-hidden">
          <PanelHeader
            title={t('dashboard.admin.notifTitle')}
            subtitle={t('dashboard.admin.notifSubtitle')}
            icon={<Bell className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('comm-notifications')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.admin.notifLink')}
              </button>
            }
          />
          <dl className="divide-y divide-sage-300/80 text-sm">
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">{t('dashboard.admin.unreadNotifs')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-dusad-warm-700">
                {unreadNotifications} / {dataset.notifications.length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">{t('dashboard.admin.activeRecurring')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {dataset.recurringTemplates.filter((r) => r.active).length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">{t('dashboard.admin.externalIntegrations')}</dt>
              <dd className="text-xs font-semibold text-sage-700">
                {t('dashboard.admin.notConnected')}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5">
              <dt className="text-sage-700">{t('dashboard.admin.roleSecurity')}</dt>
              <dd className="text-xs font-semibold text-brand-orange-text">
                {t('dashboard.admin.simulatedUiOnly')}
              </dd>
            </div>
          </dl>
        </Surface>
      </div>

      {/* System & Recent User Activity */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title={t('dashboard.admin.activityTitle')}
          subtitle={t('dashboard.admin.activitySubtitle')}
          action={
            <button
              type="button"
              onClick={() => onNavigate('activity-audit')}
              className="text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.admin.auditHistory')}
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">{t('dashboard.shared.colTimestamp')}</th>
                <th className="px-4 py-2.5">{t('dashboard.shared.colAction')}</th>
                <th className="px-4 py-2.5">{t('dashboard.shared.colUser')}</th>
                <th className="px-5 py-2.5">{t('dashboard.shared.colDetails')}</th>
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
