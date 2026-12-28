import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarMonthGrid,
  computeDateRangePreset,
  countInclusiveRangeDays,
  detectActiveDateRangePreset,
  formatDateRangeFilenameSuffix,
  formatDateRangeLabel,
  getMonthStartEnd,
  isDateInIsoRange,
  shiftIsoDate,
  shiftMonth,
} from './dateRange';

test('shiftIsoDate and shiftMonth handle year boundaries and leap years cleanly in UTC', () => {
  assert.equal(shiftIsoDate('2026-12-28', 6), '2027-01-03');
  assert.equal(shiftIsoDate('2027-01-02', -5), '2026-12-28');
  assert.equal(shiftIsoDate('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftIsoDate('2025-02-28', 1), '2025-03-01');
  assert.equal(shiftIsoDate('bad-date', 3), '');

  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
  assert.deepEqual(getMonthStartEnd(2024, 1), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(getMonthStartEnd(2026, 11), { from: '2026-12-01', to: '2026-12-31' });
});

test('computeDateRangePreset and detectActiveDateRangePreset match all 7 presets', () => {
  const anchor = '2026-12-28';
  assert.deepEqual(computeDateRangePreset('all', anchor), { from: '', to: '' });
  assert.deepEqual(computeDateRangePreset('today', anchor), { from: anchor, to: anchor });
  assert.deepEqual(computeDateRangePreset('yesterday', anchor), {
    from: '2026-12-27',
    to: '2026-12-27',
  });
  assert.deepEqual(computeDateRangePreset('last_7', anchor), {
    from: '2026-12-22',
    to: '2026-12-28',
  });
  assert.deepEqual(computeDateRangePreset('last_30', anchor), {
    from: '2026-11-29',
    to: '2026-12-28',
  });
  assert.deepEqual(computeDateRangePreset('this_month', anchor), {
    from: '2026-12-01',
    to: '2026-12-31',
  });
  assert.deepEqual(computeDateRangePreset('prev_month', anchor), {
    from: '2026-11-01',
    to: '2026-11-30',
  });

  assert.equal(detectActiveDateRangePreset('', '', anchor), 'all');
  assert.equal(detectActiveDateRangePreset('2026-12-22', '2026-12-28', anchor), 'last_7');
  assert.equal(detectActiveDateRangePreset('2026-12-20', '2026-12-25', anchor), null);
});

test('buildCalendarMonthGrid produces a 42-cell Sunday-first month matrix', () => {
  // Dec 1, 2026 is Tuesday (weekday index 2)
  const grid = buildCalendarMonthGrid(2026, 11);
  assert.equal(grid.length, 42);
  assert.equal(grid[0].iso, '2026-11-29');
  assert.equal(grid[0].inCurrentMonth, false);
  assert.equal(grid[2].iso, '2026-12-01');
  assert.equal(grid[2].inCurrentMonth, true);
  assert.equal(grid[32].iso, '2026-12-31');
  assert.equal(grid[32].inCurrentMonth, true);
  assert.equal(grid[33].iso, '2027-01-01');
  assert.equal(grid[33].inCurrentMonth, false);
});

test('countInclusiveRangeDays, isDateInIsoRange, and formatting helpers behave consistently', () => {
  assert.equal(countInclusiveRangeDays('2026-12-24', '2026-12-28'), 5);
  assert.equal(countInclusiveRangeDays('2026-12-28', '2026-12-28'), 1);
  assert.equal(countInclusiveRangeDays('2026-12-29', '2026-12-28'), 0);
  assert.equal(countInclusiveRangeDays('2026-12-24', ''), 0);

  assert.equal(isDateInIsoRange('2026-12-26', '2026-12-24', '2026-12-28'), true);
  assert.equal(isDateInIsoRange('2026-12-23', '2026-12-24', '2026-12-28'), false);
  assert.equal(isDateInIsoRange('2026-12-26', '', '2026-12-28'), true);
  assert.equal(isDateInIsoRange('2026-12-26', '2026-12-24', ''), true);
  assert.equal(isDateInIsoRange('2026-12-26', '', ''), true);

  assert.equal(formatDateRangeLabel('', '', 'en'), '');
  assert.equal(formatDateRangeLabel('2026-12-28', '2026-12-28', 'en'), '28 Dec 2026');
  assert.equal(formatDateRangeLabel('2026-12-24', '2026-12-28', 'en'), '24 Dec – 28 Dec, 2026');
  assert.equal(formatDateRangeLabel('2026-12-28', '2027-01-03', 'en'), '28 Dec 2026 – 3 Jan 2027');
  assert.equal(formatDateRangeLabel('2026-12-24', '', 'en'), 'From 24 Dec 2026');
  assert.equal(formatDateRangeLabel('', '2026-12-28', 'en'), 'Until 28 Dec 2026');

  assert.equal(formatDateRangeFilenameSuffix('2026-12-24', '2026-12-28', '2026-12-28'), '2026-12-24_to_2026-12-28');
  assert.equal(formatDateRangeFilenameSuffix('2026-12-28', '2026-12-28', '2026-12-28'), '2026-12-28');
  assert.equal(formatDateRangeFilenameSuffix('2026-12-24', '', '2026-12-28'), 'from_2026-12-24');
  assert.equal(formatDateRangeFilenameSuffix('', '2026-12-28', '2026-12-28'), 'until_2026-12-28');
  assert.equal(formatDateRangeFilenameSuffix('', '', '2026-12-28'), '2026-12-28');
});
