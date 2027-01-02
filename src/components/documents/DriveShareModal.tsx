import { useState, type FormEvent } from 'react';
import { Share2, X } from 'lucide-react';
import {
  isValidShareEmail,
  type DriveItemRecord,
  type DriveShareRole,
} from '../../utils/driveIntegration';
import { Button } from '../ui/Button';

interface DriveShareModalProps {
  item: DriveItemRecord | null;
  onClose: () => void;
  onShare: (fileId: string, email: string, role: DriveShareRole) => Promise<void>;
}

export function DriveShareModal({ item, onClose, onShare }: DriveShareModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<DriveShareRole>('reader');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!item) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    if (!isValidShareEmail(email)) {
      setError('Enter a valid recipient email address.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onShare(item.id, email.trim().toLowerCase(), role);
      setEmail('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to share file.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-share-title"
    >
      <div className="w-full max-w-md rounded-xl border border-sage-500 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-sage-500/60 px-5 py-3.5">
          <h3 id="drive-share-title" className="flex items-center gap-2 text-sm font-semibold text-sage-900">
            <Share2 className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Controlled File Sharing
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-sage-700 hover:bg-sage-100"
            aria-label="Close share dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-5">
          <p className="text-xs text-sage-700">
            Grant specific view or comment access to <span className="font-semibold text-sage-900">{item.name}</span>.
            Public unrestricted links are blocked for security.
          </p>

          <div>
            <label htmlFor="share-recipient-email" className="block text-xs font-medium text-sage-900">
              Recipient Email
            </label>
            <input
              id="share-recipient-email"
              type="email"
              placeholder="colleague@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-sage-500 px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="share-access-role" className="block text-xs font-medium text-sage-900">
              Permission Level
            </label>
            <select
              id="share-access-role"
              value={role}
              onChange={(e) => setRole(e.target.value as DriveShareRole)}
              className="mt-1 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            >
              <option value="reader">Viewer (read-only)</option>
              <option value="commenter">Commenter (view &amp; comment)</option>
            </select>
          </div>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="mt-2 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={submitting}>
              {submitting ? 'Sharing…' : 'Grant Access'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
