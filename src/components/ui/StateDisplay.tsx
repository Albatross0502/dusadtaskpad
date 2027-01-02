import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { useOptionalLanguage } from '../../contexts/LanguageContext';
import { Button } from './Button';

export function LoadingState({ rows = 3 }: { rows?: number }) {
  const lang = useOptionalLanguage();
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 py-4">
      <span className="sr-only">
        {lang ? lang.t('shell.loadingRecords') : 'Loading records'}
      </span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="skeleton-shimmer h-10 w-full rounded-lg"
        />
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="anim-page-enter flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-sage-500 bg-sage-100 text-brand-green">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-semibold text-sage-900">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-sage-700">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-4">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function ErrorState({
  title,
  description,
  actionLabel,
  onAction,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="anim-page-enter flex flex-col items-center justify-center px-6 py-10 text-center"
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-status-danger/30 bg-status-danger/8 text-status-danger">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-semibold text-sage-900">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-sage-700">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-4">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function Surface({
  children,
  className = '',
  'data-testid': dataTestId,
}: {
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}) {
  return (
    <div
      data-testid={dataTestId}
      className={`surface-card ${className}`}
    >
      {children}
    </div>
  );
}
