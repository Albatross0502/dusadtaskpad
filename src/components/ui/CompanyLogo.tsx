import { useState } from 'react';
import { COMPANY_LOGO_PATH, COMPANY_NAME } from '../../constants/foundation';

interface CompanyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CompanyLogoProps['size']>, string> = {
  sm: 'h-10 w-10 p-1 rounded-lg',
  md: 'h-14 w-14 p-1.5 rounded-xl',
  lg: 'h-24 w-24 p-2 rounded-xl',
};

/**
 * Renders the exact company logo provided by the user on a crisp white surface
 * so the dark curved wordmark remains sharp and legible on both light and dark panels.
 */
export function CompanyLogo({ size = 'md', className = '' }: CompanyLogoProps) {
  const [hasError, setHasError] = useState(false);

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center bg-white border border-charcoal-100 ${SIZE_CLASSES[size]} ${className}`}
    >
      {hasError ? (
        <span className="text-center font-display text-[10px] font-bold leading-tight text-charcoal-900">
          DUSAD
        </span>
      ) : (
        <img
          src={COMPANY_LOGO_PATH}
          alt={`${COMPANY_NAME} logo`}
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className="h-full w-full object-contain"
        />
      )}
    </div>
  );
}
