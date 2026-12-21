import { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import { buildCalendarMonthGrid, getScheduleForDate } from '../../utils/planning';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface CalendarScheduleViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  todayIso: string;
  onViewTask: (task: TaskRecord) => void;
  onGenerateTemplate: (templateId: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function CalendarScheduleView({
  dataset,
  authorisedTasks,
  todayIso,
  onViewTask,
  onGenerateTemplate,
}: CalendarScheduleViewProps) {
  const [todayYear, todayMonth] = todayIso.split('-').map(Number);
  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const agendaDays = useMemo(() => {
    const dates = new Set<string>();
    for (const t of authorisedTasks) {
      if (t.dueDate.startsWith(monthPrefix)) {
        dates.add(t.dueDate);
      }
    }
    for (const r of dataset.recurringTemplates) {
      if (r.active && r.nextOccurrence.startsWith(monthPrefix)) {
        dates.add(r.nextOccurrence);
      }
    }
    return Array.from(dates).sort();
  }, [authorisedTasks, dataset.recurringTemplates, monthPrefix]);

  const selectedSchedule = useMemo(
    () => getScheduleForDate(authorisedTasks, dataset.recurringTemplates, selectedDate),
    [authorisedTasks, dataset.recurringTemplates, selectedDate]
  );

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    setViewYear(todayYear);
    setViewMonth(todayMonth - 1);
    setSelectedDate(todayIso);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-brand-gold-text">Work Planning Schedule</p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-charcoal-900">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Task deadlines and upcoming active recurring template occurrences.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={goPrevMonth} aria-label="Previous month">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="sm" onClick={goToday}>
            Today
          </Button>
          <Button variant="secondary" size="sm" onClick={goNextMonth} aria-label="Next month">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Desktop Month Grid + Day Agenda Side Panel */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Surface className="hidden overflow-hidden md:block xl:col-span-2">
          <div className="grid grid-cols-7 border-b border-charcoal-100 bg-charcoal-50/70 text-center text-xs font-semibold text-charcoal-600">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-2.5">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-charcoal-100">
            {cells.map((cell) => {
              const dayData = getScheduleForDate(
                authorisedTasks,
                dataset.recurringTemplates,
                cell.isoDate
              );
              const isToday = cell.isoDate === todayIso;
              const isSelected = cell.isoDate === selectedDate;
              const totalCount = dayData.tasks.length + dayData.recurring.length;

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate)}
                  className={`flex min-h-[96px] flex-col items-start p-2 text-left transition-colors ${
                    !cell.inCurrentMonth ? 'bg-charcoal-50/50 text-charcoal-400' : 'bg-white'
                  } ${
                    isSelected
                      ? 'ring-2 ring-inset ring-brand-green'
                      : 'hover:bg-charcoal-50/70'
                  }`}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs tabular-nums ${
                      isToday
                        ? 'bg-charcoal-900 font-semibold text-white'
                        : isSelected
                          ? 'font-semibold text-brand-green'
                          : 'text-charcoal-700'
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>

                  <div className="mt-1.5 flex w-full flex-col gap-1">
                    {dayData.tasks.slice(0, 2).map((task) => {
                      const overdue = isTaskOverdue(task, todayIso);
                      return (
                        <span
                          key={task.id}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            overdue
                              ? 'bg-red-50 text-status-danger'
                              : task.status === 'Completed'
                                ? 'bg-brand-green-soft text-brand-green-text'
                                : 'bg-charcoal-100 text-charcoal-800'
                          }`}
                        >
                          {task.id} · {task.title}
                        </span>
                      );
                    })}
                    {dayData.recurring.slice(0, 1).map((tpl) => (
                      <span
                        key={tpl.id}
                        className="truncate rounded bg-brand-gold-soft px-1.5 py-0.5 text-[10px] font-medium text-brand-gold-text"
                      >
                        ↻ {tpl.title}
                      </span>
                    ))}
                    {totalCount > 3 && (
                      <span className="text-[10px] tabular-nums text-charcoal-500">
                        +{totalCount - 3} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Surface>

        {/* Mobile Agenda List */}
        <Surface className="p-4 md:hidden">
          <p className="text-xs font-semibold text-charcoal-700">
            Monthly Agenda ({agendaDays.length} {agendaDays.length === 1 ? 'day' : 'days'})
          </p>
          {agendaDays.length === 0 ? (
            <p className="mt-3 text-xs text-charcoal-500">
              No tasks or recurring items scheduled in {MONTH_NAMES[viewMonth]}.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-charcoal-100">
              {agendaDays.map((iso) => {
                const sched = getScheduleForDate(
                  authorisedTasks,
                  dataset.recurringTemplates,
                  iso
                );
                return (
                  <li key={iso} className="py-3 first:pt-0 last:pb-0">
                    <p className="font-mono text-xs font-semibold tabular-nums text-brand-gold-text">
                      {iso} {iso === todayIso ? '· Today' : ''}
                    </p>
                    <ul className="mt-1.5 space-y-1.5">
                      {sched.tasks.map((task) => (
                        <li key={task.id}>
                          <button
                            type="button"
                            onClick={() => onViewTask(task)}
                            className="w-full rounded-lg border border-charcoal-200 bg-white px-3 py-2 text-left"
                          >
                            <p className="text-xs font-semibold text-charcoal-900">
                              {task.id} · {task.title}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]">
                              <PriorityText priority={task.priority} />
                              <span className="text-charcoal-300">·</span>
                              <StatusText status={task.status} overdue={isTaskOverdue(task, todayIso)} />
                            </div>
                          </button>
                        </li>
                      ))}
                      {sched.recurring.map((tpl) => (
                        <li
                          key={tpl.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-brand-gold/30 bg-brand-gold-soft/50 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-charcoal-900">
                              ↻ {tpl.title}
                            </p>
                            <p className="text-[11px] text-charcoal-600">{tpl.frequency}</p>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onGenerateTemplate(tpl.id)}
                          >
                            Generate
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>

        {/* Selected Day Details Panel (Desktop/Tablet) */}
        <Surface className="hidden p-5 md:block">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-charcoal-500" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-charcoal-900">
              {selectedDate}
            </h3>
            {selectedDate === todayIso && (
              <span className="text-xs font-medium text-brand-green">Today</span>
            )}
          </div>

          <div className="mt-4">
            <p className="text-xs font-semibold text-charcoal-700">
              Task Deadlines ({selectedSchedule.tasks.length})
            </p>
            {selectedSchedule.tasks.length === 0 ? (
              <p className="mt-2 text-xs text-charcoal-500">No task deadlines on this date.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {selectedSchedule.tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => onViewTask(task)}
                      className="w-full rounded-lg border border-charcoal-200 bg-white p-3 text-left transition-colors hover:border-brand-green/50 hover:bg-charcoal-50/60"
                    >
                      <p className="font-mono text-[11px] tabular-nums text-brand-gold-text">
                        {task.id} · Due {task.dueTime}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-charcoal-900">{task.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px]">
                        <PriorityText priority={task.priority} />
                        <span className="text-charcoal-300">·</span>
                        <StatusText status={task.status} overdue={isTaskOverdue(task, todayIso)} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 border-t border-charcoal-100 pt-4">
            <p className="text-xs font-semibold text-charcoal-700">
              Recurring Occurrences ({selectedSchedule.recurring.length})
            </p>
            {selectedSchedule.recurring.length === 0 ? (
              <p className="mt-2 text-xs text-charcoal-500">
                No active recurring templates due on this date.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {selectedSchedule.recurring.map((tpl) => (
                  <li
                    key={tpl.id}
                    className="rounded-lg border border-brand-gold/30 bg-brand-gold-soft/40 p-3"
                  >
                    <p className="text-xs font-semibold text-charcoal-900">↻ {tpl.title}</p>
                    <p className="mt-0.5 text-[11px] text-charcoal-600">
                      {tpl.id} · {tpl.frequency} · Due {tpl.dueTime}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
                      onClick={() => onGenerateTemplate(tpl.id)}
                      className="mt-2"
                    >
                      Generate Task
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Surface>
      </div>
    </div>
  );
}
