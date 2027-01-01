import { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import type { TaskAttachmentRecord } from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { formatFileSize } from '../../utils/taskWorkspace';
import { getFileBlob } from '../../utils/fileStore';
import {
  downloadTaskAttachment,
  fetchDriveFileObjectUrl,
  getTaskAttachmentSignedUrl,
} from '../../lib/supabase/storage';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface AttachmentPreviewModalProps {
  attachment: TaskAttachmentRecord | null;
  taskId?: string;
  onClose: () => void;
  onOpenTask?: () => void;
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

export function AttachmentPreviewModal({
  attachment,
  taskId,
  onClose,
  onOpenTask,
}: AttachmentPreviewModalProps) {
  const { t } = useLanguage();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingBlob, setMissingBlob] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const storageKind =
    attachment?.storageKind ?? (attachment?.dataUrl ? 'localstorage' : 'metadata');

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    async function load() {
      setBlobUrl(null);
      setPreviewText(null);
      setMissingBlob(false);
      setDownloadError(null);
      if (!attachment) {
        return;
      }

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

      if (storageKind === 'google_drive' && attachment.driveFileId) {
        setLoading(true);
        const proxied = await fetchDriveFileObjectUrl(attachment.driveFileId);
        if (cancelled) {
          if (proxied.url) URL.revokeObjectURL(proxied.url);
          return;
        }
        setLoading(false);
        if (!proxied.url) {
          setMissingBlob(true);
          setDownloadError(proxied.error ?? 'Could not open Google Drive file.');
          return;
        }
        revokedUrl = proxied.url;
        setBlobUrl(proxied.url);
        if (isTextLike) {
          try {
            const resp = await fetch(proxied.url);
            if (resp.ok) {
              const text = await resp.text();
              if (!cancelled) setPreviewText(text);
            }
          } catch {
            // preview text optional
          }
        }
        return;
      }

      if (storageKind === 'supabase' && attachment.storagePath) {
        setLoading(true);
        const signed = await getTaskAttachmentSignedUrl(attachment.storagePath, 300);
        if (cancelled) {
          return;
        }
        setLoading(false);
        if (!signed.url) {
          setMissingBlob(true);
          setDownloadError(signed.error ?? 'Could not open private file.');
          return;
        }
        setBlobUrl(signed.url);
        if (isTextLike) {
          try {
            const resp = await fetch(signed.url);
            if (resp.ok) {
              const text = await resp.text();
              if (!cancelled) setPreviewText(text);
            }
          } catch {
            // preview text optional
          }
        }
        return;
      }

      if (storageKind === 'indexeddb') {
        setLoading(true);
        const blob = await getFileBlob(attachment.id);
        if (cancelled) {
          return;
        }
        setLoading(false);
        if (blob) {
          if (isTextLike) {
            const text = await blob.text();
            if (!cancelled) {
              setPreviewText(text);
            }
          }
          revokedUrl = URL.createObjectURL(blob);
          setBlobUrl(revokedUrl);
        } else {
          setMissingBlob(true);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (revokedUrl) {
        URL.revokeObjectURL(revokedUrl);
      }
    };
  }, [attachment, storageKind]);

  async function handleDownload() {
    if (!attachment) {
      return;
    }
    setDownloadError(null);
    const res = await downloadTaskAttachment(attachment);
    if (!res.ok) {
      setDownloadError(res.error ?? t('comm.attachments.missingBlobTitle'));
    }
  }

  const sourceUrl = attachment?.dataUrl ?? blobUrl;
  const isImage = Boolean(
    sourceUrl &&
      attachment &&
      (attachment.mimeType.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(attachment.name))
  );
  const isPdf = Boolean(
    sourceUrl &&
      attachment &&
      (attachment.mimeType === 'application/pdf' || /\.pdf$/i.test(attachment.name))
  );

  const storageLabel =
    storageKind === 'google_drive'
      ? 'Google Drive'
      : storageKind === 'supabase'
        ? 'Supabase Storage'
        : storageKind === 'indexeddb'
          ? 'IndexedDB'
          : storageKind === 'localstorage'
            ? 'LocalStorage'
            : t('comm.attachments.metadataOnly');

  return (
    <Modal
      open={Boolean(attachment)}
      title={attachment?.name ?? t('comm.attachments.previewTitle')}
      subtitle={
        attachment
          ? `${taskId ? `${taskId} · ` : ''}${formatFileSize(attachment.sizeBytes)} · ${storageLabel} · ${attachment.uploadedByName} (${attachment.uploadedAt})`
          : undefined
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          {onOpenTask && taskId && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onOpenTask}
            >
              {t('shell.openTask', { taskId })}
            </Button>
          )}
          {attachment && storageKind !== 'metadata' && (
            <Button
              variant="primary"
              size="sm"
              icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleDownload()}
            >
              {t('comm.attachments.download')}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('comm.attachments.close')}
          </Button>
        </>
      }
    >
      {downloadError && (
        <p role="alert" className="mb-3 text-xs font-medium text-status-danger">
          {downloadError}
        </p>
      )}
      {attachment && (
        loading ? (
          <p className="py-10 text-center text-sm text-sage-700">
            {storageKind === 'google_drive'
              ? 'Loading file from Google Drive...'
              : storageKind === 'supabase'
                ? 'Loading file from Supabase Storage...'
                : t('comm.attachments.loadingIdb')}
          </p>
        ) : isImage && sourceUrl ? (
          <img
            src={sourceUrl}
            alt={attachment.name}
            className="mx-auto max-h-[55vh] rounded-lg border border-sage-400 object-contain"
          />
        ) : previewText !== null ? (
          <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-lg border border-sage-400 bg-sage-100 p-4 font-mono text-xs leading-relaxed text-sage-900">
            {previewText}
          </pre>
        ) : isPdf && sourceUrl ? (
          <iframe
            title={attachment.name}
            src={sourceUrl}
            className="h-[55vh] w-full rounded-lg border border-sage-400"
          />
        ) : (
          <div className="rounded-lg border border-sage-400 bg-sage-100 p-5 text-sm text-sage-800">
            <p className="font-medium text-sage-900">
              {missingBlob
                ? t('comm.attachments.missingBlobTitle')
                : t('comm.attachments.noInlinePreview')}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-sage-700">
              {missingBlob
                ? t('comm.attachments.missingBlobDesc')
                : attachment.previewNote ?? t('comm.attachments.previewFallbackDesc')}
            </p>
          </div>
        )
      )}
    </Modal>
  );
}
