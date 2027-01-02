import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Info,
  Paperclip,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DemoDataset, TaskAttachmentRecord, TaskRecord } from '../../types/domain';
import {
  formatFileSize,
} from '../../utils/taskWorkspace';
import {
  getFileBlob,
  getIndexedDbStats,
  type IndexedDbStats,
} from '../../utils/fileStore';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import {
  downloadTaskAttachment,
  fetchDriveFileObjectUrl,
  fetchStorageStatus,
  getTaskAttachmentSignedUrl,
  softDeleteDriveAttachment,
  uploadTaskAttachmentFile,
  type StorageStatusResponse,
} from '../../lib/supabase/storage';
import {
  flattenTaskAttachments,
  getLinkedDocumentsList,
  summarizeAttachmentLibrary,
  type AttachmentFileGroup,
  type AttachmentStorageFilter,
  type DocumentsRouteId,
  type FlattenedAttachmentItem,
} from '../../utils/documents';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { useEscapeKey } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { DocumentsSubNav } from './DocumentsSubNav';
import { GoogleDriveWorkspaceCard } from './GoogleDriveWorkspaceCard';

interface TaskAttachmentsLibraryViewProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  actorId: string;
  actorName: string;
  timestamp: string;
  onNavigate: (routeId: DocumentsRouteId) => void;
  onOpenTask: (task: TaskRecord) => void;
  onAddAttachment: (taskId: string, attachment: TaskAttachmentRecord) => void;
  onRemoveAttachment: (taskId: string, attachmentId: string) => void;
}

const STORAGE_LABEL: Record<
  'google_drive' | 'supabase' | 'localstorage' | 'indexeddb' | 'metadata',
  string
> = {
  google_drive: 'Google Drive',
  supabase: 'Supabase Storage',
  localstorage: 'LocalStorage',
  indexeddb: 'IndexedDB',
  metadata: 'Metadata only',
};

function decodeTextDataUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      return null;
    }
    const binary = atob(dataUrl.slice(commaIdx + 1));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return null;
  }
}

export function TaskAttachmentsLibraryView({
  dataset,
  authorisedTasks,
  actorId,
  actorName,
  timestamp,
  onNavigate,
  onOpenTask,
  onAddAttachment,
  onRemoveAttachment,
}: TaskAttachmentsLibraryViewProps) {
  const { t } = useLanguage();
  const supabaseEnabled = isSupabaseClientEnabled();
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('All');
  const [fileGroup, setFileGroup] = useState<AttachmentFileGroup>('All');
  const [storageKind, setStorageKind] = useState<AttachmentStorageFilter>('All');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(authorisedTasks[0]?.id ?? '');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [previewItem, setPreviewItem] = useState<FlattenedAttachmentItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewMissingBlob, setPreviewMissingBlob] = useState(false);
  const [storageStatus, setStorageStatus] = useState<StorageStatusResponse | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<FlattenedAttachmentItem | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEscapeKey(uploadModalOpen || Boolean(previewItem) || Boolean(confirmRemove), () => {
    setUploadModalOpen(false);
    setPreviewItem(null);
    setConfirmRemove(null);
  });

  const [idbStats, setIdbStats] = useState<IndexedDbStats>({
    supported: true,
    count: 0,
    totalBytes: 0,
  });

  const allItems = useMemo(
    () =>
      flattenTaskAttachments(dataset, authorisedTasks, {
        query: '',
        departmentId: 'All',
        fileGroup: 'All',
        storageKind: 'All',
      }),
    [dataset, authorisedTasks]
  );

  const effectiveDepartmentId =
    departmentId === 'All' || dataset.departments.some((d) => d.id === departmentId)
      ? departmentId
      : 'All';

  const effectiveSelectedTaskId = authorisedTasks.some((t) => t.id === selectedTaskId)
    ? selectedTaskId
    : authorisedTasks[0]?.id ?? '';

  const filteredItems = useMemo(
    () =>
      flattenTaskAttachments(dataset, authorisedTasks, {
        query,
        departmentId: effectiveDepartmentId,
        fileGroup,
        storageKind,
      }),
    [dataset, authorisedTasks, query, effectiveDepartmentId, fileGroup, storageKind]
  );

  const summary = useMemo(() => summarizeAttachmentLibrary(allItems), [allItems]);

  const linkedCount = useMemo(() => {
    const allowedIds = new Set(authorisedTasks.map((t) => t.id));
    return getLinkedDocumentsList(dataset).filter((doc) => allowedIds.has(doc.taskId)).length;
  }, [dataset, authorisedTasks]);

  useEffect(() => {
    let active = true;
    void fetchStorageStatus().then((status) => {
      if (active) {
        setStorageStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getIndexedDbStats().then((stats) => {
      if (active) {
        setIdbStats(stats);
      }
    });
    return () => {
      active = false;
    };
  }, [allItems.length]);

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    async function loadPreview() {
      setPreviewBlobUrl(null);
      setPreviewText(null);
      setPreviewMissingBlob(false);
      if (!previewItem) {
        return;
      }
      const { attachment } = previewItem;
      const isTextLike =
        attachment.mimeType.startsWith('text/') ||
        attachment.mimeType === 'application/json' ||
        /\.(txt|csv|log|md|json)$/i.test(attachment.name);

      if (attachment.dataUrl) {
        if (isTextLike) {
          setPreviewText(decodeTextDataUrl(attachment.dataUrl));
        }
        return;
      }

      if (previewItem.storageKind === 'google_drive' && attachment.driveFileId) {
        setPreviewLoading(true);
        const proxied = await fetchDriveFileObjectUrl(attachment.driveFileId);
        if (cancelled) {
          if (proxied.url) URL.revokeObjectURL(proxied.url);
          return;
        }
        setPreviewLoading(false);
        if (!proxied.url) {
          setPreviewMissingBlob(true);
          return;
        }
        revokedUrl = proxied.url;
        setPreviewBlobUrl(proxied.url);
        if (isTextLike) {
          try {
            const resp = await fetch(proxied.url);
            if (resp.ok) {
              const text = await resp.text();
              if (!cancelled) setPreviewText(text);
            }
          } catch {
            // optional text preview
          }
        }
        return;
      }

      if (previewItem.storageKind === 'supabase' && attachment.storagePath) {
        setPreviewLoading(true);
        const signed = await getTaskAttachmentSignedUrl(attachment.storagePath, 300);
        if (cancelled) {
          return;
        }
        setPreviewLoading(false);
        if (!signed.url) {
          setPreviewMissingBlob(true);
          return;
        }
        setPreviewBlobUrl(signed.url);
        if (isTextLike) {
          try {
            const resp = await fetch(signed.url);
            if (resp.ok) {
              const text = await resp.text();
              if (!cancelled) setPreviewText(text);
            }
          } catch {
            // optional text preview
          }
        }
        return;
      }

      if (previewItem.storageKind === 'indexeddb') {
        setPreviewLoading(true);
        const blob = await getFileBlob(attachment.id);
        if (cancelled) {
          return;
        }
        setPreviewLoading(false);
        if (blob) {
          if (isTextLike) {
            const text = await blob.text();
            if (!cancelled) {
              setPreviewText(text);
            }
          }
          revokedUrl = URL.createObjectURL(blob);
          setPreviewBlobUrl(revokedUrl);
        } else {
          setPreviewMissingBlob(true);
        }
      }
    }

    void loadPreview();
    return () => {
      cancelled = true;
      if (revokedUrl) {
        URL.revokeObjectURL(revokedUrl);
      }
    };
  }, [previewItem]);

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (!effectiveSelectedTaskId) {
      setUploadError('Please select a task first.');
      return;
    }

    setUploadBusy(true);
    try {
      const res = await uploadTaskAttachmentFile({
        file,
        taskId: effectiveSelectedTaskId,
        actorId,
        actorName,
        timestamp,
      });
      if (res.error || !res.attachment) {
        setUploadError(res.error ?? 'Could not process the selected file.');
        return;
      }
      onAddAttachment(effectiveSelectedTaskId, res.attachment);
      setUploadModalOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not process the selected file.');
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleDownload(item: FlattenedAttachmentItem) {
    const res = await downloadTaskAttachment(item.attachment);
    if (!res.ok) {
      setPreviewItem(item);
    }
  }

  function renderFileIcon(group: FlattenedAttachmentItem['fileGroup']) {
    if (group === 'Image') {
      return <ImageIcon className="h-4 w-4 text-brand-green" aria-hidden="true" />;
    }
    if (group === 'Spreadsheet') {
      return <FileSpreadsheet className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />;
    }
    return <FileText className="h-4 w-4 text-sage-700" aria-hidden="true" />;
  }

  const localStorageBytes = useMemo(
    () =>
      allItems
        .filter((i) => i.storageKind === 'localstorage')
        .reduce((sum, i) => sum + i.attachment.sizeBytes, 0),
    [allItems]
  );

  const previewSourceUrl = previewItem?.attachment.dataUrl ?? previewBlobUrl;
  const isPreviewImg = Boolean(
    previewSourceUrl && previewItem?.fileGroup === 'Image'
  );
  const isPreviewPdf = Boolean(
    previewSourceUrl && previewItem?.fileGroup === 'PDF'
  );
  const driveActive = storageStatus?.activeProvider === 'google_drive';
  const cloudConfigured = Boolean(driveActive || supabaseEnabled || storageStatus?.supabaseConfigured);
  const folderPattern = storageStatus?.folderPattern ?? 'DUSAD TASKPAD/<Department>/<Task ID>';
  const cloudItems = allItems.filter(
    (item) => item.storageKind === 'google_drive' || item.storageKind === 'supabase'
  );
  const cloudBytes = cloudItems.reduce((acc, item) => acc + (item.attachment.sizeBytes || 0), 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('docs.attachments.eyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('docs.attachments.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {t(supabaseEnabled ? 'docs.attachments.subtitleLive' : 'docs.attachments.subtitle')}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => {
            setUploadError(null);
            if (effectiveSelectedTaskId !== selectedTaskId) {
              setSelectedTaskId(effectiveSelectedTaskId);
            }
            setUploadModalOpen(true);
          }}
          disabled={authorisedTasks.length === 0}
        >
          {t('docs.attachments.attachBtn')}
        </Button>
      </div>

      {/* Honest Storage Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          {driveActive ? (
            <>
              <strong className="font-semibold text-sage-900">Google Drive storage active:</strong>{' '}
              Uploaded files are saved to <span className="font-mono">{folderPattern}</span> with
              file metadata and soft-delete history tracked in Supabase.
            </>
          ) : (
            <>
              <strong className="font-semibold text-sage-900">
                {t(supabaseEnabled ? 'docs.attachments.noticeStrongLive' : 'docs.attachments.noticeStrong')}
              </strong>{' '}
              {supabaseEnabled
                ? t('docs.attachments.noticeBodyLive')
                : `${t('docs.attachments.noticeBody')} Google Drive is not configured in this environment yet; once enabled, files will organize under ${folderPattern}.`}
            </>
          )}
        </p>
      </div>

      <DocumentsSubNav
        activeRouteId="docs-attachments"
        attachmentCount={allItems.length}
        linkedCount={linkedCount}
        onNavigate={onNavigate}
      />

      <GoogleDriveWorkspaceCard
        tasks={authorisedTasks}
        departments={dataset.departments}
        onDriveFileUploaded={(taskId, uploaded) => {
          onAddAttachment(taskId, {
            id: `att-drive-${uploaded.fileId}`,
            name: uploaded.name,
            sizeBytes: uploaded.sizeBytes,
            mimeType: uploaded.mimeType,
            uploadedById: actorId,
            uploadedByName: actorName,
            uploadedAt: timestamp,
            storageKind: 'google_drive',
            driveFileId: uploaded.fileId,
            driveFolderId: uploaded.folderId,
            driveFolderPath: uploaded.folderPath,
            driveWebViewLink: uploaded.webViewLink,
          });
        }}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-sage-700" />
          <p className="text-xs font-medium text-sage-700">{t('docs.attachments.kpiTotal')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
            {summary.totalFiles}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            {summary.tasksWithFiles === 1
              ? t('docs.attachments.kpiAcrossOne')
              : t('docs.attachments.kpiAcross', { count: summary.tasksWithFiles })}
          </p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-lime" />
          <p className="text-xs font-medium text-sage-700">{t('docs.attachments.kpiSize')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-sage-900">
            {formatFileSize(summary.totalBytes)}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">{t('docs.attachments.kpiSizeSub')}</p>
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-brand-green" />
          <p className="text-xs font-medium text-sage-700">
            {t(cloudConfigured ? 'docs.attachments.kpiStorageLive' : 'docs.attachments.kpiStorage')}
          </p>
          {cloudConfigured ? (
            <>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                {cloudItems.length}
              </p>
              <p className="mt-0.5 text-[11px] text-sage-700">
                {formatFileSize(cloudBytes)} cloud ({summary.googleDriveCount} Drive ·{' '}
                {summary.supabaseCount} Supabase) · {summary.localStorageCount + summary.indexedDbCount} local
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-green-700">
                {summary.localStorageCount} / {summary.indexedDbCount}
              </p>
              <p className="mt-0.5 text-[11px] text-sage-700">
                {formatFileSize(localStorageBytes)} · {formatFileSize(idbStats.totalBytes)} IDB
              </p>
            </>
          )}
        </Surface>
        <Surface className="relative overflow-hidden p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-dusad-warm-500" />
          <p className="text-xs font-medium text-sage-700">{t('docs.attachments.kpiMetadata')}</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-dusad-warm-700">
            {summary.metadataCount}
          </p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            {idbStats.supported ? t('docs.attachments.kpiMetaCap') : t('docs.attachments.kpiIdbUnavailable')}
          </p>
        </Surface>
      </div>

      {/* Filters Toolbar */}
      <Surface className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <label htmlFor="attachments-search" className="sr-only">
              Search attachments
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="attachments-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('docs.attachments.searchPlaceholder')}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="attachments-type-filter" className="sr-only">
              Filter by file type
            </label>
            <select
              id="attachments-type-filter"
              value={fileGroup}
              onChange={(e) => setFileGroup(e.target.value as AttachmentFileGroup)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('docs.attachments.allTypes')}</option>
              <option value="Image">Images</option>
              <option value="PDF">PDF</option>
              <option value="Spreadsheet">Spreadsheets / CSV</option>
              <option value="Document">Documents / Text</option>
              <option value="Other">Other</option>
            </select>

            <label htmlFor="attachments-dept-filter" className="sr-only">
              Filter by department
            </label>
            <select
              id="attachments-dept-filter"
              value={effectiveDepartmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('docs.attachments.allDepartments')}</option>
              {dataset.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>

            <label htmlFor="attachments-storage-filter" className="sr-only">
              Filter by storage tier
            </label>
            <select
              id="attachments-storage-filter"
              value={storageKind}
              onChange={(e) => setStorageKind(e.target.value as AttachmentStorageFilter)}
              className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="All">{t('docs.attachments.allStorage')}</option>
              <option value="google_drive">Google Drive</option>
              <option value="supabase">Supabase Storage</option>
              <option value="localstorage">LocalStorage</option>
              <option value="indexeddb">IndexedDB</option>
              <option value="metadata">Metadata only</option>
            </select>
          </div>
        </div>
      </Surface>

      {/* Attachments List */}
      <Surface className="overflow-hidden">
        {filteredItems.length === 0 ? (
          <EmptyState
            title={allItems.length === 0 ? 'No attachments uploaded yet' : 'No matching attachments'}
            description={
              allItems.length === 0
                ? 'Select "Attach File to Task" above to add a CSV, text file, PDF, or image from your device.'
                : 'Try adjusting your search or filter selections.'
            }
            actionLabel={allItems.length === 0 ? 'Attach File to Task' : 'Reset filters'}
            onAction={() => {
              if (allItems.length === 0) {
                setUploadModalOpen(true);
              } else {
                setQuery('');
                setDepartmentId('All');
                setFileGroup('All');
                setStorageKind('All');
              }
            }}
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-sage-500/70 bg-sage-100/90 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                    <th className="px-4 py-3">File</th>
                    <th className="px-4 py-3">Task</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Storage</th>
                    <th className="px-4 py-3">Uploaded</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-500/45">
                  {filteredItems.map((item) => (
                    <tr key={`${item.task.id}-${item.attachment.id}`} className="transition-colors hover:bg-sage-100/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-dusad-green-100/70">
                            {renderFileIcon(item.fileGroup)}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="block max-w-[220px] truncate text-left font-medium text-sage-900 hover:text-dusad-green-700"
                            >
                              {item.attachment.name}
                            </button>
                            <p className="text-[11px] text-sage-700">
                              {item.attachment.uploadedByName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenTask(item.task)}
                          className="text-left hover:text-dusad-green-700"
                        >
                          <span className="font-mono text-xs font-semibold text-sage-900">
                            {item.task.id}
                          </span>
                          <span className="block max-w-[200px] truncate text-xs text-sage-700">
                            {item.departmentName}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs text-sage-800">{item.fileGroup}</td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-sage-800">
                        {formatFileSize(item.attachment.sizeBytes)}
                      </td>
                      <td className="px-4 py-3 text-xs text-sage-800">
                        <span className="inline-flex items-center gap-1">
                          <HardDrive className="h-3 w-3 text-sage-700" aria-hidden="true" />
                          {STORAGE_LABEL[item.storageKind]}
                        </span>
                        {item.attachment.driveFolderPath && (
                          <span
                            className="mt-0.5 block max-w-[200px] truncate font-mono text-[10px] text-sage-700"
                            title={item.attachment.driveFolderPath}
                          >
                            {item.attachment.driveFolderPath}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-sage-700">
                        {item.attachment.uploadedAt}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            aria-label={`Preview ${item.attachment.name}`}
                            onClick={() => setPreviewItem(item)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {item.storageKind !== 'metadata' && (
                            <button
                              type="button"
                              aria-label={`Download ${item.attachment.name}`}
                              onClick={() => void handleDownload(item)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
                            >
                              <Download className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${item.attachment.name}`}
                            onClick={() => setConfirmRemove(item)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-sage-500/45 md:hidden">
              {filteredItems.map((item) => (
                <li key={`${item.task.id}-${item.attachment.id}`} className="flex flex-col gap-2.5 p-4">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-dusad-green-100/70">
                      {renderFileIcon(item.fileGroup)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-sage-900">
                        {item.attachment.name}
                      </p>
                      <p className="mt-0.5 text-xs text-sage-700">
                        {item.task.id} · {item.fileGroup} · {formatFileSize(item.attachment.sizeBytes)} ·{' '}
                        {STORAGE_LABEL[item.storageKind]}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pl-10">
                    <Button variant="secondary" size="sm" onClick={() => setPreviewItem(item)}>
                      Preview
                    </Button>
                    {item.storageKind !== 'metadata' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleDownload(item)}
                      >
                        Download
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenTask(item.task)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-sage-500/80 bg-white px-2.5 text-xs font-medium text-sage-800 hover:bg-sage-100 hover:text-sage-900"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Task
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.attachment.name}`}
                      onClick={() => setConfirmRemove(item)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sage-500/80 bg-white text-sage-700 transition-colors hover:border-status-danger/40 hover:bg-status-danger/8 hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Surface>

      {/* Upload Modal */}
      {uploadModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lib-upload-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-lg rounded-xl border border-sage-500 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 px-5 py-4">
              <div>
                <h3 id="lib-upload-title" className="font-display text-lg font-semibold text-sage-900">
                  Attach File to Task
                </h3>
                <p className="mt-0.5 text-xs text-sage-700">
                  {driveActive
                    ? `Uploads to Google Drive under ${folderPattern} with metadata stored in Supabase (max 25 MB).`
                    : supabaseEnabled
                      ? 'Files upload to private Supabase Storage under RLS (local fallback if offline).'
                      : `Browser-local preview mode (≤ 350 KB LocalStorage, ≤ 5 MB IndexedDB). Connect Google Drive to store live files under ${folderPattern}.`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close upload modal"
                onClick={() => setUploadModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-4 p-5">
              <div>
                <label
                  htmlFor="lib-upload-task"
                  className="mb-1.5 block text-xs font-semibold text-sage-800"
                >
                  Select Target Task
                </label>
                <select
                  id="lib-upload-task"
                  value={effectiveSelectedTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                >
                  {authorisedTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.id} — {task.title}
                    </option>
                  ))}
                </select>
              </div>

              <label
                htmlFor="lib-upload-file"
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-sage-500 bg-sage-100/80 px-6 py-8 text-center transition-colors hover:border-brand-green hover:bg-dusad-green-100/40 ${
                  uploadBusy ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                <Paperclip className="h-6 w-6 text-dusad-green-700" aria-hidden="true" />
                <span className="mt-2 text-sm font-semibold text-sage-900">
                  {uploadBusy ? 'Saving file to browser storage...' : 'Choose a file from your device'}
                </span>
                <span className="mt-1 text-xs text-sage-700">
                  Supports images, PDF, CSV, text, JSON, spreadsheets, and documents
                </span>
                <input
                  id="lib-upload-file"
                  type="file"
                  onChange={(e) => void handleFileSelected(e)}
                  className="sr-only"
                />
              </label>

              {uploadError && (
                <p role="alert" className="text-xs font-medium text-status-danger">
                  {uploadError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-sage-500/60 px-5 py-3">
              <Button variant="secondary" size="sm" onClick={() => setUploadModalOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lib-preview-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-sage-500 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 px-5 py-4">
              <div className="min-w-0">
                <h3 id="lib-preview-title" className="truncate font-display text-base font-semibold text-sage-900">
                  {previewItem.attachment.name}
                </h3>
                <p className="mt-0.5 text-xs tabular-nums text-sage-700">
                  {previewItem.task.id} · {formatFileSize(previewItem.attachment.sizeBytes)} ·{' '}
                  {STORAGE_LABEL[previewItem.storageKind]} · {previewItem.attachment.uploadedByName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewItem(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-100 hover:text-sage-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {previewLoading ? (
                <p className="py-10 text-center text-sm text-sage-700">
                  {previewItem.storageKind === 'google_drive'
                    ? 'Loading file from Google Drive...'
                    : previewItem.storageKind === 'supabase'
                      ? 'Loading file from Supabase Storage...'
                      : 'Loading file from browser IndexedDB...'}
                </p>
              ) : isPreviewImg && previewSourceUrl ? (
                <img
                  src={previewSourceUrl}
                  alt={previewItem.attachment.name}
                  className="mx-auto max-h-[55vh] rounded-lg border border-sage-500/70 object-contain"
                />
              ) : previewText !== null ? (
                <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-lg border border-sage-500/70 bg-sage-100 p-4 font-mono text-xs leading-relaxed text-sage-800">
                  {previewText}
                </pre>
              ) : isPreviewPdf && previewSourceUrl ? (
                <iframe
                  title={previewItem.attachment.name}
                  src={previewSourceUrl}
                  className="h-[55vh] w-full rounded-lg border border-sage-500/70"
                />
              ) : (
                <div className="rounded-lg border border-sage-500/70 bg-sage-100 p-5 text-sm text-sage-800">
                  <p className="font-medium text-sage-900">
                    {previewMissingBlob
                      ? 'Local file copy not found'
                      : 'Inline preview not available'}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-sage-700">
                    {previewMissingBlob
                      ? previewItem.storageKind === 'google_drive'
                        ? 'Could not load this file from Google Drive. Make sure you are signed in with access to this task and Google Drive is configured.'
                        : previewItem.storageKind === 'supabase'
                          ? 'Could not load this file from private Supabase Storage.'
                          : 'This attachment record references IndexedDB storage, but the binary copy is no longer present in this browser (it may have been cleared or uploaded on another device).'
                      : previewItem.attachment.previewNote ??
                        'Use the Download button below if browser-local file bytes are available.'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sage-500/60 px-5 py-3">
              <Button
                variant="secondary"
                size="sm"
                icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  const task = previewItem.task;
                  setPreviewItem(null);
                  onOpenTask(task);
                }}
              >
                Open {previewItem.task.id}
              </Button>
              {previewItem.storageKind !== 'metadata' && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleDownload(previewItem)}
                >
                  Download
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setPreviewItem(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Confirmation Modal */}
      {confirmRemove && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lib-remove-title"
          className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
        >
          <div className="anim-modal-enter w-full max-w-md rounded-xl border border-sage-500 bg-white p-6 shadow-xl">
            <h3 id="lib-remove-title" className="font-display text-lg font-semibold text-sage-900">
              Remove Attachment?
            </h3>
            <p className="mt-2 text-sm text-sage-800">
              Remove <span className="font-medium text-sage-900">{confirmRemove.attachment.name}</span>{' '}
              from {confirmRemove.task.id}?{' '}
              {confirmRemove.storageKind === 'google_drive'
                ? 'This marks the attachment as removed in Supabase while keeping the original file preserved in Google Drive for audit safety.'
                : confirmRemove.storageKind === 'supabase'
                  ? 'This removes the reference from this task view while keeping the original object in Supabase Storage for audit safety.'
                  : 'This deletes the local browser copy only.'}
            </p>
            {removeError && (
              <p role="alert" className="mt-3 text-xs font-medium text-status-danger">
                {removeError}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={removeBusy}
                onClick={() => {
                  setRemoveError(null);
                  setConfirmRemove(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={removeBusy}
                onClick={() => {
                  void (async () => {
                    setRemoveError(null);
                    if (
                      confirmRemove.storageKind === 'google_drive' &&
                      confirmRemove.attachment.driveFileId
                    ) {
                      setRemoveBusy(true);
                      try {
                        const res = await softDeleteDriveAttachment(
                          confirmRemove.attachment.driveFileId
                        );
                        if (!res.ok) {
                          setRemoveError(
                            res.message ?? 'Could not remove Google Drive attachment metadata.'
                          );
                          return;
                        }
                      } finally {
                        setRemoveBusy(false);
                      }
                    }
                    onRemoveAttachment(confirmRemove.task.id, confirmRemove.attachment.id);
                    setConfirmRemove(null);
                  })();
                }}
              >
                {removeBusy ? 'Removing…' : 'Confirm Remove'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
