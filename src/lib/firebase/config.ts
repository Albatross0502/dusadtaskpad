import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

const PROVISIONED_FIRESTORE_DATABASE_ID =
  'ai-studio-dusadtaskpad-a036c94a-d60c-4df3-99b7-159a9913479e';

const configWithOptionalDbId = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID =
  configWithOptionalDbId.firestoreDatabaseId ||
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIRESTORE_DATABASE_ID) ||
  PROVISIONED_FIRESTORE_DATABASE_ID;

const existingApps = getApps();
export const firebaseApp: FirebaseApp =
  existingApps.length > 0 ? existingApps[0] : initializeApp(firebaseConfig);

/* CRITICAL: Always pass explicit firestoreDatabaseId rather than relying on (default). */
export const db: Firestore = getFirestore(firebaseApp, FIRESTORE_DATABASE_ID);
export const auth: Auth = getAuth(firebaseApp);

export interface FirebaseConnectionCheckResult {
  connected: boolean;
  offline: boolean;
  projectId: string;
  databaseId: string;
  message: string;
}

/**
 * Startup connectivity check against `test/connection` using `getDocFromServer`.
 * Never leaks secrets or falsely reports offline errors as connected.
 */
export async function testConnection(): Promise<FirebaseConnectionCheckResult> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      connected: true,
      offline: false,
      projectId: firebaseConfig.projectId,
      databaseId: FIRESTORE_DATABASE_ID,
      message: 'Connected to Cloud Firestore.',
    };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    const isOffline = rawMsg.toLowerCase().includes('the client is offline');
    const isPermissionDenied = rawMsg.toLowerCase().includes('permission');
    if (isOffline) {
      console.error('Please check your Firebase configuration.');
      return {
        connected: false,
        offline: true,
        projectId: firebaseConfig.projectId,
        databaseId: FIRESTORE_DATABASE_ID,
        message: 'Firebase client is offline. Check network or Firebase configuration.',
      };
    }
    if (isPermissionDenied) {
      // Server was reachable and enforced Security Rules (normal before user signs in)
      return {
        connected: true,
        offline: false,
        projectId: firebaseConfig.projectId,
        databaseId: FIRESTORE_DATABASE_ID,
        message: 'Firestore server reachable (sign-in required for protected reads).',
      };
    }
    return {
      connected: false,
      offline: false,
      projectId: firebaseConfig.projectId,
      databaseId: FIRESTORE_DATABASE_ID,
      message: 'Unable to verify Firestore connection.',
    };
  }
}
