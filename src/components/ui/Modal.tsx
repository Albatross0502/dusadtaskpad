import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOptionalLanguage } from '../../contexts/LanguageContext';
import { registerModalBackCloser } from '../../utils/navigation';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useEscapeKey(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onEscape();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, onEscape]);
}

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  title,
  subtitle,
  closeLabel,
  onClose,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
  const lang = useOptionalLanguage();
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  onCloseRef.current = onClose;

  useEscapeKey(open, onClose);

  useEffect(() => {
    if (!open) {
      return;
    }
    return registerModalBackCloser(() => onCloseRef.current());
  }, [open]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialogEl = dialogRef.current;
    if (dialogEl) {
      const firstFocusable = dialogEl.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? dialogEl).focus({ preventScroll: true });
    }

    function handleTabTrap(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !dialogRef.current) {
        return;
      }
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (!active || active === first || !dialogRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', handleTabTrap);
    return () => {
      window.removeEventListener('keydown', handleTabTrap);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const resolvedCloseLabel =
    closeLabel ?? (lang ? lang.t('shell.closeDialogAria') : 'Close dialog');

  return (
    <div
      className="anim-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`anim-modal-enter surface-card flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden focus:outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-sage-500 bg-sage-100/70 px-5 py-4">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-sage-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={resolvedCloseLabel}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sage-700 transition-colors hover:bg-sage-300 hover:text-sage-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 text-sm text-sage-800">
          {children}
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sage-500 bg-sage-100/50 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
