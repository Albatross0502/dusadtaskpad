import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ExternalLink,
  Info,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { DemoDataset, NotificationRecord, TaskRecord, UserRole } from '../../types/domain';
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
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { CommunicationSubNav } from './CommunicationSubNav';

interface NotificationsViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentRole: UserRole;
  actorId: string;
  prefs: NotificationPrefs;
  onUpdatePref: (type: NotificationEventType, enabled: boolean) => void;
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
  onUpdatePref,
  onNavigate,
  onOpenTask,
  onToggleRead,
  onMarkAllRead,
  onDismiss,
  onScanDueAlerts,
}: NotificationsViewProps) {
  const allowAllScope = canViewAllDemoNotifications(currentRole);
  const [scope, setScope] = useState<NotificationScope>(allowAllScope ? 'all' : 'mine');
  const [query, setQuery] = useState('');
  const [eventType, setEventType] = useState<string>('All');
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>('all');
  const [prefsOpen, setPrefsOpen] = useState(false);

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
    (n) => n.category === 'Task overdue' || n.category === 'Due soon'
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
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Communication
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            Notifications Centre
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            Track task, review, overdue, and discussion alerts across 11 demonstration event types.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onScanDueAlerts}
          >
            Scan Due &amp; Overdue Alerts
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={unreadInScopeCount === 0}
            icon={<CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onMarkAllRead(effectiveScope)}
          >
            Mark All Read
          </Button>
        </div>
      </div>

      {/* Honest Frontend-Only Banner */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-sage-900">In-session demonstration only:</strong>{' '}
          Alerts are saved in browser LocalStorage and update only while this tab is open. No email,
          SMS, push notification, or closed-browser background reminder is sent.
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
          <p className="text-xs font-medium text-sage-700">Unread for You</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
            {myUnreadCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Synced with header bell</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs font-medium text-sage-700">Visible Alerts</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
            {scopeAll.length}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            {effectiveScope === 'all' ? 'All demo users' : 'My account only'}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-status-danger" />
          <p className="text-xs font-medium text-sage-700">Overdue / Due Soon</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
            {overdueOrDueSoonCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Updated on manual scan</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs font-medium text-sage-700">Approval Pending</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
            {approvalPendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">Awaiting review action</p>
        </Surface>
      </div>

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
              placeholder="Search task ID, message, or event..."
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
                  My Alerts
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
                  All Demo Users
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
              <option value="All">All 11 Event Types</option>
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
              <option value="all">All Status</option>
              <option value="unread">Unread Only</option>
              <option value="read">Read Only</option>
            </select>
          </div>
        </div>
      </Surface>

      {/* Notification Feed */}
      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="No matching notifications"
            description="Run 'Scan Due & Overdue Alerts' above to check authorised tasks for deadlines, or adjust your active filters."
            actionLabel="Clear filters"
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
                            Unread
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
                            <span className="text-sage-700">For: {recipientName}</span>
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
                        Open {targetTask.id}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleRead(item.id, !item.read)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-sage-500/80 bg-white px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-100 hover:text-sage-900"
                      aria-label={item.read ? `Mark ${item.id} unread` : `Mark ${item.id} read`}
                    >
                      <Check className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
                      <span>{item.read ? 'Mark Unread' : 'Mark Read'}</span>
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
            <span>11 Notification Event Types &amp; Demo Preferences</span>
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
              Toggle which alert types are enabled for local due/overdue scans in this browser.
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
    </div>
  );
}
