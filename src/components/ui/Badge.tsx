import type { ReactNode } from 'react';

export type BadgeTone =
  | 'success'
  | 'lime'
  | 'orange'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'dark';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'border-brand-green/25 bg-dusad-green-100 text-dusad-green-700',
  lime: 'border-brand-lime/40 bg-dusad-green-100 text-dusad-green-700',
  orange: 'border-brand-orange/35 bg-brand-orange-soft text-brand-orange-text',
  warning: 'border-brand-orange/40 bg-brand-orange-soft text-brand-orange-text',
  danger: 'border-status-danger/35 bg-status-danger/8 text-status-danger',
  neutral: 'border-sage-500 bg-sage-100 text-sage-800',
  dark: 'border-transparent bg-dusad-green-900 text-white',
};

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-4 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
