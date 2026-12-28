import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePaginationMeta,
  paginateRows,
  toggleColumnVisibility,
} from './tableControls.ts';

test('computePaginationMeta handles empty, standard, clamped, and all-size lists', () => {
  assert.deepEqual(computePaginationMeta(0, 3, 10), {
    page: 1,
    totalPages: 1,
    totalItems: 0,
    startIndex: 0,
    endIndex: 0,
    rangeStart: 0,
    rangeEnd: 0,
  });

  const mid = computePaginationMeta(53, 3, 25);
  assert.equal(mid.page, 3);
  assert.equal(mid.totalPages, 3);
  assert.equal(mid.rangeStart, 51);
  assert.equal(mid.rangeEnd, 53);

  const clamped = computePaginationMeta(53, 99, 25);
  assert.equal(clamped.page, 3);

  const all = computePaginationMeta(53, 2, 'all');
  assert.equal(all.page, 1);
  assert.equal(all.rangeStart, 1);
  assert.equal(all.rangeEnd, 53);
});

test('paginateRows slices rows accurately', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const page2 = paginateRows(rows, 2, 10);
  assert.deepEqual(page2.items, [11, 12]);
  assert.equal(page2.meta.rangeStart, 11);
  assert.equal(page2.meta.rangeEnd, 12);
});

test('toggleColumnVisibility prevents hiding every column', () => {
  const all = ['a', 'b'];
  const afterHideA = toggleColumnVisibility([], 'a', all);
  assert.deepEqual(afterHideA, ['a']);
  const afterHideB = toggleColumnVisibility(afterHideA, 'b', all);
  assert.deepEqual(afterHideB, ['a']);
  const afterShowA = toggleColumnVisibility(afterHideA, 'a', all);
  assert.deepEqual(afterShowA, []);
});
