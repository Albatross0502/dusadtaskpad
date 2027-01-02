import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { getInMemoryCompanyToken, hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  createDocumentApi,
  exportWorkspaceFileApi,
  fetchDocumentDetailApi,
  fetchSheetsDocsAuditLogs,
  fetchSheetsDocsStatus,
  listDocumentsApi,
  saveSheetsDocsPolicyApi,
  updateDocumentBodyApi,
  type SheetsDocsAuditLogItem,
  type SheetsDocsStatusResponse,
} from '../../lib/google/sheetsDocsClient';
import type { DemoDataset, DemoUser } from '../../types/domain';
import {
  createDefaultSheetsDocsPolicy,
  sanitizeDocsWebUrl,
  type DocumentSummary,
  type SheetsDocsPolicyConfig,
} from '../../utils/sheetsDocsIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { SheetsDocsAccessPanel } from './SheetsDocsAccessPanel';

interface MyDocumentsViewProps {
  dataset: DemoDataset;
  currentUser: DemoUser;
}

export function MyDocumentsView({ dataset, currentUser }: MyDocumentsViewProps) {
  const isAdminViewer = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const hasLiveSession = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<SheetsDocsStatusResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<SheetsDocsAuditLogItem[]>([]);
  const [docsList, setDocsList] = useState<DocumentSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTitle, setDetailTitle] = useState('');
  const [docText, setDocText] = useState('');
  const [endIndex, setEndIndex] = useState(1);
  const [modifiedTime, setModifiedTime] = useState('');
  const [webViewLink, setWebViewLink] = useState<string | null>(null);
  const [isProtected, setIsProtected] = useState(false);

  const [newDocTitle, setNewDocTitle] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [showAccessPanel, setShowAccessPanel] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'amber' | 'rose' | 'green'; text: string } | null>(null);

  const perms = status?.effectivePermissions ?? {
    viewSheets: true,
    exportSheets: true,
    editSheets: isAdminViewer,
    createSheets: isAdminViewer,
    viewDocs: true,
    exportDocs: true,
    editDocs: isAdminViewer,
    createDocs: isAdminViewer,
  };

  const loadWorkspace = useCallback(async () => {
    if (!hasLiveSession) {
      setStatus(null);
      setDocsList([]);
      setAuditLogs([]);
      return;
    }
    setLoading(true);
    try {
      const s = await fetchSheetsDocsStatus();
      setStatus(s);
      if (isAdminViewer) {
        const audit = await fetchSheetsDocsAuditLogs();
        if (audit.ok && audit.logs) setAuditLogs(audit.logs);
      }
      if (s.configured) {
        const list = await listDocumentsApi(searchQuery.trim() || undefined);
        if (list.ok && list.items) setDocsList(list.items);
        else if (list.message) setNotice({ tone: 'amber', text: list.message });
      } else {
        setDocsList([]);
      }
    } catch {
      setNotice({ tone: 'amber', text: 'Unable to reach Google Docs sync right now.' });
    } finally {
      setLoading(false);
    }
  }, [hasLiveSession, isAdminViewer, searchQuery]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function openDocument(id: string) {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetchDocumentDetailApi(id);
      if (!res.ok) {
        setNotice({ tone: 'rose', text: res.message ?? 'Could not open document.' });
        return;
      }
      setSelectedId(id);
      setDetailTitle(res.title ?? 'Document');
      setDocText(res.text ?? '');
      setEndIndex(res.endIndex ?? 1);
      setModifiedTime(res.modifiedTime ?? '');
      setWebViewLink(res.webViewLink ?? null);
      setIsProtected(Boolean(res.protected));
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateDoc(e: FormEvent) {
    e.preventDefault();
    if (!newDocTitle.trim()) return;
    if (!status?.configured) {
      setNotice({
        tone: 'amber',
        text: 'Central Google Docs credentials are not configured on the server yet.',
      });
      setCreateOpen(false);
      return;
    }
    const res = await createDocumentApi(newDocTitle.trim());
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Could not create document.' });
      return;
    }
    setNewDocTitle('');
    setCreateOpen(false);
    setNotice({ tone: 'green', text: `Created document "${res.title}".` });
    await loadWorkspace();
    if (res.id) await openDocument(res.id);
  }

  async function handleSaveDoc() {
    if (!selectedId) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateDocumentBodyApi(selectedId, {
        text: docText,
        currentEndIndex: endIndex,
        expectedModifiedTime: modifiedTime,
      });
      if (!res.ok) {
        setNotice({
          tone: res.code === 'sync_conflict' ? 'amber' : 'rose',
          text: res.message ?? 'Could not save document.',
        });
        return;
      }
      setNotice({ tone: 'green', text: 'Document saved to Google Docs.' });
      await openDocument(selectedId);
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePolicy(next: SheetsDocsPolicyConfig) {
    const res = await saveSheetsDocsPolicyApi(next);
    if (!res.ok) throw new Error(res.message ?? 'Unable to save policy.');
    setNotice({ tone: 'green', text: 'Sheets & Docs policy updated.' });
    await loadWorkspace();
  }

  const syncLive = Boolean(status?.configured);
  const safeExternalUrl = sanitizeDocsWebUrl(webViewLink);
  const canEditSelected = perms.editDocs && (!isProtected || currentUser.role === 'super_admin');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Company Documents · Google Docs
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            My Documents
          </h2>
          <p className="mt-1 text-xs text-sage-700">
            {isAdminViewer
              ? `Preview, edit, create, and export authorized company Google Docs for ${status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL}.`
              : 'Preview, search, and export permitted company documents.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdminViewer && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setShowAccessPanel((v) => !v)}
            >
              {showAccessPanel ? 'Back to Docs' : 'Access & Audit'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void loadWorkspace()}
            disabled={!hasLiveSession || loading}
          >
            Sync Now
          </Button>
          {perms.createDocs && !showAccessPanel && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setCreateOpen(true)}
            >
              New Document
            </Button>
          )}
        </div>
      </div>

      {!syncLive && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <span className="font-semibold">Google Docs sync not active yet:</span>{' '}
            {isAdminViewer
              ? 'Configure server Google OAuth credentials to browse, edit, and export live company Google Docs.'
              : 'Your administrator has not connected live Google Docs storage yet.'}
          </p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            notice.tone === 'green'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : notice.tone === 'rose'
                ? 'border-rose-300 bg-rose-50 text-rose-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          {notice.text}
        </div>
      )}

      {showAccessPanel && isAdminViewer ? (
        <SheetsDocsAccessPanel
          policy={status?.policy ?? createDefaultSheetsDocsPolicy()}
          departments={dataset.departments}
          auditLogs={auditLogs}
          canEditPolicy={currentUser.role === 'super_admin' && hasLiveSession}
          onSavePolicy={handleSavePolicy}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_1fr]">
          <Surface className="flex flex-col gap-3 p-3.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Search documents…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-sage-500 py-1.5 pl-8 pr-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </div>

            {docsList.length === 0 ? (
              <div className="py-8 text-center text-xs text-sage-700">
                <FileText className="mx-auto mb-2 h-7 w-7 text-sage-400" aria-hidden="true" />
                {syncLive
                  ? 'No matching documents found.'
                  : 'Connect Google Docs on the server to list live company documents.'}
              </div>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {docsList.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => void openDocument(doc.id)}
                      className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        selectedId === doc.id
                          ? 'border-brand-green bg-dusad-green-100/70 text-dusad-green-700'
                          : 'border-sage-400/60 bg-white text-sage-900 hover:bg-sage-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{doc.name}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-sage-700">
                          {doc.modifiedTime ? doc.modifiedTime.slice(0, 10) : '—'}
                        </p>
                      </div>
                      {doc.protected && <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-label="Protected" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Surface>

          <Surface className="flex min-w-0 flex-col gap-3 p-4">
            {!selectedId ? (
              <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
                <FileText className="h-8 w-8 text-sage-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-sage-900">Select a document to preview</p>
                <p className="max-w-sm text-xs text-sage-700">
                  Safely read document text inside TASKPAD, make permitted updates with conflict checks,
                  or export directly to PDF.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-sage-500/50 pb-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
                      {detailTitle}
                      {isProtected && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" /> Protected
                        </span>
                      )}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-sage-700">
                      Last modified: {modifiedTime ? modifiedTime.slice(0, 16).replace('T', ' ') : '—'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {perms.exportDocs && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void exportWorkspaceFileApi('docs', selectedId, 'pdf', detailTitle)}
                      >
                        Export PDF
                      </Button>
                    )}
                    {safeExternalUrl && (
                      <a
                        href={safeExternalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs font-medium text-sage-900 hover:bg-sage-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Open
                      </a>
                    )}
                  </div>
                </div>

                <textarea
                  aria-label="Document content"
                  value={docText}
                  readOnly={!canEditSelected}
                  onChange={(e) => setDocText(e.target.value)}
                  rows={14}
                  className="w-full rounded-lg border border-sage-500 bg-white p-3 font-sans text-xs leading-relaxed text-sage-900 read-only:bg-sage-50 focus:border-brand-green focus:outline-none"
                />

                {canEditSelected && (
                  <div className="flex justify-end">
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleSaveDoc()}
                      disabled={saving}
                    >
                      {saving ? 'Saving…' : 'Save Document'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </Surface>
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-doc-title"
        >
          <form
            onSubmit={(e) => void handleCreateDoc(e)}
            className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl"
          >
            <h3 id="new-doc-title" className="text-sm font-semibold text-sage-900">
              Create New Document
            </h3>
            <input
              type="text"
              placeholder="Document title (e.g. Safety SOP 2027)"
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              className="mt-3 w-full rounded-lg border border-sage-500 px-3 py-2 text-xs text-sage-900"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" type="button" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Create
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
