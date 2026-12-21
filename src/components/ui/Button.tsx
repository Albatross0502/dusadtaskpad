import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'orange' | 'dark' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'btn-primary-elevated text-white border border-transparent',
  secondary:
    'bg-white text-sage-900 border border-sage-500 hover:bg-sage-100 hover:border-brand-green/50',
  orange:
    'bg-brand-orange text-white hover:bg-brand-orange-hover border border-transparent shadow-sm',
  dark:
    'bg-dusad-green-900 text-white hover:bg-dusad-green-900/90 border border-transparent',
  ghost:
    'bg-transparent text-sage-800 hover:bg-sage-300/70 hover:text-sage-900 border border-transparent',
  danger:
    'bg-status-danger text-white hover:opacity-92 border border-transparent shadow-sm',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3.5 py-1.5 text-xs gap-1.5',
  md: 'min-h-10 px-4 py-2 text-sm gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  children,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg font-medium transition-all duration-150 enabled:active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}
