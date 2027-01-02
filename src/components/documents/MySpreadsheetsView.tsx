import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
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
  createSpreadsheetApi,
  exportWorkspaceFileApi,
  fetchSheetsDocsAuditLogs,
  fetchSheetsDocsStatus,
  fetchSpreadsheetDetailApi,
  listSpreadsheetsApi,
  saveSheetsDocsPolicyApi,
  updateSpreadsheetRangeApi,
  type SheetsDocsAuditLogItem,
  type SheetsDocsStatusResponse,
} from '../../lib/google/sheetsDocsClient';
import type { DemoDataset, DemoUser, TaskRecord } from '../../types/domain';
import {
  createDefaultSheetsDocsPolicy,
  escapeSheetTabName,
  filterAndSortSheetRows,
  sanitizeDocsWebUrl,
  type SheetsDocsPolicyConfig,
  type SpreadsheetSummary,
} from '../../utils/sheetsDocsIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { downloadXlsxWorkbook } from '../../utils/xlsxExport';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';
import { SheetsDocsAccessPanel } from './SheetsDocsAccessPanel';

interface MySpreadsheetsViewProps {
  dataset: DemoDataset;
  authorisedTasks: readonly TaskRecord[];
  currentUser: DemoUser;
}

export function MySpreadsheetsView({
  dataset,
  authorisedTasks,
  currentUser,
}: MySpreadsheetsViewProps) {
  const isAdminViewer = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const hasLiveSession = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<SheetsDocsStatusResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<SheetsDocsAuditLogItem[]>([]);
  const [sheetsList, setSheetsList] = useState<SpreadsheetSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [tableFilter, setTableFilter] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [renderMode, setRenderMode] = useState<'FORMATTED_VALUE' | 'FORMULA'>('FORMATTED_VALUE');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailTabs, setDetailTabs] = useState<Array<{ sheetId: number; title: string }>>([]);
  const [activeTab, setActiveTab] = useState('');
  const [gridRows, setGridRows] = useState<string[][]>([]);
  const [modifiedTime, setModifiedTime] = useState('');
  const [webViewLink, setWebViewLink] = useState<string | null>(null);
  const [isProtected, setIsProtected] = useState(false);

  const [editRange, setEditRange] = useState('');
  const [editValue, setEditValue] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [showAccessPanel, setShowAccessPanel] = useState(false);
  const [loading, setLoading] = useState(false);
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
      setSheetsList([]);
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
        const list = await listSpreadsheetsApi(searchQuery.trim() || undefined);
        if (list.ok && list.items) setSheetsList(list.items);
        else if (list.message) setNotice({ tone: 'amber', text: list.message });
      } else {
        setSheetsList([]);
      }
    } catch {
      setNotice({ tone: 'amber', text: 'Unable to reach Google Sheets sync right now. Firebase tasks remain safe.' });
    } finally {
      setLoading(false);
    }
  }, [hasLiveSession, isAdminViewer, searchQuery]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const openSpreadsheet = useCallback(
    async (id: string, sheetName?: string, mode: 'FORMATTED_VALUE' | 'FORMULA' = renderMode) => {
      setLoading(true);
      setNotice(null);
      try {
        const res = await fetchSpreadsheetDetailApi(id, { sheetName, renderOption: mode });
        if (!res.ok) {
          setNotice({ tone: 'rose', text: res.message ?? 'Could not load spreadsheet.' });
          return;
        }
        setSelectedId(id);
        setDetailTitle(res.title ?? 'Spreadsheet');
        setDetailTabs(res.tabs ?? []);
        setActiveTab(res.activeTab ?? 'Sheet1');
        setGridRows(res.values ?? []);
        setModifiedTime(res.modifiedTime ?? '');
        setWebViewLink(res.webViewLink ?? null);
        setIsProtected(Boolean(res.protected));
        setEditRange(`${escapeSheetTabName(res.activeTab ?? 'Sheet1')}!A2`);
      } finally {
        setLoading(false);
      }
    },
    [renderMode]
  );

  const headerRow = useMemo(() => gridRows[0] ?? [], [gridRows]);
  const bodyRows = useMemo(() => gridRows.slice(1), [gridRows]);
  const filteredRows = useMemo(
    () =>
      filterAndSortSheetRows(bodyRows, {
        query: tableFilter,
        sortColIndex: sortCol,
        sortDir,
      }),
    [bodyRows, sortCol, sortDir, tableFilter]
  );

  function toggleSort(colIndex: number) {
    if (sortCol === colIndex) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colIndex);
      setSortDir('asc');
    }
  }

  function handleExportAuthorizedTasksXlsx() {
    downloadXlsxWorkbook('DUSAD_TASKPAD_Authorized_Tasks.xlsx', [
      {
        name: 'Authorized Tasks',
        headers: ['Task ID', 'Title', 'Department', 'Status', 'Priority', 'Due Date', 'Progress %'],
        rows: authorisedTasks.map((t) => [
          t.id,
          t.title,
          t.subDepartment || t.departmentId,
          t.status,
          t.priority,
          t.dueDate,
          t.progressPercent,
        ]),
        metadataLines: ['Exported from DUSAD TASKPAD (Firebase remains primary source of truth)'],
      },
    ]);
    setNotice({ tone: 'green', text: `Exported ${authorisedTasks.length} authorized tasks to Excel (.xlsx).` });
  }

  async function handleCreateSpreadsheet(e: FormEvent) {
    e.preventDefault();
    if (!newSheetTitle.trim()) return;
    if (!status?.configured) {
      setNotice({
        tone: 'amber',
        text: 'Central Google Sheets credentials are not configured on the server yet.',
      });
      setCreateOpen(false);
      return;
    }
    const res = await createSpreadsheetApi(newSheetTitle.trim());
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Could not create spreadsheet.' });
      return;
    }
    setNewSheetTitle('');
    setCreateOpen(false);
    setNotice({ tone: 'green', text: `Created spreadsheet "${res.title}".` });
    await loadWorkspace();
    if (res.id) await openSpreadsheet(res.id);
  }

  async function handleSaveRangeEdit(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !editRange.trim()) return;
    const res = await updateSpreadsheetRangeApi(selectedId, {
      range: editRange.trim(),
      values: [[editValue]],
      expectedModifiedTime: modifiedTime,
    });
    if (!res.ok) {
      setNotice({
        tone: res.code === 'sync_conflict' ? 'amber' : 'rose',
        text: res.message ?? 'Could not save cell edit.',
      });
      return;
    }
    setNotice({ tone: 'green', text: `Updated ${editRange.trim()}.` });
    await openSpreadsheet(selectedId, activeTab, renderMode);
  }

  async function handleSavePolicy(next: SheetsDocsPolicyConfig) {
    const res = await saveSheetsDocsPolicyApi(next);
    if (!res.ok) throw new Error(res.message ?? 'Unable to save policy.');
    setNotice({ tone: 'green', text: 'Sheets & Docs policy updated.' });
    await loadWorkspace();
  }

  const syncLive = Boolean(status?.configured);
  const safeExternalUrl = sanitizeDocsWebUrl(webViewLink);
  const canEditSelected = perms.editSheets && (!isProtected || currentUser.role === 'super_admin');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Company Spreadsheets · Google Sheets
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            My Spreadsheets
          </h2>
          <p className="mt-1 text-xs text-sage-700">
            {isAdminViewer
              ? `View, filter, export, and safely update authorized company spreadsheets for ${status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL}.`
              : 'View, search, and export permitted company spreadsheets.'}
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
              {showAccessPanel ? 'Back to Sheets' : 'Access & Audit'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportAuthorizedTasksXlsx}
          >
            Export Tasks (.xlsx)
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void loadWorkspace()}
            disabled={!hasLiveSession || loading}
          >
            Sync Now
          </Button>
          {perms.createSheets && !showAccessPanel && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setCreateOpen(true)}
            >
              New Spreadsheet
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
            <span className="font-semibold">Google Sheets sync not active yet:</span> Firebase remains
            your primary TASKPAD database. You can export your authorized tasks ({authorisedTasks.length})
            to a real Excel (.xlsx) workbook anytime.{' '}
            {isAdminViewer
              ? 'Configure server Google OAuth credentials to browse and edit live company spreadsheets.'
              : 'Your administrator has not connected live Google Sheets yet.'}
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
          {/* Spreadsheet list */}
          <Surface className="flex flex-col gap-3 p-3.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Search spreadsheets…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-sage-500 py-1.5 pl-8 pr-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </div>

            {sheetsList.length === 0 ? (
              <div className="py-8 text-center text-xs text-sage-700">
                <FileSpreadsheet className="mx-auto mb-2 h-7 w-7 text-sage-400" aria-hidden="true" />
                {syncLive
                  ? 'No matching spreadsheets found.'
                  : 'Connect Google Sheets on the server to list live company workbooks.'}
              </div>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {sheetsList.map((sheet) => (
                  <li key={sheet.id}>
                    <button
                      type="button"
                      onClick={() => void openSpreadsheet(sheet.id)}
                      className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        selectedId === sheet.id
                          ? 'border-brand-green bg-dusad-green-100/70 text-dusad-green-700'
                          : 'border-sage-400/60 bg-white text-sage-900 hover:bg-sage-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{sheet.name}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-sage-700">
                          {sheet.modifiedTime ? sheet.modifiedTime.slice(0, 10) : '—'}
                        </p>
                      </div>
                      {sheet.protected && <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-label="Protected" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Surface>

          {/* Spreadsheet viewer */}
          <Surface className="flex min-w-0 flex-col gap-3 p-4">
            {!selectedId ? (
              <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
                <FileSpreadsheet className="h-8 w-8 text-sage-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-sage-900">Select a spreadsheet to preview</p>
                <p className="max-w-sm text-xs text-sage-700">
                  Switch worksheet tabs, search/sort rows without modifying original data, inspect formulas,
                  or export to Excel and PDF.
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
                    {perms.exportSheets && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void exportWorkspaceFileApi('sheets', selectedId, 'xlsx', detailTitle)}
                        >
                          Excel (.xlsx)
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void exportWorkspaceFileApi('sheets', selectedId, 'pdf', detailTitle)}
                        >
                          PDF
                        </Button>
                      </>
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

                {/* Tabs & Formula Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {detailTabs.map((t) => (
                      <button
                        key={t.sheetId}
                        type="button"
                        onClick={() => void openSpreadsheet(selectedId, t.title, renderMode)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          activeTab === t.title
                            ? 'border-brand-green bg-dusad-green-100/80 text-dusad-green-700'
                            : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                        }`}
                      >
                        {t.title}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      placeholder="Filter rows…"
                      value={tableFilter}
                      onChange={(e) => setTableFilter(e.target.value)}
                      className="rounded-lg border border-sage-500 px-2.5 py-1 text-xs text-sage-900"
                    />
                    <select
                      aria-label="Cell display mode"
                      value={renderMode}
                      onChange={(e) => {
                        const next = e.target.value as 'FORMATTED_VALUE' | 'FORMULA';
                        setRenderMode(next);
                        void openSpreadsheet(selectedId, activeTab, next);
                      }}
                      className="rounded-lg border border-sage-500 bg-white px-2 py-1 text-xs text-sage-900"
                    >
                      <option value="FORMATTED_VALUE">Values</option>
                      <option value="FORMULA">Formulas</option>
                    </select>
                  </div>
                </div>

                {/* Table */}
                <div className="overflow-x-auto rounded-lg border border-sage-500/60">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-sage-50">
                      <tr>
                        {headerRow.map((col, idx) => (
                          <th key={`${col}-${idx}`} className="border-b border-sage-500/60 px-3 py-2 font-semibold text-sage-900">
                            <button
                              type="button"
                              onClick={() => toggleSort(idx)}
                              className="inline-flex items-center gap-1 hover:text-dusad-green-700"
                            >
                              {col || `Col ${idx + 1}`}
                              {sortCol === idx &&
                                (sortDir === 'asc' ? (
                                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                ))}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row, rIdx) => (
                        <tr key={rIdx} className="border-b border-sage-400/40 last:border-b-0">
                          {headerRow.map((_, cIdx) => (
                            <td key={cIdx} className="whitespace-nowrap px-3 py-1.5 text-sage-800">
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Controlled Range Edit */}
                {canEditSelected && (
                  <form
                    onSubmit={(e) => void handleSaveRangeEdit(e)}
                    className="flex flex-col gap-2 rounded-lg border border-sage-500/60 bg-sage-50 p-3 sm:flex-row sm:items-end"
                  >
                    <div>
                      <label htmlFor="sheet-edit-range" className="block text-[11px] font-medium text-sage-800">
                        Cell / Range (A1)
                      </label>
                      <input
                        id="sheet-edit-range"
                        type="text"
                        value={editRange}
                        onChange={(e) => setEditRange(e.target.value)}
                        className="mt-1 w-40 rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 font-mono text-xs text-sage-900"
                      />
                    </div>
                    <div className="flex-1">
                      <label htmlFor="sheet-edit-value" className="block text-[11px] font-medium text-sage-800">
                        New Value
                      </label>
                      <input
                        id="sheet-edit-value"
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      type="submit"
                      icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Save Cell
                    </Button>
                  </form>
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
          aria-labelledby="new-sheet-title"
        >
          <form
            onSubmit={(e) => void handleCreateSpreadsheet(e)}
            className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl"
          >
            <h3 id="new-sheet-title" className="text-sm font-semibold text-sage-900">
              Create New Spreadsheet
            </h3>
            <input
              type="text"
              placeholder="Spreadsheet title (e.g. Monthly Audit Tracker)"
              value={newSheetTitle}
              onChange={(e) => setNewSheetTitle(e.target.value)}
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
