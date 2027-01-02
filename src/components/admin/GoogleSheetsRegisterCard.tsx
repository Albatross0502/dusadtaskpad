import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PasswordStatus } from '../../lib/firebase/authAccountsHelpers';
import {
  createPrivateEmployeeRegister,
  previewEmployeeSheetSync,
  syncEmployeesToRegister,
  type SheetSyncResult,
  type SpreadsheetMeta,
} from '../../lib/google/sheetsClient';
import type { EmployeeSyncSource, SheetSyncPlan } from '../../lib/google/sheetsHelpers';
import {
  getWorkspaceAccessToken,
  initWorkspaceAuthListener,
  signInGoogleWorkspaceAdmin,
  signOutGoogleWorkspace,
} from '../../lib/google/workspaceAuth';
import type { EmployeeRecord } from '../../types/domain';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';

interface GoogleSheetsRegisterCardProps {
  employees: EmployeeRecord[];
}

type SyncState = 'idle' | 'connecting' | 'previewing' | 'syncing' | 'synced' | 'error';

const SAVED_SHEET_ID_KEY = 'dusad_taskpad_employee_sheet_id_v1';

function extractSpreadsheetId(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  return trimmed;
}

function derivePasswordStatus(emp: EmployeeRecord): PasswordStatus {
  if (emp.mustChangePassword && emp.passwordChangedAt) return 'reset_pending';
  if (!emp.mustChangePassword && emp.passwordChangedAt) return 'changed_by_employee';
  return 'temporary';
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/**
 * Admin-only Private Google Sheets Employee Register (Phase 6, Option A).
 * Tracks strictly 5 non-password columns:
 *   Employee ID | Employee Name | Login ID | Password Status | Last Updated
 * OAuth access tokens stay strictly in memory (never persisted to browser storage).
 */
export function GoogleSheetsRegisterCard({ employees }: GoogleSheetsRegisterCardProps) {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [sheetInput, setSheetInput] = useState<string>(() => {
    try {
      return localStorage.getItem(SAVED_SHEET_ID_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [linkedMeta, setLinkedMeta] = useState<SpreadsheetMeta | null>(null);
  const [previewPlan, setPreviewPlan] = useState<SheetSyncPlan | null>(null);
  const [lastResult, setLastResult] = useState<SheetSyncResult | null>(null);
  const [state, setState] = useState<SyncState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<'create' | 'sync' | null>(null);

  const syncSources = useMemo<EmployeeSyncSource[]>(
    () =>
      employees.map((emp) => ({
        employeeCode: emp.employeeCode || emp.id,
        name: emp.name,
        loginId: emp.loginId || emp.employeeCode || emp.id,
        passwordStatus: derivePasswordStatus(emp),
      })),
    [employees]
  );

  useEffect(() => {
    return initWorkspaceAuthListener(
      (user) => {
        setAdminUser(user);
      },
      () => {
        setAdminUser(null);
      }
    );
  }, []);

  function persistSpreadsheetId(id: string) {
    setSheetInput(id);
    try {
      if (id) {
        localStorage.setItem(SAVED_SHEET_ID_KEY, id);
      } else {
        localStorage.removeItem(SAVED_SHEET_ID_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }

  async function handleConnectGoogle() {
    setErrorMessage(null);
    setState('connecting');
    try {
      const { user } = await signInGoogleWorkspaceAdmin();
      setAdminUser(user);
      setState('idle');
    } catch (err) {
      setState('error');
      setErrorMessage(err instanceof Error ? err.message : 'Unable to connect Google account.');
    }
  }

  async function handleDisconnectGoogle() {
    setErrorMessage(null);
    setPreviewPlan(null);
    setLinkedMeta(null);
    try {
      await signOutGoogleWorkspace();
    } finally {
      setAdminUser(null);
      setState('idle');
    }
  }

  async function handlePreviewSync() {
    const token = getWorkspaceAccessToken();
    const id = extractSpreadsheetId(sheetInput);
    if (!token) {
      setErrorMessage('Please sign in with Google first to preview changes.');
      setState('error');
      return;
    }
    if (!id) {
      setErrorMessage('Enter a Google Sheet URL or Spreadsheet ID, or create a new private register.');
      setState('error');
      return;
    }
    setErrorMessage(null);
    setState('previewing');
    try {
      const { meta, plan } = await previewEmployeeSheetSync(token, id, syncSources);
      persistSpreadsheetId(meta.spreadsheetId);
      setLinkedMeta(meta);
      setPreviewPlan(plan);
      if (!plan.headerValid) {
        setState('error');
        setErrorMessage(plan.headerError ?? 'Spreadsheet columns do not match the approved 5-column layout.');
        return;
      }
      setState('idle');
    } catch (err) {
      setState('error');
      setErrorMessage(err instanceof Error ? err.message : 'Could not inspect Google Sheet.');
    }
  }

  async function executeCreateRegister() {
    setPendingAction(null);
    const token = getWorkspaceAccessToken();
    if (!token) {
      setErrorMessage('Your Google session is not active. Please sign in again.');
      setState('error');
      return;
    }
    setErrorMessage(null);
    setState('syncing');
    try {
      const meta = await createPrivateEmployeeRegister(token);
      persistSpreadsheetId(meta.spreadsheetId);
      setLinkedMeta(meta);
      setPreviewPlan(null);
      const result = await syncEmployeesToRegister(token, meta.spreadsheetId, syncSources);
      setLastResult(result);
      setState('synced');
    } catch (err) {
      setState('error');
      setErrorMessage(err instanceof Error ? err.message : 'Could not create private Google Sheet.');
    }
  }

  async function executeSyncToRegister() {
    setPendingAction(null);
    const token = getWorkspaceAccessToken();
    const id = extractSpreadsheetId(sheetInput);
    if (!token) {
      setErrorMessage('Your Google session is not active. Please sign in again.');
      setState('error');
      return;
    }
    if (!id) {
      setErrorMessage('Provide a valid Google Sheet URL or Spreadsheet ID first.');
      setState('error');
      return;
    }
    setErrorMessage(null);
    setState('syncing');
    try {
      const result = await syncEmployeesToRegister(token, id, syncSources);
      persistSpreadsheetId(result.spreadsheetId);
      setLastResult(result);
      setPreviewPlan(null);
      setState('synced');
    } catch (err) {
      setState('error');
      setErrorMessage(err instanceof Error ? err.message : 'Sync to Google Sheet failed.');
    }
  }

  const activeSpreadsheetId = linkedMeta?.spreadsheetId || extractSpreadsheetId(sheetInput);
  const sheetUrl = activeSpreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(activeSpreadsheetId)}/edit`
    : null;
  const connected = Boolean(adminUser && getWorkspaceAccessToken());
  const isBusy = state === 'connecting' || state === 'previewing' || state === 'syncing';

  const statusText =
    state === 'syncing'
      ? 'Syncing...'
      : state === 'previewing'
      ? 'Checking sheet...'
      : state === 'synced'
      ? 'Synced'
      : state === 'error'
      ? 'Sync failed'
      : connected
      ? 'Connected'
      : 'Not connected';

  const statusTone =
    state === 'synced'
      ? 'text-dusad-green-800 bg-dusad-green-100/70 border-dusad-green-700/30'
      : state === 'error'
      ? 'text-status-danger bg-status-danger/8 border-status-danger/30'
      : connected
      ? 'text-dusad-green-800 bg-sage-100 border-sage-500/50'
      : 'text-sage-700 bg-sage-100/60 border-sage-500/40';

  return (
    <Surface className="p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-sage-900">
              Private Google Sheets Employee Register
            </h2>
            <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusTone}`}>
              {statusText}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-sage-700">
            Option A privacy-safe mirror with exactly 5 columns:{' '}
            <span className="font-medium text-sage-900">
              Employee ID, Employee Name, Login ID, Password Status, Last Updated
            </span>
            . Plaintext passwords are never written to Google Sheets.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!connected ? (
            <button
              type="button"
              onClick={() => void handleConnectGoogle()}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-lg border border-sage-500/70 bg-white px-3 py-1.5 text-xs font-semibold text-sage-900 shadow-xs transition hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <GoogleMark />
              {state === 'connecting' ? 'Connecting...' : 'Sign in with Google'}
            </button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleDisconnectGoogle()}
              disabled={isBusy}
            >
              Disconnect
            </Button>
          )}
        </div>
      </div>

      {connected && adminUser && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-500/40 bg-sage-50/70 px-3 py-2 text-xs text-sage-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <span>
              Signed in as <span className="font-semibold text-sage-900">{adminUser.email}</span> (access token kept in memory only).
            </span>
          </div>
          {sheetUrl && sheetUrl.startsWith('https://docs.google.com/') && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-dusad-green-700 hover:underline"
            >
              Open Sheet
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor="employee-register-sheet-id" className="block text-[11px] font-semibold text-sage-800">
            Linked Spreadsheet URL or ID
          </label>
          <input
            id="employee-register-sheet-id"
            type="text"
            value={sheetInput}
            onChange={(e) => {
              persistSpreadsheetId(e.target.value);
              setPreviewPlan(null);
            }}
            placeholder="Paste Google Sheet URL or ID, or create a new private register"
            className="mt-1 w-full rounded-lg border border-sage-500/70 bg-white px-3 py-2 text-xs text-sage-900 placeholder:text-sage-600 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${state === 'previewing' ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void handlePreviewSync()}
            disabled={!connected || isBusy}
          >
            Preview Sync
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setPendingAction('create')}
            disabled={!connected || isBusy}
          >
            New Register
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setPendingAction('sync')}
            disabled={!connected || isBusy || !extractSpreadsheetId(sheetInput)}
            loading={state === 'syncing'}
          >
            Sync {syncSources.length} Employees
          </Button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2.5 text-xs text-status-danger"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {connected && extractSpreadsheetId(sheetInput) && (
            <button
              type="button"
              onClick={() => void handlePreviewSync()}
              className="font-semibold underline hover:no-underline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {previewPlan && previewPlan.headerValid && (
        <div className="mt-3 rounded-lg border border-sage-500/50 bg-sage-50/70 px-3.5 py-2.5 text-xs text-sage-900">
          <p className="font-semibold">
            Preview ready{linkedMeta ? ` for "${linkedMeta.title}" (tab: ${linkedMeta.primarySheetTitle})` : ''}:
          </p>
          <p className="mt-1 text-sage-800">
            <span className="font-mono font-semibold">{previewPlan.appends.length}</span> new row(s) to add ·{' '}
            <span className="font-mono font-semibold">{previewPlan.updates.length}</span> row(s) to update in place ·{' '}
            <span className="font-mono font-semibold">{previewPlan.unchangedCount}</span> unchanged.
          </p>
          {previewPlan.duplicateIdsInSheet.length > 0 && (
            <p className="mt-1.5 font-medium text-dusad-warm-700">
              Duplicate Employee IDs detected in the sheet (preserved, not deleted):{' '}
              {previewPlan.duplicateIdsInSheet.join(', ')}
            </p>
          )}
        </div>
      )}

      {lastResult && state === 'synced' && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/70 px-3.5 py-2.5 text-xs text-dusad-green-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Synced to tab "{lastResult.tabName}" at {lastResult.syncedAtIst}.
            </p>
            <p className="mt-0.5">
              Added {lastResult.createdCount} · Updated {lastResult.updatedCount} · Unchanged {lastResult.unchangedCount}.
            </p>
            {lastResult.duplicateIdsInSheet.length > 0 && (
              <p className="mt-1 font-medium text-[#7A3B08]">
                Note: Duplicate Employee IDs already exist in the sheet ({lastResult.duplicateIdsInSheet.join(', ')}). Please review manually.
              </p>
            )}
          </div>
        </div>
      )}

      <p className="mt-3 text-[11px] text-sage-700">
        Important: Deleting or editing this Google Sheet never deletes employee accounts or task records in the DUSAD TASKPAD database.
      </p>

      <ConfirmDialog
        open={pendingAction === 'create'}
        title="Create private Employee Register?"
        subtitle="Google Sheets (Option A)"
        description={`This creates a new private Google Sheet in your connected Google account (${adminUser?.email ?? 'Admin'}) with the 5 approved columns (no passwords) and writes ${syncSources.length} employee record(s).`}
        confirmLabel="Create & Sync"
        tone="primary"
        loading={state === 'syncing'}
        onConfirm={() => void executeCreateRegister()}
        onClose={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction === 'sync'}
        title="Sync employees to Google Sheet?"
        subtitle="Confirm before updating sheet rows"
        description={`This updates matching rows by Employee ID and appends new employees for ${syncSources.length} record(s). Existing rows are updated in place without deleting any data, and zero passwords are written.`}
        confirmLabel="Confirm Sync"
        tone="warning"
        loading={state === 'syncing'}
        onConfirm={() => void executeSyncToRegister()}
        onClose={() => setPendingAction(null)}
      />
    </Surface>
  );
}
