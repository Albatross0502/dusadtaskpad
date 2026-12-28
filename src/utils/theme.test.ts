import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveInitialTheme, toggleThemeValue } from './theme';

test('resolveInitialTheme honors valid saved preference and falls back safely', () => {
  assert.equal(resolveInitialTheme('dark', false), 'dark');
  assert.equal(resolveInitialTheme('light', true), 'light');
  assert.equal(resolveInitialTheme(null, true), 'dark');
  assert.equal(resolveInitialTheme(null, false), 'light');
  assert.equal(resolveInitialTheme('invalid', false), 'light');
});

test('toggleThemeValue alternates cleanly between light and dark', () => {
  assert.equal(toggleThemeValue('light'), 'dark');
  assert.equal(toggleThemeValue('dark'), 'light');
});
