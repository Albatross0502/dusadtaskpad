import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCustomDateRange,
  addCustomIndividualDate,
  areCustomDateSelectionsEqual,
  countActiveCustomDateItems,
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  isCustomDateSelectionActive,
  matchesCustomDateSelection,
  normalizeCustomDateSelection,
  parseIsoPrefix,
  removeCustomDateRange,
  removeCustomIndividualDate,
  updateCustomDateRange,
} from './customDates.ts';

test('parseIsoPrefix validates calendar dates and handles timestamps', () => {
  assert.equal(parseIsoPrefix('2026-12-23'), '2026-12-23');
  assert.equal(parseIsoPrefix('2026-12-23 14:35'), '2026-12-23');
  assert.equal(parseIsoPrefix('2026-12-23T09:00:00Z'), '2026-12-23');
  assert.equal(parseIsoPrefix('2026-02-30'), null);
  assert.equal(parseIsoPrefix('not-a-date'), null);
  assert.equal(parseIsoPrefix(''), null);
});

test('supports single individual date mode', () => {
  const empty = createEmptyCustomDateSelection();
  assert.equal(isCustomDateSelectionActive(empty), false);
  assert.equal(matchesCustomDateSelection('2026-12-10', empty), true);

  const res = addCustomIndividualDate(empty, '2026-12-19');
  assert.equal(res.ok, true);
  assert.equal(isCustomDateSelectionActive(res.selection), true);
  assert.equal(countActiveCustomDateItems(res.selection), 1);
  assert.equal(matchesCustomDateSelection('2026-12-19', res.selection), true);
  assert.equal(matchesCustomDateSelection('2026-12-19 08:15', res.selection), true);
  assert.equal(matchesCustomDateSelection('2026-12-20', res.selection), false);
});

test('supports single continuous date range mode', () => {
  const res = addCustomDateRange(createEmptyCustomDateSelection(), '2026-12-01', '2026-12-15');
  assert.equal(res.ok, true);
  assert.equal(matchesCustomDateSelection('2026-12-01', res.selection), true);
  assert.equal(matchesCustomDateSelection('2026-12-08', res.selection), true);
  assert.equal(matchesCustomDateSelection('2026-12-15', res.selection), true);
  assert.equal(matchesCustomDateSelection('2026-12-16', res.selection), false);
  assert.equal(matchesCustomDateSelection('2026-11-30', res.selection), false);
});

test('supports multiple separate date ranges mode', () => {
  let sel = createEmptyCustomDateSelection();
  sel = addCustomDateRange(sel, '2026-12-01', '2026-12-05', 'r1').selection;
  sel = addCustomDateRange(sel, '2026-12-10', '2026-12-20', 'r2').selection;
  assert.equal(sel.ranges.length, 2);
  assert.equal(matchesCustomDateSelection('2026-12-03', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-07', sel), false);
  assert.equal(matchesCustomDateSelection('2026-12-15', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-21', sel), false);
});

test('supports multiple individual dates mode with duplicate guard', () => {
  let sel = createEmptyCustomDateSelection();
  sel = addCustomIndividualDate(sel, '2026-12-12').selection;
  sel = addCustomIndividualDate(sel, '2026-12-05').selection;
  const dup = addCustomIndividualDate(sel, '2026-12-12');
  assert.equal(dup.ok, false);
  assert.equal(dup.errorCode, 'duplicate_date');
  assert.deepEqual(sel.dates, ['2026-12-05', '2026-12-12']);
  assert.equal(matchesCustomDateSelection('2026-12-05', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-12', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-06', sel), false);
});

test('supports combined range and individual dates mode', () => {
  let sel = createEmptyCustomDateSelection();
  sel = addCustomDateRange(sel, '2026-12-01', '2026-12-15', 'r1').selection;
  sel = addCustomIndividualDate(sel, '2026-12-19').selection;
  assert.equal(countActiveCustomDateItems(sel), 2);
  assert.equal(matchesCustomDateSelection('2026-12-10', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-19', sel), true);
  assert.equal(matchesCustomDateSelection('2026-12-17', sel), false);
  assert.equal(formatCustomDateSummary(sel, 'en'), '1 Dec – 15 Dec, 19 Dec');
});

test('prevents invalid ranges and supports editing and removing ranges/dates', () => {
  const empty = createEmptyCustomDateSelection();
  const reversed = addCustomDateRange(empty, '2026-12-20', '2026-12-10');
  assert.equal(reversed.ok, false);
  assert.equal(reversed.errorCode, 'start_after_end');

  const badStart = addCustomDateRange(empty, '2026-02-30', '2026-03-01');
  assert.equal(badStart.ok, false);
  assert.equal(badStart.errorCode, 'invalid_start');

  const badEnd = addCustomDateRange(empty, '2026-12-01', '2026-13-01');
  assert.equal(badEnd.ok, false);
  assert.equal(badEnd.errorCode, 'invalid_end');

  const added = addCustomDateRange(empty, '2026-12-01', '2026-12-05', 'r-edit').selection;
  const badEdit = updateCustomDateRange(added, 'r-edit', '2026-12-10', '2026-12-05');
  assert.equal(badEdit.ok, false);
  assert.equal(badEdit.errorCode, 'start_after_end');

  const missingEdit = updateCustomDateRange(added, 'missing', '2026-12-01', '2026-12-02');
  assert.equal(missingEdit.ok, false);
  assert.equal(missingEdit.errorCode, 'range_not_found');

  const edited = updateCustomDateRange(added, 'r-edit', '2026-12-02', '2026-12-08');
  assert.equal(edited.ok, true);
  assert.equal(matchesCustomDateSelection('2026-12-01', edited.selection), false);
  assert.equal(matchesCustomDateSelection('2026-12-08', edited.selection), true);

  const afterRemoveRange = removeCustomDateRange(edited.selection, 'r-edit');
  assert.equal(isCustomDateSelectionActive(afterRemoveRange), false);

  const withDate = addCustomIndividualDate(empty, '2026-12-25').selection;
  const afterRemoveDate = removeCustomIndividualDate(withDate, '2026-12-25');
  assert.equal(isCustomDateSelectionActive(afterRemoveDate), false);
});

test('normalizeCustomDateSelection strips invalid entries and equality helper compares values', () => {
  const dirty = {
    ranges: [
      { id: 'bad', start: '2026-12-20', end: '2026-12-10' },
      { id: 'ok', start: '2026-12-05', end: '2026-12-08' },
    ],
    dates: ['2026-12-25', '2026-12-25', '2026-02-30', '2026-12-19 10:00'],
  };
  const clean = normalizeCustomDateSelection(dirty);
  assert.equal(clean.ranges.length, 1);
  assert.deepEqual(clean.dates, ['2026-12-19', '2026-12-25']);

  assert.equal(
    areCustomDateSelectionsEqual(clean, {
      ranges: [{ id: 'different-id', start: '2026-12-05', end: '2026-12-08' }],
      dates: ['2026-12-19', '2026-12-25'],
    }),
    true
  );
  assert.equal(formatCustomDateSummary({ ...clean, dates: ['2026-12-19', '2026-12-25', '2026-12-28'] }, 'en', 2), '5 Dec – 8 Dec, 19 Dec +2');
});
