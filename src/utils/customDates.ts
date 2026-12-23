import type { CustomDateRange, CustomDateSelection } from '../types/domain';
import { isValidIsoDate } from './dashboard';
import { createEmptyCustomDateSelection, isValidCustomDateRange } from './foundationSchema';

export { createEmptyCustomDateSelection, isValidCustomDateRange };

export type CustomDateErrorCode =
  | 'invalid_date'
  | 'invalid_start'
  | 'invalid_end'
  | 'start_after_end'
  | 'duplicate_date'
  | 'range_not_found';

export interface CustomDateOperationResult {
  ok: boolean;
  selection: CustomDateSelection;
  errorCode?: CustomDateErrorCode;
}

const ISO_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

/**
 * Extracts a validated YYYY-MM-DD calendar date prefix from an ISO date or
 * timestamp string (e.g. "2026-12-23 14:30" or "2026-12-23T09:00:00Z").
 */
export function parseIsoPrefix(raw?: string | null): string | null {
  if (!raw) {
    return null;
  }
  const match = ISO_PREFIX_PATTERN.exec(raw.trim());
  if (!match) {
    return null;
  }
  return isValidIsoDate(match[1]) ? match[1] : null;
}

export function isCustomDateSelectionActive(
  selection?: CustomDateSelection | null
): boolean {
  if (!selection) {
    return false;
  }
  return selection.ranges.length > 0 || selection.dates.length > 0;
}

export function countActiveCustomDateItems(
  selection?: CustomDateSelection | null
): number {
  if (!selection) {
    return 0;
  }
  return selection.ranges.length + selection.dates.length;
}

export function cloneCustomDateSelection(
  selection?: CustomDateSelection | null
): CustomDateSelection {
  if (!selection) {
    return createEmptyCustomDateSelection();
  }
  return {
    ranges: selection.ranges.map((r) => ({ ...r })),
    dates: [...selection.dates],
  };
}

/**
 * Validates and normalizes a custom date selection: drops invalid/reversed
 * ranges, deduplicates individual dates, and sorts both arrays deterministically.
 */
export function normalizeCustomDateSelection(
  selection?: CustomDateSelection | null
): CustomDateSelection {
  if (!selection) {
    return createEmptyCustomDateSelection();
  }

  const seenRangeIds = new Set<string>();
  const validRanges: CustomDateRange[] = [];
  for (const range of selection.ranges ?? []) {
    if (!range || !isValidCustomDateRange(range)) {
      continue;
    }
    const cleanId =
      range.id && !seenRangeIds.has(range.id)
        ? range.id
        : `rng-${range.start}-${range.end}-${validRanges.length + 1}`;
    seenRangeIds.add(cleanId);
    validRanges.push({ id: cleanId, start: range.start, end: range.end });
  }
  validRanges.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));

  const validDates = Array.from(
    new Set(
      (selection.dates ?? [])
        .map((d) => parseIsoPrefix(d))
        .filter((d): d is string => Boolean(d))
    )
  ).sort();

  return { ranges: validRanges, dates: validDates };
}

export function validateCustomDateRangeInput(
  start: string,
  end: string
): CustomDateErrorCode | null {
  const cleanStart = start.trim();
  const cleanEnd = end.trim();
  if (!isValidIsoDate(cleanStart)) {
    return 'invalid_start';
  }
  if (!isValidIsoDate(cleanEnd)) {
    return 'invalid_end';
  }
  if (cleanStart > cleanEnd) {
    return 'start_after_end';
  }
  return null;
}

export function generateCustomRangeId(existing: CustomDateRange[]): string {
  const used = new Set(existing.map((r) => r.id));
  let idx = existing.length + 1;
  while (used.has(`rng-${idx}`)) {
    idx += 1;
  }
  return `rng-${idx}`;
}

export function addCustomDateRange(
  selection: CustomDateSelection,
  start: string,
  end: string,
  customId?: string
): CustomDateOperationResult {
  const err = validateCustomDateRangeInput(start, end);
  if (err) {
    return { ok: false, selection, errorCode: err };
  }
  const cleanStart = start.trim();
  const cleanEnd = end.trim();
  const id = customId?.trim() || generateCustomRangeId(selection.ranges);
  const next = normalizeCustomDateSelection({
    ranges: [...selection.ranges, { id, start: cleanStart, end: cleanEnd }],
    dates: [...selection.dates],
  });
  return { ok: true, selection: next };
}

export function updateCustomDateRange(
  selection: CustomDateSelection,
  rangeId: string,
  start: string,
  end: string
): CustomDateOperationResult {
  const exists = selection.ranges.some((r) => r.id === rangeId);
  if (!exists) {
    return { ok: false, selection, errorCode: 'range_not_found' };
  }
  const err = validateCustomDateRangeInput(start, end);
  if (err) {
    return { ok: false, selection, errorCode: err };
  }
  const cleanStart = start.trim();
  const cleanEnd = end.trim();
  const next = normalizeCustomDateSelection({
    ranges: selection.ranges.map((r) =>
      r.id === rangeId ? { ...r, start: cleanStart, end: cleanEnd } : r
    ),
    dates: [...selection.dates],
  });
  return { ok: true, selection: next };
}

export function removeCustomDateRange(
  selection: CustomDateSelection,
  rangeId: string
): CustomDateSelection {
  return normalizeCustomDateSelection({
    ranges: selection.ranges.filter((r) => r.id !== rangeId),
    dates: [...selection.dates],
  });
}

export function addCustomIndividualDate(
  selection: CustomDateSelection,
  isoDate: string
): CustomDateOperationResult {
  const cleanDate = isoDate.trim();
  if (!isValidIsoDate(cleanDate)) {
    return { ok: false, selection, errorCode: 'invalid_date' };
  }
  if (selection.dates.includes(cleanDate)) {
    return { ok: false, selection, errorCode: 'duplicate_date' };
  }
  const next = normalizeCustomDateSelection({
    ranges: [...selection.ranges],
    dates: [...selection.dates, cleanDate],
  });
  return { ok: true, selection: next };
}

export function removeCustomIndividualDate(
  selection: CustomDateSelection,
  isoDate: string
): CustomDateSelection {
  return normalizeCustomDateSelection({
    ranges: [...selection.ranges],
    dates: selection.dates.filter((d) => d !== isoDate),
  });
}

/**
 * Returns true if the supplied ISO date (or timestamp string) falls inside
 * any selected range (inclusive) OR matches any selected individual date.
 * Returns true when selection is empty (no filter active).
 */
export function matchesCustomDateSelection(
  rawDate: string | undefined | null,
  selection?: CustomDateSelection | null
): boolean {
  if (!isCustomDateSelectionActive(selection)) {
    return true;
  }
  const day = parseIsoPrefix(rawDate);
  if (!day || !selection) {
    return false;
  }
  if (selection.dates.includes(day)) {
    return true;
  }
  return selection.ranges.some(
    (range) => isValidCustomDateRange(range) && day >= range.start && day <= range.end
  );
}

const SHORT_MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const SHORT_MONTHS_HI = [
  'जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून',
  'जुला', 'अग', 'सितं', 'अक्टू', 'नवं', 'दिसं',
];

export function formatShortIsoDate(isoDate: string, lang: 'en' | 'hi' = 'en'): string {
  const day = parseIsoPrefix(isoDate);
  if (!day) {
    return isoDate;
  }
  const [, mm, dd] = day.split('-').map(Number);
  const months = lang === 'hi' ? SHORT_MONTHS_HI : SHORT_MONTHS_EN;
  return `${dd} ${months[mm - 1] ?? ''}`;
}

export function formatCustomRangeLabel(
  range: Pick<CustomDateRange, 'start' | 'end'>,
  lang: 'en' | 'hi' = 'en'
): string {
  if (range.start === range.end) {
    return formatShortIsoDate(range.start, lang);
  }
  const startYear = range.start.slice(0, 4);
  const endYear = range.end.slice(0, 4);
  if (startYear !== endYear) {
    return `${formatShortIsoDate(range.start, lang)} ${startYear} – ${formatShortIsoDate(range.end, lang)} ${endYear}`;
  }
  return `${formatShortIsoDate(range.start, lang)} – ${formatShortIsoDate(range.end, lang)}`;
}

/**
 * Formats a concise human-readable summary of all selected ranges and dates.
 * Returns empty string when no custom dates are active.
 */
export function formatCustomDateSummary(
  selection?: CustomDateSelection | null,
  lang: 'en' | 'hi' = 'en',
  maxParts = 2
): string {
  if (!isCustomDateSelectionActive(selection) || !selection) {
    return '';
  }
  const parts: string[] = [
    ...selection.ranges.map((r) => formatCustomRangeLabel(r, lang)),
    ...selection.dates.map((d) => formatShortIsoDate(d, lang)),
  ];
  if (parts.length <= maxParts) {
    return parts.join(', ');
  }
  const remaining = parts.length - maxParts;
  return `${parts.slice(0, maxParts).join(', ')} +${remaining}`;
}

export function areCustomDateSelectionsEqual(
  a?: CustomDateSelection | null,
  b?: CustomDateSelection | null
): boolean {
  const na = normalizeCustomDateSelection(a);
  const nb = normalizeCustomDateSelection(b);
  if (na.dates.length !== nb.dates.length || na.ranges.length !== nb.ranges.length) {
    return false;
  }
  for (let i = 0; i < na.dates.length; i += 1) {
    if (na.dates[i] !== nb.dates[i]) {
      return false;
    }
  }
  for (let i = 0; i < na.ranges.length; i += 1) {
    if (na.ranges[i].start !== nb.ranges[i].start || na.ranges[i].end !== nb.ranges[i].end) {
      return false;
    }
  }
  return true;
}
