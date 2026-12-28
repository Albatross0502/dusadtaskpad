import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

export function OfflineIndicator() {
  const { t } = useLanguage();
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let reconnectTimer: number | undefined;
    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => setJustReconnected(false), 3200);
    };
    const handleOffline = () => {
      window.clearTimeout(reconnectTimer);
      setJustReconnected(false);
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.clearTimeout(reconnectTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !justReconnected) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      className={`no-print anim-banner-enter fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium shadow-[var(--shadow-popover)] ${
        isOnline
          ? 'border-brand-green/40 bg-dusad-green-100 text-dusad-green-700'
          : 'border-dusad-warm-500/50 bg-dusad-warm-100 text-brand-orange-text'
      }`}
    >
      {isOnline ? (
        <>
          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('pwa.backOnline')}</span>
        </>
      ) : (
        <>
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('pwa.offlineNotice')}</span>
        </>
      )}
    </div>
  );
}
