import { useEffect, useState } from 'react';
import { History, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { DepartmentRecord, UserRole } from '../../types/domain';
import type { DriveAuditLogItem } from '../../lib/google/driveWorkspaceClient';
import {
  isValidDriveId,
  sanitizeDriveSegment,
  type DriveFolderRule,
  type DrivePolicyConfig,
} from '../../utils/driveIntegration';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface DriveAccessPanelProps {
  policy: DrivePolicyConfig;
  departments: readonly DepartmentRecord[];
  auditLogs: readonly DriveAuditLogItem[];
  canEditPolicy: boolean;
  onSavePolicy: (next: DrivePolicyConfig) => Promise<void>;
}

const ROLE_OPTIONS: Array<{ id: UserRole; label: string }> = [
  { id: 'super_admin', label: 'Super Admin' },
  { id: 'director', label: 'Director' },
  { id: 'department_manager', label: 'Dept. Manager' },
  { id: 'team_leader', label: 'Team Leader' },
  { id: 'employee', label: 'Employee' },
  { id: 'reviewer', label: 'Reviewer' },
];

export function DriveAccessPanel({
  policy,
  departments,
  auditLogs,
  canEditPolicy,
  onSavePolicy,
}: DriveAccessPanelProps) {
  const [draft, setDraft] = useState<DrivePolicyConfig>(policy);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ruleFolderId, setRuleFolderId] = useState('');
  const [ruleFolderName, setRuleFolderName] = useState('');
  const [ruleDeptId, setRuleDeptId] = useState('');
  const [ruleSensitive, setRuleSensitive] = useState(true);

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

  function handleAddRule() {
    setError(null);
    const id = ruleFolderId.trim();
    if (!isValidDriveId(id)) {
      setError('Enter a valid Google Drive folder ID (letters, numbers, "_" or "-").');
      return;
    }
    const name = sanitizeDriveSegment(ruleFolderName, 'Restricted Folder');
    const rule: DriveFolderRule = {
      folderId: id,
      folderName: name,
      departmentId: ruleDeptId || undefined,
      allowedRoles: ['super_admin', 'director'],
      sensitive: ruleSensitive,
    };
    setDraft((prev) => ({
      ...prev,
      folderRules: [...prev.folderRules.filter((r) => r.folderId !== id), rule],
    }));
    setRuleFolderId('');
    setRuleFolderName('');
    setRuleDeptId('');
  }

  function handleRemoveRule(folderId: string) {
    setDraft((prev) => ({
      ...prev,
      folderRules: prev.folderRules.filter((r) => r.folderId !== folderId),
    }));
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
              Company Drive Access Controls (Super Admin)
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              Control which roles and departments can browse, upload, share, or recover files.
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
            Enable Shared Drive for Approved Roles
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
              <p className="text-xs font-semibold text-sage-900">File Management Permissions</p>
              <div className="mt-2 flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.managerCanManage}
                    disabled={!canEditPolicy}
                    onChange={(e) => setDraft((prev) => ({ ...prev, managerCanManage: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  Allow Dept. Managers &amp; Team Leaders to upload, create folders, rename &amp; move
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    checked={draft.employeeCanUpload}
                    disabled={!canEditPolicy}
                    onChange={(e) => setDraft((prev) => ({ ...prev, employeeCanUpload: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                  />
                  Allow Employees to upload files (trash/restore/share remain restricted)
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="drive-dept-restrict" className="block text-xs font-semibold text-sage-900">
                Department Restriction (leave empty for all)
              </label>
              <select
                id="drive-dept-restrict"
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

        {/* Sensitive Folder Rules */}
        <div className="mt-5 border-t border-sage-500/50 pt-4">
          <p className="text-xs font-semibold text-sage-900">Sensitive Folder Rules</p>
          <p className="mt-0.5 text-xs text-sage-700">
            Restrict sensitive Drive folders so only Super Admin, Director, and assigned departments can access them.
          </p>

          {canEditPolicy && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <input
                  type="text"
                  placeholder="Drive Folder ID"
                  value={ruleFolderId}
                  onChange={(e) => setRuleFolderId(e.target.value)}
                  className="rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900"
                />
                <input
                  type="text"
                  placeholder="Folder label (e.g. Payroll)"
                  value={ruleFolderName}
                  onChange={(e) => setRuleFolderName(e.target.value)}
                  className="rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900"
                />
                <select
                  value={ruleDeptId}
                  onChange={(e) => setRuleDeptId(e.target.value)}
                  className="rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900"
                >
                  <option value="">Any department (Admin/Director)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleAddRule}
                >
                  Add Rule
                </Button>
              </div>
              <label className="inline-flex w-fit items-center gap-2 text-xs text-sage-800">
                <input
                  type="checkbox"
                  checked={ruleSensitive}
                  onChange={(e) => setRuleSensitive(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-sage-500 accent-brand-green"
                />
                Mark as sensitive (restricts to Super Admin &amp; Director)
              </label>
            </div>
          )}

          {draft.folderRules.length > 0 ? (
            <div className="mt-3 flex flex-col gap-2">
              {draft.folderRules.map((rule) => (
                <div
                  key={rule.folderId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-500/60 bg-sage-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-sage-900">{rule.folderName}</span>
                    <span className="ml-2 font-mono text-[11px] text-sage-700">{rule.folderId}</span>
                    {rule.departmentId && (
                      <span className="ml-2 text-sage-700">· Dept: {rule.departmentId}</span>
                    )}
                    <span className="ml-2 text-amber-800">
                      · {rule.sensitive ? 'Sensitive (Admin/Director)' : 'Restricted'}
                    </span>
                  </div>
                  {canEditPolicy && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRule(rule.folderId)}
                      className="rounded p-1 text-rose-700 hover:bg-rose-50"
                      aria-label={`Remove rule for ${rule.folderName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-sage-700">No sensitive folder rules configured yet.</p>
          )}
        </div>

        {error && <p className="mt-3 text-xs font-medium text-rose-700">{error}</p>}

        {canEditPolicy && (
          <div className="mt-4 flex justify-end">
            <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Access Policy'}
            </Button>
          </div>
        )}
      </Surface>

      {/* Audit Log */}
      <Surface className="p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
          <History className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          Drive Operation Audit Log
        </h3>
        <p className="mt-0.5 text-xs text-sage-700">
          Records uploads, downloads, folder creation, renames, moves, sharing, trash/recovery, and blocked attempts.
        </p>

        {auditLogs.length === 0 ? (
          <p className="mt-4 text-xs text-sage-700">No Drive operations recorded yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-sage-500/60 text-sage-700">
                  <th className="py-2 pr-3 font-medium">When</th>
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
