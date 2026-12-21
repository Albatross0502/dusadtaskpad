import { useState, type ChangeEvent } from 'react';
import {
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { TaskAttachmentRecord, TaskRecord } from '../../types/domain';
import {
  MAX_INLINE_ATTACHMENT_BYTES,
  formatFileSize,
  getTaskAttachments,
} from '../../utils/taskWorkspace';
import {
  MAX_INDEXEDDB_ATTACHMENT_BYTES,
  getFileBlob,
  saveFileBlob,
} from '../../utils/fileStore';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface TaskAttachmentsPanelProps {
  task: TaskRecord;
  actorId: string;
  actorName: string;
  timestamp: string;
  onAddAttachment: (attachment: TaskAttachmentRecord) => void;
  onRemoveAttachment: (attachmentId: string) => void;
}

function decodeTextDataUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
      return null;
    }
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return null;
  }
}

export function TaskAttachmentsPanel({
  task,
  actorId,
  actorName,
  timestamp,
  onAddAttachment,
  onRemoveAttachment,
}: TaskAttachmentsPanelProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<TaskAttachmentRecord | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<TaskAttachmentRecord | null>(null);

  const attachments = getTaskAttachments(task);

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const attId = `ATT-${Date.now()}`;
    const baseAttachment: TaskAttachmentRecord = {
      id: attId,
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      uploadedById: actorId,
      uploadedByName: actorName,
      uploadedAt: timestamp,
    };

    if (file.size <= MAX_INLINE_ATTACHMENT_BYTES) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : undefined;
        onAddAttachment({
          ...baseAttachment,
          dataUrl: result,
          storageKind: 'localstorage',
        });
      };
      reader.onerror = () => {
        setUploadError('Could not read the selected file in your browser.');
      };
      reader.readAsDataURL(file);
      return;
    }

    if (file.size <= MAX_INDEXEDDB_ATTACHMENT_BYTES) {
      void saveFileBlob(attId, file, {
        name: file.name,
        mimeType: baseAttachment.mimeType,
        sizeBytes: file.size,
      }).then((res) => {
        if (res.ok) {
          onAddAttachment({
            ...baseAttachment,
            storageKind: 'indexeddb',
            previewNote: 'Stored locally in browser IndexedDB on this device.',
          });
        } else {
          onAddAttachment({
            ...baseAttachment,
            storageKind: 'metadata',
            previewNote: `Stored as metadata only (${res.error ?? 'IndexedDB unavailable'}).`,
          });
        }
      });
      return;
    }

    onAddAttachment({
      ...baseAttachment,
      storageKind: 'metadata',
      previewNote: `Stored as metadata only (exceeds ${formatFileSize(
        MAX_INDEXEDDB_ATTACHMENT_BYTES
      )} browser demo cap).`,
    });
  }

  async function handleDownloadStoredBlob(att: TaskAttachmentRecord) {
    const blob = await getFileBlob(att.id);
    if (!blob) {
      setUploadError('Could not find local IndexedDB copy for this file.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = att.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const isPreviewImage = Boolean(previewItem?.dataUrl && previewItem.mimeType.startsWith('image/'));
  const isPreviewText = Boolean(
    previewItem?.dataUrl &&
      (previewItem.mimeType.startsWith('text/') ||
        previewItem.mimeType === 'application/json' ||
        /\.(txt|csv|log|md)$/i.test(previewItem.name))
  );
  const decodedText = isPreviewText && previewItem?.dataUrl
    ? decodeTextDataUrl(previewItem.dataUrl)
    : null;

  return (
    <Surface className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-charcoal-900">
            Attachments ({attachments.length})
          </h3>
          <p className="mt-0.5 text-[11px] text-charcoal-500">
            ≤ 350 KB LocalStorage · up to 5 MB IndexedDB.
          </p>
        </div>
        <label
          htmlFor={`ws-attach-${task.id}`}
          className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-charcoal-200 bg-white px-3 text-xs font-medium text-charcoal-800 transition-colors hover:bg-charcoal-50"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Attach File
          <input
            id={`ws-attach-${task.id}`}
            type="file"
            onChange={handleFileSelected}
            className="sr-only"
          />
        </label>
      </div>

      {uploadError && (
        <p role="alert" className="mt-3 text-xs text-status-danger">
          {uploadError}
        </p>
      )}

      {attachments.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-charcoal-200 bg-charcoal-50/60 px-4 py-5 text-center">
          <Paperclip className="mx-auto h-5 w-5 text-charcoal-400" aria-hidden="true" />
          <p className="mt-1.5 text-xs font-medium text-charcoal-700">No files attached yet</p>
          <p className="mt-0.5 text-[11px] text-charcoal-500">
            Attach a report, PDF, CSV, or image to demonstrate completion evidence.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-charcoal-100">
          {attachments.map((att) => {
            const isImg = att.mimeType.startsWith('image/');
            return (
              <li key={att.id} className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-charcoal-50 text-charcoal-500">
                    {isImg ? (
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(att)}
                      className="block max-w-full truncate text-left text-xs font-medium text-charcoal-900 hover:text-brand-green"
                    >
                      {att.name}
                    </button>
                    <p className="mt-0.5 text-[11px] tabular-nums text-charcoal-500">
                      {formatFileSize(att.sizeBytes)} ·{' '}
                      {att.dataUrl
                        ? 'Preview ready'
                        : att.storageKind === 'indexeddb'
                          ? 'IndexedDB'
                          : 'Metadata only'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Preview attachment ${att.name}`}
                    onClick={() => setPreviewItem(att)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-charcoal-500 hover:bg-charcoal-100 hover:text-charcoal-900"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove attachment ${att.name}`}
                    onClick={() => setConfirmRemove(att)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-charcoal-500 hover:bg-red-50 hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="att-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-950/60 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-charcoal-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-charcoal-100 px-5 py-4">
              <div className="min-w-0">
                <h4
                  id="att-preview-title"
                  className="truncate font-display text-base font-semibold text-charcoal-900"
                >
                  {previewItem.name}
                </h4>
                <p className="mt-0.5 text-xs tabular-nums text-charcoal-500">
                  {formatFileSize(previewItem.sizeBytes)} · {previewItem.mimeType} · Added by{' '}
                  {previewItem.uploadedByName} ({previewItem.uploadedAt})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewItem(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-charcoal-500 hover:bg-charcoal-100 hover:text-charcoal-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {isPreviewImage && previewItem.dataUrl ? (
                <img
                  src={previewItem.dataUrl}
                  alt={previewItem.name}
                  className="mx-auto max-h-[55vh] rounded-lg border border-charcoal-200 object-contain"
                />
              ) : decodedText !== null ? (
                <pre className="max-h-[55vh] overflow-auto rounded-lg border border-charcoal-200 bg-charcoal-50 p-4 font-mono text-xs leading-relaxed text-charcoal-800 whitespace-pre-wrap">
                  {decodedText}
                </pre>
              ) : (
                <div className="rounded-lg border border-charcoal-200 bg-charcoal-50 p-5 text-sm text-charcoal-700">
                  <p className="font-medium text-charcoal-900">Inline preview not available</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-charcoal-600">
                    {previewItem.previewNote ??
                      'Your browser stores this file locally for demonstration only. Open Documents → Task Attachments for full preview and library filters.'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-charcoal-100 px-5 py-3">
              {previewItem.dataUrl ? (
                <a
                  href={previewItem.dataUrl}
                  download={previewItem.name}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-charcoal-200 bg-white px-3 text-xs font-medium text-charcoal-800 hover:bg-charcoal-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download
                </a>
              ) : previewItem.storageKind === 'indexeddb' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleDownloadStoredBlob(previewItem)}
                >
                  Download
                </Button>
              ) : null}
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
          aria-labelledby="att-remove-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-charcoal-200 bg-white p-6 shadow-xl">
            <h4 id="att-remove-title" className="font-display text-lg font-semibold text-charcoal-900">
              Remove Attachment?
            </h4>
            <p className="mt-2 text-sm text-charcoal-600">
              Remove <span className="font-medium text-charcoal-900">{confirmRemove.name}</span> from{' '}
              {task.id}? This only updates your local browser demonstration records.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  onRemoveAttachment(confirmRemove.id);
                  setConfirmRemove(null);
                }}
              >
                Confirm Remove
              </Button>
            </div>
          </div>
        </div>
      )}
    </Surface>
  );
}
