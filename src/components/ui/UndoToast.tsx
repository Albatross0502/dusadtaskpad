import { useEffect, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

interface UndoToastProps {
  message: string;
  durationMs?: number;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({
  message,
  durationMs = 8000,
  onUndo,
  onDismiss,
}: UndoToastProps) {
  const { t } = useLanguage();
  const [remainingPct, setRemainingPct] = useState(100);

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.max(0, 100 - (elapsed / durationMs) * 100);
      setRemainingPct(pct);
      if (elapsed >= durationMs) {
        window.clearInterval(timer);
        onDismiss();
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [durationMs, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="undo-toast"
      className="no-print anim-banner-enter fixed bottom-20 right-3 z-50 w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-dusad-green-700/40 bg-dusad-green-900 text-white shadow-xl lg:bottom-5 lg:right-5"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-0 truncate text-xs font-medium text-white">{message}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="undo-toast-action"
            onClick={onUndo}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-brand-lime px-2.5 text-xs font-semibold text-dusad-green-900 transition-opacity hover:opacity-90"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('undo.actionBtn')}</span>
          </button>
          <button
            type="button"
            aria-label={t('undo.dismissAria')}
            onClick={onDismiss}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="h-1 w-full bg-white/15">
        <div
          className="h-full bg-brand-lime transition-[width] duration-100 ease-linear"
          style={{ width: `${remainingPct}%` }}
        />
      </div>
    </div>
  );
}
