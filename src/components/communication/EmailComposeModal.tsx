import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Paperclip, Send, Trash2, X } from 'lucide-react';
import { sendGmailApi } from '../../lib/google/gmailClient';
import {
  GMAIL_MAX_ATTACHMENTS,
  isValidEmailAddressList,
  validateGmailAttachments,
  type GmailAttachmentUpload,
} from '../../utils/gmailIntegration';
import { Button } from '../ui/Button';

export interface EmailComposeInitial {
  mode: 'compose' | 'reply' | 'forward';
  to?: string;
  cc?: string;
  subject?: string;
  bodyText?: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}

interface EmailComposeModalProps {
  initial: EmailComposeInitial;
  accountEmail: string;
  liveReady: boolean;
  onClose: () => void;
  onSent: (message: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function EmailComposeModal({
  initial,
  accountEmail,
  liveReady,
  onClose,
  onSent,
}: EmailComposeModalProps) {
  const [to, setTo] = useState(initial.to ?? '');
  const [cc, setCc] = useState(initial.cc ?? '');
  const [subject, setSubject] = useState(initial.subject ?? '');
  const [bodyText, setBodyText] = useState(initial.bodyText ?? '');
  const [attachments, setAttachments] = useState<GmailAttachmentUpload[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const heading =
    initial.mode === 'reply'
      ? 'Reply via Company Mailbox'
      : initial.mode === 'forward'
        ? 'Forward Company Email'
        : 'Compose Company Email';

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const combinedMeta = [
      ...attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, size: a.size })),
      ...files.map((f) => ({ filename: f.name, mimeType: f.type, size: f.size })),
    ];
    const check = validateGmailAttachments(combinedMeta);
    if (!check.ok) {
      setError(check.error ?? 'Invalid attachment.');
      return;
    }

    try {
      const encoded: GmailAttachmentUpload[] = [];
      for (const file of files) {
        const base64Content = await readFileAsBase64(file);
        encoded.push({
          filename: file.name,
          mimeType: file.type,
          size: file.size,
          base64Content,
        });
      }
      setAttachments((prev) => [...prev, ...encoded]);
    } catch {
      setError('Could not read the selected attachment file.');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!isValidEmailAddressList(to)) {
      setError('Enter at least one valid recipient email address (e.g. name@company.com).');
      return;
    }
    if (cc.trim() && !isValidEmailAddressList(cc)) {
      setError('Check the CC field — one or more email addresses are invalid.');
      return;
    }
    if (!subject.trim()) {
      setError('Subject is required.');
      return;
    }
    if (!bodyText.trim()) {
      setError('Message body cannot be empty.');
      return;
    }
    if (!liveReady) {
      setError('Live Gmail OAuth credentials are not configured on the server yet.');
      return;
    }

    setSending(true);
    const res = await sendGmailApi({
      mode: initial.mode,
      to: to.trim(),
      cc: cc.trim() || undefined,
      subject: subject.trim(),
      bodyText: bodyText.trim(),
      threadId: initial.threadId,
      inReplyTo: initial.inReplyTo,
      references: initial.references,
      attachments,
    });
    setSending(false);

    if (!res.ok) {
      setError(res.message ?? 'Could not send email.');
      return;
    }
    onSent('Email sent from the central company Gmail account and logged.');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-email-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-900/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-sage-400 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-sage-300 px-5 py-3.5">
          <div>
            <h3 id="compose-email-heading" className="font-display text-base font-semibold text-sage-900">
              {heading}
            </h3>
            <p className="text-[11px] text-sage-700">
              From: <span className="font-mono font-medium">{accountEmail}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compose dialog"
            className="rounded-lg p-1.5 text-sage-700 hover:bg-sage-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
          {!liveReady && (
            <div className="rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2 text-xs text-[#7A3B08]">
              Backend Gmail OAuth credentials are not configured yet. You can validate recipients and
              attachments here, and live sending activates once server credentials are added.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              To *
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="recipient@company.com"
                className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
              Cc (optional)
              <input
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="team@company.com"
                className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
            Subject *
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Enter email subject"
              className="h-9 rounded-lg border border-sage-400 bg-white px-3 text-xs font-normal text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-sage-800">
            Message *
            <textarea
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={7}
              placeholder="Write your company email message..."
              className="rounded-lg border border-sage-400 bg-white p-3 text-xs font-normal leading-relaxed text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </label>

          <div className="space-y-2 rounded-lg border border-sage-300 bg-sage-100/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-sage-800">
                Attachments ({attachments.length}/{GMAIL_MAX_ATTACHMENTS} · max 5 MB each, 10 MB total)
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs font-medium text-dusad-green-700 hover:bg-dusad-green-100/50">
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add File</span>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleFileChange(e)}
                />
              </label>
            </div>
            {attachments.length > 0 && (
              <ul className="divide-y divide-sage-200 rounded border border-sage-300 bg-white">
                {attachments.map((att, idx) => (
                  <li key={`${att.filename}-${idx}`} className="flex items-center justify-between px-3 py-1.5 text-xs">
                    <span className="truncate font-medium text-sage-900">
                      {att.filename}{' '}
                      <span className="font-mono text-[11px] font-normal text-sage-600">
                        ({formatBytes(att.size)})
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove attachment ${att.filename}`}
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-status-danger hover:opacity-75"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-sage-200 pt-3">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={sending}
              disabled={!liveReady}
              icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Send Email
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
