import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { isValidIsoDate } from '../../utils/dashboard';
import {
  buildCalendarMonthGrid,
  computeDateRangePreset,
  countInclusiveRangeDays,
  DATE_RANGE_PRESET_IDS,
  detectActiveDateRangePreset,
  formatDateRangeLabel,
  formatMonthYearHeading,
  shiftMonth,
  WEEKDAY_LABELS_EN,
  WEEKDAY_LABELS_HI,
  type DateRangePresetId,
} from '../../utils/dateRange';
import { Button } from './Button';

interface DateRangePickerProps {
  from: string;
  to: string;
  todayIso: string;
  onChange: (range: { from: string; to: string }) => void;
  idPrefix?: string;
  className?: string;
}

function getInitialViewMonth(
  from: string,
  to: string,
  todayIso: string
): { year: number; month: number } {
  const seed = isValidIsoDate(from)
    ? from
    : isValidIsoDate(to)
      ? to
      : isValidIsoDate(todayIso)
        ? todayIso
        : '2026-12-28';
  const [y, m] = seed.split('-').map(Number);
  return { year: y, month: m - 1 };
}

export function DateRangePicker({
  from,
  to,
  todayIso,
  onChange,
  idPrefix = 'report-date-range',
  className = '',
}: DateRangePickerProps) {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState(() => getInitialViewMonth(from, to, todayIso));
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setDraftFrom(from);
      setDraftTo(to);
      setPickingEnd(false);
      setHoverIso(null);
    }
  }, [from, to, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const calendarDays = useMemo(
    () => buildCalendarMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month]
  );

  const weekdays = language === 'hi' ? WEEKDAY_LABELS_HI : WEEKDAY_LABELS_EN;
  const activeSummary = formatDateRangeLabel(from, to, language);
  const hasActiveRange = Boolean(from || to);
  const isDraftInvalid = Boolean(draftFrom && draftTo && draftFrom > draftTo);
  const activeDraftPreset = detectActiveDateRangePreset(draftFrom, draftTo, todayIso);
  const draftDayCount = countInclusiveRangeDays(draftFrom, draftTo);

  // Determine visual preview range while picking the second date
  const previewStart =
    pickingEnd && draftFrom && hoverIso
      ? draftFrom <= hoverIso
        ? draftFrom
        : hoverIso
      : draftFrom;
  const previewEnd =
    pickingEnd && draftFrom && hoverIso
      ? draftFrom <= hoverIso
        ? hoverIso
        : draftFrom
      : draftTo;

  function openPopover() {
    setDraftFrom(from);
    setDraftTo(to);
    setPickingEnd(false);
    setHoverIso(null);
    setViewMonth(getInitialViewMonth(from, to, todayIso));
    setOpen(true);
  }

  function handlePresetClick(presetId: DateRangePresetId) {
    const next = computeDateRangePreset(presetId, todayIso);
    setDraftFrom(next.from);
    setDraftTo(next.to);
    setPickingEnd(false);
    setHoverIso(null);
    if (next.from) {
      setViewMonth(getInitialViewMonth(next.from, next.to, todayIso));
    }
  }

  function handleDayClick(iso: string) {
    if (!pickingEnd || !draftFrom) {
      setDraftFrom(iso);
      setDraftTo('');
      setPickingEnd(true);
      setHoverIso(iso);
      return;
    }
    if (iso < draftFrom) {
      setDraftFrom(iso);
      setDraftTo(draftFrom);
    } else {
      setDraftTo(iso);
    }
    setPickingEnd(false);
    setHoverIso(null);
  }

  function handleClearInline() {
    onChange({ from: '', to: '' });
  }

  function handleClearDraft() {
    setDraftFrom('');
    setDraftTo('');
    setPickingEnd(false);
    setHoverIso(null);
  }

  function handleApply() {
    if (isDraftInvalid) {
      return;
    }
    onChange({ from: draftFrom, to: draftTo });
    setOpen(false);
  }

  function getPresetLabel(presetId: DateRangePresetId): string {
    return t(`dateRange.presets.${presetId}`);
  }

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${className}`}>
      <div
        className={`inline-flex h-9 max-w-full items-center overflow-hidden rounded-lg border transition-colors ${
          hasActiveRange
            ? 'border-brand-green bg-dusad-green-100/70 text-dusad-green-700'
            : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
        }`}
      >
        <button
          type="button"
          data-testid={`${idPrefix}-trigger`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openPopover())}
          className="inline-flex h-full max-w-full items-center gap-1.5 px-2.5 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green/30"
        >
          <CalendarRange className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate whitespace-nowrap">
            {activeSummary || t('dateRange.triggerAll')}
          </span>
        </button>
        {hasActiveRange && (
          <button
            type="button"
            data-testid={`${idPrefix}-clear`}
            aria-label={t('dateRange.clearAria')}
            title={t('dateRange.clear')}
            onClick={handleClearInline}
            className="inline-flex h-full items-center justify-center border-l border-brand-green/25 px-2 text-dusad-green-700 transition-colors hover:bg-brand-green/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green/30"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={t('dateRange.dialogAria')}
          data-testid={`${idPrefix}-popover`}
          className="fixed inset-x-3 top-20 z-50 mx-auto max-h-[calc(100vh-100px)] max-w-[530px] overflow-y-auto rounded-xl border border-sage-500/80 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-1.5 sm:max-h-[min(460px,calc(100vh-120px))] sm:w-[530px]"
        >
          <div className="flex flex-col sm:flex-row">
            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1 border-b border-sage-300/80 bg-sage-100/65 p-2.5 sm:w-36 sm:shrink-0 sm:flex-col sm:border-b-0 sm:border-r">
              <p className="mb-0.5 hidden px-1.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700 sm:block">
                {t('dateRange.presetsHeading')}
              </p>
              {DATE_RANGE_PRESET_IDS.map((presetId) => {
                const isSelected = activeDraftPreset === presetId;
                return (
                  <button
                    key={presetId}
                    type="button"
                    data-testid={`${idPrefix}-preset-${presetId}`}
                    onClick={() => handlePresetClick(presetId)}
                    className={`rounded-md px-2 py-1 text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-brand-green text-white shadow-xs'
                        : 'text-sage-800 hover:bg-white hover:text-sage-900'
                    }`}
                  >
                    {getPresetLabel(presetId)}
                  </button>
                );
              })}
            </div>

            {/* Calendar + Synced Start/End Inputs */}
            <div className="flex min-w-0 flex-1 flex-col p-3">
              {/* Manual Start / End Inputs */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-0.5">
                  <label
                    htmlFor={`${idPrefix}-from`}
                    className="text-[11px] font-medium text-sage-700"
                  >
                    {t('dateRange.startDate')}
                  </label>
                  <input
                    id={`${idPrefix}-from`}
                    type="date"
                    value={draftFrom}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDraftFrom(next);
                      setPickingEnd(false);
                      if (isValidIsoDate(next)) {
                        setViewMonth(getInitialViewMonth(next, draftTo, todayIso));
                      }
                    }}
                    className="h-8 w-full rounded-md border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <label
                    htmlFor={`${idPrefix}-to`}
                    className="text-[11px] font-medium text-sage-700"
                  >
                    {t('dateRange.endDate')}
                  </label>
                  <input
                    id={`${idPrefix}-to`}
                    type="date"
                    value={draftTo}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDraftTo(next);
                      setPickingEnd(false);
                      if (isValidIsoDate(next)) {
                        setViewMonth(getInitialViewMonth(draftFrom, next, todayIso));
                      }
                    }}
                    className="h-8 w-full rounded-md border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                  />
                </div>
              </div>

              {isDraftInvalid && (
                <p
                  role="alert"
                  className="mt-1.5 rounded-md border border-status-danger/30 bg-status-danger/8 px-2 py-1 text-[11px] font-medium text-status-danger"
                >
                  {t('dateRange.errStartAfterEnd')}
                </p>
              )}

              {/* Month Navigation */}
              <div className="mt-2.5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label={t('dateRange.prevMonthAria')}
                  onClick={() => setViewMonth((prev) => shiftMonth(prev.year, prev.month, -1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-sage-400 text-sage-800 transition-colors hover:bg-sage-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <p className="text-xs font-semibold text-sage-900">
                  {formatMonthYearHeading(viewMonth.year, viewMonth.month, language)}
                </p>
                <button
                  type="button"
                  aria-label={t('dateRange.nextMonthAria')}
                  onClick={() => setViewMonth((prev) => shiftMonth(prev.year, prev.month, 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-sage-400 text-sage-800 transition-colors hover:bg-sage-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="mt-1.5 grid grid-cols-7 text-center">
                {weekdays.map((dayLabel) => (
                  <span
                    key={dayLabel}
                    className="py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700"
                  >
                    {dayLabel}
                  </span>
                ))}
              </div>

              {/* Day Cells */}
              <div
                className="grid grid-cols-7 gap-y-0.5"
                onMouseLeave={() => {
                  if (pickingEnd) setHoverIso(null);
                }}
              >
                {calendarDays.map((cell) => {
                  const isStart = Boolean(previewStart && cell.iso === previewStart);
                  const isEnd = Boolean(previewEnd && cell.iso === previewEnd);
                  const isEndpoint = isStart || isEnd;
                  const isInBetween = Boolean(
                    previewStart &&
                      previewEnd &&
                      cell.iso > previewStart &&
                      cell.iso < previewEnd
                  );
                  const isToday = cell.iso === todayIso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      data-date={cell.iso}
                      onMouseEnter={() => {
                        if (pickingEnd) setHoverIso(cell.iso);
                      }}
                      onClick={() => handleDayClick(cell.iso)}
                      aria-label={cell.iso}
                      aria-pressed={isEndpoint}
                      className={`relative h-7 w-full text-xs tabular-nums transition-colors focus:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/40 ${
                        isEndpoint
                          ? 'rounded-md bg-brand-green font-semibold text-white'
                          : isInBetween
                            ? 'bg-dusad-green-100/75 font-medium text-sage-900'
                            : cell.inCurrentMonth
                              ? 'rounded-md text-sage-900 hover:bg-sage-100'
                              : 'rounded-md text-sage-600/60 hover:bg-sage-100'
                      } ${isToday && !isEndpoint ? 'ring-1 ring-inset ring-brand-green/60' : ''}`}
                    >
                      {cell.dayOfMonth}
                    </button>
                  );
                })}
              </div>

              <p className="mt-1.5 min-h-[14px] text-[11px] text-sage-700">
                {pickingEnd && draftFrom
                  ? t('dateRange.pickEndHint', { start: draftFrom })
                  : draftDayCount === 1
                    ? t('dateRange.selectedDaysOne')
                    : draftDayCount > 1
                      ? t('dateRange.selectedDaysMany', { count: draftDayCount })
                      : t('dateRange.pickStartHint')}
              </p>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/80 bg-sage-100/40 px-3 py-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleClearDraft}>
              {t('dateRange.clear')}
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
                {t('dateRange.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isDraftInvalid}
                onClick={handleApply}
              >
                {t('dateRange.apply')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
