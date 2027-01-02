/**
 * DUSAD TASKPAD — Legacy Supabase Client Shim (Removed)
 *
 * Supabase has been removed from this website in favor of Firebase Auth
 * (Google Sign-In restricted to verified @gmail.com for Super Admin) and
 * Cloud Firestore. These stubs return disconnected/null safely so no
 * Supabase SDK or network calls are bundled or executed.
 */

export interface DisconnectedSupabaseStatus {
  configured: false;
  mode: 'local_browser';
  projectUrl: null;
  keyKind: 'none';
  message: string;
  missingVars: string[];
  awaitingItems: string[];
}

export function getSupabaseConnectionStatus(): DisconnectedSupabaseStatus {
  return {
    configured: false,
    mode: 'local_browser',
    projectUrl: null,
    keyKind: 'none',
    message: 'Supabase has been removed. This app uses Firebase Authentication and Cloud Firestore.',
    missingVars: [],
    awaitingItems: [],
  };
}

export function isSupabaseClientEnabled(): boolean {
  return false;
}

export interface LegacySupabaseClient {
  from: (table: string) => any;
  rpc: (fn: string, args?: Record<string, unknown>) => any;
  auth: any;
  storage: any;
}

export function getSupabaseClient(): LegacySupabaseClient | null {
  return null;
}

export interface SupabaseHealthCheckResult {
  reachable: boolean;
  statusCode: number | null;
  latencyMs: number;
  projectUrl: string | null;
  authVersion?: string;
  message: string;
}

export async function checkSupabaseConnectionHealth(): Promise<SupabaseHealthCheckResult> {
  return {
    reachable: false,
    statusCode: null,
    latencyMs: 0,
    projectUrl: null,
    message: 'Supabase has been removed. Firebase Authentication and Cloud Firestore are active.',
  };
}
