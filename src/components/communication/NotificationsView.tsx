import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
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
  info: 'bg-brand-navy',
  warning: 'bg-brand-gold',
  danger: 'bg-status-danger',
  success: 'bg-brand-green',
};

const TONE_TEXT: Record<'info' | 'warning' | 'danger' | 'success', string> = {
  info: 'text-charcoal-700',
  warning: 'text-status-warning',
  danger: 'text-status-danger',
  success: 'text-brand-green-text',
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
    () => new Map(dataset.tasks.map((t) => [t.id, t])),
    [dataset.tasks]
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
          <h2 className="font-display text-xl font-semibold text-charcoal-900">
            Notifications Centre
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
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
      <div className="flex items-start gap-2.5 rounded-lg border border-charcoal-200 bg-charcoal-50 px-3.5 py-2.5 text-xs text-charcoal-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-charcoal-500" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-charcoal-800">In-session demonstration only:</strong>{' '}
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
        <Surface className="p-4">
          <p className="text-xs font-medium text-charcoal-500">Unread for You</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-charcoal-900">
            {myUnreadCount}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">Synced with header bell</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs font-medium text-charcoal-500">Visible Alerts</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-charcoal-900">
            {scopeAll.length}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">
            {effectiveScope === 'all' ? 'All demo users' : 'My account only'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs font-medium text-charcoal-500">Overdue / Due Soon</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
            {overdueOrDueSoonCount}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">Updated on manual scan</p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs font-medium text-charcoal-500">Approval Pending</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-warning">
            {approvalPendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">Awaiting review action</p>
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
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
              aria-hidden="true"
            />
            <input
              id="notifications-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search task ID, message, or event..."
              className="h-9 w-full rounded-lg border border-charcoal-200 bg-charcoal-50 pl-9 pr-3 text-xs text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allowAllScope && (
              <div className="inline-flex overflow-hidden rounded-lg border border-charcoal-200 bg-charcoal-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setScope('mine')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === 'mine'
                      ? 'bg-white text-charcoal-900 shadow-xs'
                      : 'text-charcoal-500 hover:text-charcoal-800'
                  }`}
                >
                  My Alerts
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === 'all'
                      ? 'bg-white text-charcoal-900 shadow-xs'
                      : 'text-charcoal-500 hover:text-charcoal-800'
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
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-700 focus:border-brand-green"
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
              className="h-9 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs text-charcoal-700 focus:border-brand-green"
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
          <ul className="divide-y divide-charcoal-100">
            {filtered.map((item) => {
              const tone = getNotificationTone(item.category);
              const targetTask = item.taskId ? taskMap.get(item.taskId) : undefined;
              const recipientName = empMap.get(item.userId) ?? item.userId;

              return (
                <li
                  key={item.id}
                  className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                    item.read ? 'bg-white' : 'bg-brand-green-soft/30'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        item.read ? 'bg-charcoal-200' : TONE_DOT[tone]
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-semibold ${TONE_TEXT[tone]}`}>
                          {item.category}
                        </span>
                        {!item.read && (
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-brand-green-text">
                            Unread
                          </span>
                        )}
                        <span aria-hidden="true" className="text-charcoal-300">
                          ·
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-charcoal-500">
                          {item.createdAt}
                        </span>
                        {effectiveScope === 'all' && (
                          <>
                            <span aria-hidden="true" className="text-charcoal-300">
                              ·
                            </span>
                            <span className="text-charcoal-500">For: {recipientName}</span>
                          </>
                        )}
                      </div>
                      <p
                        className={`mt-1 text-sm leading-relaxed ${
                          item.read ? 'text-charcoal-600' : 'font-medium text-charcoal-900'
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
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-charcoal-200 bg-white px-2.5 text-xs font-medium text-charcoal-700 hover:bg-charcoal-50"
                      aria-label={item.read ? `Mark ${item.id} unread` : `Mark ${item.id} read`}
                    >
                      <Check className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
                      <span>{item.read ? 'Mark Unread' : 'Mark Read'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(item.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-charcoal-200 bg-white text-charcoal-500 hover:border-red-200 hover:bg-red-50 hover:text-status-danger"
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
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-charcoal-50"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-charcoal-900">
            <SlidersHorizontal className="h-4 w-4 text-brand-green" aria-hidden="true" />
            <span>11 Notification Event Types &amp; Demo Preferences</span>
          </span>
          {prefsOpen ? (
            <ChevronUp className="h-4 w-4 text-charcoal-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-charcoal-500" aria-hidden="true" />
          )}
        </button>

        {prefsOpen && (
          <div className="border-t border-charcoal-100 p-4">
            <p className="mb-3 text-xs text-charcoal-500">
              Toggle which alert types are enabled for local due/overdue scans in this browser.
            </p>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {NOTIFICATION_EVENT_TYPES.map((ev) => {
                const enabled = prefs[ev.type];
                return (
                  <label
                    key={ev.type}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-charcoal-200 p-3 hover:bg-charcoal-50"
                  >
                    <span className="flex min-w-0 items-start gap-2.5">
                      <Bell
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${TONE_TEXT[ev.tone]}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-charcoal-900">
                          {ev.type}
                        </span>
                        <span className="block text-[11px] leading-snug text-charcoal-500">
                          {ev.description}
                        </span>
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => onUpdatePref(ev.type, e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-charcoal-300 accent-brand-green"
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
