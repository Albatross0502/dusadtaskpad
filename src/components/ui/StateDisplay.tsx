import type { ReactNode } from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from './Button';

export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 py-4">
      <span className="sr-only">Loading records</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-10 w-full animate-pulse rounded-md bg-charcoal-100"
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
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-charcoal-50 text-charcoal-500">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-semibold text-charcoal-900">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-charcoal-500">{description}</p>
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
      className="flex flex-col items-center justify-center px-6 py-10 text-center"
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-red-50 text-status-danger">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-semibold text-charcoal-900">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-charcoal-500">{description}</p>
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
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-charcoal-100 bg-white ${className}`}
    >
      {children}
    </div>
  );
}
