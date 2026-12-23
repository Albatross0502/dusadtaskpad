import enDict from '../i18n/en.json';
import hiDict from '../i18n/hi.json';
import type { LanguageCode, NavGroupConfig, NavSubItemConfig, UserRole } from '../types/domain';

export const LANGUAGE_STORAGE_KEY = 'dusad_taskpad_lang_v1';

type DictNode = string | { [key: string]: DictNode };

const DICTIONARIES: Record<LanguageCode, DictNode> = {
  en: enDict as DictNode,
  hi: hiDict as DictNode,
};

export function normalizeLanguageCode(value: unknown): LanguageCode {
  return value === 'hi' ? 'hi' : 'en';
}

export function loadSavedLanguage(): LanguageCode {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'en';
  }
  try {
    return normalizeLanguageCode(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

export function saveLanguage(language: LanguageCode): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Browser storage may be unavailable or restricted in private browsing.
  }
}

function lookupPath(dict: DictNode, key: string): string | undefined {
  const parts = key.split('.');
  let current: DictNode | undefined = dict;
  for (const part of parts) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : `{${name}}`
  );
}

/**
 * Resolve a dot-path translation key for the active language, falling back to English
 * and finally the raw key so UI labels never render blank or throw.
 */
export function translate(
  language: LanguageCode,
  key: string,
  vars?: Record<string, string | number>
): string {
  const resolved =
    lookupPath(DICTIONARIES[language], key) ??
    lookupPath(DICTIONARIES.en, key) ??
    key;
  return interpolate(resolved, vars);
}

export function getNavGroupLabel(language: LanguageCode, group: Pick<NavGroupConfig, 'id' | 'label'>): string {
  const key = `navGroups.${group.id}`;
  const resolved =
    lookupPath(DICTIONARIES[language], key) ??
    lookupPath(DICTIONARIES.en, key);
  return resolved ?? group.label;
}

export function getNavItemLabel(language: LanguageCode, item: Pick<NavSubItemConfig, 'id' | 'label'>): string {
  const key = `navItems.${item.id}`;
  const resolved =
    lookupPath(DICTIONARIES[language], key) ??
    lookupPath(DICTIONARIES.en, key);
  return resolved ?? item.label;
}

export function getRoleLabel(language: LanguageCode, role: UserRole, fallback?: string): string {
  const key = `roles.${role}`;
  const resolved =
    lookupPath(DICTIONARIES[language], key) ??
    lookupPath(DICTIONARIES.en, key);
  return resolved ?? fallback ?? role;
}

export function translateLoginError(language: LanguageCode, message: string): string {
  const map: Record<string, string> = {
    'Email or account ID is required.': 'login.errors.emailRequired',
    'Enter a valid email address (for example: director@dusad-demo.local).':
      'login.errors.emailInvalid',
    'Password is required.': 'login.errors.passwordRequired',
    'Password must be at least 4 characters.': 'login.errors.passwordMin',
    'No demonstration account matches that email. Select a demo role below or check the email.':
      'login.errors.accountNotFound',
    'Incorrect demonstration password. Use "demo123" or click a quick-fill demo role.':
      'login.errors.passwordIncorrect',
    'Unable to sign in with those credentials.': 'login.errors.genericSignIn',
  };
  const key = map[message];
  return key ? translate(language, key) : message;
}

export function collectLeafKeys(node: DictNode, prefix = ''): string[] {
  if (typeof node === 'string') {
    return [prefix];
  }
  const keys: string[] = [];
  for (const [k, v] of Object.entries(node)) {
    const next = prefix ? `${prefix}.${k}` : k;
    keys.push(...collectLeafKeys(v, next));
  }
  return keys;
}

export function getDictionaryForLocale(language: LanguageCode): DictNode {
  return DICTIONARIES[language];
}

export function getTaskStatusLabel(language: LanguageCode, status: string): string {
  const key = `taskMeta.status.${status}`;
  return lookupPath(DICTIONARIES[language], key) ?? lookupPath(DICTIONARIES.en, key) ?? status;
}

export function getTaskPriorityLabel(language: LanguageCode, priority: string): string {
  const key = `taskMeta.priority.${priority}`;
  return lookupPath(DICTIONARIES[language], key) ?? lookupPath(DICTIONARIES.en, key) ?? priority;
}

export function getTaskCategoryLabel(language: LanguageCode, category: string): string {
  const key = `taskMeta.category.${category}`;
  return lookupPath(DICTIONARIES[language], key) ?? lookupPath(DICTIONARIES.en, key) ?? category;
}

export function getRecurrenceFrequencyLabel(language: LanguageCode, frequency: string): string {
  const key = `taskMeta.frequency.${frequency}`;
  return lookupPath(DICTIONARIES[language], key) ?? lookupPath(DICTIONARIES.en, key) ?? frequency;
}
