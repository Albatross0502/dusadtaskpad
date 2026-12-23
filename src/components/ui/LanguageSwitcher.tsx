import { Languages } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { LanguageCode } from '../../types/domain';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
  showIcon?: boolean;
  className?: string;
}

const OPTIONS: Array<{ code: LanguageCode; labelKey: string }> = [
  { code: 'en', labelKey: 'language.english' },
  { code: 'hi', labelKey: 'language.hindi' },
];

export function LanguageSwitcher({
  variant = 'light',
  size = 'sm',
  showIcon = true,
  className = '',
}: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useLanguage();

  const containerClasses =
    variant === 'dark'
      ? 'border-white/20 bg-white/10 text-[#DCECE1]'
      : 'border-sage-500 bg-sage-100 text-sage-800';

  const padClasses = size === 'md' ? 'px-3 py-1.5 text-xs' : 'px-2 py-1 text-[11px]';

  return (
    <div
      role="group"
      aria-label={t('language.switcherLabel')}
      data-testid="language-switcher"
      className={`inline-flex shrink-0 items-center rounded-lg border p-0.5 ${containerClasses} ${className}`}
    >
      {showIcon && (
        <Languages
          className={`ml-1.5 mr-0.5 h-3.5 w-3.5 shrink-0 ${
            variant === 'dark' ? 'text-brand-lime' : 'text-dusad-green-700'
          }`}
          aria-hidden="true"
        />
      )}
      {OPTIONS.map((option) => {
        const isActive = language === option.code;
        const activeClasses =
          variant === 'dark'
            ? 'bg-white text-dusad-green-900 shadow-xs'
            : 'bg-brand-green text-white shadow-xs';
        const inactiveClasses =
          variant === 'dark'
            ? 'text-[#DCECE1]/90 hover:bg-white/10 hover:text-white'
            : 'text-sage-800 hover:bg-white/80 hover:text-sage-900';

        return (
          <button
            key={option.code}
            type="button"
            data-lang={option.code}
            aria-pressed={isActive}
            onClick={() => setLanguage(option.code)}
            className={`min-h-7 whitespace-nowrap rounded-md font-semibold leading-none transition-colors ${padClasses} ${
              isActive ? activeClasses : inactiveClasses
            }`}
          >
            {t(option.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
