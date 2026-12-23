import { Bell, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import type { NotificationChannel } from '../../types/domain';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventType,
} from '../../utils/communication';
import type { NotificationChannelState } from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Surface } from '../ui/StateDisplay';

interface ChannelPrefsMatrixProps {
  channelState: NotificationChannelState;
  onToggleEventChannel: (
    eventType: NotificationEventType,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
}

export function ChannelPrefsMatrix({
  channelState,
  onToggleEventChannel,
}: ChannelPrefsMatrixProps) {
  const { t } = useLanguage();

  const summaryCards: {
    key: NotificationChannel;
    label: string;
    enabled: boolean;
    failed: boolean;
    icon: typeof Bell;
  }[] = [
    {
      key: 'in_app',
      label: t('comm.channels.chInApp'),
      enabled: true,
      failed: channelState.inAppSimulatedHealth === 'simulated_failure',
      icon: Bell,
    },
    {
      key: 'gmail',
      label: t('comm.channels.chGmail'),
      enabled: channelState.gmail.enabled,
      failed: channelState.gmail.simulatedHealth === 'simulated_failure',
      icon: Mail,
    },
    {
      key: 'whatsapp',
      label: t('comm.channels.chWhatsApp'),
      enabled: channelState.whatsapp.enabled,
      failed: channelState.whatsapp.simulatedHealth === 'simulated_failure',
      icon: MessageCircle,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-brand-green/30 bg-dusad-green-100/50 px-4 py-3 text-xs text-sage-800">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>{t('comm.channels.isolationNote')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          const statusLabel = card.failed
            ? t('comm.channels.statusSimFail')
            : card.enabled
              ? t('comm.channels.statusDemoReady')
              : t('comm.channels.statusPaused');
          return (
            <Surface key={card.key} className="flex items-center justify-between gap-3 p-3.5">
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-brand-green" aria-hidden="true" />
                <span className="text-sm font-semibold text-sage-900">{card.label}</span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                  card.failed
                    ? 'border-status-danger/35 bg-status-danger/10 text-status-danger'
                    : card.enabled
                      ? 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700'
                      : 'border-sage-500 bg-sage-200 text-sage-700'
                }`}
              >
                {statusLabel}
              </span>
            </Surface>
          );
        })}
      </div>

      <Surface className="overflow-hidden">
        <div className="border-b border-sage-400/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-sage-900">
            {t('comm.channels.matrixTitle')}
          </h3>
          <p className="text-xs text-sage-700">{t('comm.channels.matrixDesc')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-sage-400/70 bg-sage-100/80 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                <th className="px-4 py-2.5">{t('comm.channels.colEvent')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chInApp')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chGmail')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chWhatsApp')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {NOTIFICATION_EVENT_TYPES.map((meta) => {
                const row = channelState.eventChannels[meta.type];
                return (
                  <tr key={meta.type} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-sage-900">{meta.type}</p>
                      <p className="text-[11px] text-sage-700">{meta.description}</p>
                    </td>
                    {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                      <td key={ch} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${meta.type} via ${ch}`}
                          checked={row?.[ch] ?? true}
                          onChange={(e) => onToggleEventChannel(meta.type, ch, e.target.checked)}
                          className="h-4 w-4 cursor-pointer accent-brand-green"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
