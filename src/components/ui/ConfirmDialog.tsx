import { useEffect, useState } from 'react';
import { useOptionalLanguage } from '../../contexts/LanguageContext';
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
  confirmLabel,
  cancelLabel,
  tone = 'primary',
  reasonLabel,
  reasonPlaceholder,
  reasonRequired = false,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const lang = useOptionalLanguage();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const resolvedConfirm =
    confirmLabel ?? (lang ? lang.t('shell.confirmBtn') : 'Confirm');
  const resolvedCancel =
    cancelLabel ?? (lang ? lang.t('shell.cancelBtn') : 'Cancel');
  const resolvedReasonLabel =
    reasonLabel ?? (lang ? lang.t('shell.reasonLabel') : 'Reason');
  const resolvedReasonPlaceholder =
    reasonPlaceholder ??
    (lang ? lang.t('shell.reasonPlaceholder') : 'Add a clear note or reason...');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  function handleConfirm() {
    const trimmed = reason.trim();
    if (reasonRequired && !trimmed) {
      setError(
        lang
          ? lang.t('shell.reasonRequiredError')
          : 'Please enter a reason before continuing.'
      );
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
            {resolvedCancel}
          </Button>
          <Button
            variant={CONFIRM_VARIANT[tone]}
            size="sm"
            onClick={handleConfirm}
            loading={loading}
          >
            {resolvedConfirm}
          </Button>
        </>
      }
    >
      <p className="leading-relaxed text-sage-800">{description}</p>

      {(reasonLabel || reasonRequired) && (
        <div className="mt-4">
          <TextArea
            id="confirm-dialog-reason"
            label={resolvedReasonLabel}
            required={reasonRequired}
            rows={3}
            value={reason}
            placeholder={resolvedReasonPlaceholder}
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
