import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => {
          void install();
        }}
        className={
          variant === 'menu'
            ? 'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-dusad-green-700 transition-colors hover:bg-brand-green-soft'
            : 'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-brand-green/40 bg-dusad-green-100 px-2.5 text-xs font-semibold text-dusad-green-700 transition-colors hover:bg-brand-green hover:text-white'
        }
        title={t('pwa.installTitle')}
        aria-label={t('pwa.installLabel')}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className={variant === 'header' ? 'hidden xl:inline' : ''}>
          {t('pwa.installLabel')}
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-ios-btn"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'menu'
              ? 'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-dusad-green-700 transition-colors hover:bg-brand-green-soft'
              : 'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-100'
          }
          title={t('pwa.iosTitle')}
          aria-label={t('pwa.iosTitle')}
        >
          <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className={variant === 'header' ? 'hidden xl:inline' : ''}>
            {t('pwa.iosLabel')}
          </span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/55 p-4 backdrop-blur-[1px]"
          >
            <div className="w-full max-w-sm rounded-xl border border-sage-500 bg-white p-5 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <h3 id="pwa-ios-title" className="font-display text-base font-semibold text-sage-900">
                  {t('pwa.iosGuideTitle')}
                </h3>
                <button
                  type="button"
                  aria-label={t('pwa.close')}
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-md p-1 text-sage-700 hover:bg-sage-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-sage-800">
                <li>{t('pwa.iosStep1')}</li>
                <li>{t('pwa.iosStep2')}</li>
                <li>{t('pwa.iosStep3')}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-brand-green py-2 text-xs font-semibold text-white hover:bg-dusad-green-700"
              >
                {t('pwa.close')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
