import { Moon, Sun } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';

interface ThemeToggleProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({
  variant = 'light',
  compact = false,
  className = '',
}: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const label = isDark ? t('theme.switchToLight') : t('theme.switchToDark');

  const surfaceClass =
    variant === 'dark'
      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
      : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100';

  return (
    <button
      type="button"
      data-testid="theme-toggle"
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      onClick={toggleTheme}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border transition-colors ${surfaceClass} ${
        compact ? 'h-9 w-9 text-xs font-medium sm:w-auto sm:px-2.5' : 'h-10 w-10'
      } ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-dusad-warm-500" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
      {compact && (
        <span className="hidden sm:inline">
          {isDark ? t('theme.lightLabel') : t('theme.darkLabel')}
        </span>
      )}
    </button>
  );
}
