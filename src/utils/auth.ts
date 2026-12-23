import type { DemoUser, SessionRecord } from '../types/domain';
import { DEMO_USERS } from '../constants/demoUsers';

export const SESSION_STORAGE_KEY = 'dusad_taskpad_demo_session_v1';

export interface LoginValidationErrors {
  email?: string;
  password?: string;
}

export interface AuthAttemptResult {
  user: DemoUser | null;
  error: string | null;
}

export function validateLoginInputs(email: string, password: string): LoginValidationErrors {
  const errors: LoginValidationErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.email = 'Email or account ID is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address (for example: director@dusad-demo.local).';
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 4) {
    errors.password = 'Password must be at least 4 characters.';
  }

  return errors;
}

export function authenticateDemoUser(email: string, password: string): AuthAttemptResult {
  const normalized = email.trim().toLowerCase();
  const matched = DEMO_USERS.find((user) => user.email.toLowerCase() === normalized);

  if (!matched) {
    return {
      user: null,
      error: 'No demonstration account matches that email. Select a demo role below or check the email.',
    };
  }

  if (matched.password !== password) {
    return {
      user: null,
      error: 'Incorrect demonstration password. Use "demo123" or click a quick-fill demo role.',
    };
  }

  return {
    user: matched,
    error: null,
  };
}

export function loadSavedSession(): DemoUser | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SessionRecord> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.rememberMe || !parsed.userId) {
      return null;
    }
    return DEMO_USERS.find((u) => u.id === parsed.userId) ?? null;
  } catch {
    return null;
  }
}

export function saveSession(user: DemoUser, rememberMe: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    if (!rememberMe) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const record: SessionRecord = {
      userId: user.id,
      rememberMe: true,
      signedInAt: new Date().toISOString(),
    };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Browser storage may be unavailable or restricted in private browsing.
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors on sign-out.
  }
}
