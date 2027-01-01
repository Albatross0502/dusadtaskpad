/**
 * DUSAD TASKPAD — Supabase Public Config Validation (Phase 1)
 *
 * Reads only safe client-side variables (`VITE_SUPABASE_URL` and
 * `VITE_SUPABASE_ANON_KEY`). Never accepts or logs `service_role` keys.
 * Falls back cleanly to `local_browser` mode until live credentials exist.
 */

import type { SupabaseConnectionStatus, SupabasePublicConfig } from './types';

const DEFAULT_AWAITING_ITEMS: string[] = [
  'Live Supabase project URL & public anon key',
  'Applied SQL migrations (0001_initial_schema.sql, 0002_rls_and_storage_policies.sql)',
  'Supabase Auth user accounts linked to employees table',
  'Private task-attachments Storage bucket verification',
  'Deployed Edge Functions with server-side secrets',
];

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes('your-project') ||
    lower.includes('your_anon_key') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  );
}

/**
 * Pure, testable validator for public Supabase browser configuration.
 */
export function evaluateSupabaseConfig(
  rawEnv: Record<string, string | undefined>
): { config: SupabasePublicConfig | null; status: SupabaseConnectionStatus } {
  const url = (rawEnv.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (rawEnv.VITE_SUPABASE_ANON_KEY ?? '').trim();

  if (!url && !anonKey) {
    return {
      config: null,
      status: {
        mode: 'local_browser',
        configured: false,
        message: 'Running in browser-local mode. Supabase architecture is prepared and awaiting live project credentials.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  if (!url || !anonKey) {
    return {
      config: null,
      status: {
        mode: 'invalid_config',
        configured: false,
        message: 'Incomplete Supabase configuration: both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  if (isPlaceholderValue(url) || isPlaceholderValue(anonKey)) {
    return {
      config: null,
      status: {
        mode: 'invalid_config',
        configured: false,
        message: 'Supabase configuration contains placeholder values. Supply real project credentials in Phase 7.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  // Block accidental use of a service_role JWT or secret prefix in client env
  if (/^sb_secret_/i.test(anonKey) || /service_role/i.test(anonKey)) {
    return {
      config: null,
      status: {
        mode: 'invalid_config',
        configured: false,
        message: 'Refused unsafe key in browser config: only the public anon key may be used in VITE_SUPABASE_ANON_KEY.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return {
      config: null,
      status: {
        mode: 'invalid_config',
        configured: false,
        message: 'VITE_SUPABASE_URL is not a valid URL.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  if (parsedUrl.protocol !== 'https:') {
    return {
      config: null,
      status: {
        mode: 'invalid_config',
        configured: false,
        message: 'VITE_SUPABASE_URL must use HTTPS.',
        awaitingItems: [...DEFAULT_AWAITING_ITEMS],
      },
    };
  }

  return {
    config: { url: parsedUrl.origin, anonKey },
    status: {
      mode: 'supabase_ready',
      configured: true,
      message: 'Public Supabase configuration is valid. Live client wiring activates in Phase 7.',
      awaitingItems: DEFAULT_AWAITING_ITEMS.slice(1),
    },
  };
}

export function readBrowserSupabaseEnv(): Record<string, string | undefined> {
  try {
    return {
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
    };
  } catch {
    return {};
  }
}
