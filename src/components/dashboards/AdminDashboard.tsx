import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Info,
  KeyRound,
  Settings,
  ShieldAlert,
  UserX,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import { fetchStorageStatus } from '../../lib/supabase/storage';
import type { DemoDataset } from '../../types/domain';
import { classifyActivityOutcome } from '../../utils/activity';
import {
  buildAdminDepartmentLauncherRows,
  buildAdminSystemAlerts,
  computeAdminControlMetrics,
  type AdminSystemAlert,
} from '../../utils/adminDashboard';
import {
  computeDepartmentSummaries,
  inspectLocalStorageHealth,
} from '../../utils/dashboard';
import { Surface } from '../ui/StateDisplay';
import { DepartmentComparisonChart } from '../charts/AnalyticsCharts';
import { DashboardHero, KpiCard, PanelHeader } from './DashboardShared';

interface AdminDashboardProps {
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onOpenDepartmentPanel?: (departmentId: string, source: string) => void;
}

const APPROX_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;
const RECENT_ACTIVITY_LIMIT = 10;

export function AdminDashboard({
  dataset,
  todayIso,
  onNavigate,
  onOpenDepartmentPanel,
}: AdminDashboardProps) {
  const { t } = useLanguage();

  const metrics = useMemo(
    () => computeAdminControlMetrics(dataset, todayIso),
    [dataset, todayIso]
  );

  const departmentRows = useMemo(
    () => computeDepartmentSummaries(dataset.departments, dataset.tasks, todayIso),
    [dataset.departments, dataset.tasks, todayIso]
  );

  const launcherRows = useMemo(() => {
    const rows = buildAdminDepartmentLauncherRows(dataset, todayIso);
    return rows.slice().sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.isLegacyDemo !== b.isLegacyDemo) return a.isLegacyDemo ? 1 : -1;
      return b.overdueTasks - a.overdueTasks || b.openTasks - a.openTasks || a.departmentName.localeCompare(b.departmentName);
    });
  }, [dataset, todayIso]);

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empDeptById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.departmentId])),
    [dataset.employees]
  );

  const storage = useMemo(() => inspectLocalStorageHealth(), []);
  const supabaseConfigured = isSupabaseClientEnabled();
  const [driveConnected, setDriveConnected] = useState(false);
  const [serverSupabaseConfigured, setServerSupabaseConfigured] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchStorageStatus().then((status) => {
      if (!active) return;
      setDriveConnected(Boolean(status.driveConfigured));
      setServerSupabaseConfigured(Boolean(status.supabaseConfigured));
    });
    return () => {
      active = false;
    };
  }, []);

  const alerts = useMemo(
    () =>
      buildAdminSystemAlerts(metrics, {
        supabaseConfigured: supabaseConfigured || serverSupabaseConfigured,
        localStorageAvailable: storage.available,
        driveConnected,
      }),
    [metrics, supabaseConfigured, serverSupabaseConfigured, storage.available, driveConnected]
  );

  const recentUnreadNotifications = useMemo(
    () =>
      dataset.notifications
        .filter((n) => !n.read)
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 4),
    [dataset.notifications]
  );

  const recentActivities = useMemo(
    () =>
      dataset.activities
        .slice()
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id))
        .slice(0, RECENT_ACTIVITY_LIMIT),
    [dataset.activities]
  );

  const storagePct = Math.min(
    100,
    Math.max(1, Math.round((storage.approxBytes / APPROX_STORAGE_QUOTA_BYTES) * 100))
  );

  const quickLinks = [
    { id: 'org-employees', label: t('dashboard.admin.quickEmployees'), icon: Users },
    { id: 'admin-users', label: t('dashboard.admin.quickAccounts'), icon: KeyRound },
    { id: 'org-departments', label: t('dashboard.admin.quickDepartments'), icon: Building2 },
    { id: 'tasks-all', label: t('dashboard.admin.quickTasks'), icon: ClipboardList },
    { id: 'reports-tasks', label: t('dashboard.admin.quickReports'), icon: BarChart3 },
    { id: 'docs-attachments', label: t('dashboard.admin.quickFiles'), icon: FolderOpen },
    { id: 'activity-audit', label: t('dashboard.admin.quickActivity'), icon: Activity },
    { id: 'admin-settings', label: t('dashboard.admin.quickSettings'), icon: Settings },
  ];

  function renderAlertMessage(alert: AdminSystemAlert): string {
    switch (alert.code) {
      case 'overdue_tasks':
        return t('dashboard.admin.alertOverdueTasks', { count: alert.count ?? 0 });
      case 'locked_accounts':
        return t('dashboard.admin.alertLockedAccounts', { count: alert.count ?? 0 });
      case 'inactive_employees':
        return t('dashboard.admin.alertInactiveEmployees', { count: alert.count ?? 0 });
      case 'restricted_departments':
        return t('dashboard.admin.alertRestrictedDepts', { count: alert.count ?? 0 });
      case 'storage_unavailable':
        return t('dashboard.admin.alertStorageUnavailable');
      case 'supabase_not_configured':
        return t('dashboard.admin.alertSupabaseNotConfigured');
      case 'drive_not_connected':
        return t('dashboard.admin.alertDriveNotConnected');
    }
  }

  function handleOpenDept(departmentId: string) {
    if (onOpenDepartmentPanel) {
      onOpenDepartmentPanel(departmentId, 'Admin Dashboard');
      return;
    }
    onNavigate('dashboard-department');
  }

  return (
    <div className="flex flex-col gap-5" data-testid="admin-dashboard">
      <DashboardHero
        eyebrow={t('dashboard.admin.eyebrow')}
        title={t('dashboard.admin.title')}
        description={t('dashboard.admin.description')}
      />

      {/* Admin KPI Control Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <KpiCard
          label={t('dashboard.admin.kpiTotalEmployees')}
          value={metrics.totalEmployees}
          subtext={t('dashboard.admin.kpiTotalEmployeesSub', {
            active: metrics.activeEmployees,
            inactive: metrics.inactiveEmployees,
          })}
          icon={<Users className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiActiveUsers')}
          value={metrics.activeEmployees}
          subtext={t('dashboard.admin.kpiActiveUsersSub', { count: metrics.totalEmployees })}
          tone="success"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-employees')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiInactiveEmployees')}
          value={metrics.inactiveEmployees}
          subtext={t('dashboard.admin.kpiInactiveEmployeesSub', { locked: metrics.lockedEmployees })}
          tone={metrics.inactiveEmployees > 0 || metrics.lockedEmployees > 0 ? 'warning' : 'neutral'}
          icon={<UserX className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('admin-users')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiTotalDepts')}
          value={metrics.totalDepartments}
          subtext={t('dashboard.admin.kpiTotalDeptsSub', {
            active: metrics.activeDepartments,
            restricted: metrics.restrictedDepartments,
          })}
          icon={<Building2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('org-departments')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiTotalTasks')}
          value={metrics.totalTasks}
          subtext={t('dashboard.admin.kpiTotalTasksSub', { count: metrics.completedTasks })}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-all')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiPendingTasks')}
          value={metrics.pendingTasks}
          subtext={t('dashboard.admin.kpiPendingTasksSub', {
            review: metrics.awaitingApprovalTasks,
            incomplete: metrics.closedIncompleteTasks,
          })}
          tone="warning"
          icon={<Clock className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('approvals-pending')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiCompletedTasks')}
          value={metrics.completedTasks}
          subtext={t('dashboard.admin.kpiCompletedTasksSub', { total: metrics.totalTasks })}
          tone="success"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-completed')}
        />
        <KpiCard
          label={t('dashboard.admin.kpiOverdueTasks')}
          value={metrics.overdueTasks}
          subtext={t('dashboard.admin.kpiOverdueTasksSub')}
          tone="danger"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          onClick={() => onNavigate('tasks-overdue')}
        />
      </div>

      {/* Quick Admin Controls */}
      <Surface className="overflow-hidden">
        <PanelHeader
          title={t('dashboard.admin.quickControlsTitle')}
          subtitle={t('dashboard.admin.quickControlsSubtitle')}
        />
        <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-4 lg:grid-cols-8">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="flex flex-col items-start gap-2 rounded-lg border border-sage-300 bg-sage-100/50 px-3 py-2.5 text-left text-xs font-semibold text-sage-900 transition-colors hover:border-brand-green/50 hover:bg-dusad-green-100/50 hover:text-dusad-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35"
              >
                <Icon className="h-4 w-4 text-brand-green" aria-hidden="true" />
                <span className="leading-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </Surface>

      {/* System Alerts & Direct Department Panel Launcher */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Surface className="overflow-hidden xl:col-span-2" data-testid="admin-system-alerts">
          <PanelHeader
            title={t('dashboard.admin.alertsTitle')}
            subtitle={t('dashboard.admin.alertsSubtitle')}
            icon={<ShieldAlert className="h-4 w-4" />}
          />
          {alerts.length === 0 ? (
            <p className="px-5 py-7 text-center text-xs text-sage-700">
              {t('dashboard.admin.alertsClear')}
            </p>
          ) : (
            <ul className="divide-y divide-sage-300/80">
              {alerts.map((alert) => {
                const iconEl =
                  alert.severity === 'danger' ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
                  ) : alert.severity === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" aria-hidden="true" />
                  );
                return (
                  <li key={alert.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="flex items-start gap-2.5 text-xs text-sage-900">
                      {iconEl}
                      <span className="leading-snug">{renderAlertMessage(alert)}</span>
                    </div>
                    {alert.routeId && (
                      <button
                        type="button"
                        onClick={() => onNavigate(alert.routeId!)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sage-400 bg-white px-2 py-1 text-[11px] font-semibold text-sage-900 hover:border-brand-green hover:text-brand-green focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35"
                      >
                        <span>{t('dashboard.admin.alertReview')}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>

        <Surface className="overflow-hidden xl:col-span-3" data-testid="admin-dept-launcher">
          <PanelHeader
            title={t('dashboard.admin.deptLauncherTitle')}
            subtitle={t('dashboard.admin.deptLauncherSubtitle')}
            icon={<Building2 className="h-4 w-4" />}
            action={
              <button
                type="button"
                onClick={() => onNavigate('org-departments')}
                className="text-xs font-semibold text-brand-green hover:underline"
              >
                {t('dashboard.admin.quickDepartments')}
              </button>
            }
          />
          {launcherRows.length === 0 ? (
            <p className="px-5 py-7 text-center text-xs text-sage-700">
              {t('dashboard.admin.deptLauncherEmpty')}
            </p>
          ) : (
            <div className="max-h-[340px] divide-y divide-sage-300/80 overflow-y-auto">
              {launcherRows.map((row) => (
                <div
                  key={row.departmentId}
                  className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-sage-100/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-sage-900">
                        {row.departmentName}
                      </span>
                      {!row.active && (
                        <span className="rounded border border-dusad-warm-200 bg-brand-orange-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#9E470A]">
                          {t('dashboard.admin.deptLauncherRestricted')}
                        </span>
                      )}
                      {row.isLegacyDemo && (
                        <span className="rounded border border-sage-400 bg-sage-100 px-1.5 py-0.5 text-[10px] font-medium text-sage-700">
                          {t('dashboard.admin.deptLauncherLegacy')}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-sage-700">
                      <span>{t('dashboard.admin.deptLauncherStaff', { count: row.staffCount })}</span>
                      <span>{t('dashboard.admin.deptLauncherOpenTasks', { count: row.openTasks })}</span>
                      <span className={row.overdueTasks > 0 ? 'font-semibold text-status-danger' : ''}>
                        {t('dashboard.admin.deptLauncherOverdue', { count: row.overdueTasks })}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`admin-open-dept-${row.departmentId}`}
                    onClick={() => handleOpenDept(row.departmentId)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-brand-green/40 bg-dusad-green-100/60 px-2.5 py-1.5 text-xs font-semibold text-dusad-green-700 transition-colors hover:bg-brand-green hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/35"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('dashboard.admin.deptLauncherOpen')}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </Surface>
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

      {/* Browser Data Status & Important Notifications */}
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
                {supabaseConfigured ? 'Supabase' : t('dashboard.admin.notConnectedFrontend')}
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
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.unreadNotifs')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-dusad-warm-700">
                {metrics.unreadNotifications} / {dataset.notifications.length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.activeRecurring')}</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-sage-900">
                {dataset.recurringTemplates.filter((r) => r.active).length}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.externalIntegrations')}</dt>
              <dd className="text-xs font-semibold text-sage-700">
                {supabaseConfigured ? 'Supabase' : t('dashboard.admin.notConnected')}
              </dd>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <dt className="text-sage-700">{t('dashboard.admin.roleSecurity')}</dt>
              <dd className="text-xs font-semibold text-brand-orange-text">
                {t('dashboard.admin.simulatedUiOnly')}
              </dd>
            </div>
          </dl>
          <div className="border-t border-sage-300/80 px-5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sage-700">
              {t('dashboard.admin.recentNotifsLabel')}
            </p>
            {recentUnreadNotifications.length === 0 ? (
              <p className="mt-1.5 text-xs text-sage-700">{t('dashboard.admin.recentNotifsEmpty')}</p>
            ) : (
              <ul className="mt-2 divide-y divide-sage-300/60">
                {recentUnreadNotifications.map((n) => (
                  <li key={n.id} className="py-1.5 text-xs">
                    <p className="font-medium text-sage-900">{n.message}</p>
                    <p className="mt-0.5 font-mono text-[10px] tabular-nums text-sage-700">
                      {n.createdAt}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Surface>
      </div>

      {/* Recent System & User Activity */}
      <Surface className="overflow-hidden" data-testid="admin-recent-activity">
        <PanelHeader
          title={t('dashboard.admin.activityTitle')}
          subtitle={`${t('dashboard.admin.activitySubtitle')} · ${t('dashboard.admin.recentLimitNote', {
            shown: recentActivities.length,
            total: dataset.activities.length,
          })}`}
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
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-sage-300 bg-sage-100/75 text-xs font-semibold text-sage-800">
                <th className="px-5 py-2.5">{t('dashboard.shared.colTimestamp')}</th>
                <th className="px-4 py-2.5">{t('dashboard.shared.colAction')}</th>
                <th className="px-4 py-2.5">{t('dashboard.shared.colUser')}</th>
                <th className="px-4 py-2.5">{t('dashboard.admin.colDepartment')}</th>
                <th className="px-4 py-2.5">{t('dashboard.admin.colOutcome')}</th>
                <th className="px-5 py-2.5">{t('dashboard.shared.colDetails')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-300/75">
              {recentActivities.map((act) => {
                const outcome = classifyActivityOutcome(act);
                const deptId = act.departmentId ?? empDeptById.get(act.actorId) ?? '';
                const deptLabel = deptNameById.get(deptId) ?? '—';
                return (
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
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-sage-800">
                      {deptLabel}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold">
                      <span
                        className={
                          outcome === 'Failed' ? 'text-status-danger' : 'text-status-success'
                        }
                      >
                        {t(`audit.outcomes.${outcome}`)}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-sage-800">{act.detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
