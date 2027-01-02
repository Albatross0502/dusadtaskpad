import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ExternalLink,
  Info,
  Mail,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  DemoDataset,
  NotificationChannel,
  NotificationRecord,
  TaskRecord,
  UserRole,
} from '../../types/domain';
import {
  NOTIFICATION_EVENT_TYPES,
  canViewAllDemoNotifications,
  getNotificationTone,
  getNotificationsForScope,
  getUnreadNotificationCount,
  type CommunicationRouteId,
  type NotificationEventType,
  type NotificationPrefs,
  type NotificationReadFilter,
  type NotificationScope,
} from '../../utils/communication';
import {
  canSendCompanyAnnouncement,
  type EscalationRuleRecord,
  type GmailChannelConfig,
  type NotificationChannelState,
  type WhatsAppChannelConfig,
  type WhatsAppConsentStatus,
} from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { CommunicationSubNav } from './CommunicationSubNav';
import { GmailChannelPanel } from './GmailChannelPanel';
import { WhatsAppChannelPanel } from './WhatsAppChannelPanel';
import { ChannelPrefsMatrix } from './ChannelPrefsMatrix';
import { DeliveryAndEscalationPanel } from './DeliveryAndEscalationPanel';

type NotificationsTabId = 'feed' | 'gmail' | 'whatsapp' | 'matrix' | 'delivery';

interface NotificationsViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentRole: UserRole;
  actorId: string;
  prefs: NotificationPrefs;
  channelState: NotificationChannelState;
  onUpdatePref: (type: NotificationEventType, enabled: boolean) => void;
  onUpdateGmailConfig: (patch: Partial<GmailChannelConfig>) => void;
  onUpdateWhatsAppConfig: (patch: Partial<WhatsAppChannelConfig>) => void;
  onToggleTemplateStatus: (templateId: string) => void;
  onUpdateTemplateBody: (
    templateId: string,
    patch: { bodyEn: string; bodyHi: string }
  ) => { ok: boolean; error?: string };
  onUpdateConsent: (employeeId: string, consent: WhatsAppConsentStatus) => void;
  onToggleEventChannel: (
    eventType: NotificationEventType,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
  onToggleDepartmentChannel: (
    departmentId: string,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
  onToggleEmployeeChannelPref: (
    employeeId: string,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
  onSendAnnouncement: (params: {
    departmentId: string; // 'All' or departmentId
    message: string;
    channels: NotificationChannel[];
  }) => void;
  onSimulateSend: (params: {
    eventType: NotificationEventType;
    recipientId: string;
    task?: TaskRecord;
    subjectOrTemplate?: string;
    channels: NotificationChannel[];
  }) => void;
  onRetryDelivery: (deliveryId: string) => void;
  onRetryAllFailed: (channel?: NotificationChannel) => void;
  onToggleEscalation: (ruleId: string, active: boolean) => void;
  onAddEscalation: (rule: Omit<EscalationRuleRecord, 'id'>) => void;
  onRemoveEscalation: (ruleId: string) => void;
  onNavigate: (routeId: CommunicationRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
  onToggleRead: (notificationId: string, read: boolean) => void;
  onMarkAllRead: (scope: NotificationScope) => void;
  onDismiss: (notificationId: string) => void;
  onScanDueAlerts: () => void;
}

const TONE_DOT: Record<'info' | 'warning' | 'danger' | 'success', string> = {
  info: 'bg-sage-700',
  warning: 'bg-dusad-warm-500',
  danger: 'bg-status-danger',
  success: 'bg-brand-green',
};

const TONE_TEXT: Record<'info' | 'warning' | 'danger' | 'success', string> = {
  info: 'text-sage-800',
  warning: 'text-dusad-warm-700',
  danger: 'text-status-danger',
  success: 'text-dusad-green-700',
};

export function NotificationsView({
  dataset,
  authorisedTasks,
  currentRole,
  actorId,
  prefs,
  channelState,
  onUpdatePref,
  onUpdateGmailConfig,
  onUpdateWhatsAppConfig,
  onToggleTemplateStatus,
  onUpdateTemplateBody,
  onUpdateConsent,
  onToggleEventChannel,
  onToggleDepartmentChannel,
  onToggleEmployeeChannelPref,
  onSendAnnouncement,
  onSimulateSend,
  onRetryDelivery,
  onRetryAllFailed,
  onToggleEscalation,
  onAddEscalation,
  onRemoveEscalation,
  onNavigate,
  onOpenTask,
  onToggleRead,
  onMarkAllRead,
  onDismiss,
  onScanDueAlerts,
}: NotificationsViewProps) {
  const { t } = useLanguage();
  const allowAllScope = canViewAllDemoNotifications(currentRole);
  const canAnnounce = canSendCompanyAnnouncement(currentRole);
  const [activeTab, setActiveTab] = useState<NotificationsTabId>('feed');
  const [scope, setScope] = useState<NotificationScope>(allowAllScope ? 'all' : 'mine');
  const [query, setQuery] = useState('');
  const [eventType, setEventType] = useState<string>('All');
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>('all');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [announceDept, setAnnounceDept] = useState('All');
  const [announceMsg, setAnnounceMsg] = useState('');
  const [announceChannels, setAnnounceChannels] = useState<NotificationChannel[]>(['in_app']);
  const [announceError, setAnnounceError] = useState<string | null>(null);

  const failedDeliveryCount = useMemo(
    () =>
      channelState.deliveryHistory.filter(
        (d) => d.status === 'failed' || d.status === 'blocked_consent'
      ).length,
    [channelState.deliveryHistory]
  );

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );
  const taskMap = useMemo(
    () => new Map(authorisedTasks.map((t) => [t.id, t])),
    [authorisedTasks]
  );

  const myUnreadCount = useMemo(
    () => getUnreadNotificationCount(dataset.notifications, actorId),
    [dataset.notifications, actorId]
  );

  const commentCount = useMemo(() => {
    const allowedIds = new Set(authorisedTasks.map((t) => t.id));
    return dataset.comments.filter((c) => allowedIds.has(c.taskId)).length;
  }, [dataset.comments, authorisedTasks]);

  const effectiveScope: NotificationScope = allowAllScope ? scope : 'mine';

  const filtered = useMemo(
    () =>
      getNotificationsForScope(dataset.notifications, effectiveScope, actorId, {
        query,
        eventType,
        readFilter,
      }),
    [dataset.notifications, effectiveScope, actorId, query, eventType, readFilter]
  );

  const scopeAll = useMemo(
    () =>
      getNotificationsForScope(dataset.notifications, effectiveScope, actorId, {
        query: '',
        eventType: 'All',
        readFilter: 'all',
      }),
    [dataset.notifications, effectiveScope, actorId]
  );

  const overdueOrDueSoonCount = scopeAll.filter(
    (n) =>
      n.category === 'Task overdue' ||
      n.category === 'Due soon' ||
      n.category === 'Due today' ||
      n.category === 'Deadline approaching'
  ).length;
  const approvalPendingCount = scopeAll.filter(
    (n) => n.category === 'Approval pending'
  ).length;
  const unreadInScopeCount = scopeAll.filter((n) => !n.read).length;

  function handleOpenNotificationTask(notification: NotificationRecord) {
    if (!notification.taskId) {
      return;
    }
    const target = taskMap.get(notification.taskId);
    if (!target) {
      return;
    }
    if (!notification.read) {
      onToggleRead(notification.id, true);
    }
    onOpenTask(target);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('comm.notifications.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('comm.notifications.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {t('comm.notifications.subtitle')}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onScanDueAlerts}
          >
            {t('comm.notifications.scanBtn')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={unreadInScopeCount === 0}
            icon={<CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onMarkAllRead(effectiveScope)}
          >
            {t('comm.notifications.markAllRead')}
          </Button>
        </div>
      </div>

      {/* Honest Frontend-Only Banner */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-sage-900">{t('comm.notifications.bannerStrong')}</strong>{' '}
          {t('comm.notifications.bannerBody')}
        </p>
      </div>

      <CommunicationSubNav
        activeRouteId="comm-notifications"
        unreadCount={myUnreadCount}
        commentCount={commentCount}
        onNavigate={onNavigate}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs font-medium text-sage-700">{t('comm.notifications.kpiUnread')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
            {myUnreadCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('comm.notifications.kpiUnreadSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs font-medium text-sage-700">{t('comm.notifications.kpiVisible')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
            {scopeAll.length}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            {effectiveScope === 'all' ? t('comm.notifications.kpiVisibleAll') : t('comm.notifications.kpiVisibleMine')}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
          <p className="text-xs font-medium text-sage-700">{t('comm.notifications.kpiOverdue')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
            {overdueOrDueSoonCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('comm.notifications.kpiOverdueSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs font-medium text-sage-700">{t('comm.notifications.kpiPending')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
            {approvalPendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('comm.notifications.kpiPendingSub')}</p>
        </Surface>
      </div>

      {/* Phase 11 Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Notification channels"
        className="flex flex-wrap items-center gap-1.5 border-b border-sage-400/80 pb-2.5"
      >
        {(
          [
            { id: 'feed', label: t('comm.channels.tabFeed'), icon: Bell, count: scopeAll.length },
            {
              id: 'gmail',
              label: t('comm.channels.tabGmail'),
              icon: Mail,
              alert: channelState.gmail.simulatedHealth === 'simulated_failure',
            },
            {
              id: 'whatsapp',
              label: t('comm.channels.tabWhatsApp'),
              icon: MessageCircle,
              alert: channelState.whatsapp.simulatedHealth === 'simulated_failure',
            },
            { id: 'matrix', label: t('comm.channels.tabMatrix'), icon: SlidersHorizontal },
            {
              id: 'delivery',
              label: t('comm.channels.tabDelivery'),
              icon: RefreshCw,
              count: failedDeliveryCount > 0 ? failedDeliveryCount : undefined,
              alert: failedDeliveryCount > 0,
            },
          ] as {
            id: NotificationsTabId;
            label: string;
            icon: typeof Bell;
            count?: number;
            alert?: boolean;
          }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                active
                  ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700 shadow-xs'
                  : 'border-sage-500/70 bg-white text-sage-800 hover:bg-sage-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    tab.alert
                      ? 'rounded bg-status-danger/10 px-1.5 py-0.5 font-semibold text-status-danger'
                      : 'text-sage-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {tab.alert && typeof tab.count !== 'number' && (
                <span
                  aria-label="Simulated failure active"
                  className="h-2 w-2 rounded-full bg-status-danger"
                />
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'gmail' ? (
        <GmailChannelPanel
          dataset={dataset}
          authorisedTasks={authorisedTasks}
          channelState={channelState}
          onUpdateGmailConfig={onUpdateGmailConfig}
          onSimulateSend={onSimulateSend}
        />
      ) : activeTab === 'whatsapp' ? (
        <WhatsAppChannelPanel
          dataset={dataset}
          authorisedTasks={authorisedTasks}
          currentRole={currentRole}
          channelState={channelState}
          onUpdateWhatsAppConfig={onUpdateWhatsAppConfig}
          onToggleTemplateStatus={onToggleTemplateStatus}
          onUpdateTemplateBody={onUpdateTemplateBody}
          onUpdateConsent={onUpdateConsent}
          onSimulateSend={onSimulateSend}
        />
      ) : activeTab === 'matrix' ? (
        <ChannelPrefsMatrix
          channelState={channelState}
          currentRole={currentRole}
          actorId={actorId}
          departments={dataset.departments}
          employees={dataset.employees}
          onToggleEventChannel={onToggleEventChannel}
          onToggleDepartmentChannel={onToggleDepartmentChannel}
          onToggleEmployeeChannelPref={onToggleEmployeeChannelPref}
        />
      ) : activeTab === 'delivery' ? (
        <DeliveryAndEscalationPanel
          currentRole={currentRole}
          channelState={channelState}
          onUpdateGmailConfig={onUpdateGmailConfig}
          onUpdateWhatsAppConfig={onUpdateWhatsAppConfig}
          onSendTestNotification={(ch) =>
            onSimulateSend({
              eventType: 'Company announcement',
              recipientId: actorId,
              subjectOrTemplate: `Test ${ch === 'gmail' ? 'Gmail' : 'WhatsApp'} Preview (Not Sent)`,
              channels: [ch],
            })
          }
          onRetryDelivery={onRetryDelivery}
          onRetryAllFailed={onRetryAllFailed}
          onToggleEscalation={onToggleEscalation}
          onAddEscalation={onAddEscalation}
          onRemoveEscalation={onRemoveEscalation}
        />
      ) : (
      <>
      {canAnnounce && (
        <Surface className="p-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-sage-900">
                  Important Company Announcement
                </h3>
              </div>
              <span className="text-[11px] text-sage-700">
                Duplicate alerts prevented automatically per day
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
              <select
                aria-label="Announcement audience department"
                value={announceDept}
                onChange={(e) => setAnnounceDept(e.target.value)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none md:col-span-3"
              >
                <option value="All">All Active Employees</option>
                {dataset.departments
                  .filter((d) => d.active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                value={announceMsg}
                onChange={(e) => {
                  setAnnounceMsg(e.target.value);
                  if (announceError) setAnnounceError(null);
                }}
                placeholder="Write a concise bilingual announcement (EN / हिंदी)..."
                aria-label="Announcement message"
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none md:col-span-9"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-sage-800">
                {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                  <label key={ch} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={announceChannels.includes(ch)}
                      onChange={() =>
                        setAnnounceChannels((prev) =>
                          prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]
                        )
                      }
                      className="h-3.5 w-3.5 accent-brand-green"
                    />
                    <span className="capitalize">
                      {ch === 'in_app' ? 'In-App' : ch === 'gmail' ? 'Gmail (Demo/Paused)' : 'WhatsApp (Demo)'}
                    </span>
                  </label>
                ))}
              </div>
              <Button
                variant="primary"
                size="sm"
                icon={<Megaphone className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  const trimmed = announceMsg.trim();
                  if (!trimmed) {
                    setAnnounceError('Please enter an announcement message.');
                    return;
                  }
                  if (announceChannels.length === 0) {
                    setAnnounceError('Select at least one notification channel.');
                    return;
                  }
                  onSendAnnouncement({
                    departmentId: announceDept,
                    message: trimmed,
                    channels: announceChannels,
                  });
                  setAnnounceMsg('');
                  setAnnounceError(null);
                }}
              >
                Send Announcement
              </Button>
            </div>
            {announceError && (
              <p role="alert" className="text-xs font-medium text-status-danger">
                {announceError}
              </p>
            )}
          </div>
        </Surface>
      )}
      {/* Filters Toolbar */}
      <Surface className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <label htmlFor="notifications-search" className="sr-only">
              Search notifications
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="notifications-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('comm.notifications.searchPlaceholder')}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allowAllScope && (
              <div className="inline-flex overflow-hidden rounded-lg border border-sage-500/70 bg-sage-300/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setScope('mine')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === 'mine'
                      ? 'bg-white text-dusad-green-700 shadow-xs'
                      : 'text-sage-800 hover:text-sage-900'
                  }`}
                >
                  {t('comm.notifications.scopeMine')}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === 'all'
                      ? 'bg-white text-dusad-green-700 shadow-xs'
                      : 'text-sage-800 hover:text-sage-900'
                  }`}
                >
                  {t('comm.notifications.scopeAll')}
                </button>
              </div>
            )}

            <label htmlFor="notifications-event-filter" className="sr-only">
              Filter by event type
            </label>
            <select
              id="notifications-event-filter"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('comm.notifications.allEvents')}</option>
              {NOTIFICATION_EVENT_TYPES.map((ev) => (
                <option key={ev.type} value={ev.type}>
                  {ev.type}
                </option>
              ))}
            </select>

            <label htmlFor="notifications-read-filter" className="sr-only">
              Filter by read status
            </label>
            <select
              id="notifications-read-filter"
              value={readFilter}
              onChange={(e) => setReadFilter(e.target.value as NotificationReadFilter)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="all">{t('comm.notifications.statusAll')}</option>
              <option value="unread">{t('comm.notifications.statusUnread')}</option>
              <option value="read">{t('comm.notifications.statusRead')}</option>
            </select>
          </div>
        </div>
      </Surface>

      {/* Notification Feed */}
      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title={t('comm.notifications.emptyTitle')}
            description={t('comm.notifications.emptyDesc')}
            actionLabel={t('comm.notifications.clearFilters')}
            onAction={() => {
              setQuery('');
              setEventType('All');
              setReadFilter('all');
            }}
          />
        ) : (
          <ul className="divide-y divide-sage-500/45">
            {filtered.map((item) => {
              const tone = getNotificationTone(item.category);
              const targetTask = item.taskId ? taskMap.get(item.taskId) : undefined;
              const recipientName = empMap.get(item.userId) ?? item.userId;

              return (
                <li
                  key={item.id}
                  className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                    item.read ? 'bg-white hover:bg-sage-100/50' : 'bg-dusad-green-100/35 hover:bg-dusad-green-100/50'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        item.read ? 'bg-sage-500/60' : TONE_DOT[tone]
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className={`font-semibold ${TONE_TEXT[tone]}`}>
                          {item.category}
                        </span>
                        {!item.read && (
                          <span className="rounded bg-dusad-green-100/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                            {t('comm.notifications.unreadBadge')}
                          </span>
                        )}
                        <span aria-hidden="true" className="text-sage-500">
                          ·
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-sage-700">
                          {item.createdAt}
                        </span>
                        {effectiveScope === 'all' && (
                          <>
                            <span aria-hidden="true" className="text-sage-500">
                              ·
                            </span>
                            <span className="text-sage-700">{t('comm.notifications.forPrefix')} {recipientName}</span>
                          </>
                        )}
                      </div>
                      <p
                        className={`mt-1 text-sm leading-relaxed ${
                          item.read ? 'text-sage-800' : 'font-medium text-sage-900'
                        }`}
                      >
                        {item.message}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-5 sm:pl-0">
                    {targetTask && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => handleOpenNotificationTask(item)}
                      >
                        {t('shell.openTask', { taskId: targetTask.id })}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleRead(item.id, !item.read)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-sage-500/80 bg-white px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-100 hover:text-sage-900"
                      aria-label={item.read ? `Mark ${item.id} unread` : `Mark ${item.id} read`}
                    >
                      <Check className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
                      <span>{item.read ? t('comm.notifications.markUnread') : t('comm.notifications.markRead')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(item.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sage-500/80 bg-white text-sage-700 transition-colors hover:border-status-danger/40 hover:bg-status-danger/8 hover:text-status-danger"
                      aria-label={`Dismiss notification ${item.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      {/* Collapsible 11 Event Types & Local Scan Preferences */}
      <Surface className="overflow-hidden">
        <button
          type="button"
          aria-expanded={prefsOpen}
          onClick={() => setPrefsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-sage-100/70"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-sage-900">
            <SlidersHorizontal className="h-4 w-4 text-brand-green" aria-hidden="true" />
            <span>{t('comm.notifications.prefsTitle')}</span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-sage-700 transition-transform duration-150 ${
              prefsOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {prefsOpen && (
          <div className="anim-collapse-enter border-t border-sage-500/60 p-4">
            <p className="mb-3 text-xs text-sage-700">
              {t('comm.notifications.prefsDesc')}
            </p>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {NOTIFICATION_EVENT_TYPES.map((ev) => {
                const enabled = prefs[ev.type];
                return (
                  <label
                    key={ev.type}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-sage-500/60 bg-white p-3 transition-colors hover:bg-sage-100/70"
                  >
                    <span className="flex min-w-0 items-start gap-2.5">
                      <Bell
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${TONE_TEXT[ev.tone]}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-sage-900">
                          {ev.type}
                        </span>
                        <span className="block text-[11px] leading-snug text-sage-700">
                          {ev.description}
                        </span>
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => onUpdatePref(ev.type, e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </Surface>
      </>
      )}
    </div>
  );
}
