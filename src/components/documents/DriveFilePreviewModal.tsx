import {
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  canPreviewDriveItem,
  formatDriveFileSize,
  sanitizeDriveWebUrl,
  type DriveItemRecord,
} from '../../utils/driveIntegration';
import { Button } from '../ui/Button';

interface DriveFilePreviewModalProps {
  item: DriveItemRecord | null;
  canDownload: boolean;
  canShare: boolean;
  canTrash: boolean;
  canRestore: boolean;
  onClose: () => void;
  onDownload: (item: DriveItemRecord) => void;
  onShare: (item: DriveItemRecord) => void;
  onTrash: (item: DriveItemRecord) => void;
  onRestore: (item: DriveItemRecord) => void;
  onOpenTask?: (taskId: string) => void;
}

export function DriveFilePreviewModal({
  item,
  canDownload,
  canShare,
  canTrash,
  canRestore,
  onClose,
  onDownload,
  onShare,
  onTrash,
  onRestore,
  onOpenTask,
}: DriveFilePreviewModalProps) {
  if (!item) return null;
  const safeUrl = sanitizeDriveWebUrl(item.webViewLink);
  const previewSupported = canPreviewDriveItem(item);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-preview-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-sage-500 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-sage-500/60 px-5 py-3.5">
          <div className="min-w-0">
            <h3
              id="drive-preview-title"
              className="flex items-center gap-2 truncate text-sm font-semibold text-sage-900"
            >
              <FileText className="h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span className="truncate">{item.name}</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-sage-700">
              {item.source === 'task_attachment' ? 'TASKPAD Task Attachment' : 'Company Google Drive'}
              {item.sensitive ? ' · Sensitive' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-sage-700 hover:bg-sage-100"
            aria-label="Close file details"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-sage-500/50 bg-sage-50 p-3 text-xs">
            <div>
              <dt className="text-sage-700">File Type</dt>
              <dd className="mt-0.5 font-semibold uppercase text-sage-900">{item.category}</dd>
            </div>
            <div>
              <dt className="text-sage-700">Size</dt>
              <dd className="mt-0.5 font-mono font-semibold text-sage-900">
                {formatDriveFileSize(item.sizeBytes)}
              </dd>
            </div>
            <div>
              <dt className="text-sage-700">Location / Folder</dt>
              <dd className="mt-0.5 truncate font-medium text-sage-900">{item.folderLabel}</dd>
            </div>
            <div>
              <dt className="text-sage-700">Modified</dt>
              <dd className="mt-0.5 font-mono text-sage-900">
                {item.modifiedTime ? item.modifiedTime.slice(0, 16).replace('T', ' ') : '—'}
              </dd>
            </div>
          </dl>

          <div className="rounded-lg border border-sage-500/50 bg-white p-3 text-xs text-sage-700">
            {previewSupported ? (
              safeUrl ? (
                <div className="flex flex-col gap-2">
                  <p>This document supports secure preview directly in Google Drive.</p>
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-brand-green bg-dusad-green-100/70 px-3 py-1.5 text-xs font-medium text-dusad-green-700 hover:bg-dusad-green-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Secure Preview
                  </a>
                </div>
              ) : (
                <p>
                  Local task attachment metadata is stored in TASKPAD. Open the linked task to view
                  or download the browser copy.
                </p>
              )
            ) : (
              <p>Inline preview is unavailable for this file type. Use Download or Open Task.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sage-500/50 pt-3">
            {item.linkedTaskId && onOpenTask && (
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  onOpenTask(item.linkedTaskId!);
                  onClose();
                }}
              >
                Open Task
              </Button>
            )}
            {item.source === 'google_drive' && !item.trashed && canDownload && (
              <Button
                variant="secondary"
                size="sm"
                icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onDownload(item)}
              >
                Download
              </Button>
            )}
            {item.source === 'google_drive' && !item.trashed && canShare && (
              <Button
                variant="secondary"
                size="sm"
                icon={<Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onShare(item)}
              >
                Share
              </Button>
            )}
            {item.source === 'google_drive' && !item.trashed && canTrash && (
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onTrash(item)}
              >
                Move to Trash
              </Button>
            )}
            {item.source === 'google_drive' && item.trashed && canRestore && (
              <Button
                variant="primary"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onRestore(item)}
              >
                Restore
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
