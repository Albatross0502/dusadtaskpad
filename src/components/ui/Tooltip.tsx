import type { ReactNode } from 'react';

interface TooltipProps {
  label: string;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'right' | 'left';
  className?: string;
}

export function Tooltip({
  label,
  children,
  position = 'top',
  className = '',
}: TooltipProps) {
  const posClass =
    position === 'top'
      ? 'bottom-full left-1/2 -translate-x-1/2 mb-1.5'
      : position === 'right'
        ? 'left-full top-1/2 -translate-y-1/2 ml-2'
        : position === 'left'
          ? 'right-full top-1/2 -translate-y-1/2 mr-2'
          : 'top-full left-1/2 -translate-x-1/2 mt-1.5';

  return (
    <span className={`group relative inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-40 scale-95 whitespace-nowrap rounded-md bg-dusad-green-900 px-2.5 py-1 text-[11px] font-medium text-[#DCECE1] opacity-0 shadow-md transition-[opacity,transform] duration-150 ease-out group-hover:scale-100 group-hover:opacity-100 group-focus-within:scale-100 group-focus-within:opacity-100 ${posClass}`}
      >
        {label}
      </span>
    </span>
  );
}
