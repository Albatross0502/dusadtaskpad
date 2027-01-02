import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS } from '../../lib/firebase/authAccountsHelpers';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  testConnection,
  type FirebaseConnectionCheckResult,
} from '../../lib/firebase/config';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

/**
 * Honest live readiness card for the Firebase + Google Sheets + Google Drive migration.
 * Works immediately without requiring Gmail / Google Workspace sign-in.
 */
export function FirebaseMigrationStatusCard() {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<FirebaseConnectionCheckResult | null>(null);

  async function handleTestConnection() {
    setTesting(true);
    try {
      const check = await testConnection();
      setResult(check);
    } finally {
      setTesting(false);
    }
  }

  const checklist = [
    {
      label: 'Firestore Database & Security Rules deployed',
      state: 'done' as const,
      detail: `Project ${FIREBASE_PROJECT_ID} · Option A zero plaintext passwords`,
    },
    {
      label: 'Sole authorized Super Admin / Sheet-owner email',
      state: 'done' as const,
      detail: AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS.join(', '),
    },
    {
      label: 'Google Sheets Register & Drive Upload clients built',
      state: 'pending' as const,
      detail: 'Ready — awaiting your Google sign-in under hardikgautam.2002@gmail.com',
    },
    {
      label: 'Firebase Email/Password sign-in provider',
      state: 'pending' as const,
      detail: 'Toggle ON in Firebase Console → Authentication → Sign-in method',
    },
    {
      label: 'Gmail notifications',
      state: 'paused' as const,
      detail: 'Paused by your request until Google account switch is complete',
    },
  ];

  return (
    <Surface className="relative overflow-hidden p-5">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Migration Readiness · Firebase &amp; Workspace
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <Flame className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
            Firebase Backend Foundation (Active)
          </h3>
          <p className="mt-1 text-xs text-sage-700">
            Cloud Firestore is provisioned with strict Option A security rules. You can test live
            Firestore reachability right now without signing in to Gmail.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} aria-hidden="true" />}
          onClick={() => void handleTestConnection()}
          disabled={testing}
        >
          {testing ? 'Checking…' : 'Test Firestore'}
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-sage-500/55 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="text-[11px] text-sage-700">Firebase Project</p>
          <p className="mt-1 font-mono font-semibold text-sage-900">{FIREBASE_PROJECT_ID}</p>
        </div>
        <div className="rounded-lg border border-sage-500/55 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="text-[11px] text-sage-700">Named Database ID</p>
          <p className="mt-1 truncate font-mono text-[11px] font-semibold text-sage-900" title={FIRESTORE_DATABASE_ID}>
            {FIRESTORE_DATABASE_ID}
          </p>
        </div>
        <div className="rounded-lg border border-sage-500/55 bg-sage-100/70 px-3.5 py-2.5 text-xs">
          <p className="text-[11px] text-sage-700">Password Policy</p>
          <p className="mt-1 flex items-center gap-1 font-semibold text-dusad-green-800">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Option A (No Plaintext)
          </p>
        </div>
      </div>

      {result && (
        <div
          role={result.connected ? 'status' : 'alert'}
          className={`mt-3 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            result.connected
              ? 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
              : 'border-status-danger/30 bg-status-danger/8 text-status-danger'
          }`}
        >
          {result.connected ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{result.message}</span>
        </div>
      )}

      <ul className="mt-4 divide-y divide-sage-500/35 rounded-lg border border-sage-500/45 bg-white/70">
        {checklist.map((item) => (
          <li key={item.label} className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs">
            {item.state === 'done' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
            ) : (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-sage-900">{item.label}</p>
              <p className="mt-0.5 text-[11px] text-sage-700">{item.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </Surface>
  );
}
