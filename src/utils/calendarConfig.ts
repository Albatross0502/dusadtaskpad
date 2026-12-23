import { isValidIsoDate } from './dashboard';

export type HolidayType = 'holiday' | 'restricted' | 'working_override';

export interface CompanyHolidayRecord {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  type: HolidayType;
}

export interface CalendarConfig {
  /** 0 = Sunday, 6 = Saturday */
  nonWorkingWeekdays: number[];
  holidays: CompanyHolidayRecord[];
  updatedAt: string;
}

export const CALENDAR_CONFIG_STORAGE_KEY = 'dusad_taskpad_calendar_config_v1';

export const DEFAULT_DEMO_HOLIDAYS: CompanyHolidayRecord[] = [
  { id: 'HOL-001', date: '2026-12-25', name: 'Christmas Day', type: 'holiday' },
  { id: 'HOL-002', date: '2027-01-01', name: "New Year's Day", type: 'restricted' },
  { id: 'HOL-003', date: '2027-01-14', name: 'Makar Sankranti', type: 'holiday' },
  { id: 'HOL-004', date: '2027-01-26', name: 'Republic Day', type: 'holiday' },
];

export function createDefaultCalendarConfig(): CalendarConfig {
  return {
    nonWorkingWeekdays: [0], // Sunday off by default; Saturday toggleable
    holidays: DEFAULT_DEMO_HOLIDAYS.map((h) => ({ ...h })),
    updatedAt: '2026-12-21',
  };
}

export function normalizeCalendarConfig(raw: unknown): CalendarConfig {
  if (!raw || typeof raw !== 'object') {
    return createDefaultCalendarConfig();
  }
  const obj = raw as Partial<CalendarConfig>;
  const weekdays = Array.isArray(obj.nonWorkingWeekdays)
    ? Array.from(
        new Set(
          obj.nonWorkingWeekdays.filter(
            (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6
          )
        )
      ).sort((a, b) => a - b)
    : [0];

  const validTypes = new Set<HolidayType>(['holiday', 'restricted', 'working_override']);
  const seenDates = new Set<string>();
  const holidays: CompanyHolidayRecord[] = [];
  if (Array.isArray(obj.holidays)) {
    for (const item of obj.holidays) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const date = typeof item.date === 'string' ? item.date.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const type = validTypes.has(item.type as HolidayType) ? (item.type as HolidayType) : 'holiday';
      if (!isValidIsoDate(date) || !name || seenDates.has(date)) {
        continue;
      }
      seenDates.add(date);
      holidays.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `HOL-${date}`,
        date,
        name,
        type,
      });
    }
  }
  holidays.sort((a, b) => a.date.localeCompare(b.date));

  return {
    nonWorkingWeekdays: weekdays,
    holidays,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : '2026-12-21',
  };
}

export function loadCalendarConfig(): CalendarConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultCalendarConfig();
    }
    const raw = window.localStorage.getItem(CALENDAR_CONFIG_STORAGE_KEY);
    if (!raw) {
      return createDefaultCalendarConfig();
    }
    return normalizeCalendarConfig(JSON.parse(raw));
  } catch {
    return createDefaultCalendarConfig();
  }
}

export function saveCalendarConfig(config: CalendarConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CALENDAR_CONFIG_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage quota or private browsing failures safely.
  }
}

export type CalendarHolidayError =
  | 'invalid_date'
  | 'missing_name'
  | 'duplicate_date';

export function addCalendarHoliday(
  config: CalendarConfig,
  input: { date: string; name: string; type: HolidayType },
  todayIso: string
): { ok: boolean; config: CalendarConfig; error?: CalendarHolidayError } {
  const date = input.date.trim();
  const name = input.name.trim();
  if (!isValidIsoDate(date)) {
    return { ok: false, config, error: 'invalid_date' };
  }
  if (!name) {
    return { ok: false, config, error: 'missing_name' };
  }
  if (config.holidays.some((h) => h.date === date)) {
    return { ok: false, config, error: 'duplicate_date' };
  }
  const nextHolidays = [
    ...config.holidays,
    {
      id: `HOL-${Date.now()}-${config.holidays.length + 1}`,
      date,
      name,
      type: input.type,
    },
  ].sort((a, b) => a.date.localeCompare(b.date));

  return {
    ok: true,
    config: {
      ...config,
      holidays: nextHolidays,
      updatedAt: todayIso,
    },
  };
}

export function removeCalendarHoliday(
  config: CalendarConfig,
  holidayId: string,
  todayIso: string
): CalendarConfig {
  return {
    ...config,
    holidays: config.holidays.filter((h) => h.id !== holidayId),
    updatedAt: todayIso,
  };
}

export function toggleNonWorkingWeekday(
  config: CalendarConfig,
  weekday: number,
  todayIso: string
): CalendarConfig {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    return config;
  }
  const exists = config.nonWorkingWeekdays.includes(weekday);
  const next = exists
    ? config.nonWorkingWeekdays.filter((d) => d !== weekday)
    : [...config.nonWorkingWeekdays, weekday].sort((a, b) => a - b);
  return {
    ...config,
    nonWorkingWeekdays: next,
    updatedAt: todayIso,
  };
}

export function getHolidayForDate(
  isoDate: string,
  config: CalendarConfig
): CompanyHolidayRecord | undefined {
  return config.holidays.find((h) => h.date === isoDate);
}

export function getWeekdayIndex(isoDate: string): number | null {
  if (!isValidIsoDate(isoDate)) {
    return null;
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

export function isNonWorkingDay(isoDate: string, config: CalendarConfig): boolean {
  const holiday = getHolidayForDate(isoDate, config);
  if (holiday) {
    if (holiday.type === 'working_override') {
      return false;
    }
    if (holiday.type === 'holiday') {
      return true;
    }
  }
  const weekday = getWeekdayIndex(isoDate);
  if (weekday === null) {
    return false;
  }
  return config.nonWorkingWeekdays.includes(weekday);
}
