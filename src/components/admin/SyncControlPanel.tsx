import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ALLOWED_IMPORT_FIELDS,
  BLOCKED_IMPORT_FIELDS,
  DELETION_POLICY_RULES,
  clearSyncedQueueItems,
  parseDelimitedSheetText,
  planSheetsToWebsiteImport,
  resetFailedItemForRetry,
  saveSyncQueue,
  summarizeSyncQueue,
  type SheetsToWebsiteImportPlan,
  type SyncQueueItem,
} from '../../lib/google/syncEngine';
import type { EmployeeRecord } from '../../types/domain';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';

interface SyncControlPanelProps {
  employees: EmployeeRecord[];
  queue: SyncQueueItem[];
  onQueueChange: (next: SyncQueueItem[]) => void;
  onApplyApprovedNameUpdates?: (
    updates: Array<{ employeeRecordId: string; newName: string }>
  ) => void;
}

const EVENT_LABELS: Record<SyncQueueItem['eventType'], string> = {
  employee_created: 'Employee Created',
  employee_updated: 'Employee Updated',
  password_status_updated: 'Password Status Updated',
  employee_archived: 'Employee Archived (Soft)',
  employee_restored: 'Employee Restored',
  task_report_updated: 'Task Report Updated',
};

/**
 * Phase 8 Admin Control Panel — Two-Way Sync Queue, Deletion Safety Rules,
 * and Offline-Capable Sheets -> Website Safe Import Checker.
 * Works immediately without Gmail or live Google sign-in.
 */
export function SyncControlPanel({
  employees,
  queue,
  onQueueChange,
  onApplyApprovedNameUpdates,
}: SyncControlPanelProps) {
  const [pastedText, setPastedText] = useState('');
  const [importPlan, setImportPlan] = useState<SheetsToWebsiteImportPlan | null>(null);
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const summary = useMemo(() => summarizeSyncQueue(queue), [queue]);

  const dbRefs = useMemo(
    () =>
      employees.map((emp) => ({
        id: emp.id,
        employeeCode: emp.employeeCode || emp.id,
        name: emp.name,
        loginId: emp.loginId || emp.employeeCode || emp.id,
        role: emp.role,
        active: emp.active,
      })),
    [employees]
  );

  function handleRetryItem(itemId: string) {
    const next = resetFailedItemForRetry(queue, itemId);
    saveSyncQueue(next);
    onQueueChange(next);
    setStatusMessage('Marked failed sync event for retry.');
  }

  function handleClearSynced() {
    const next = clearSyncedQueueItems(queue);
    saveSyncQueue(next);
    onQueueChange(next);
    setStatusMessage('Cleared completed sync history items.');
  }

  function handlePreviewImport() {
    setStatusMessage(null);
    const rows = parseDelimitedSheetText(pastedText);
    const plan = planSheetsToWebsiteImport(rows, dbRefs);
    setImportPlan(plan);
  }

  function handleConfirmApply() {
    setConfirmApplyOpen(false);
    if (!importPlan || importPlan.proposedChanges.length === 0) return;
    onApplyApprovedNameUpdates?.(
      importPlan.proposedChanges.map((c) => ({
        employeeRecordId: c.databaseEmployeeRecordId,
        newName: c.proposedValue,
      }))
    );
    setStatusMessage(
      `Applied ${importPlan.proposedChanges.length} approved Employee Name update(s). Zero roles, permissions, or accounts were deleted.`
    );
    setImportPlan(null);
    setPastedText('');
  }

  return (
    <Surface className="p-4 sm:p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ArrowLeftRight className="h-4.5 w-4.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-sage-900">
              Two-Way Sync Queue &amp; Deletion Safety Rules (Phase 8)
            </h2>
          </div>
          <p className="mt-1 text-xs text-sage-700">
            Idempotent event tracking between website, Firestore, and Google Sheets. Sheet edits
            can never delete accounts, alter permissions, or grant Super Admin access.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="rounded border border-sage-500/45 bg-sage-100/80 px-2 py-0.5 text-sage-900">
            Pending: {summary.pending}
          </span>
          <span className="rounded border border-status-danger/30 bg-status-danger/8 px-2 py-0.5 text-status-danger">
            Failed: {summary.failed}
          </span>
          <span className="rounded border border-dusad-green-700/30 bg-dusad-green-100/70 px-2 py-0.5 text-dusad-green-800">
            Synced: {summary.synced}
          </span>
        </div>
      </div>

      {/* Deletion safety guarantees */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {DELETION_POLICY_RULES.map((rule) => (
          <div
            key={rule.id}
            className="rounded-lg border border-sage-500/40 bg-sage-50/75 px-3 py-2.5 text-xs"
          >
            <p className="flex items-center gap-1.5 font-semibold text-sage-900">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span>{rule.title}</span>
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-sage-700">{rule.rule}</p>
          </div>
        ))}
      </div>

      {/* Recent idempotent sync queue */}
      <div className="mt-4 rounded-lg border border-sage-500/45">
        <div className="flex items-center justify-between gap-2 border-b border-sage-500/40 bg-sage-100/80 px-3.5 py-2">
          <p className="text-xs font-semibold text-sage-900">
            Website → Sheets Event Queue ({queue.length})
          </p>
          {summary.synced > 0 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
              onClick={handleClearSynced}
            >
              Clear Synced
            </Button>
          )}
        </div>

        {queue.length === 0 ? (
          <p className="px-3.5 py-3 text-xs text-sage-700">
            No queued events yet. Creating, updating, activating, or deactivating accounts here
            automatically records idempotent Option A sync events (zero passwords).
          </p>
        ) : (
          <ul className="max-h-56 divide-y divide-sage-500/35 overflow-y-auto text-xs">
            {queue.slice(0, 15).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                <div className="min-w-0">
                  <p className="font-medium text-sage-900">
                    {EVENT_LABELS[item.eventType]} ·{' '}
                    <span className="font-mono text-[11px] text-sage-800">{item.entityLabel}</span>
                  </p>
                  <p className="text-[11px] text-sage-700">
                    {item.updatedAtIst}
                    {item.passwordStatus ? ` · Status: ${item.passwordStatus}` : ''}
                    {item.lastError ? ` · Error: ${item.lastError}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      item.status === 'synced'
                        ? 'border-dusad-green-700/30 bg-dusad-green-100/70 text-dusad-green-800'
                        : item.status === 'failed'
                        ? 'border-status-danger/30 bg-status-danger/8 text-status-danger'
                        : 'border-sage-500/45 bg-sage-100 text-sage-800'
                    }`}
                  >
                    {item.status}
                  </span>
                  {item.status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => handleRetryItem(item.id)}
                      className="inline-flex items-center gap-1 font-semibold text-dusad-green-700 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Offline Sheets -> Website Safe Import Validator */}
      <div className="mt-4 rounded-lg border border-sage-500/45 bg-sage-50/60 p-3.5">
        <p className="text-xs font-semibold text-sage-900">
          Sheets → Website Safe Import Preview (Offline Validator)
        </p>
        <p className="mt-0.5 text-[11px] text-sage-700">
          Allowed import field:{' '}
          <span className="font-semibold text-dusad-green-800">
            {ALLOWED_IMPORT_FIELDS.join(', ')}
          </span>
          . Blocked automatically:{' '}
          <span className="text-sage-900">{BLOCKED_IMPORT_FIELDS.join(', ')}</span>.
        </p>

        <textarea
          rows={4}
          value={pastedText}
          onChange={(e) => {
            setPastedText(e.target.value);
            setImportPlan(null);
          }}
          placeholder={'Paste rows copied from your Google Sheet (TSV or CSV):\nEmployee ID,Employee Name,Login ID,Password Status,Last Updated\nEMP001,Asha Sharma,DUSAD001,Temporary,2027-01-02 10:00:00 IST'}
          className="mt-2 w-full rounded-lg border border-sage-500/70 bg-white px-3 py-2 font-mono text-[11px] text-sage-900 placeholder:text-sage-600 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
        />

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handlePreviewImport}
            disabled={!pastedText.trim()}
          >
            Validate &amp; Preview Import
          </Button>
          {importPlan?.headerValid &&
            importPlan.proposedChanges.length > 0 &&
            onApplyApprovedNameUpdates && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setConfirmApplyOpen(true)}
              >
                Approve &amp; Apply {importPlan.proposedChanges.length} Name Update(s)
              </Button>
            )}
        </div>

        {statusMessage && (
          <div
            role="status"
            className="mt-2.5 flex items-start gap-2 rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/70 px-3 py-2 text-xs text-dusad-green-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        {importPlan && !importPlan.headerValid && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{importPlan.headerError}</span>
          </div>
        )}

        {importPlan && importPlan.headerValid && (
          <div className="mt-2.5 space-y-1.5 rounded-lg border border-sage-500/45 bg-white px-3 py-2.5 text-xs text-sage-800">
            <p className="font-semibold text-sage-900">
              Preview: {importPlan.proposedChanges.length} name update(s) ·{' '}
              {importPlan.unchangedCount} unchanged · {importPlan.rejectedRows.length} rejected ·{' '}
              {importPlan.missingFromSheet.length} missing from sheet (preserved in DB)
            </p>
            {importPlan.blockedExtraColumns.length > 0 && (
              <p className="text-[11px] font-medium text-dusad-warm-700">
                Ignored extra unauthorized column(s): {importPlan.blockedExtraColumns.join(', ')}
              </p>
            )}
            {importPlan.proposedChanges.map((change) => (
              <p key={`${change.employeeId}-${change.rowNumber}`} className="text-[11px] text-dusad-green-800">
                Row {change.rowNumber} ({change.employeeId}): "{change.currentValue}" → "{change.proposedValue}"
              </p>
            ))}
            {importPlan.rejectedRows.map((rej) => (
              <p key={`rej-${rej.rowNumber}-${rej.employeeId}`} className="text-[11px] text-status-danger">
                Row {rej.rowNumber} ({rej.employeeId}): {rej.reason}
              </p>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmApplyOpen}
        title="Apply approved Employee Name updates?"
        subtitle="Phase 8 Safe Import"
        description={`This updates ${importPlan?.proposedChanges.length ?? 0} employee display name(s) only. No roles, permissions, passwords, or accounts will be altered or deleted.`}
        confirmLabel="Apply Updates"
        tone="warning"
        onConfirm={handleConfirmApply}
        onClose={() => setConfirmApplyOpen(false)}
      />
    </Surface>
  );
}
