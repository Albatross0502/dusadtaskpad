import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  Flame,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import { AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS } from '../../lib/firebase/authAccountsHelpers';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  testConnection,
  type FirebaseConnectionCheckResult,
} from '../../lib/firebase/config';
import {
  isFirebaseSessionVerified,
  runFirestoreStagingProbe,
  seedInitialWorkspaceToFirestore,
  type FirestoreStagingProbeResult,
} from '../../lib/firebase/workspaceSync';
import type { DemoDataset } from '../../types/domain';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';

interface FirebaseMigrationStatusCardProps {
  dataset?: DemoDataset;
}

/**
 * Phase 4 Firebase Setup, Live Collection Probe & Staging Seed Card.
 * Honest about authentication status and never fabricates remote counts.
 */
export function FirebaseMigrationStatusCard({ dataset }: FirebaseMigrationStatusCardProps) {
  const [testing, setTesting] = useState(false);
  const [probing, setProbing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const [result, setResult] = useState<FirebaseConnectionCheckResult | null>(null);
  const [probeResult, setProbeResult] = useState<FirestoreStagingProbeResult | null>(null);
  const [seedNotice, setSeedNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const firebaseVerified = isFirebaseSessionVerified();

  async function handleTestConnection() {
    setTesting(true);
    try {
      const check = await testConnection();
      setResult(check);
    } finally {
      setTesting(false);
    }
  }

  async function handleRunStagingProbe() {
    setProbing(true);
    try {
      const probe = await runFirestoreStagingProbe();
      setProbeResult(probe);
    } finally {
      setProbing(false);
    }
  }

  async function handleConfirmSeed() {
    if (!dataset) return;
    setConfirmSeedOpen(false);
    setSeeding(true);
    setSeedNotice(null);
    try {
      const seeded = await seedInitialWorkspaceToFirestore(dataset);
      setSeedNotice({
        ok: true,
        message: `Staging seed complete: ${seeded.seededDepartments} departments, ${seeded.seededEmployees} employees${
          seeded.settingsSeeded ? ', and global settings' : ''
        } written to Cloud Firestore.`,
      });
      const probe = await runFirestoreStagingProbe();
      setProbeResult(probe);
    } catch (error) {
      setSeedNotice({
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to seed staging data.',
      });
    } finally {
      setSeeding(false);
    }
  }

  const checklist = [
    {
      label: 'Firestore Database, 28 Collections & 8 Composite Indexes',
      state: 'done' as const,
      detail: `Project ${FIREBASE_PROJECT_ID} · Deployed schema verified in firebase-blueprint.json & firestore.indexes.json`,
    },
    {
      label: 'Option A Security Rules Deployed (Zero Plaintext Passwords)',
      state: 'done' as const,
      detail: 'Default-deny ruleset · ESLint clean · Strict field allowlists · Clean Firebase-only schema',
    },
    {
      label: 'Authorized Super Admin Gmail',
      state: 'done' as const,
      detail: AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS.join(', '),
    },
    {
      label: 'Protected Server Auth & Account Management APIs',
      state: 'done' as const,
      detail: 'Salted scrypt hashing, session revocation, lockout, and login audit logs active on server',
    },
    {
      label: 'Google Sheets Register & Google Drive File Clients',
      state: 'pending' as const,
      detail: 'Built and validated — awaiting Google OAuth / service account credentials',
    },
    {
      label: 'Gmail & WhatsApp Notifications',
      state: 'paused' as const,
      detail: 'Paused until company messaging credentials are connected',
    },
  ];

  return (
    <Surface className="relative overflow-hidden p-5">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Phase 4 · Firebase Foundation &amp; Staging Verification
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <Flame className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
            Firebase Backend Setup (Active)
          </h3>
          <p className="mt-1 text-xs text-sage-700">
            Cloud Firestore is provisioned with strict Option A security rules. Test reachability anytime;
            sign in with your verified Super Admin Gmail to inspect live collections or seed staging records.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void handleTestConnection()}
            disabled={testing}
          >
            {testing ? 'Checking…' : 'Test Firestore'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Database className={`h-3.5 w-3.5 ${probing ? 'animate-pulse' : ''}`} aria-hidden="true" />}
            onClick={() => void handleRunStagingProbe()}
            disabled={probing}
          >
            {probing ? 'Reading…' : 'Verify Collections'}
          </Button>
          {dataset && (
            <Button
              variant="primary"
              size="sm"
              icon={<UploadCloud className={`h-3.5 w-3.5 ${seeding ? 'animate-pulse' : ''}`} aria-hidden="true" />}
              onClick={() => setConfirmSeedOpen(true)}
              disabled={seeding || !firebaseVerified}
              title={
                firebaseVerified
                  ? 'Write up to 10 sample departments, 10 employees, and default settings into Firestore'
                  : 'Sign in with verified Super Admin Gmail first'
              }
            >
              {seeding ? 'Seeding…' : 'Seed Staging Data'}
            </Button>
          )}
        </div>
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

      {probeResult && (
        <div
          role={probeResult.ok ? 'status' : 'alert'}
          className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
            probeResult.ok
              ? 'border-dusad-green-700/30 bg-dusad-green-100/60 text-dusad-green-900'
              : 'border-dusad-warm-500/40 bg-brand-orange-soft text-[#7A3B08]'
          }`}
        >
          <p className="font-semibold">{probeResult.message}</p>
          {probeResult.ok && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <span>Departments: <strong>{probeResult.counts.departments}</strong></span>
              <span>Employees: <strong>{probeResult.counts.employees}</strong></span>
              <span>Tasks: <strong>{probeResult.counts.tasks}</strong></span>
              <span>Activity Logs: <strong>{probeResult.counts.activityLogs}</strong></span>
              <span>Settings: <strong>{probeResult.counts.settingsExists ? 'Ready' : 'Not seeded'}</strong></span>
            </div>
          )}
        </div>
      )}

      {seedNotice && (
        <div
          role={seedNotice.ok ? 'status' : 'alert'}
          className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
            seedNotice.ok
              ? 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
              : 'border-status-danger/30 bg-status-danger/8 text-status-danger'
          }`}
        >
          {seedNotice.message}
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

      <ConfirmDialog
        open={confirmSeedOpen}
        title="Seed Staging Data to Cloud Firestore?"
        description="This safely writes up to 10 sample departments, 10 employees (without passwords), and default system settings into Cloud Firestore so you can verify live reads and security rules."
        confirmLabel="Seed Staging Data"
        onConfirm={() => void handleConfirmSeed()}
        onClose={() => setConfirmSeedOpen(false)}
      />
    </Surface>
  );
}
