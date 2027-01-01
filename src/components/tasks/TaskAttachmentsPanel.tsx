import { useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Camera,
  Cloud,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import type { TaskAttachmentRecord, TaskRecord } from '../../types/domain';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import {
  ATTACHMENT_ACCEPT_ATTR,
  IMAGE_ACCEPT_ATTR,
  softDeleteDriveAttachment,
  uploadTaskAttachmentFile,
} from '../../lib/supabase/storage';
import {
  formatFileSize,
  getTaskAttachments,
} from '../../utils/taskWorkspace';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';
import { AttachmentPreviewModal } from '../communication/AttachmentPreviewModal';

interface TaskAttachmentsPanelProps {
  task: TaskRecord;
  actorId: string;
  actorName: string;
  timestamp: string;
  onAddAttachment: (attachment: TaskAttachmentRecord) => void;
  onRemoveAttachment: (attachmentId: string) => void;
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
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewItem, setPreviewItem] = useState<TaskAttachmentRecord | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<TaskAttachmentRecord | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const supabaseEnabled = isSupabaseClientEnabled();
  const attachments = getTaskAttachments(task);

  async function processFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) {
      return;
    }
    setUploadError(null);
    setUploadNotice(null);
    setUploading(true);

    const files = Array.from(fileList);
    try {
      for (const file of files) {
        const res = await uploadTaskAttachmentFile({
          file,
          taskId: task.id,
          actorId,
          actorName,
          timestamp,
        });
        if (res.error || !res.attachment) {
          setUploadError(res.error ?? 'Could not upload the selected file.');
          continue;
        }
        onAddAttachment(res.attachment);
        if (res.uploadedToCloud) {
          const providerLabel =
            res.attachment.storageKind === 'google_drive'
              ? 'Google Drive'
              : 'Supabase Storage';
          setUploadNotice(`Uploaded "${file.name}" securely to ${providerLabel}.`);
        } else if (res.notice) {
          setUploadNotice(res.notice);
        }
      }
    } finally {
      setUploading(false);
    }
  }

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    void processFiles(files);
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void processFiles(event.dataTransfer.files);
    }
  }

  return (
    <Surface className="p-5">
      <div className="flex flex-col gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-sage-900">
            Attachments ({attachments.length})
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-sage-700">
            {supabaseEnabled
              ? 'Up to 25 MB · PNG, JPG, WebP, PDF, CSV, TXT, Excel, Word (Google Drive when configured, else private Supabase Storage).'
              : '≤ 350 KB LocalStorage · up to 5 MB IndexedDB.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label
            htmlFor={`ws-photo-${task.id}`}
            className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-dusad-green-700/35 bg-dusad-green-100/70 px-3 text-xs font-medium text-dusad-green-700 transition-colors hover:bg-dusad-green-100 ${
              uploading ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Send Image
            <input
              id={`ws-photo-${task.id}`}
              type="file"
              accept={IMAGE_ACCEPT_ATTR}
              capture="environment"
              multiple
              disabled={uploading}
              onChange={handleFileSelected}
              className="sr-only"
            />
          </label>
          <label
            htmlFor={`ws-attach-${task.id}`}
            className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-sage-500 bg-white px-3 text-xs font-medium text-sage-900 transition-colors hover:border-brand-green/50 hover:bg-sage-100 ${
              uploading ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {uploading ? 'Uploading…' : 'Attach File'}
            <input
              id={`ws-attach-${task.id}`}
              type="file"
              accept={supabaseEnabled ? ATTACHMENT_ACCEPT_ATTR : undefined}
              multiple
              disabled={uploading}
              onChange={handleFileSelected}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <p role="alert" className="mt-3 rounded-md border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
          {uploadError}
        </p>
      )}

      {uploadNotice && !uploadError && (
        <p role="status" className="mt-3 rounded-md border border-dusad-green-700/25 bg-dusad-green-100/50 px-3 py-2 text-xs text-dusad-green-700">
          {uploadNotice}
        </p>
      )}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`mt-4 rounded-lg border border-dashed px-4 py-3 text-center transition-colors ${
          isDragging
            ? 'border-brand-green bg-dusad-green-100/70'
            : 'border-sage-500 bg-sage-100/55'
        }`}
      >
        <p className="text-[11px] font-medium text-sage-800">
          {isDragging
            ? 'Drop images or files here to upload directly'
            : 'Drag & drop images or documents here, or use Send Image / Attach File above.'}
        </p>
      </div>

      {attachments.length === 0 ? (
        <div className="mt-3 px-4 py-4 text-center">
          <Paperclip className="mx-auto h-5 w-5 text-sage-700" aria-hidden="true" />
          <p className="mt-1.5 text-xs font-medium text-sage-800">No files attached yet</p>
          <p className="mt-0.5 text-[11px] text-sage-700">
            Attach a photo, PDF, Excel, Word, or CSV as completion evidence.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-sage-500/45">
          {attachments.map((att) => {
            const isImg = att.mimeType.startsWith('image/');
            const isDrive = att.storageKind === 'google_drive';
            const isCloud = isDrive || att.storageKind === 'supabase';
            return (
              <li key={att.id} className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-dusad-green-100/70 text-dusad-green-700">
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
                      className="block max-w-full truncate text-left text-xs font-medium text-sage-900 hover:text-brand-green"
                    >
                      {att.name}
                    </button>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] tabular-nums text-sage-700">
                      <span>{formatFileSize(att.sizeBytes)} ·</span>
                      {isCloud ? (
                        <span className="inline-flex items-center gap-1 font-medium text-dusad-green-700">
                          <Cloud className="h-3 w-3" aria-hidden="true" />
                          {isDrive ? 'Google Drive' : 'Supabase Storage'}
                        </span>
                      ) : att.dataUrl ? (
                        'Preview ready'
                      ) : att.storageKind === 'indexeddb' ? (
                        'IndexedDB'
                      ) : (
                        'Metadata only'
                      )}
                    </p>
                    {att.driveFolderPath && (
                      <p
                        className="mt-0.5 max-w-full truncate font-mono text-[10px] text-sage-700"
                        title={att.driveFolderPath}
                      >
                        {att.driveFolderPath}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Preview attachment ${att.name}`}
                    onClick={() => setPreviewItem(att)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove attachment ${att.name}`}
                    onClick={() => setConfirmRemove(att)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Preview Modal (supports Supabase private signed URLs, LocalStorage & IndexedDB) */}
      <AttachmentPreviewModal
        attachment={previewItem}
        taskId={task.id}
        onClose={() => setPreviewItem(null)}
      />

      {/* Remove Confirmation Modal */}
      <Modal
        open={Boolean(confirmRemove)}
        title="Remove Attachment?"
        onClose={() => setConfirmRemove(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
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
                  if (!confirmRemove) return;
                  setRemoveError(null);
                  if (confirmRemove.storageKind === 'google_drive' && confirmRemove.driveFileId) {
                    setRemoveBusy(true);
                    try {
                      const res = await softDeleteDriveAttachment(confirmRemove.driveFileId);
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
                  onRemoveAttachment(confirmRemove.id);
                  setConfirmRemove(null);
                })();
              }}
            >
              {removeBusy ? 'Removing…' : 'Confirm Remove'}
            </Button>
          </>
        }
      >
        {confirmRemove && (
          <div className="space-y-2">
            <p className="text-sm text-sage-800">
              Remove <span className="font-medium text-sage-900">{confirmRemove.name}</span> from{' '}
              {task.id}?{' '}
              {confirmRemove.storageKind === 'google_drive'
                ? 'This marks the attachment as removed in Supabase while keeping the original file preserved in Google Drive for audit safety.'
                : confirmRemove.storageKind === 'supabase'
                  ? 'This removes the attachment reference from this task view; the original object in private Supabase Storage is preserved for audit safety.'
                  : 'This only updates your local browser records.'}
            </p>
            {removeError && (
              <p role="alert" className="text-xs font-medium text-status-danger">
                {removeError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </Surface>
  );
}
