/**
 * DUSAD TASKPAD — Live Supabase Client Adapter (Phase 7)
 *
 * Uses only public browser-safe variables (`VITE_SUPABASE_URL` and
 * `VITE_SUPABASE_ANON_KEY` / `sb_publishable_...`). Fails closed to
 * `local_browser` mode whenever credentials are absent or invalid.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { evaluateSupabaseConfig, readBrowserSupabaseEnv } from './config';
import type { SupabaseConnectionStatus } from './types';

let cachedClient: SupabaseClient | null = null;
let cachedUrl: string | null = null;

export function getSupabaseConnectionStatus(): SupabaseConnectionStatus {
  const { status } = evaluateSupabaseConfig(readBrowserSupabaseEnv());
  if (status.configured) {
    return {
      ...status,
      message: 'Connected to live Supabase project. Real Supabase Auth & RLS database checks are active.',
      awaitingItems: [
        'Provision real employee accounts in Supabase Auth and link public.employees.auth_user_id',
        'Upload authoritative company Excel/CSV master workbooks via Master Data Import',
        'Verify multi-role RLS isolation with real staff logins',
      ],
    };
  }
  return status;
}

export function isSupabaseClientEnabled(): boolean {
  return evaluateSupabaseConfig(readBrowserSupabaseEnv()).status.configured;
}

export function getSupabaseClient(): SupabaseClient | null {
  const { config, status } = evaluateSupabaseConfig(readBrowserSupabaseEnv());
  if (!config || !status.configured) {
    return null;
  }
  if (cachedClient && cachedUrl === config.url) {
    return cachedClient;
  }
  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedUrl = config.url;
  return cachedClient;
}

export interface SupabaseHealthCheckResult {
  reachable: boolean;
  statusCode: number | null;
  latencyMs: number;
  projectUrl: string | null;
  authVersion?: string;
  message: string;
}

/**
 * Lightweight public health ping against Supabase GoTrue (`/auth/v1/health`).
 * Never requires or leaks privileged credentials.
 */
export async function checkSupabaseConnectionHealth(): Promise<SupabaseHealthCheckResult> {
  const { config, status } = evaluateSupabaseConfig(readBrowserSupabaseEnv());
  if (!config || !status.configured) {
    return {
      reachable: false,
      statusCode: null,
      latencyMs: 0,
      projectUrl: null,
      message: status.message,
    };
  }

  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch(`${config.url}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: config.anonKey },
    });
    const elapsed = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started
    );
    let authVersion: string | undefined;
    try {
      const json = (await res.json()) as { version?: string; name?: string };
      if (json.version) {
        authVersion = json.name ? `${json.name} ${json.version}` : json.version;
      }
    } catch {
      // ignore non-JSON body
    }
    return {
      reachable: res.ok,
      statusCode: res.status,
      latencyMs: elapsed,
      projectUrl: config.url,
      authVersion,
      message: res.ok
        ? `Supabase Auth & API reachable (${elapsed} ms).`
        : `Supabase responded with HTTP ${res.status}.`,
    };
  } catch (err) {
    const elapsed = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started
    );
    return {
      reachable: false,
      statusCode: null,
      latencyMs: elapsed,
      projectUrl: config.url,
      message: err instanceof Error ? err.message : 'Network error reaching Supabase.',
    };
  }
}
