import { useEffect, useState } from 'react';
import { History, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import type { DepartmentRecord, UserRole } from '../../types/domain';
import type { GoogleTasksAuditLogItem } from '../../lib/google/googleTasksClient';
import {
  isValidGoogleTaskId,
  type GoogleTaskLinkRecord,
  type GoogleTasksPolicyConfig,
} from '../../utils/googleTasksIntegration';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface GoogleTasksAccessPanelProps {
  policy: GoogleTasksPolicyConfig;
  departments: readonly DepartmentRecord[];
  links: readonly GoogleTaskLinkRecord[];
  auditLogs: readonly GoogleTasksAuditLogItem[];
  canEditPolicy: boolean;
  onSavePolicy: (next: GoogleTasksPolicyConfig) => Promise<void>;
  onRetryLink: (taskpadTaskId: string) => Promise<void>;
}

const ROLE_OPTIONS: Array<{ id: UserRole; label: string }> = [
  { id: 'super_admin', label: 'Super Admin' },
  { id: 'director', label: 'Director' },
  { id: 'department_manager', label: 'Dept. Manager' },
  { id: 'team_leader', label: 'Team Leader' },
  { id: 'employee', label: 'Employee' },
  { id: 'reviewer', label: 'Reviewer' },
];

export function GoogleTasksAccessPanel({
  policy,
  departments,
  links,
  auditLogs,
  canEditPolicy,
  onSavePolicy,
  onRetryLink,
}: GoogleTasksAccessPanelProps) {
  const [draft, setDraft] = useState<GoogleTasksPolicyConfig>(policy);
  const [saving, setSaving] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newListId, setNewListId] = useState('');

  useEffect(() => {
    setDraft(policy);
  }, [policy]);

  const failedLinks = links.filter(
    (link) => link.syncStatus === 'failed' || link.syncStatus === 'pending_retry'
  );

  function toggleRole(role: UserRole) {
    if (role === 'super_admin') return;
    setDraft((prev) => ({
      ...prev,
      allowedRoles: prev.allowedRoles.includes(role)
        ? prev.allowedRoles.filter((r) => r !== role)
        : [...prev.allowedRoles, role],
    }));
  }

  function toggleDepartment(deptId: string) {
    setDraft((prev) => ({
      ...prev,
      allowedDepartmentIds: prev.allowedDepartmentIds.includes(deptId)
        ? prev.allowedDepartmentIds.filter((d) => d !== deptId)
        : [...prev.allowedDepartmentIds, deptId],
    }));
  }

  function handleAddAuthorizedList() {
    setError(null);
    const id = newListId.trim();
    if (!isValidGoogleTaskId(id)) {
      setError('Enter a valid Google Task List ID (letters, numbers, hyphens, underscores).');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      authorizedListIds: Array.from(new Set([...prev.authorizedListIds, id])),
      defaultPublishListId: prev.defaultPublishListId || id,
    }));
    setNewListId('');
  }

  function handleRemoveAuthorizedList(id: string) {
    setDraft((prev) => {
      const next = prev.authorizedListIds.filter((item) => item !== id);
      return {
        ...prev,
        authorizedListIds: next,
        defaultPublishListId: prev.defaultPublishListId === id ? next[0] ?? '' : prev.defaultPublishListId,
      };
    });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await onSavePolicy(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Google Tasks policy.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRetry(taskpadTaskId: string) {
    setRetryingId(taskpadTaskId);
    try {
      await onRetryLink(taskpadTaskId);
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-sage-500/50 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              Google Tasks Access &amp; Privacy Controls
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              TASKPAD remains the official task &amp; approval system. Personal Google Tasks stay private unless explicitly authorized below.
            </p>
          </div>
          {canEditPolicy ? (
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Policy'}
            </Button>
          ) : null}
        </div>

        {error ? (
          <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
            {error}
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2.5 rounded-lg border border-sage-400/50 bg-white/80 p-3">
            <label className="flex items-center gap-2 text-xs font-medium text-sage-900">
              <input
                type="checkbox"
                checked={draft.enabled}
                disabled={!canEditPolicy}
                onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              />
              Enable Google Tasks add-on for authorized roles
            </label>
            <label className="flex items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={draft.employeeCanView}
                disabled={!canEditPolicy}
                onChange={(e) => setDraft((prev) => ({ ...prev, employeeCanView: e.target.checked }))}
              />
              Allow authorized employees to view permitted company Google Tasks
            </label>
            <label className="flex items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={draft.employeeCanComplete}
                disabled={!canEditPolicy}
                onChange={(e) => setDraft((prev) => ({ ...prev, employeeCanComplete: e.target.checked }))}
              />
              Allow authorized employees to mark permitted Google Tasks complete
            </label>
            <label className="flex items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={draft.managerCanPublish}
                disabled={!canEditPolicy}
                onChange={(e) => setDraft((prev) => ({ ...prev, managerCanPublish: e.target.checked }))}
              />
              Allow Department Managers to publish approved TASKPAD tasks
            </label>
            <label className="flex items-center gap-2 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={draft.allowPersonalListAccess}
                disabled={!canEditPolicy}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, allowPersonalListAccess: e.target.checked }))
                }
              />
              Allow access to default personal &ldquo;My Tasks&rdquo; list (keep OFF for privacy)
            </label>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-sage-400/50 bg-white/80 p-3">
            <span className="text-xs font-semibold text-sage-900">Allowed Roles</span>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((role) => (
                <label
                  key={role.id}
                  className="inline-flex items-center gap-1.5 rounded border border-sage-400/60 bg-sage-50 px-2 py-1 text-xs text-sage-900"
                >
                  <input
                    type="checkbox"
                    checked={role.id === 'super_admin' || draft.allowedRoles.includes(role.id)}
                    disabled={!canEditPolicy || role.id === 'super_admin'}
                    onChange={() => toggleRole(role.id)}
                  />
                  {role.label}
                </label>
              ))}
            </div>

            <span className="mt-2 text-xs font-semibold text-sage-900">
              Department Restriction (empty = all departments)
            </span>
            <div className="flex flex-wrap gap-2">
              {departments.map((dept) => (
                <label
                  key={dept.id}
                  className="inline-flex items-center gap-1.5 rounded border border-sage-400/60 bg-white px-2 py-1 text-xs text-sage-800"
                >
                  <input
                    type="checkbox"
                    checked={draft.allowedDepartmentIds.includes(dept.id)}
                    disabled={!canEditPolicy}
                    onChange={() => toggleDepartment(dept.id)}
                  />
                  {dept.name}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-sage-400/50 bg-white/80 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-semibold text-sage-900">
              Authorized Google Task List IDs
            </span>
            {canEditPolicy ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newListId}
                  onChange={(e) => setNewListId(e.target.value)}
                  placeholder="Enter Google Task List ID"
                  className="rounded-lg border border-sage-500/70 bg-white px-2.5 py-1.5 text-xs text-sage-900 outline-none focus:border-dusad-green-700"
                />
                <Button size="sm" variant="secondary" onClick={handleAddAuthorizedList}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add List
                </Button>
              </div>
            ) : null}
          </div>

          {draft.authorizedListIds.length === 0 ? (
            <p className="mt-2 text-xs text-sage-700">
              No Google Task lists are authorized yet. Add a shared company list ID above so authorized staff can view permitted tasks.
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {draft.authorizedListIds.map((listId) => (
                <div
                  key={listId}
                  className="inline-flex items-center gap-2 rounded-lg border border-sage-400/60 bg-sage-50 px-2.5 py-1 text-xs text-sage-900"
                >
                  <span className="font-mono">{listId}</span>
                  {draft.defaultPublishListId === listId ? (
                    <span className="rounded bg-dusad-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-dusad-green-800">
                      Default
                    </span>
                  ) : canEditPolicy ? (
                    <button
                      type="button"
                      className="text-[10px] font-semibold text-dusad-green-700 underline"
                      onClick={() => setDraft((prev) => ({ ...prev, defaultPublishListId: listId }))}
                    >
                      Set Default
                    </button>
                  ) : null}
                  {canEditPolicy ? (
                    <button
                      type="button"
                      aria-label={`Remove ${listId}`}
                      className="text-rose-700 hover:text-rose-900"
                      onClick={() => handleRemoveAuthorizedList(listId)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </Surface>

      {failedLinks.length > 0 ? (
        <Surface className="p-4 sm:p-5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-rose-800">
            Synchronization Errors &amp; Safe Retry Queue ({failedLinks.length})
          </h4>
          <div className="mt-2 flex flex-col gap-2">
            {failedLinks.map((link) => (
              <div
                key={link.taskpadTaskId}
                className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-rose-950">
                    {link.taskpadTaskId} — {link.taskpadTitle}
                  </div>
                  <div className="mt-0.5 text-xs text-rose-800">
                    {link.lastError || 'Sync failed.'} (Attempts: {link.retryCount})
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={retryingId === link.taskpadTaskId}
                  onClick={() => handleRetry(link.taskpadTaskId)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {retryingId === link.taskpadTaskId ? 'Retrying...' : 'Safe Retry'}
                </Button>
              </div>
            ))}
          </div>
        </Surface>
      ) : null}

      <Surface className="p-4 sm:p-5">
        <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-sage-800">
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          Google Tasks Audit Log ({auditLogs.length})
        </h4>
        {auditLogs.length === 0 ? (
          <p className="mt-2 text-xs text-sage-700">No Google Tasks audit events recorded yet.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-400/50 text-sage-700">
                  <th className="py-1.5 pr-3 font-semibold">Time</th>
                  <th className="py-1.5 pr-3 font-semibold">Action</th>
                  <th className="py-1.5 pr-3 font-semibold">Actor</th>
                  <th className="py-1.5 pr-3 font-semibold">Summary</th>
                  <th className="py-1.5 font-semibold">Result</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.slice(0, 40).map((entry) => (
                  <tr key={entry.id} className="border-b border-sage-300/40 text-sage-900">
                    <td className="whitespace-nowrap py-1.5 pr-3 text-sage-700">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-[11px]">
                      {entry.eventType}
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-3">
                      {entry.actorName} ({entry.actorRole})
                    </td>
                    <td className="py-1.5 pr-3">{entry.summary}</td>
                    <td className="whitespace-nowrap py-1.5 font-semibold">
                      <span className={entry.success ? 'text-dusad-green-700' : 'text-rose-700'}>
                        {entry.success ? 'OK' : 'Error'}
                      </span>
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
