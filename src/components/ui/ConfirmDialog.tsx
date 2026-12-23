import { useEffect, useState } from 'react';
import { Button, type ButtonVariant } from './Button';
import { Modal } from './Modal';
import { TextArea } from './FormField';

export type ConfirmDialogTone = 'primary' | 'warning' | 'danger';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonRequired?: boolean;
  loading?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

const CONFIRM_VARIANT: Record<ConfirmDialogTone, ButtonVariant> = {
  primary: 'primary',
  warning: 'orange',
  danger: 'danger',
};

/**
 * Reusable accessible in-app confirmation dialog built on Modal.
 * Replaces native browser confirm/prompt dialogs across critical workflows.
 */
export function ConfirmDialog({
  open,
  title,
  subtitle,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  reasonLabel,
  reasonPlaceholder = 'Add a clear note or reason...',
  reasonRequired = false,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  function handleConfirm() {
    const trimmed = reason.trim();
    if (reasonRequired && !trimmed) {
      setError('Please enter a reason before continuing.');
      return;
    }
    setError('');
    onConfirm(trimmed);
  }

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={CONFIRM_VARIANT[tone]}
            size="sm"
            onClick={handleConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="leading-relaxed text-sage-800">{description}</p>

      {(reasonLabel || reasonRequired) && (
        <div className="mt-4">
          <TextArea
            id="confirm-dialog-reason"
            label={reasonLabel ?? 'Reason'}
            required={reasonRequired}
            rows={3}
            value={reason}
            placeholder={reasonPlaceholder}
            error={error || null}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) {
                setError('');
              }
            }}
          />
        </div>
      )}
    </Modal>
  );
}
