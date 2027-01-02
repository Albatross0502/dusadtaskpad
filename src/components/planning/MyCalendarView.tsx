import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pencil,
  RefreshCw,
  Repeat,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Video,
} from 'lucide-react';
import { getInMemoryCompanyToken, hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  cancelCalendarEventApi,
  fetchCalendarAuditLogs,
  fetchCalendarStatus,
  fetchGoogleCalendarEvents,
  type CalendarAuditLogItem,
  type CalendarStatusResponse,
} from '../../lib/google/calendarClient';
import type { DemoDataset, DemoUser, TaskRecord } from '../../types/domain';
import {
  COMPANY_DEFAULT_TIMEZONE,
  addDaysIso,
  buildCalendarEventsFromTasks,
  buildMonthGridDates,
  buildWeekDates,
  createDefaultCalendarPolicy,
  extractDateKey,
  extractTimeLabel,
  filterCalendarEvents,
  getUpcomingReminders,
  sanitizeMeetingUrl,
  type CalendarEventRecord,
  type CalendarViewMode,
} from '../../utils/calendarIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';
import { CalendarAccessPanel } from './CalendarAccessPanel';
import { CalendarEventModal } from './CalendarEventModal';

interface MyCalendarViewProps {
  dataset: DemoDataset;
  authorisedTasks: readonly TaskRecord[];
  currentUser: DemoUser;
  todayIso: string;
  onViewTask: (task: TaskRecord) => void;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function MyCalendarView({
  dataset,
  authorisedTasks,
  currentUser,
  todayIso,
  onViewTask,
}: MyCalendarViewProps) {
  const isAdminViewer = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const isSuperAdmin = currentUser.role === 'super_admin';
  const liveAuth = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<CalendarStatusResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<CalendarAuditLogItem[]>([]);
  const [googleEvents, setGoogleEvents] = useState<CalendarEventRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState(todayIso);
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'google' | 'task'>('all');

  const [selectedEvent, setSelectedEvent] = useState<CalendarEventRecord | null>(null);
  const [modalEvent, setModalEvent] = useState<CalendarEventRecord | null | 'new'>(null);
  const [cancelTarget, setCancelTarget] = useState<CalendarEventRecord | null>(null);
  const [showAccessPanel, setShowAccessPanel] = useState(false);

  const backendReady = Boolean(status?.backendReady);
  const missingEnvKeys = status?.missingEnvKeys ?? [
    'GOOGLE_OAUTH_CLIENT_ID',
    'GOOGLE_OAUTH_CLIENT_SECRET',
    'GOOGLE_OAUTH_REFRESH_TOKEN',
  ];
  const effectivePerms = status?.permissions ?? {
    view: true,
    create: isSuperAdmin || currentUser.role === 'director' || currentUser.role === 'department_manager',
    edit: isSuperAdmin || currentUser.role === 'director' || currentUser.role === 'department_manager',
    cancel: isSuperAdmin || currentUser.role === 'director',
    linkTasks: isSuperAdmin || currentUser.role === 'director' || currentUser.role === 'department_manager',
  };

  const loadStatusAndAudit = useCallback(async () => {
    if (!liveAuth) return;
    const st = await fetchCalendarStatus();
    if (st) setStatus(st);
    if (isAdminViewer) {
      setAuditLogs(await fetchCalendarAuditLogs());
    }
  }, [isAdminViewer, liveAuth]);

  const loadGoogleEvents = useCallback(async () => {
    if (!liveAuth || !backendReady) return;
    setLoading(true);
    const res = await fetchGoogleCalendarEvents({
      timeMin: `${addDaysIso(anchorDate, -35)}T00:00:00+05:30`,
      timeMax: `${addDaysIso(anchorDate, 45)}T23:59:59+05:30`,
    });
    setLoading(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.message ?? 'Could not sync Google Calendar events.' });
      return;
    }
    setGoogleEvents(res.events);
  }, [anchorDate, backendReady, liveAuth]);

  useEffect(() => {
    void loadStatusAndAudit();
  }, [loadStatusAndAudit]);

  useEffect(() => {
    if (liveAuth && backendReady) {
      void loadGoogleEvents();
    }
  }, [backendReady, liveAuth, loadGoogleEvents]);

  const taskDeadlines = useMemo(
    () => buildCalendarEventsFromTasks(authorisedTasks),
    [authorisedTasks]
  );

  const combinedEvents = useMemo(
    () =>
      filterCalendarEvents([...googleEvents, ...taskDeadlines], {
        query,
        dateFrom,
        dateTo,
        source: sourceFilter,
      }),
    [dateFrom, dateTo, googleEvents, query, sourceFilter, taskDeadlines]
  );

  const reminders = useMemo(
    () => getUpcomingReminders([...googleEvents, ...taskDeadlines], todayIso, 3),
    [googleEvents, taskDeadlines, todayIso]
  );

  const monthCells = useMemo(() => buildMonthGridDates(anchorDate), [anchorDate]);
  const weekDates = useMemo(() => buildWeekDates(anchorDate), [anchorDate]);

  function stepAnchor(direction: -1 | 1) {
    const delta = viewMode === 'day' ? 1 : viewMode === 'week' ? 7 : 30;
    setAnchorDate((prev) => addDaysIso(prev, direction * delta));
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const target = cancelTarget;
    setCancelTarget(null);
    const res = await cancelCalendarEventApi(target.id);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.message ?? 'Could not cancel event.' });
      return;
    }
    setSelectedEvent(null);
    setNotice({ type: 'success', message: `Cancelled "${target.title}".` });
    void loadGoogleEvents();
    void loadStatusAndAudit();
  }

  function eventsOnDate(iso: string): CalendarEventRecord[] {
    return combinedEvents.filter((ev) => extractDateKey(ev.startIso) === iso);
  }

  const monthDisplayLabel = (() => {
    const [y, m] = anchorDate.split('-').map(Number);
    if (!y || !m) return anchorDate.slice(0, 7);
    const dt = new Date(Date.UTC(y, m - 1, 15));
    return new Intl.DateTimeFormat('en-IN', {
      month: 'long',
      year: 'numeric',
      timeZone: COMPANY_DEFAULT_TIMEZONE,
    }).format(dt);
  })();

  const periodLabel =
    viewMode === 'day'
      ? anchorDate
      : viewMode === 'week'
        ? `${weekDates[0]} to ${weekDates[6]}`
        : monthDisplayLabel;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Company Calendar · {COMPANY_DEFAULT_TIMEZONE} (IST)
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">My Calendar</h2>
          <p className="mt-1 text-xs text-sage-700">
            {isAdminViewer
              ? `Central schedule for ${status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL} combined with your authorized TASKPAD task deadlines.`
              : 'Your authorized TASKPAD task deadlines combined with permitted company calendar events.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdminViewer && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setShowAccessPanel((v) => !v)}
            >
              {showAccessPanel ? 'Back to Calendar' : 'Access & Audit'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            disabled={!liveAuth || !backendReady}
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => void loadGoogleEvents()}
          >
            Sync Now
          </Button>
          {effectivePerms.create && (
            <Button
              variant="primary"
              size="sm"
              icon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setModalEvent('new')}
            >
              New Event
            </Button>
          )}
        </div>
      </div>

      {/* Honest sync status banner */}
      {(!liveAuth || !backendReady) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>
            <span className="font-semibold">Google Calendar sync not active yet:</span> Showing your
            live authorized <span className="font-semibold">TASKPAD task deadlines</span> ({taskDeadlines.length}) only.
            {liveAuth ? (
              <>
                {' '}Configure server environment keys (<span className="font-mono">{missingEnvKeys.join(', ')}</span>) to load/edit central Google Calendar events.
              </>
            ) : (
              ' Sign in with verified Super Admin Gmail or Company Login ID for live Google Calendar sync.'
            )}
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            notice.type === 'error'
              ? 'border-status-danger/30 bg-status-danger/8 text-status-danger'
              : 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
          }`}
        >
          {notice.message}
        </div>
      )}

      {showAccessPanel && isAdminViewer ? (
        <CalendarAccessPanel
          dataset={dataset}
          policy={status?.policy ?? createDefaultCalendarPolicy()}
          auditLogs={auditLogs}
          liveAuth={liveAuth}
          canManage={isSuperAdmin}
          onPolicyUpdated={(policy, msg) => {
            setStatus((prev) => (prev ? { ...prev, policy, enabled: policy.enabled } : prev));
            setNotice({ type: 'success', message: msg });
            void loadStatusAndAudit();
          }}
          onError={(msg) => setNotice({ type: 'error', message: msg })}
        />
      ) : (
        <>
          {/* Upcoming Meetings & Reminders Strip */}
          {reminders.length > 0 && (
            <Surface className="p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-sage-900">
                <Bell className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
                <span>Upcoming Meetings &amp; Reminders (Next 3 Days)</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {reminders.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="flex flex-col items-start rounded-lg border border-sage-300 bg-sage-100/40 px-3 py-2 text-left transition-colors hover:border-brand-green"
                  >
                    <span className="line-clamp-1 text-xs font-semibold text-sage-900">{ev.title}</span>
                    <span className="mt-0.5 font-mono text-[10px] text-sage-700">
                      {extractDateKey(ev.startIso)} · {extractTimeLabel(ev)}
                    </span>
                  </button>
                ))}
              </div>
            </Surface>
          )}

          {/* Controls: View mode + Date navigation + Filters */}
          <Surface className="flex flex-col gap-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(['day', 'week', 'month'] as CalendarViewMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={`min-h-8 rounded-lg border px-3 text-xs font-medium capitalize transition-colors ${
                      viewMode === mode
                        ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700'
                        : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous period"
                  onClick={() => stepAnchor(-1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-sage-400 bg-white text-sage-800 hover:bg-sage-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[120px] text-center font-mono text-xs font-semibold text-sage-900">
                  {periodLabel}
                </span>
                <button
                  type="button"
                  aria-label="Next period"
                  onClick={() => stepAnchor(1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-sage-400 bg-white text-sage-800 hover:bg-sage-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <Button variant="secondary" size="sm" onClick={() => setAnchorDate(todayIso)}>
                  Today
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-sage-600" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search events or deadlines..."
                  aria-label="Search calendar events"
                  className="h-8 w-full rounded-lg border border-sage-400 bg-white pl-8 pr-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                />
              </div>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | 'google' | 'task')}
                aria-label="Filter calendar source"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2.5 text-xs text-sage-900"
              >
                <option value="all">All (Google Events + Deadlines)</option>
                <option value="google">Google Calendar Events only</option>
                <option value="task">TASKPAD Task Deadlines only</option>
              </select>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter from date"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2 text-xs text-sage-900"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter to date"
                className="h-8 rounded-lg border border-sage-400 bg-white px-2 text-xs text-sage-900"
              />
            </div>
          </Surface>

          {/* Calendar Grid / Agenda + Selected Event Details */}
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
            <Surface className="overflow-hidden xl:col-span-8">
              {viewMode === 'month' && (
                <div className="overflow-x-auto">
                  <div className="min-w-[640px]">
                    <div className="grid grid-cols-7 border-b border-sage-300 bg-sage-100 text-center text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                      {WEEKDAY_LABELS.map((d) => (
                        <div key={d} className="py-2">
                          {d}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 divide-x divide-y divide-sage-200">
                      {monthCells.map((cell) => {
                        const dayEvents = eventsOnDate(cell.iso);
                        const isToday = cell.iso === todayIso;
                        return (
                          <div
                            key={cell.iso}
                            className={`min-h-[88px] p-1.5 ${
                              cell.inMonth ? 'bg-white' : 'bg-sage-100/45 text-sage-500'
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between">
                              <span
                                className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] ${
                                  isToday
                                    ? 'bg-brand-green font-semibold text-white'
                                    : 'text-sage-800'
                                }`}
                              >
                                {Number(cell.iso.slice(8, 10))}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {dayEvents.slice(0, 3).map((ev) => (
                                <button
                                  key={ev.id}
                                  type="button"
                                  onClick={() => setSelectedEvent(ev)}
                                  className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium ${
                                    ev.source === 'google'
                                      ? 'bg-dusad-green-100 text-dusad-green-800'
                                      : 'bg-brand-orange-soft text-[#7A3B08]'
                                  }`}
                                >
                                  {ev.title}
                                </button>
                              ))}
                              {dayEvents.length > 3 && (
                                <p className="px-1 text-[10px] text-sage-600">
                                  +{dayEvents.length - 3} more
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {viewMode === 'week' && (
                <div className="divide-y divide-sage-200">
                  {weekDates.map((iso) => {
                    const dayEvents = eventsOnDate(iso);
                    return (
                      <div key={iso} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
                        <div className="w-28 shrink-0">
                          <p
                            className={`font-mono text-xs font-semibold ${
                              iso === todayIso ? 'text-dusad-green-700' : 'text-sage-900'
                            }`}
                          >
                            {iso}
                          </p>
                          {iso === todayIso && (
                            <span className="text-[10px] font-semibold uppercase text-dusad-green-700">
                              Today
                            </span>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col gap-1.5">
                          {dayEvents.length === 0 ? (
                            <p className="text-xs text-sage-500">No events or deadlines.</p>
                          ) : (
                            dayEvents.map((ev) => (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => setSelectedEvent(ev)}
                                className="flex items-center justify-between gap-2 rounded-lg border border-sage-300 bg-sage-100/35 px-3 py-2 text-left hover:border-brand-green"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-sage-900">
                                    {ev.title}
                                  </p>
                                  <p className="text-[11px] text-sage-600">
                                    {ev.source === 'google' ? 'Google Event' : 'Task Deadline'} ·{' '}
                                    {extractTimeLabel(ev)}
                                  </p>
                                </div>
                                {ev.recurrence !== 'none' && (
                                  <Repeat className="h-3.5 w-3.5 shrink-0 text-sage-600" aria-hidden="true" />
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {viewMode === 'day' && (
                <div className="p-4">
                  <h3 className="mb-3 font-display text-sm font-semibold text-sage-900">
                    Agenda for {anchorDate} ({COMPANY_DEFAULT_TIMEZONE})
                  </h3>
                  {eventsOnDate(anchorDate).length === 0 ? (
                    <div className="py-10 text-center">
                      <CalendarDays className="mx-auto h-7 w-7 text-sage-400" aria-hidden="true" />
                      <p className="mt-2 text-xs text-sage-700">No events or deadlines scheduled on this day.</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {eventsOnDate(anchorDate).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          className="block w-full rounded-lg border border-sage-300 bg-sage-100/35 p-3 text-left hover:border-brand-green"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-sage-900">{ev.title}</span>
                            <span className="font-mono text-[11px] text-sage-700">
                              {extractTimeLabel(ev)}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-sage-700">{ev.description}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Surface>

            {/* Detail Side Card */}
            <Surface className="p-4 xl:col-span-4">
              {!selectedEvent ? (
                <div className="py-8 text-center">
                  <CalendarDays className="mx-auto h-7 w-7 text-sage-400" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-sage-800">Select an event or task deadline</p>
                  <p className="mt-1 text-[11px] text-sage-600">
                    View full description, meeting links, recurrence, and actions.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                      {selectedEvent.source === 'google' ? 'Google Calendar Event' : 'TASKPAD Deadline'}
                    </p>
                    <h3 className="mt-0.5 font-display text-base font-semibold text-sage-900">
                      {selectedEvent.title}
                    </h3>
                  </div>

                  <div className="space-y-1 text-sage-700">
                    <p>
                      <span className="font-semibold text-sage-900">Date:</span>{' '}
                      <span className="font-mono">{extractDateKey(selectedEvent.startIso)}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-sage-900">Time:</span>{' '}
                      {extractTimeLabel(selectedEvent)} ({selectedEvent.timeZone})
                    </p>
                    {selectedEvent.location && (
                      <p>
                        <span className="font-semibold text-sage-900">Location:</span>{' '}
                        {selectedEvent.location}
                      </p>
                    )}
                    <p>
                      <span className="font-semibold text-sage-900">Organizer:</span>{' '}
                      {selectedEvent.organizer}
                    </p>
                    {selectedEvent.recurrence !== 'none' && (
                      <p className="capitalize">
                        <span className="font-semibold text-sage-900">Repeats:</span>{' '}
                        {selectedEvent.recurrence}
                      </p>
                    )}
                  </div>

                  {selectedEvent.description && (
                    <p className="whitespace-pre-wrap rounded-lg border border-sage-300 bg-sage-100/40 p-2.5 text-sage-800">
                      {selectedEvent.description}
                    </p>
                  )}

                  {sanitizeMeetingUrl(selectedEvent.meetingLink) && (
                    <a
                      href={sanitizeMeetingUrl(selectedEvent.meetingLink) ?? '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-brand-green bg-dusad-green-100/70 px-3 py-2 text-xs font-semibold text-dusad-green-800 hover:bg-dusad-green-100"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Join Meeting</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}

                  <div className="flex flex-wrap items-center gap-2 border-t border-sage-200 pt-3">
                    {selectedEvent.linkedTaskId && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const match = authorisedTasks.find((t) => t.id === selectedEvent.linkedTaskId);
                          if (match) onViewTask(match);
                        }}
                      >
                        Open Task
                      </Button>
                    )}
                    {selectedEvent.source === 'google' && effectivePerms.edit && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => setModalEvent(selectedEvent)}
                      >
                        Edit
                      </Button>
                    )}
                    {selectedEvent.source === 'google' && effectivePerms.cancel && (
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => setCancelTarget(selectedEvent)}
                      >
                        Cancel Event
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Surface>
          </div>
        </>
      )}

      {modalEvent && (
        <CalendarEventModal
          existing={modalEvent === 'new' ? null : modalEvent}
          defaultDate={anchorDate}
          tasks={authorisedTasks}
          liveReady={liveAuth && backendReady}
          onClose={() => setModalEvent(null)}
          onSaved={(msg) => {
            setModalEvent(null);
            setNotice({ type: 'success', message: msg });
            void loadGoogleEvents();
            void loadStatusAndAudit();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel "${cancelTarget?.title ?? 'event'}"?`}
        description="This cancels the event on the central company Google Calendar. Any linked TASKPAD tasks and deadlines remain intact."
        confirmLabel="Cancel Event"
        cancelLabel="Keep Event"
        tone="danger"
        onConfirm={() => void handleConfirmCancel()}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}
