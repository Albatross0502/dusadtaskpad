import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  MoveRight,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { getInMemoryCompanyToken, hasLiveAdminAuth } from '../../lib/auth/companyAuthClient';
import {
  createDriveFolderApi,
  downloadDriveFileApi,
  fetchDriveAuditLogs,
  fetchDriveFilesApi,
  fetchDriveStatus,
  restoreDriveFileApi,
  saveDrivePolicyApi,
  shareDriveFileApi,
  trashDriveFileApi,
  updateDriveFileApi,
  uploadDriveFileApi,
  type DriveAuditLogItem,
  type DriveStatusResponse,
} from '../../lib/google/driveWorkspaceClient';
import type { DemoDataset, DemoUser, TaskRecord } from '../../types/domain';
import {
  buildDriveItemsFromTaskAttachments,
  createDefaultDrivePolicy,
  filterDriveItems,
  formatDriveFileSize,
  validateDriveUploadFile,
  type DriveFileCategory,
  type DriveItemRecord,
  type DrivePolicyConfig,
  type DriveShareRole,
} from '../../utils/driveIntegration';
import { CENTRAL_COMPANY_GOOGLE_EMAIL } from '../../utils/googleArchitecture';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Surface } from '../ui/StateDisplay';
import { DriveAccessPanel } from './DriveAccessPanel';
import { DriveFilePreviewModal } from './DriveFilePreviewModal';
import { DriveShareModal } from './DriveShareModal';

interface MyFilesViewProps {
  dataset: DemoDataset;
  authorisedTasks: readonly TaskRecord[];
  currentUser: DemoUser;
  onViewTask: (task: TaskRecord) => void;
}

const FILE_TYPE_FILTERS: Array<{ id: DriveFileCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Types' },
  { id: 'folder', label: 'Folders' },
  { id: 'pdf', label: 'PDF' },
  { id: 'word', label: 'Word' },
  { id: 'excel', label: 'Excel' },
  { id: 'image', label: 'Images' },
  { id: 'text', label: 'Text' },
  { id: 'other', label: 'Other' },
];

function renderItemIcon(category: DriveFileCategory) {
  switch (category) {
    case 'folder':
      return <Folder className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />;
    case 'pdf':
      return <FileText className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />;
    case 'word':
      return <FileText className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />;
    case 'excel':
      return <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />;
    case 'image':
      return <ImageIcon className="h-4 w-4 shrink-0 text-purple-600" aria-hidden="true" />;
    default:
      return <FileText className="h-4 w-4 shrink-0 text-sage-700" aria-hidden="true" />;
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function MyFilesView({
  dataset,
  authorisedTasks,
  currentUser,
  onViewTask,
}: MyFilesViewProps) {
  const isAdminViewer = currentUser.role === 'super_admin' || currentUser.role === 'director';
  const hasLiveSession = hasLiveAdminAuth() || Boolean(getInMemoryCompanyToken());

  const [status, setStatus] = useState<DriveStatusResponse | null>(null);
  const [driveItems, setDriveItems] = useState<DriveItemRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<DriveAuditLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'amber' | 'rose' | 'green'; text: string } | null>(null);

  const [showAccessPanel, setShowAccessPanel] = useState(false);
  const [viewTrash, setViewTrash] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string | null; name: string }>>([
    { id: null, name: 'Company Drive' },
  ]);
  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id ?? null;

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<DriveFileCategory | 'all'>('all');

  const [previewItem, setPreviewItem] = useState<DriveItemRecord | null>(null);
  const [shareItem, setShareItem] = useState<DriveItemRecord | null>(null);
  const [confirmTrashItem, setConfirmTrashItem] = useState<DriveItemRecord | null>(null);
  const [confirmRestoreItem, setConfirmRestoreItem] = useState<DriveItemRecord | null>(null);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameItem, setRenameItem] = useState<DriveItemRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [moveItem, setMoveItem] = useState<DriveItemRecord | null>(null);
  const [moveTargetId, setMoveTargetId] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const departmentNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const d of dataset.departments) map[d.id] = d.name;
    return map;
  }, [dataset.departments]);

  const taskAttachmentItems = useMemo(
    () => buildDriveItemsFromTaskAttachments(authorisedTasks, departmentNames),
    [authorisedTasks, departmentNames]
  );

  const perms = status?.effectivePermissions ?? {
    view: true,
    upload: isAdminViewer,
    download: true,
    createFolder: isAdminViewer,
    rename: isAdminViewer,
    move: isAdminViewer,
    share: isAdminViewer,
    trash: isAdminViewer,
    restore: isAdminViewer,
  };

  const loadDriveData = useCallback(async () => {
    if (!hasLiveSession) {
      setStatus(null);
      setDriveItems([]);
      setAuditLogs([]);
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      const s = await fetchDriveStatus();
      setStatus(s);
      if (isAdminViewer) {
        const auditRes = await fetchDriveAuditLogs();
        if (auditRes.ok && auditRes.logs) setAuditLogs(auditRes.logs);
      }
      if (s.configured) {
        const filesRes = await fetchDriveFilesApi({
          folderId: viewTrash ? null : currentFolderId,
          trashed: viewTrash,
        });
        if (filesRes.ok && filesRes.items) {
          setDriveItems(filesRes.items);
        } else if (filesRes.message) {
          setNotice({ tone: 'amber', text: filesRes.message });
        }
      } else {
        setDriveItems([]);
      }
    } catch {
      setNotice({
        tone: 'amber',
        text: 'Unable to reach Drive sync service right now. Authorized TASKPAD attachments remain available.',
      });
    } finally {
      setLoading(false);
    }
  }, [currentFolderId, hasLiveSession, isAdminViewer, viewTrash]);

  useEffect(() => {
    void loadDriveData();
  }, [loadDriveData]);

  const combinedItems = useMemo(() => {
    if (viewTrash) return driveItems;
    return [...driveItems, ...taskAttachmentItems];
  }, [driveItems, taskAttachmentItems, viewTrash]);

  const visibleItems = useMemo(
    () =>
      filterDriveItems(combinedItems, {
        query: searchQuery,
        fileType: typeFilter,
        includeTrashed: viewTrash,
      }),
    [combinedItems, searchQuery, typeFilter, viewTrash]
  );

  const availableFolders = useMemo(
    () => driveItems.filter((i) => i.category === 'folder' && !i.trashed),
    [driveItems]
  );

  function handleOpenTaskById(taskId: string) {
    const task = authorisedTasks.find((t) => t.id === taskId);
    if (task) onViewTask(task);
  }

  async function handleSavePolicy(nextPolicy: DrivePolicyConfig) {
    const res = await saveDrivePolicyApi(nextPolicy);
    if (!res.ok) throw new Error(res.message ?? 'Unable to save Drive policy.');
    setNotice({ tone: 'green', text: 'Drive access policy updated.' });
    await loadDriveData();
  }

  async function handleCreateFolder(e: FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    if (!status?.configured) {
      setNotice({
        tone: 'amber',
        text: 'Live Google Drive credentials are not configured on the server yet. Folder creation requires a connected central Google account.',
      });
      setFolderModalOpen(false);
      return;
    }
    const res = await createDriveFolderApi({
      name: newFolderName.trim(),
      parentId: currentFolderId,
    });
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Could not create folder.' });
      return;
    }
    setNewFolderName('');
    setFolderModalOpen(false);
    setNotice({ tone: 'green', text: 'Folder created in Google Drive.' });
    await loadDriveData();
  }

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    const validation = validateDriveUploadFile(file);
    if (!validation.valid) {
      setNotice({ tone: 'rose', text: validation.error ?? 'Selected file failed validation.' });
      return;
    }
    if (!status?.configured) {
      setNotice({
        tone: 'amber',
        text: 'Live Google Drive credentials are not configured on the server yet. You can attach files directly inside any TASKPAD task.',
      });
      return;
    }
    setLoading(true);
    try {
      const base64Content = await readFileAsBase64(file);
      const res = await uploadDriveFileApi({
        fileName: validation.sanitizedFileName,
        mimeType: validation.resolvedMimeType,
        base64Content,
        parentId: currentFolderId,
      });
      if (!res.ok) {
        setNotice({ tone: 'rose', text: res.message ?? 'Upload failed.' });
        return;
      }
      setNotice({ tone: 'green', text: `Uploaded "${validation.sanitizedFileName}" to Google Drive.` });
      await loadDriveData();
    } catch {
      setNotice({ tone: 'rose', text: 'Upload failed while reading or sending the file.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleDownload(item: DriveItemRecord) {
    const res = await downloadDriveFileApi(item.id, item.name);
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Download failed.' });
    }
  }

  async function handleRenameSubmit(e: FormEvent) {
    e.preventDefault();
    if (!renameItem || !renameValue.trim()) return;
    const res = await updateDriveFileApi(renameItem.id, { name: renameValue.trim() });
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Rename failed.' });
      return;
    }
    setRenameItem(null);
    setNotice({ tone: 'green', text: 'File renamed.' });
    await loadDriveData();
  }

  async function handleMoveSubmit(e: FormEvent) {
    e.preventDefault();
    if (!moveItem || !moveTargetId.trim()) return;
    const res = await updateDriveFileApi(moveItem.id, { targetParentId: moveTargetId.trim() });
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Move failed.' });
      return;
    }
    setMoveItem(null);
    setNotice({ tone: 'green', text: 'File moved to permitted folder.' });
    await loadDriveData();
  }

  async function handleShare(fileId: string, email: string, role: DriveShareRole) {
    const res = await shareDriveFileApi(fileId, { email, role });
    if (!res.ok) throw new Error(res.message ?? 'Sharing failed.');
    setNotice({ tone: 'green', text: `Shared file with ${email} as ${role}.` });
    await loadDriveData();
  }

  async function handleConfirmTrash() {
    if (!confirmTrashItem) return;
    const target = confirmTrashItem;
    setConfirmTrashItem(null);
    const res = await trashDriveFileApi(target.id);
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Unable to move file to Trash.' });
      return;
    }
    setPreviewItem(null);
    setNotice({ tone: 'green', text: `Moved "${target.name}" to Google Drive Trash (recoverable).` });
    await loadDriveData();
  }

  async function handleConfirmRestore() {
    if (!confirmRestoreItem) return;
    const target = confirmRestoreItem;
    setConfirmRestoreItem(null);
    const res = await restoreDriveFileApi(target.id);
    if (!res.ok) {
      setNotice({ tone: 'rose', text: res.message ?? 'Unable to restore file.' });
      return;
    }
    setPreviewItem(null);
    setNotice({ tone: 'green', text: `Restored "${target.name}" from Trash.` });
    await loadDriveData();
  }

  const syncLive = Boolean(status?.configured);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Company Drive · Central Repository
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">My Files</h2>
          <p className="mt-1 text-xs text-sage-700">
            {isAdminViewer
              ? `Central company documents for ${status?.accountEmail ?? CENTRAL_COMPANY_GOOGLE_EMAIL} combined with authorized TASKPAD task attachments.`
              : 'Your authorized company documents and TASKPAD task attachments.'}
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
              {showAccessPanel ? 'Back to Files' : 'Access & Audit'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void loadDriveData()}
            disabled={!hasLiveSession || loading}
          >
            Sync Now
          </Button>
          {perms.createFolder && !showAccessPanel && (
            <Button
              variant="secondary"
              size="sm"
              icon={<FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setFolderModalOpen(true)}
            >
              New Folder
            </Button>
          )}
          {perms.upload && !showAccessPanel && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.xls,.xlsx,.doc,.docx"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  void handleFileSelected(f);
                }}
              />
              <Button
                variant="primary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload File
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Honest sync status banner */}
      {!syncLive && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <span className="font-semibold">Google Drive sync not active yet:</span> Showing your
            live authorized <span className="font-semibold">TASKPAD task attachments ({taskAttachmentItems.length})</span>{' '}
            only.{' '}
            {isAdminViewer
              ? 'Sign in with verified Super Admin Gmail or Company Login ID with server Drive credentials configured for live central Drive storage.'
              : 'Your administrator has not connected central Google Drive storage yet. Files attached to your tasks appear here automatically.'}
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
        <DriveAccessPanel
          policy={status?.policy ?? createDefaultDrivePolicy()}
          departments={dataset.departments}
          auditLogs={auditLogs}
          canEditPolicy={currentUser.role === 'super_admin' && hasLiveSession}
          onSavePolicy={handleSavePolicy}
        />
      ) : (
        <>
          {/* Toolbar: Active/Trash + Breadcrumbs + Search/Filter */}
          <Surface className="p-3.5 sm:p-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-xs">
                  {viewTrash ? (
                    <span className="font-semibold text-rose-800">Trash (Recoverable)</span>
                  ) : (
                    breadcrumbs.map((crumb, idx) => (
                      <span key={`${crumb.id ?? 'root'}-${idx}`} className="inline-flex items-center gap-1">
                        {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-sage-500" aria-hidden="true" />}
                        <button
                          type="button"
                          onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                          className={`rounded px-1.5 py-0.5 hover:bg-sage-100 ${
                            idx === breadcrumbs.length - 1
                              ? 'font-semibold text-sage-900'
                              : 'text-sage-700'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </span>
                    ))
                  )}
                </nav>

                {isAdminViewer && (
                  <div className="inline-flex overflow-hidden rounded-lg border border-sage-500">
                    <button
                      type="button"
                      onClick={() => setViewTrash(false)}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                        !viewTrash ? 'bg-dusad-green-100 text-dusad-green-700' : 'bg-white text-sage-800 hover:bg-sage-100'
                      }`}
                    >
                      Active Files
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewTrash(true)}
                      className={`border-l border-sage-500 px-3 py-1.5 text-xs font-medium transition-colors ${
                        viewTrash ? 'bg-rose-50 text-rose-800' : 'bg-white text-sage-800 hover:bg-sage-100'
                      }`}
                    >
                      Trash
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px]">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-600"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    placeholder="Search filename, folder, or task ID…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-lg border border-sage-500 bg-white py-1.5 pl-8 pr-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by file type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as DriveFileCategory | 'all')}
                  className="rounded-lg border border-sage-500 bg-white px-2.5 py-1.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                >
                  {FILE_TYPE_FILTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Surface>

          {/* Files & Folders Table */}
          <Surface className="overflow-hidden">
            {visibleItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                <Folder className="h-8 w-8 text-sage-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-sage-900">
                  {viewTrash ? 'Trash is empty' : 'No matching files or folders'}
                </p>
                <p className="max-w-sm text-xs text-sage-700">
                  {viewTrash
                    ? 'Soft-deleted Google Drive files will appear here for authorized recovery.'
                    : syncLive
                      ? 'Upload a document, create a folder, or adjust your search filters.'
                      : 'No authorized TASKPAD task attachments match your current filter. Attach files inside any task or connect central Google Drive on the server.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-sage-500/60 bg-sage-50 text-sage-700">
                      <th className="px-4 py-2.5 font-medium">Name</th>
                      <th className="px-3 py-2.5 font-medium">Type</th>
                      <th className="px-3 py-2.5 font-medium">Size</th>
                      <th className="px-3 py-2.5 font-medium">Folder / Task</th>
                      <th className="px-3 py-2.5 font-medium">Modified</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b border-sage-400/40 last:border-b-0 hover:bg-sage-50/70"
                      >
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (item.category === 'folder' && !item.trashed) {
                                setBreadcrumbs((prev) => [...prev, { id: item.id, name: item.name }]);
                              } else {
                                setPreviewItem(item);
                              }
                            }}
                            className="inline-flex max-w-[260px] items-center gap-2 text-left font-medium text-sage-900 hover:text-dusad-green-700"
                          >
                            {renderItemIcon(item.category)}
                            <span className="truncate">{item.name}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 uppercase text-sage-700">{item.category}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-sage-700">
                          {item.category === 'folder' ? '—' : formatDriveFileSize(item.sizeBytes)}
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2.5 text-sage-700">
                          {item.folderLabel}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-sage-700">
                          {item.modifiedTime ? item.modifiedTime.slice(0, 10) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              title="Preview / Details"
                              className="rounded p-1 text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            {item.source === 'google_drive' && !item.trashed && item.category !== 'folder' && perms.download && (
                              <button
                                type="button"
                                onClick={() => void handleDownload(item)}
                                title="Download"
                                className="rounded p-1 text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.source === 'google_drive' && !item.trashed && perms.rename && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenameItem(item);
                                  setRenameValue(item.name);
                                }}
                                title="Rename"
                                className="rounded p-1 text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.source === 'google_drive' && !item.trashed && perms.move && availableFolders.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoveItem(item);
                                  setMoveTargetId(availableFolders[0]?.id ?? '');
                                }}
                                title="Move"
                                className="rounded p-1 text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                              >
                                <MoveRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.source === 'google_drive' && !item.trashed && perms.share && (
                              <button
                                type="button"
                                onClick={() => setShareItem(item)}
                                title="Share"
                                className="rounded p-1 text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                              >
                                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.source === 'google_drive' && !item.trashed && perms.trash && (
                              <button
                                type="button"
                                onClick={() => setConfirmTrashItem(item)}
                                title="Move to Trash"
                                className="rounded p-1 text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.source === 'google_drive' && item.trashed && perms.restore && (
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreItem(item)}
                                title="Restore from Trash"
                                className="rounded p-1 text-dusad-green-700 hover:bg-dusad-green-100"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </>
      )}

      {/* Create Folder Modal */}
      {folderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-new-folder-title"
        >
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl"
          >
            <h3 id="drive-new-folder-title" className="text-sm font-semibold text-sage-900">
              Create New Folder
            </h3>
            <p className="mt-1 text-xs text-sage-700">
              Created inside <span className="font-semibold">{breadcrumbs[breadcrumbs.length - 1]?.name}</span>.
            </p>
            <input
              type="text"
              placeholder="Folder name (e.g. Compliance 2027)"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="mt-3 w-full rounded-lg border border-sage-500 px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" type="button" onClick={() => setFolderModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Create Folder
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Modal */}
      {renameItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-rename-title"
        >
          <form
            onSubmit={(e) => void handleRenameSubmit(e)}
            className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl"
          >
            <h3 id="drive-rename-title" className="text-sm font-semibold text-sage-900">
              Rename File or Folder
            </h3>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="mt-3 w-full rounded-lg border border-sage-500 px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" type="button" onClick={() => setRenameItem(null)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Save Name
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Move Modal */}
      {moveItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-move-title"
        >
          <form
            onSubmit={(e) => void handleMoveSubmit(e)}
            className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl"
          >
            <h3 id="drive-move-title" className="text-sm font-semibold text-sage-900">
              Move &ldquo;{moveItem.name}&rdquo;
            </h3>
            <select
              value={moveTargetId}
              onChange={(e) => setMoveTargetId(e.target.value)}
              className="mt-3 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs text-sage-900"
            >
              {availableFolders
                .filter((f) => f.id !== moveItem.id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" type="button" onClick={() => setMoveItem(null)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Move File
              </Button>
            </div>
          </form>
        </div>
      )}

      <DriveFilePreviewModal
        item={previewItem}
        canDownload={perms.download}
        canShare={perms.share}
        canTrash={perms.trash}
        canRestore={perms.restore}
        onClose={() => setPreviewItem(null)}
        onDownload={(it) => void handleDownload(it)}
        onShare={(it) => {
          setPreviewItem(null);
          setShareItem(it);
        }}
        onTrash={(it) => setConfirmTrashItem(it)}
        onRestore={(it) => setConfirmRestoreItem(it)}
        onOpenTask={handleOpenTaskById}
      />

      <DriveShareModal
        item={shareItem}
        onClose={() => setShareItem(null)}
        onShare={handleShare}
      />

      <ConfirmDialog
        open={Boolean(confirmTrashItem)}
        title="Move File to Trash?"
        description={`"${confirmTrashItem?.name ?? ''}" will be moved to Google Drive Trash. It will NOT be permanently deleted and authorized administrators can restore it.`}
        confirmLabel="Move to Trash"
        tone="danger"
        onConfirm={() => void handleConfirmTrash()}
        onClose={() => setConfirmTrashItem(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRestoreItem)}
        title="Restore File from Trash?"
        description={`Restore "${confirmRestoreItem?.name ?? ''}" back to the active company Drive workspace?`}
        confirmLabel="Restore File"
        tone="primary"
        onConfirm={() => void handleConfirmRestore()}
        onClose={() => setConfirmRestoreItem(null)}
      />
    </div>
  );
}
