import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeFileAudit,
  summarizePhases,
  filterPhases,
  validateSampleTaskTitle,
  countTotalSubModules,
} from './foundation';
import {
  EXISTING_PROJECT_AUDIT,
  NAVIGATION_MODULE_AUDIT,
  PHASE_ROADMAP,
} from '../constants/foundation';

test('summarizeFileAudit counts present and missing items accurately', () => {
  const summary = summarizeFileAudit(EXISTING_PROJECT_AUDIT);
  assert.equal(summary.total, EXISTING_PROJECT_AUDIT.length);
  assert.equal(summary.present + summary.missing, summary.total);
  assert.equal(summary.missing, 3);
});

test('summarizePhases reflects only Phase F1 complete', () => {
  const summary = summarizePhases(PHASE_ROADMAP);
  assert.equal(summary.total, 16);
  assert.equal(summary.complete, 1);
  assert.equal(summary.queued, 15);
  assert.equal(summary.percentComplete, 6);
});

test('filterPhases returns matching status slices', () => {
  assert.equal(filterPhases(PHASE_ROADMAP, 'all').length, 16);
  assert.equal(filterPhases(PHASE_ROADMAP, 'complete').length, 1);
  assert.equal(filterPhases(PHASE_ROADMAP, 'complete')[0].code, 'F1');
  assert.equal(filterPhases(PHASE_ROADMAP, 'queued').length, 15);
});

test('validateSampleTaskTitle enforces non-empty and length bounds', () => {
  assert.equal(validateSampleTaskTitle(''), 'Task title is required.');
  assert.equal(validateSampleTaskTitle('   '), 'Task title is required.');
  assert.equal(validateSampleTaskTitle('Fix'), 'Task title must be at least 5 characters.');
  assert.equal(validateSampleTaskTitle('x'.repeat(121)), 'Task title must not exceed 120 characters.');
  assert.equal(validateSampleTaskTitle('Review GST filing summary'), null);
});

test('countTotalSubModules sums navigation sub-items correctly', () => {
  assert.equal(NAVIGATION_MODULE_AUDIT.length, 13);
  const total = countTotalSubModules(NAVIGATION_MODULE_AUDIT);
  assert.ok(total > 40);
});
