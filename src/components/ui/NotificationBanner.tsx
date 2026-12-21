import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

export type NotificationTone = 'success' | 'info' | 'warning' | 'danger';

interface NotificationBannerProps {
  tone: NotificationTone;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const TONE_CLASSES: Record<NotificationTone, string> = {
  success: 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700',
  info: 'border-sage-500 bg-sage-100 text-sage-800',
  warning: 'border-brand-orange/40 bg-brand-orange-soft text-brand-orange-text',
  danger: 'border-status-danger/35 bg-status-danger/8 text-status-danger',
};

const TONE_ICON: Record<NotificationTone, typeof Info> = {
  success: CheckCircle2,
  info: Info,
  warning: ShieldAlert,
  danger: AlertCircle,
};

export function NotificationBanner({
  tone,
  title,
  children,
  onDismiss,
  className = '',
}: NotificationBannerProps) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`anim-banner-enter flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${TONE_CLASSES[tone]} ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">
          {title && <span className="font-semibold">{title}: </span>}
          {children}
        </p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
