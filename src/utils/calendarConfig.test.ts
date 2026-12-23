import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCalendarHoliday,
  createDefaultCalendarConfig,
  getHolidayForDate,
  isNonWorkingDay,
  normalizeCalendarConfig,
  removeCalendarHoliday,
  toggleNonWorkingWeekday,
} from './calendarConfig.ts';

test('default calendar marks Sunday non-working and Christmas as a holiday', () => {
  const cfg = createDefaultCalendarConfig();
  assert.equal(isNonWorkingDay('2026-12-27', cfg), true); // Sunday
  assert.equal(isNonWorkingDay('2026-12-26', cfg), false); // Saturday working by default
  assert.equal(isNonWorkingDay('2026-12-25', cfg), true); // Christmas Day
  assert.equal(getHolidayForDate('2026-12-25', cfg)?.name, 'Christmas Day');
});

test('addCalendarHoliday validates date, name, and duplicates', () => {
  const cfg = createDefaultCalendarConfig();
  assert.equal(
    addCalendarHoliday(cfg, { date: '2026-02-30', name: 'Bad', type: 'holiday' }, '2026-12-23').error,
    'invalid_date'
  );
  assert.equal(
    addCalendarHoliday(cfg, { date: '2026-12-30', name: '   ', type: 'holiday' }, '2026-12-23').error,
    'missing_name'
  );
  assert.equal(
    addCalendarHoliday(cfg, { date: '2026-12-25', name: 'Duplicate', type: 'holiday' }, '2026-12-23').error,
    'duplicate_date'
  );

  const added = addCalendarHoliday(
    cfg,
    { date: '2026-12-28', name: 'Plant Audit Off', type: 'holiday' },
    '2026-12-23'
  );
  assert.equal(added.ok, true);
  assert.equal(isNonWorkingDay('2026-12-28', added.config), true);

  const afterRemove = removeCalendarHoliday(
    added.config,
    getHolidayForDate('2026-12-28', added.config)!.id,
    '2026-12-23'
  );
  assert.equal(isNonWorkingDay('2026-12-28', afterRemove), false);
});

test('working_override reopens a weekend day and toggleNonWorkingWeekday toggles Saturday', () => {
  let cfg = createDefaultCalendarConfig();
  cfg = toggleNonWorkingWeekday(cfg, 6, '2026-12-23');
  assert.equal(isNonWorkingDay('2026-12-26', cfg), true); // Saturday now off

  const override = addCalendarHoliday(
    cfg,
    { date: '2026-12-26', name: 'Special Dispatch Saturday', type: 'working_override' },
    '2026-12-23'
  );
  assert.equal(override.ok, true);
  assert.equal(isNonWorkingDay('2026-12-26', override.config), false);
});

test('normalizeCalendarConfig recovers safely from corrupt or incomplete values', () => {
  const recovered = normalizeCalendarConfig(null);
  assert.deepEqual(recovered.nonWorkingWeekdays, [0]);
  assert.ok(recovered.holidays.length > 0);

  const partial = normalizeCalendarConfig({
    nonWorkingWeekdays: [0, 6, 9, -1, 0],
    holidays: [
      { id: '1', date: '2026-12-31', name: 'Year End', type: 'restricted' },
      { id: '2', date: '2026-02-30', name: 'Invalid', type: 'holiday' },
      { id: '3', date: '2026-12-31', name: 'Dup', type: 'holiday' },
    ],
  });
  assert.deepEqual(partial.nonWorkingWeekdays, [0, 6]);
  assert.equal(partial.holidays.length, 1);
});
