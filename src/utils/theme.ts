export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'dusad-taskpad-theme';

export function resolveInitialTheme(stored: string | null | undefined, prefersDark = false): AppTheme {
  if (stored === 'dark' || stored === 'light') {
    return stored;
  }
  return prefersDark ? 'dark' : 'light';
}

export function toggleThemeValue(current: AppTheme): AppTheme {
  return current === 'dark' ? 'light' : 'dark';
}
