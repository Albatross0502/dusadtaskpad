import { useEffect, useState } from 'react';
import { History, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { DepartmentRecord, UserRole } from '../../types/domain';
import type { SheetsDocsAuditLogItem } from '../../lib/google/sheetsDocsClient';
import {
  isValidGoogleResourceId,
  type SheetsDocsPolicyConfig,
} from '../../utils/sheetsDocsIntegration';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface SheetsDocsAccessPanelProps {
  policy: SheetsDocsPolicyConfig;
  departments: readonly DepartmentRecord[];
  auditLogs: readonly SheetsDocsAuditLogItem[];
  canEditPolicy: boolean;
  onSavePolicy: (next: SheetsDocsPolicyConfig) => Promise<void>;
}

const ROLE_OPTIONS: Array<{ id: UserRole; label: string }> = [
  { id: 'super_admin', label: 'Super Admin' },
  { id: 'director', label: 'Director' },
  { id: 'department_manager', label: 'Dept. Manager' },
  { id: 'team_leader', label: 'Team Leader' },
  { id: 'employee', label: 'Employee' },
  { id: 'reviewer', label: 'Reviewer' },
];

export function SheetsDocsAccessPanel({
  policy,
  departments,
  auditLogs,
  canEditPolicy,
  onSavePolicy,
}: SheetsDocsAccessPanelProps) {
  const [draft, setDraft] = useState<SheetsDocsPolicyConfig>(policy);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [protectedKind, setProtectedKind] = useState<'sheet' | 'doc'>('sheet');
  const [protectedId, setProtectedId] = useState('');

  useEffect(() => {
    setDraft(policy);
  }, [policy]);

  function toggleRole(role: UserRole) {
    if (role === 'super_admin') return;
    setDraft((prev) => ({
      ...prev,
      allowedRoles: prev.allowedRoles.includes(role)
        ? prev.allowedRoles.filter((r) => r !== role)
        : [...prev.allowedRoles, role],
    }));
  }

  function handleAddProtected() {
    setError(null);
    const id = protectedId.trim();
    if (!isValidGoogleResourceId(id)) {
      setError('Enter a valid Google Spreadsheet or Document ID.');
      return;
    }
    if (protectedKind === 'sheet') {
      setDraft((prev) => ({
        ...prev,
        protectedSpreadsheetIds: Array.from(new Set([...prev.protectedSpreadsheetIds, id])),
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        protectedDocumentIds: Array.from(new Set([...prev.protectedDocumentIds, id])),
      }));
    }
    setProtectedId('');
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSavePolicy(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save policy.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-sage-500/50 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              Sheets &amp; Docs Access Controls (Super Admin)
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              Firebase remains your primary database. Manage who can view, edit, create, or export Google Sheets &amp; Docs.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-sage-900">
            <input
              type="checkbox"
              checked={draft.enabled}
              disabled={!canEditPolicy}
              onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            Enable Sheets &amp; Docs for Approved Roles
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold text-sage-900">Authorized Roles</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((r) => (
                <label key={r.id} className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.allowedRoles.includes(r.id)}
                    disabled={!canEditPolicy || r.id === 'super_admin'}
                    onChange={() => toggleRole(r.id)}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  {r.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div>
              <p className="text-xs font-semibold text-sage-900">Editing Safeguards</p>
              <div className="mt-2 flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.managerCanEdit}
                    disabled={!canEditPolicy}
                    onChange={(e) => setDraft((prev) => ({ ...prev, managerCanEdit: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  Allow Dept. Managers &amp; Team Leaders to edit &amp; create files
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.employeeCanEdit}
                    disabled={!canEditPolicy}
                    onChange={(e) => setDraft((prev) => ({ ...prev, employeeCanEdit: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  Allow Employees to edit permitted ranges/documents
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.allowFormulaEdits}
                    disabled={!canEditPolicy}
                    onChange={(e) => setDraft((prev) => ({ ...prev, allowFormulaEdits: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  Allow formulas when Super Admin / Director edits Sheets
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="sd-dept-restrict" className="block text-xs font-semibold text-sage-900">
                Department Restriction (leave empty for all)
              </label>
              <select
                id="sd-dept-restrict"
                disabled={!canEditPolicy}
                value={draft.allowedDepartmentIds[0] ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    allowedDepartmentIds: e.target.value ? [e.target.value] : [],
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900 disabled:bg-sage-100"
              >
                <option value="">All departments (click to restrict)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-5 border-t border-sage-500/50 pt-4">
          <p className="text-xs font-semibold text-sage-900">Protected Files (Super Admin Edit-Only)</p>
          <p className="mt-0.5 text-xs text-sage-700">
            Lock critical master spreadsheets or policies so only Super Admin can modify them.
          </p>
          {canEditPolicy && (
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <select
                value={protectedKind}
                onChange={(e) => setProtectedKind(e.target.value as 'sheet' | 'doc')}
                className="rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900"
              >
                <option value="sheet">Spreadsheet ID</option>
                <option value="doc">Document ID</option>
              </select>
              <input
                type="text"
                placeholder="Paste Google file ID…"
                value={protectedId}
                onChange={(e) => setProtectedId(e.target.value)}
                className="flex-1 rounded-lg border border-sage-500 px-2.5 py-1.5 text-xs text-sage-900"
              />
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleAddProtected}
              >
                Protect
              </Button>
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {draft.protectedSpreadsheetIds.map((id) => (
              <span
                key={`s-${id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sage-500 bg-sage-50 px-2.5 py-1 font-mono text-[11px] text-sage-900"
              >
                Sheet: {id}
                {canEditPolicy && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        protectedSpreadsheetIds: prev.protectedSpreadsheetIds.filter((x) => x !== id),
                      }))
                    }
                    className="text-rose-700"
                    aria-label={`Remove protection for ${id}`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
            {draft.protectedDocumentIds.map((id) => (
              <span
                key={`d-${id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sage-500 bg-sage-50 px-2.5 py-1 font-mono text-[11px] text-sage-900"
              >
                Doc: {id}
                {canEditPolicy && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        protectedDocumentIds: prev.protectedDocumentIds.filter((x) => x !== id),
                      }))
                    }
                    className="text-rose-700"
                    aria-label={`Remove protection for ${id}`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
            {draft.protectedSpreadsheetIds.length === 0 && draft.protectedDocumentIds.length === 0 && (
              <p className="text-xs text-sage-700">No protected files configured yet.</p>
            )}
          </div>
        </div>

        {error && <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>}
        {canEditPolicy && (
          <div className="mt-4 flex justify-end">
            <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Policy'}
            </Button>
          </div>
        )}
      </Surface>

      <Surface className="p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
          <History className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          Sheets &amp; Docs Audit Log
        </h3>
        <p className="mt-0.5 text-xs text-sage-700">
          Records creations, range updates, document edits, exports, conflicts, and blocked access attempts.
        </p>
        {auditLogs.length === 0 ? (
          <p className="mt-4 text-xs text-sage-700">No Sheets or Docs operations recorded yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-sage-500/60 text-sage-700">
                  <th className="py-2 pr-3 font-medium">When</th>
                  <th className="py-2 pr-3 font-medium">Service</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Summary</th>
                  <th className="py-2 font-medium">Actor</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((entry) => (
                  <tr key={entry.id} className="border-b border-sage-400/40 last:border-b-0">
                    <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px] text-sage-700">
                      {entry.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="py-2 pr-3 uppercase text-sage-700">{entry.service}</td>
                    <td className="whitespace-nowrap py-2 pr-3 font-medium text-sage-900">
                      {entry.eventType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2 pr-3 text-sage-800">{entry.summary}</td>
                    <td className="whitespace-nowrap py-2 text-sage-700">
                      {entry.actorName} ({entry.actorRole})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
