import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  CalendarCog,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { CustomDateSelection, DemoDataset, TaskPriority, TaskRecord } from '../../types/domain';
import {
  addCalendarHoliday,
  createDefaultCalendarConfig,
  getHolidayForDate,
  isNonWorkingDay,
  loadCalendarConfig,
  removeCalendarHoliday,
  saveCalendarConfig,
  toggleNonWorkingWeekday,
  type CalendarConfig,
  type CalendarHolidayError,
  type HolidayType,
} from '../../utils/calendarConfig';
import {
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
} from '../../utils/customDates';
import { isTaskOverdue } from '../../utils/dashboard';
import { isClosedIncompleteTask } from '../../utils/foundationSchema';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import { buildCalendarMonthGrid, getScheduleForDate } from '../../utils/planning';
import { buildTasksCsv, buildTasksCsvFilename, downloadUtf8Csv } from '../../utils/reports';
import { Button } from '../ui/Button';
import { CustomDateFilter } from '../ui/CustomDateFilter';
import { ProgressRing } from '../ui/ProgressRing';
import { Surface } from '../ui/StateDisplay';
import { PriorityText, StatusText } from '../dashboards/DashboardShared';

interface CalendarScheduleViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  todayIso: string;
  onViewTask: (task: TaskRecord) => void;
  onGenerateTemplate: (templateId: string) => void;
}

const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_NAMES_HI = [
  'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];

export function CalendarScheduleView({
  dataset,
  authorisedTasks,
  todayIso,
  onViewTask,
  onGenerateTemplate,
}: CalendarScheduleViewProps) {
  const { language, t } = useLanguage();
  const [todayYear, todayMonth] = todayIso.split('-').map(Number);
  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [customDates, setCustomDates] = useState<CustomDateSelection>(() =>
    createEmptyCustomDateSelection()
  );

  // Holiday & working-day calendar config (browser-local persistence)
  const [calendarConfig, setCalendarConfig] = useState<CalendarConfig>(() =>
    loadCalendarConfig()
  );
  const [showHolidayManager, setShowHolidayManager] = useState(false);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [holidayType, setHolidayType] = useState<HolidayType>('holiday');
  const [holidayError, setHolidayError] = useState<CalendarHolidayError | null>(null);

  useEffect(() => {
    saveCalendarConfig(calendarConfig);
  }, [calendarConfig]);

  const deptIds = useMemo(
    () => new Set(dataset.departments.map((d) => d.id)),
    [dataset.departments]
  );
  const effectiveDepartmentFilter =
    departmentFilter !== 'all' && deptIds.has(departmentFilter) ? departmentFilter : 'all';

  const hasCustomFilter = isCustomDateSelectionActive(customDates);
  const hasFilters =
    hasCustomFilter || effectiveDepartmentFilter !== 'all' || priorityFilter !== 'All';
  const customSummary = formatCustomDateSummary(customDates, language, 3);

  function resetAllFilters() {
    setDepartmentFilter('all');
    setPriorityFilter('All');
    setCustomDates(createEmptyCustomDateSelection());
  }

  const visibleTasks = useMemo(
    () =>
      authorisedTasks.filter((task) => {
        if (effectiveDepartmentFilter !== 'all' && task.departmentId !== effectiveDepartmentFilter) {
          return false;
        }
        if (priorityFilter !== 'All' && task.priority !== priorityFilter) {
          return false;
        }
        if (hasCustomFilter && !matchesCustomDateSelection(task.dueDate, customDates)) {
          return false;
        }
        return true;
      }),
    [authorisedTasks, effectiveDepartmentFilter, priorityFilter, hasCustomFilter, customDates]
  );

  const monthNames = language === 'hi' ? MONTH_NAMES_HI : MONTH_NAMES_EN;
  const weekdays = [
    t('calendar.weekdayMon'),
    t('calendar.weekdayTue'),
    t('calendar.weekdayWed'),
    t('calendar.weekdayThu'),
    t('calendar.weekdayFri'),
    t('calendar.weekdaySat'),
    t('calendar.weekdaySun'),
  ];

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const agendaDays = useMemo(() => {
    const dates = new Set<string>();
    for (const task of visibleTasks) {
      if (task.dueDate.startsWith(monthPrefix)) {
        dates.add(task.dueDate);
      }
    }
    for (const tpl of dataset.recurringTemplates) {
      if (
        tpl.active &&
        tpl.nextOccurrence.startsWith(monthPrefix) &&
        (!hasCustomFilter || matchesCustomDateSelection(tpl.nextOccurrence, customDates))
      ) {
        dates.add(tpl.nextOccurrence);
      }
    }
    for (const holiday of calendarConfig.holidays) {
      if (
        holiday.date.startsWith(monthPrefix) &&
        (!hasCustomFilter || matchesCustomDateSelection(holiday.date, customDates))
      ) {
        dates.add(holiday.date);
      }
    }
    return Array.from(dates).sort();
  }, [visibleTasks, dataset.recurringTemplates, calendarConfig.holidays, monthPrefix, hasCustomFilter, customDates]);

  const selectedSchedule = useMemo(
    () => getScheduleForDate(visibleTasks, dataset.recurringTemplates, selectedDate),
    [visibleTasks, dataset.recurringTemplates, selectedDate]
  );
  const selectedHoliday = getHolidayForDate(selectedDate, calendarConfig);
  const selectedIsNonWorking = isNonWorkingDay(selectedDate, calendarConfig);
  const selectedMatchesCustom = hasCustomFilter && matchesCustomDateSelection(selectedDate, customDates);

  const monthTasks = useMemo(
    () => visibleTasks.filter((task) => task.dueDate.startsWith(monthPrefix)),
    [visibleTasks, monthPrefix]
  );
  const matchingCountInMonth = monthTasks.length;
  const monthOverdueCount = useMemo(
    () => monthTasks.filter((task) => !isClosedIncompleteTask(task) && isTaskOverdue(task, todayIso)).length,
    [monthTasks, todayIso]
  );
  const monthCompletedCount = useMemo(
    () => monthTasks.filter((task) => task.status === 'Completed' && !isClosedIncompleteTask(task)).length,
    [monthTasks]
  );
  const monthRecurringCount = useMemo(
    () =>
      dataset.recurringTemplates.filter(
        (tpl) =>
          tpl.active &&
          tpl.nextOccurrence.startsWith(monthPrefix) &&
          (effectiveDepartmentFilter === 'all' || tpl.departmentId === effectiveDepartmentFilter)
      ).length,
    [dataset.recurringTemplates, monthPrefix, effectiveDepartmentFilter]
  );

  function handleExportCsv() {
    if (monthTasks.length === 0) {
      return;
    }
    const ordered = monthTasks
      .slice()
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
    const csv = buildTasksCsv(dataset, ordered);
    const filename = buildTasksCsvFilename(`Calendar ${monthPrefix}`, todayIso, hasFilters);
    downloadUtf8Csv(filename, csv);
  }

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

  function handleAddHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = addCalendarHoliday(
      calendarConfig,
      { date: holidayDate, name: holidayName, type: holidayType },
      todayIso
    );
    if (!res.ok) {
      setHolidayError(res.error ?? 'invalid_date');
      return;
    }
    setCalendarConfig(res.config);
    setHolidayDate('');
    setHolidayName('');
    setHolidayType('holiday');
    setHolidayError(null);
  }

  function getHolidayErrorText(code: CalendarHolidayError | null): string | null {
    if (!code) {
      return null;
    }
    switch (code) {
      case 'invalid_date':
        return t('calendar.errHolidayDate');
      case 'missing_name':
        return t('calendar.errHolidayName');
      case 'duplicate_date':
        return t('calendar.errHolidayDuplicate');
    }
  }

  function getHolidayBadgeLabel(type: HolidayType): string {
    if (type === 'restricted') {
      return t('calendar.restrictedBadge');
    }
    if (type === 'working_override') {
      return t('calendar.workingOverrideBadge');
    }
    return t('calendar.holidayBadge');
  }

  const holidayErrMsg = getHolidayErrorText(holidayError);

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('calendar.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {monthNames[viewMonth]} {viewYear}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('calendar.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CustomDateFilter
            idPrefix="calendar-custom-dates"
            value={customDates}
            onApply={(next) => {
              setCustomDates(next);
              const firstFocus = next.dates[0] ?? next.ranges[0]?.start;
              if (firstFocus) {
                const [fy, fm] = firstFocus.split('-').map(Number);
                if (Number.isFinite(fy) && Number.isFinite(fm)) {
                  setViewYear(fy);
                  setViewMonth(fm - 1);
                  setSelectedDate(firstFocus);
                }
              }
            }}
            onReset={() => setCustomDates(createEmptyCustomDateSelection())}
          />
          <Button
            variant="secondary"
            size="sm"
            data-testid="calendar-export-csv-btn"
            disabled={monthTasks.length === 0}
            aria-label={t('calendar.exportCsvAria', {
              count: monthTasks.length,
              month: `${monthNames[viewMonth]} ${viewYear}`,
            })}
            title={
              monthTasks.length === 0
                ? t('calendar.exportCsvEmpty')
                : t('calendar.exportCsvAria', {
                    count: monthTasks.length,
                    month: `${monthNames[viewMonth]} ${viewYear}`,
                  })
            }
            icon={<Download className="h-4 w-4" aria-hidden="true" />}
            onClick={handleExportCsv}
          >
            {t('calendar.exportCsv')}
          </Button>
          <Button
            variant={showHolidayManager ? 'primary' : 'secondary'}
            size="sm"
            icon={<CalendarCog className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setShowHolidayManager((prev) => !prev)}
          >
            {showHolidayManager
              ? t('calendar.holidaysToggleHide')
              : t('calendar.holidaysToggleShow')}
          </Button>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={goPrevMonth}
              aria-label={t('calendar.prevMonthAria')}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="sm" onClick={goToday}>
              {t('calendar.today')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={goNextMonth}
              aria-label={t('calendar.nextMonthAria')}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {/* Monthly KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="calendar-kpi-strip">
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-green" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('calendar.kpiMonthTasks')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
              {matchingCountInMonth}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-status-danger" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('calendar.kpiOverdue')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-status-danger">
              {monthOverdueCount}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-brand-lime" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('calendar.kpiCompleted')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
              {monthCompletedCount}
            </p>
          </div>
        </Surface>
        <Surface className="overflow-hidden">
          <div className="h-[3px] w-full bg-dusad-warm-500" aria-hidden="true" />
          <div className="p-3.5">
            <p className="truncate text-[11px] font-medium text-sage-700">{t('calendar.kpiRecurring')}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
              {monthRecurringCount}
            </p>
          </div>
        </Surface>
      </div>

      {/* Desktop Filter Strip */}
      <div className="hidden items-center justify-between gap-3 rounded-xl border border-sage-400/80 bg-white px-4 py-3 md:flex">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label={t('calendar.filterDepartmentAria')}
            data-testid="calendar-desktop-dept-filter"
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="all">{t('calendar.allDepartments')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t('calendar.filterPriorityAria')}
            data-testid="calendar-desktop-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
          >
            <option value="All">{t('calendar.allPriorities')}</option>
            {(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {getTaskPriorityLabel(language, p)}
              </option>
            ))}
          </select>
        </div>
        {hasFilters && (
          <div className="flex items-center gap-3 text-xs text-sage-700">
            <span>{t('calendar.filtersActive', { count: matchingCountInMonth })}</span>
            <button
              type="button"
              onClick={resetAllFilters}
              className="font-medium text-dusad-green-700 hover:underline"
            >
              {t('calendar.resetFilters')}
            </button>
          </div>
        )}
      </div>

      {/* Mobile Quick-Filter Bar matching Status Board (< 768px) */}
      <div className="flex flex-col gap-2 md:hidden" data-testid="calendar-mobile-quick-filters">
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label={t('calendar.filterDepartmentAria')}
            data-testid="calendar-mobile-dept-filter"
            value={effectiveDepartmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className={`h-10 w-full min-w-0 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none ${
              effectiveDepartmentFilter !== 'all'
                ? 'border-brand-green bg-brand-green-soft/45 text-dusad-green-700'
                : 'border-sage-500 bg-white text-sage-900'
            }`}
          >
            <option value="all">{t('calendar.allDepartments')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t('calendar.filterPriorityAria')}
            data-testid="calendar-mobile-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className={`h-10 w-full min-w-0 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none ${
              priorityFilter !== 'All'
                ? 'border-brand-green bg-brand-green-soft/45 text-dusad-green-700'
                : 'border-sage-500 bg-white text-sage-900'
            }`}
          >
            <option value="All">{t('calendar.allPriorities')}</option>
            {(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {getTaskPriorityLabel(language, p)}
              </option>
            ))}
          </select>
        </div>
        {hasFilters && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-sage-700">
            <span>{t('calendar.filtersActive', { count: matchingCountInMonth })}</span>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 font-medium text-dusad-green-700 hover:underline"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('calendar.resetFilters')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Active Custom Dates Summary Bar */}
      {hasCustomFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-green/35 bg-dusad-green-100/45 px-3.5 py-2 text-xs text-dusad-green-700">
          <span className="font-medium">
            {t('calendar.customFilterSummary', {
              count: matchingCountInMonth,
              summary: customSummary,
            })}
          </span>
          <button
            type="button"
            onClick={() => setCustomDates(createEmptyCustomDateSelection())}
            className="font-semibold hover:underline"
          >
            {t('calendar.clearCustomFilter')}
          </button>
        </div>
      )}

      {/* Collapsible Holiday & Working Calendar Manager */}
      {showHolidayManager && (
        <Surface className="p-4 sm:p-5" data-testid="holiday-manager-panel">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                {t('calendar.holidaysHeading')}
              </h3>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-sage-700">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>{t('calendar.holidaysNotice')}</span>
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => {
                setCalendarConfig(createDefaultCalendarConfig());
                setHolidayError(null);
              }}
            >
              {t('calendar.resetDefaults')}
            </Button>
          </div>

          {/* Weekly Off Day Toggles */}
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-sage-400/70 bg-sage-100/65 px-3 py-2.5">
            <span className="text-xs font-semibold text-sage-900">
              {t('calendar.weeklyOffLabel')}:
            </span>
            {[
              { idx: 0, label: t('calendar.daySun') },
              { idx: 6, label: t('calendar.daySat') },
            ].map((day) => {
              const checked = calendarConfig.nonWorkingWeekdays.includes(day.idx);
              return (
                <label
                  key={day.idx}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-sage-800"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setCalendarConfig((prev) =>
                        toggleNonWorkingWeekday(prev, day.idx, todayIso)
                      )
                    }
                    className="h-4 w-4 rounded border-sage-500 text-brand-green focus:ring-brand-green/30"
                  />
                  <span>{day.label}</span>
                </label>
              );
            })}
          </div>

          {/* Add Holiday Form */}
          <form
            onSubmit={handleAddHoliday}
            noValidate
            className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[160px_1fr_200px_auto] lg:items-end"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="holiday-date" className="text-[11px] font-medium text-sage-700">
                {t('calendar.addHolidayDate')}
              </label>
              <input
                id="holiday-date"
                type="date"
                value={holidayDate}
                onChange={(e) => {
                  setHolidayDate(e.target.value);
                  if (holidayError) setHolidayError(null);
                }}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="holiday-name" className="text-[11px] font-medium text-sage-700">
                {t('calendar.addHolidayName')}
              </label>
              <input
                id="holiday-name"
                type="text"
                value={holidayName}
                onChange={(e) => {
                  setHolidayName(e.target.value);
                  if (holidayError) setHolidayError(null);
                }}
                placeholder={t('calendar.addHolidayPlaceholder')}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="holiday-type" className="text-[11px] font-medium text-sage-700">
                {t('calendar.addHolidayType')}
              </label>
              <select
                id="holiday-type"
                value={holidayType}
                onChange={(e) => setHolidayType(e.target.value as HolidayType)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="holiday">{t('calendar.typeHoliday')}</option>
                <option value="restricted">{t('calendar.typeRestricted')}</option>
                <option value="working_override">{t('calendar.typeWorkingOverride')}</option>
              </select>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              className="h-9"
            >
              {t('calendar.addHolidayBtn')}
            </Button>
          </form>

          {holidayErrMsg && (
            <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
              {holidayErrMsg}
            </p>
          )}

          {/* Configured Holiday List */}
          <div className="mt-4">
            {calendarConfig.holidays.length === 0 ? (
              <p className="text-xs text-sage-700">{t('calendar.noHolidays')}</p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {calendarConfig.holidays.map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      item.type === 'holiday'
                        ? 'border-status-danger/25 bg-status-danger/6'
                        : item.type === 'restricted'
                          ? 'border-dusad-warm-200 bg-brand-orange-soft/65'
                          : 'border-dusad-green-100 bg-dusad-green-100/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-sage-900">{item.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-sage-700">
                        {item.date} · {getHolidayBadgeLabel(item.type)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={t('calendar.removeHolidayAria', { name: item.name })}
                      onClick={() =>
                        setCalendarConfig((prev) =>
                          removeCalendarHoliday(prev, item.id, todayIso)
                        )
                      }
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-white hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Surface>
      )}

      {/* Desktop Month Grid + Day Agenda Side Panel */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Surface className="hidden overflow-hidden md:block xl:col-span-2">
          <div className="grid grid-cols-7 border-b border-sage-300 bg-sage-100/80 text-center text-xs font-semibold text-sage-800">
            {weekdays.map((wd) => (
              <div key={wd} className="py-2.5">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-sage-300/80">
            {cells.map((cell) => {
              const dayData = getScheduleForDate(
                visibleTasks,
                dataset.recurringTemplates,
                cell.isoDate
              );
              const holiday = getHolidayForDate(cell.isoDate, calendarConfig);
              const nonWorking = isNonWorkingDay(cell.isoDate, calendarConfig);
              const isToday = cell.isoDate === todayIso;
              const isSelected = cell.isoDate === selectedDate;
              const matchesCustom =
                hasCustomFilter && matchesCustomDateSelection(cell.isoDate, customDates);
              const hiddenCount =
                Math.max(0, dayData.tasks.length - 2) +
                Math.max(0, dayData.recurring.length - 1);

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate)}
                  className={`flex min-h-[104px] flex-col items-start p-2 text-left transition-colors ${
                    !cell.inCurrentMonth
                      ? 'bg-sage-100/70 text-sage-700/60'
                      : matchesCustom
                        ? 'bg-dusad-green-100/35'
                        : holiday?.type === 'holiday'
                          ? 'bg-status-danger/5'
                          : nonWorking
                            ? 'bg-sage-200/45'
                            : 'bg-white'
                  } ${
                    isSelected
                      ? 'ring-2 ring-inset ring-brand-green'
                      : matchesCustom
                        ? 'ring-1 ring-inset ring-brand-green/45 hover:bg-dusad-green-100/50'
                        : 'hover:bg-sage-100/80'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs tabular-nums ${
                        isToday
                          ? 'bg-brand-green font-semibold text-white shadow-xs'
                          : isSelected
                            ? 'font-semibold text-dusad-green-700'
                            : 'text-sage-800'
                      }`}
                    >
                      {cell.dayOfMonth}
                    </span>
                    {nonWorking && !holiday && cell.inCurrentMonth && (
                      <span className="truncate text-[9px] font-medium text-sage-700/80">
                        {t('calendar.weeklyOffBadge')}
                      </span>
                    )}
                  </div>

                  {holiday && (
                    <span
                      className={`mt-1 w-full truncate rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        holiday.type === 'holiday'
                          ? 'bg-status-danger/12 text-status-danger'
                          : holiday.type === 'restricted'
                            ? 'bg-brand-orange-soft text-brand-orange-text'
                            : 'bg-dusad-green-100 text-dusad-green-700'
                      }`}
                    >
                      {holiday.name}
                    </span>
                  )}

                  <div className="mt-1 flex w-full flex-col gap-1">
                    {dayData.tasks.slice(0, 2).map((task) => {
                      const overdue = isTaskOverdue(task, todayIso);
                      const closedInc = isClosedIncompleteTask(task);
                      return (
                        <span
                          key={task.id}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            closedInc
                              ? 'bg-status-danger/8 text-status-danger/90 line-through'
                              : overdue
                                ? 'bg-status-danger/10 text-status-danger'
                                : task.status === 'Completed'
                                  ? 'bg-dusad-green-100 text-dusad-green-700'
                                  : 'bg-sage-200/90 text-sage-900'
                          }`}
                        >
                          {task.id} · {task.title}
                        </span>
                      );
                    })}
                    {dayData.recurring.slice(0, 1).map((tpl) => (
                      <span
                        key={tpl.id}
                        className="truncate rounded bg-brand-orange-soft px-1.5 py-0.5 text-[10px] font-medium text-brand-orange-text"
                      >
                        ↻ {tpl.title}
                      </span>
                    ))}
                    {hiddenCount > 0 && (
                      <span className="text-[10px] font-medium tabular-nums text-sage-700">
                        {t('calendar.moreCount', { count: hiddenCount })}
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
          <p className="text-xs font-semibold text-sage-800">
            {agendaDays.length === 1
              ? t('calendar.monthlyAgendaOne')
              : t('calendar.monthlyAgenda', { count: agendaDays.length })}
          </p>
          {agendaDays.length === 0 ? (
            <p className="mt-3 text-xs text-sage-700">
              {t('calendar.noScheduledMonth', { month: monthNames[viewMonth] })}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-sage-300/80">
              {agendaDays.map((iso) => {
                const sched = getScheduleForDate(
                  visibleTasks,
                  dataset.recurringTemplates,
                  iso
                );
                const holiday = getHolidayForDate(iso, calendarConfig);
                return (
                  <li key={iso} className="py-3 first:pt-0 last:pb-0">
                    <p className="font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                      {iso} {iso === todayIso ? `· ${t('calendar.todayTag')}` : ''}
                    </p>
                    {holiday && (
                      <p
                        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          holiday.type === 'holiday'
                            ? 'bg-status-danger/12 text-status-danger'
                            : holiday.type === 'restricted'
                              ? 'bg-brand-orange-soft text-brand-orange-text'
                              : 'bg-dusad-green-100 text-dusad-green-700'
                        }`}
                      >
                        {holiday.name} · {getHolidayBadgeLabel(holiday.type)}
                      </p>
                    )}
                    <ul className="mt-1.5 space-y-1.5">
                      {sched.tasks.map((task) => {
                        const closedInc = isClosedIncompleteTask(task);
                        const overdue = isTaskOverdue(task, todayIso);
                        return (
                          <li key={task.id}>
                            <button
                              type="button"
                              onClick={() => onViewTask(task)}
                              className="flex w-full items-center justify-between gap-3 rounded-lg border border-sage-500/70 bg-white px-3 py-2.5 text-left transition-colors hover:border-brand-green/60 hover:bg-sage-100/60"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-sage-900">
                                  {task.id} · {task.title}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]">
                                  <PriorityText priority={task.priority} />
                                  <span className="text-sage-500">·</span>
                                  {closedInc ? (
                                    <StatusText status="Closed But Incomplete" closedIncomplete />
                                  ) : (
                                    <StatusText status={task.status} overdue={overdue} />
                                  )}
                                </div>
                              </div>
                              <ProgressRing
                                taskId={task.id}
                                progressPercent={task.progressPercent}
                                status={task.status}
                                statusLabel={getTaskStatusLabel(language, task.status)}
                                overdue={overdue}
                                closedIncomplete={closedInc}
                                size={38}
                                strokeWidth={3.5}
                                testId={`calendar-mobile-ring-${task.id}`}
                              />
                            </button>
                          </li>
                        );
                      })}
                      {sched.recurring.map((tpl) => (
                        <li
                          key={tpl.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#7A3B08]">
                              ↻ {tpl.title}
                            </p>
                            <p className="text-[11px] text-brand-orange-text">{tpl.frequency}</p>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onGenerateTemplate(tpl.id)}
                          >
                            {t('calendar.generate')}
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
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-sage-900">
              {selectedDate}
            </h3>
            {selectedDate === todayIso && (
              <span className="rounded bg-dusad-green-100 px-1.5 py-0.5 text-[11px] font-semibold text-dusad-green-700">
                {t('calendar.todayTag')}
              </span>
            )}
            {selectedMatchesCustom && (
              <span className="rounded bg-brand-green/15 px-1.5 py-0.5 text-[11px] font-semibold text-dusad-green-700">
                {t('calendar.customMatchTag')}
              </span>
            )}
          </div>

          {(selectedHoliday || selectedIsNonWorking) && (
            <div
              className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                selectedHoliday?.type === 'holiday'
                  ? 'border-status-danger/25 bg-status-danger/6 text-status-danger'
                  : selectedHoliday?.type === 'restricted'
                    ? 'border-dusad-warm-200 bg-brand-orange-soft/65 text-[#7A3B08]'
                    : selectedHoliday?.type === 'working_override'
                      ? 'border-dusad-green-100 bg-dusad-green-100/50 text-dusad-green-700'
                      : 'border-sage-400 bg-sage-100 text-sage-800'
              }`}
            >
              <p className="font-semibold">
                {selectedHoliday
                  ? `${selectedHoliday.name} · ${getHolidayBadgeLabel(selectedHoliday.type)}`
                  : t('calendar.weeklyOffBadge')}
              </p>
            </div>
          )}

          <div className="mt-4">
            <p className="text-xs font-semibold text-sage-800">
              {t('calendar.taskDeadlines', { count: selectedSchedule.tasks.length })}
            </p>
            {selectedSchedule.tasks.length === 0 ? (
              <p className="mt-2 text-xs text-sage-700">{t('calendar.noTasksDate')}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {selectedSchedule.tasks.map((task) => {
                  const closedInc = isClosedIncompleteTask(task);
                  const overdue = isTaskOverdue(task, todayIso);
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() => onViewTask(task)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-sage-500/70 bg-white p-3 text-left transition-colors hover:border-brand-green/60 hover:bg-sage-100/70"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[11px] font-medium tabular-nums text-dusad-green-700">
                            {task.id} · {t('calendar.duePrefix', { time: task.dueTime })}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-sage-900">{task.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px]">
                            <PriorityText priority={task.priority} />
                            <span className="text-sage-500">·</span>
                            {closedInc ? (
                              <StatusText status="Closed But Incomplete" closedIncomplete />
                            ) : (
                              <StatusText status={task.status} overdue={overdue} />
                            )}
                          </div>
                        </div>
                        <ProgressRing
                          taskId={task.id}
                          progressPercent={task.progressPercent}
                          status={task.status}
                          statusLabel={getTaskStatusLabel(language, task.status)}
                          overdue={overdue}
                          closedIncomplete={closedInc}
                          size={38}
                          strokeWidth={3.5}
                          testId={`calendar-day-ring-${task.id}`}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-5 border-t border-sage-300 pt-4">
            <p className="text-xs font-semibold text-sage-800">
              {t('calendar.recurringDue', { count: selectedSchedule.recurring.length })}
            </p>
            {selectedSchedule.recurring.length === 0 ? (
              <p className="mt-2 text-xs text-sage-700">{t('calendar.noRecurringDate')}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {selectedSchedule.recurring.map((tpl) => (
                  <li
                    key={tpl.id}
                    className="rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/70 p-3"
                  >
                    <p className="text-xs font-semibold text-[#7A3B08]">↻ {tpl.title}</p>
                    <p className="mt-0.5 text-[11px] text-brand-orange-text">
                      {tpl.id} · {tpl.frequency} · {t('calendar.duePrefix', { time: tpl.dueTime })}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
                      onClick={() => onGenerateTemplate(tpl.id)}
                      className="mt-2"
                    >
                      {t('calendar.generateTask')}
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
