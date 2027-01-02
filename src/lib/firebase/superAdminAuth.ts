import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import type { DemoUser } from '../../types/domain';
import { auth } from './config';

/**
 * Sole authorised Super Admin Gmail account.
 * Must be a verified @gmail.com address.
 */
export const SUPER_ADMIN_GMAIL = 'hardikgautam.2002@gmail.com';

export interface SuperAdminGmailCheckResult {
  allowed: boolean;
  reason?: string;
  normalizedEmail: string;
}

/**
 * Strictly enforces @gmail.com-only Super Admin access for the sole owner account.
 */
export function isAuthorizedSuperAdminGmail(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): SuperAdminGmailCheckResult {
  const normalized = (email ?? '').trim().toLowerCase();
  if (!normalized) {
    return {
      allowed: false,
      normalizedEmail: '',
      reason: 'No email address was returned by Google Sign-In.',
    };
  }
  if (!normalized.endsWith('@gmail.com')) {
    return {
      allowed: false,
      normalizedEmail: normalized,
      reason: 'Super Admin Google Sign-In allows only a @gmail.com account.',
    };
  }
  if (!emailVerified) {
    return {
      allowed: false,
      normalizedEmail: normalized,
      reason: 'Your Gmail address must be verified before signing in as Super Admin.',
    };
  }
  if (normalized !== SUPER_ADMIN_GMAIL) {
    return {
      allowed: false,
      normalizedEmail: normalized,
      reason: `Access denied for ${normalized}. Only the authorised Super Admin Gmail (${SUPER_ADMIN_GMAIL}) can sign in directly.`,
    };
  }
  return {
    allowed: true,
    normalizedEmail: normalized,
  };
}

/**
 * Maps the verified Super Admin Firebase user to the workspace Super Admin profile.
 * Reuses id `demo-admin` so every existing permission, dashboard, approval queue,
 * settings screen, audit log, and employee linkage works seamlessly.
 */
export function buildSuperAdminUserFromFirebase(firebaseUser: Pick<User, 'email' | 'displayName'>): DemoUser {
  const displayName = firebaseUser.displayName?.trim() || 'Hardik Gautam';
  return {
    id: 'demo-admin',
    name: displayName,
    email: SUPER_ADMIN_GMAIL,
    password: '',
    role: 'super_admin',
    roleLabel: 'Super Administrator',
    designation: 'Super Administrator (Owner)',
    department: 'Administration',
    initials: 'HG',
  };
}

export interface GmailSignInResult {
  ok: boolean;
  user?: DemoUser;
  error?: string;
}

export async function signInSuperAdminWithGmail(): Promise<GmailSignInResult> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account',
      login_hint: SUPER_ADMIN_GMAIL,
    });
    const credential = await signInWithPopup(auth, provider);
    const check = isAuthorizedSuperAdminGmail(
      credential.user.email,
      credential.user.emailVerified
    );
    if (!check.allowed) {
      await signOut(auth).catch(() => undefined);
      return {
        ok: false,
        error: check.reason ?? 'This Google account is not authorised as Super Admin.',
      };
    }
    return {
      ok: true,
      user: buildSuperAdminUserFromFirebase(credential.user),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Gmail sign-in window was closed before completing.' };
    }
    if (code === 'auth/popup-blocked') {
      return {
        ok: false,
        error: 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.',
      };
    }
    if (code === 'auth/unauthorized-domain') {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'this preview domain';
      return {
        ok: false,
        error: `Domain "${host}" is not yet authorized in Firebase Auth. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, or complete Firebase setup in AI Studio.`,
      };
    }
    const msg = err instanceof Error ? err.message : 'Unable to complete Gmail sign-in.';
    return { ok: false, error: msg };
  }
}

export async function signOutFirebaseSuperAdmin(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Safe no-op when not signed in via Firebase
  }
}
