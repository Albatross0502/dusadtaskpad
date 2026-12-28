import { formatCustomRangeLabel, formatShortIsoDate } from './customDates';
import { isValidIsoDate } from './dashboard';

export type DateRangePresetId =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_7'
  | 'last_30'
  | 'this_month'
  | 'prev_month';

export interface IsoDateRange {
  from: string;
  to: string;
}

export interface CalendarGridDay {
  iso: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

const FULL_MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const FULL_MONTHS_HI = [
  'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];

export const WEEKDAY_LABELS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
export const WEEKDAY_LABELS_HI = ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'] as const;

export const DATE_RANGE_PRESET_IDS: readonly DateRangePresetId[] = [
  'all',
  'today',
  'yesterday',
  'last_7',
  'last_30',
  'this_month',
  'prev_month',
] as const;

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatUtcIso(year: number, monthIndexZero: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthIndexZero, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds or subtracts whole calendar days in UTC so DST transitions never shift dates.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  if (!isValidIsoDate(isoDate)) {
    return '';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return formatUtcIso(y, m - 1, d + deltaDays);
}

/**
 * Shifts a (year, monthIndexZero) pair by deltaMonths, rolling over years safely.
 */
export function shiftMonth(
  year: number,
  monthIndexZero: number,
  deltaMonths: number
): { year: number; month: number } {
  const dt = new Date(Date.UTC(year, monthIndexZero + deltaMonths, 1));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
}

/**
 * Returns the first and last ISO calendar dates for a given year and 0-based month.
 */
export function getMonthStartEnd(year: number, monthIndexZero: number): IsoDateRange {
  const from = formatUtcIso(year, monthIndexZero, 1);
  const to = formatUtcIso(year, monthIndexZero + 1, 0);
  return { from, to };
}

/**
 * Computes a start/end ISO date pair for a quick preset relative to anchorIso (usually today).
 */
export function computeDateRangePreset(
  preset: DateRangePresetId,
  anchorIso: string
): IsoDateRange {
  if (preset === 'all' || !isValidIsoDate(anchorIso)) {
    return { from: '', to: '' };
  }
  const [y, m] = anchorIso.split('-').map(Number);
  const monthIdx = m - 1;

  switch (preset) {
    case 'today':
      return { from: anchorIso, to: anchorIso };
    case 'yesterday': {
      const prev = shiftIsoDate(anchorIso, -1);
      return { from: prev, to: prev };
    }
    case 'last_7':
      return { from: shiftIsoDate(anchorIso, -6), to: anchorIso };
    case 'last_30':
      return { from: shiftIsoDate(anchorIso, -29), to: anchorIso };
    case 'this_month':
      return getMonthStartEnd(y, monthIdx);
    case 'prev_month': {
      const prev = shiftMonth(y, monthIdx, -1);
      return getMonthStartEnd(prev.year, prev.month);
    }
  }
}

/**
 * Identifies which quick preset (if any) matches the supplied from/to dates.
 */
export function detectActiveDateRangePreset(
  from: string,
  to: string,
  anchorIso: string
): DateRangePresetId | null {
  if (!from && !to) {
    return 'all';
  }
  for (const preset of DATE_RANGE_PRESET_IDS) {
    if (preset === 'all') continue;
    const range = computeDateRangePreset(preset, anchorIso);
    if (range.from === from && range.to === to) {
      return preset;
    }
  }
  return null;
}

/**
 * Builds a fixed 42-cell (6 × 7) Sunday-first calendar grid for rendering a month.
 */
export function buildCalendarMonthGrid(
  year: number,
  monthIndexZero: number
): CalendarGridDay[] {
  const firstDayWeekday = new Date(Date.UTC(year, monthIndexZero, 1)).getUTCDay();
  const cells: CalendarGridDay[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dayOffset = i - firstDayWeekday + 1;
    const dt = new Date(Date.UTC(year, monthIndexZero, dayOffset));
    const cellYear = dt.getUTCFullYear();
    const cellMonth = dt.getUTCMonth();
    const cellDay = dt.getUTCDate();
    const iso = `${cellYear}-${String(cellMonth + 1).padStart(2, '0')}-${String(cellDay).padStart(2, '0')}`;
    cells.push({
      iso,
      dayOfMonth: cellDay,
      inCurrentMonth: cellYear === year && cellMonth === monthIndexZero,
    });
  }
  return cells;
}

/**
 * Counts inclusive calendar days when both start and end are valid and ordered.
 */
export function countInclusiveRangeDays(from: string, to: string): number {
  if (!isValidIsoDate(from) || !isValidIsoDate(to) || from > to) {
    return 0;
  }
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86400000) + 1;
}

/**
 * Checks whether an ISO date falls within an optional inclusive [from, to] bound.
 */
export function isDateInIsoRange(isoDate: string, from?: string, to?: string): boolean {
  if (!from && !to) {
    return true;
  }
  if (!isoDate || !isValidIsoDate(isoDate)) {
    return false;
  }
  if (from && isValidIsoDate(from) && isoDate < from) {
    return false;
  }
  if (to && isValidIsoDate(to) && isoDate > to) {
    return false;
  }
  return true;
}

export function formatMonthYearHeading(
  year: number,
  monthIndexZero: number,
  lang: 'en' | 'hi' = 'en'
): string {
  const months = lang === 'hi' ? FULL_MONTHS_HI : FULL_MONTHS_EN;
  return `${months[monthIndexZero] ?? ''} ${year}`;
}

/**
 * Formats a concise human-readable range label suitable for triggers, headers, and exports.
 * Returns empty string when neither bound is active.
 */
export function formatDateRangeLabel(
  from: string,
  to: string,
  lang: 'en' | 'hi' = 'en'
): string {
  const hasFrom = Boolean(from && isValidIsoDate(from));
  const hasTo = Boolean(to && isValidIsoDate(to));
  if (!hasFrom && !hasTo) {
    return '';
  }
  if (hasFrom && hasTo) {
    if (from === to) {
      return `${formatShortIsoDate(from, lang)} ${from.slice(0, 4)}`;
    }
    const base = formatCustomRangeLabel({ start: from, end: to }, lang);
    return from.slice(0, 4) === to.slice(0, 4) ? `${base}, ${to.slice(0, 4)}` : base;
  }
  if (hasFrom) {
    return `${lang === 'hi' ? 'से' : 'From'} ${formatShortIsoDate(from, lang)} ${from.slice(0, 4)}`;
  }
  return `${lang === 'hi' ? 'तक' : 'Until'} ${formatShortIsoDate(to, lang)} ${to.slice(0, 4)}`;
}

/**
 * Builds a clean filename date suffix reflecting active bounds, falling back to todayIso.
 */
export function formatDateRangeFilenameSuffix(
  from: string,
  to: string,
  fallbackIso: string
): string {
  const hasFrom = Boolean(from && isValidIsoDate(from));
  const hasTo = Boolean(to && isValidIsoDate(to));
  if (hasFrom && hasTo) {
    return from === to ? from : `${from}_to_${to}`;
  }
  if (hasFrom) {
    return `from_${from}`;
  }
  if (hasTo) {
    return `until_${to}`;
  }
  return isValidIsoDate(fallbackIso) ? fallbackIso : 'export';
}
