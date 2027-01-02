/**
 * Client-side Google Workspace authentication reusing the existing Firebase Auth
 * instance (never calls initializeApp again).
 *
 * Security invariants:
 * - Access token cached strictly IN MEMORY (never localStorage or sessionStorage).
 * - Token cleared automatically on sign-out via onAuthStateChanged.
 * - Restricted to approved bootstrap admin emails (Option A decision).
 */

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { isAuthorizedBootstrapAdminEmail } from '../firebase/authAccountsHelpers';
import { auth } from '../firebase/config';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

let isSigningIn = false;
let cachedAccessToken: string | null = null;

function createWorkspaceProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export function initWorkspaceAuthListener(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken && user.emailVerified && isAuthorizedBootstrapAdminEmail(user.email)) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) {
        cachedAccessToken = null;
      }
      onAuthCleared?.();
    }
  });
}

export async function signInGoogleWorkspaceAdmin(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const provider = createWorkspaceProvider();
    const result = await signInWithPopup(auth, provider);
    if (!result.user.emailVerified || !isAuthorizedBootstrapAdminEmail(result.user.email)) {
      cachedAccessToken = null;
      await signOut(auth);
      throw new Error(
        'Only the authorised DUSAD TASKPAD admin account (hardikgautam.2002@gmail.com) can connect the private employee register.'
      );
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return an access token. Please allow pop-ups and try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}
