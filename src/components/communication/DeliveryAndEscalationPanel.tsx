import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { NotificationChannel, UserRole } from '../../types/domain';
import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from '../../utils/communication';
import {
  canManageEscalations,
  canManageNotificationRetries,
  canToggleNotificationChannels,
  summarizeChannelDeliveryMetrics,
  type DeliveryStatus,
  type EscalationRuleRecord,
  type EscalationTargetRole,
  type GmailChannelConfig,
  type NotificationChannelState,
  type WhatsAppChannelConfig,
} from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface DeliveryAndEscalationPanelProps {
  currentRole: UserRole;
  channelState: NotificationChannelState;
  onUpdateGmailConfig?: (patch: Partial<GmailChannelConfig>) => void;
  onUpdateWhatsAppConfig?: (patch: Partial<WhatsAppChannelConfig>) => void;
  onSendTestNotification?: (channel: 'gmail' | 'whatsapp') => void;
  onRetryDelivery: (deliveryId: string) => void;
  onRetryAllFailed: (channel?: NotificationChannel) => void;
  onToggleEscalation: (ruleId: string, active: boolean) => void;
  onAddEscalation: (rule: Omit<EscalationRuleRecord, 'id'>) => void;
  onRemoveEscalation: (ruleId: string) => void;
}

const STATUS_BADGE: Record<DeliveryStatus, string> = {
  pending: 'border-dusad-warm-500/40 bg-dusad-warm-100/60 text-dusad-warm-700',
  sent_accepted: 'border-sage-500 bg-sage-100 text-sage-900',
  delivered_confirmed: 'border-brand-green/40 bg-dusad-green-100 text-dusad-green-700',
  read_confirmed: 'border-brand-green bg-dusad-green-100 text-dusad-green-800',
  delivered_local: 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700',
  demo_preview: 'border-sage-500 bg-sage-100 text-sage-800',
  failed: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
  blocked_consent: 'border-dusad-warm-500/45 bg-dusad-warm-500/10 text-dusad-warm-700',
  skipped_disabled: 'border-sage-400 bg-sage-200/70 text-sage-700',
  skipped_duplicate: 'border-dusad-warm-500/35 bg-dusad-warm-100/70 text-dusad-warm-700',
};

export function DeliveryAndEscalationPanel({
  currentRole,
  channelState,
  onUpdateGmailConfig,
  onUpdateWhatsAppConfig,
  onSendTestNotification,
  onRetryDelivery,
  onRetryAllFailed,
  onToggleEscalation,
  onAddEscalation,
  onRemoveEscalation,
}: DeliveryAndEscalationPanelProps) {
  const { t } = useLanguage();
  const canEditRules = canManageEscalations(currentRole);
  const canRetry = canManageNotificationRetries(currentRole);
  const canToggleChannels = canToggleNotificationChannels(currentRole);

  const channelMetrics = useMemo(
    () => summarizeChannelDeliveryMetrics(channelState.deliveryHistory),
    [channelState.deliveryHistory]
  );

  const [channelFilter, setChannelFilter] = useState<'all' | NotificationChannel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryStatus>('all');
  const [query, setQuery] = useState('');

  // New Escalation Rule form
  const [ruleName, setRuleName] = useState('');
  const [ruleEvent, setRuleEvent] = useState<NotificationEventType>('Task overdue');
  const [ruleHours, setRuleHours] = useState(24);
  const [ruleTarget, setRuleTarget] = useState<EscalationTargetRole>('department_manager');
  const [ruleChannels, setRuleChannels] = useState<NotificationChannel[]>(['in_app', 'gmail']);
  const [ruleError, setRuleError] = useState<string | null>(null);

  const failedCount = useMemo(
    () =>
      channelState.deliveryHistory.filter(
        (d) => d.status === 'failed' || d.status === 'blocked_consent'
      ).length,
    [channelState.deliveryHistory]
  );

  const filteredHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channelState.deliveryHistory.filter((item) => {
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${item.taskId ?? ''} ${item.recipientName} ${item.recipientTarget} ${item.subjectOrTemplate} ${item.eventType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [channelState.deliveryHistory, channelFilter, statusFilter, query]);

  function handleToggleRuleChannel(ch: NotificationChannel) {
    setRuleChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  }

  function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = ruleName.trim();
    if (!trimmed) {
      setRuleError(t('comm.channels.ruleNameRequired'));
      return;
    }
    if (ruleChannels.length === 0) {
      setRuleError(t('comm.channels.ruleChannelRequired'));
      return;
    }
    const safeHours = Math.max(1, Math.min(720, Number(ruleHours) || 24));
    onAddEscalation({
      name: trimmed,
      eventType: ruleEvent,
      triggerAfterHours: safeHours,
      targetRole: ruleTarget,
      channels: ruleChannels,
      active: true,
    });
    setRuleName('');
    setRuleHours(24);
    setRuleError(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Honest Provider Confirmation Notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3.5 py-2.5 text-xs text-[#7A3B08]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">Honest delivery tracking:</span> Accepted/sent messages
          and local previews are <span className="font-semibold">never</span> counted as Delivered
          or Read unless confirmed by the provider. Live Gmail OAuth remains paused until you
          confirm connecting <span className="font-mono">hardikgautam.2002@gmail.com</span>.
        </p>
      </div>

      {/* Gmail & WhatsApp Channel Monitoring Cards */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Surface className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-sage-900">Gmail Monitoring</h3>
                <p className="text-[11px] text-sage-700">
                  {channelState.gmail.enabled ? 'Enabled (Preview / Not Sent)' : 'Paused by Admin'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canToggleChannels && onUpdateGmailConfig && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-sage-800">
                  <input
                    type="checkbox"
                    checked={channelState.gmail.enabled}
                    onChange={(e) => onUpdateGmailConfig({ enabled: e.target.checked })}
                    className="h-4 w-4 accent-brand-green"
                  />
                  <span>{channelState.gmail.enabled ? 'On' : 'Off'}</span>
                </label>
              )}
              {canToggleChannels && onSendTestNotification && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Send className="h-3 w-3" aria-hidden="true" />}
                  onClick={() => onSendTestNotification('gmail')}
                >
                  Test Preview
                </Button>
              )}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 border-t border-sage-400/50 pt-2.5 text-center text-[11px]">
            <div>
              <p className="text-sage-700">Pending</p>
              <p className="font-mono text-base font-semibold text-sage-900">{channelMetrics.gmail.pending}</p>
            </div>
            <div>
              <p className="text-sage-700">Sent/Prev.</p>
              <p className="font-mono text-base font-semibold text-sage-900">{channelMetrics.gmail.sentOrPreview}</p>
            </div>
            <div>
              <p className="text-sage-700">Delivered*</p>
              <p className="font-mono text-base font-semibold text-dusad-green-700">{channelMetrics.gmail.deliveredConfirmed}</p>
            </div>
            <div>
              <p className="text-sage-700">Failed</p>
              <p className={`font-mono text-base font-semibold ${channelMetrics.gmail.failed > 0 ? 'text-status-danger' : 'text-sage-900'}`}>{channelMetrics.gmail.failed}</p>
            </div>
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-sage-900">WhatsApp Business Monitoring</h3>
                <p className="text-[11px] text-sage-700">
                  {channelState.whatsapp.enabled ? 'Enabled (Preview / Not Sent)' : 'Paused by Admin'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canToggleChannels && onUpdateWhatsAppConfig && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-sage-800">
                  <input
                    type="checkbox"
                    checked={channelState.whatsapp.enabled}
                    onChange={(e) => onUpdateWhatsAppConfig({ enabled: e.target.checked })}
                    className="h-4 w-4 accent-brand-green"
                  />
                  <span>{channelState.whatsapp.enabled ? 'On' : 'Off'}</span>
                </label>
              )}
              {canToggleChannels && onSendTestNotification && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Send className="h-3 w-3" aria-hidden="true" />}
                  onClick={() => onSendTestNotification('whatsapp')}
                >
                  Test Preview
                </Button>
              )}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5 border-t border-sage-400/50 pt-2.5 text-center text-[11px]">
            <div>
              <p className="text-sage-700">Pending</p>
              <p className="font-mono text-base font-semibold text-sage-900">{channelMetrics.whatsapp.pending}</p>
            </div>
            <div>
              <p className="text-sage-700">Sent/Prev.</p>
              <p className="font-mono text-base font-semibold text-sage-900">{channelMetrics.whatsapp.sentOrPreview}</p>
            </div>
            <div>
              <p className="text-sage-700">Delivered*</p>
              <p className="font-mono text-base font-semibold text-dusad-green-700">{channelMetrics.whatsapp.deliveredConfirmed}</p>
            </div>
            <div>
              <p className="text-sage-700">Read*</p>
              <p className="font-mono text-base font-semibold text-dusad-green-700">{channelMetrics.whatsapp.readConfirmed}</p>
            </div>
            <div>
              <p className="text-sage-700">Failed</p>
              <p className={`font-mono text-base font-semibold ${channelMetrics.whatsapp.failed > 0 ? 'text-status-danger' : 'text-sage-900'}`}>{channelMetrics.whatsapp.failed}</p>
            </div>
          </div>
        </Surface>
      </div>

      {/* Delivery History */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-sage-400/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-sage-900">
              {t('comm.channels.deliveryTitle')}
            </h3>
            <p className="text-xs text-sage-700">{t('comm.channels.deliveryDesc')}</p>
          </div>
          {canRetry && (
            <Button
              variant="secondary"
              size="sm"
              disabled={failedCount === 0}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() =>
                onRetryAllFailed(channelFilter === 'all' ? undefined : channelFilter)
              }
            >
              {t('comm.channels.retryAllBtn', { count: failedCount })}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-sage-400/50 bg-sage-100/60 px-4 py-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('comm.channels.deliverySearch')}
              className="h-8 w-full rounded-lg border border-sage-500 bg-white pl-8 pr-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as 'all' | NotificationChannel)}
            className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-800 focus:border-brand-green focus:outline-none"
          >
            <option value="all">{t('comm.channels.allChannels')}</option>
            <option value="in_app">{t('comm.channels.chInApp')}</option>
            <option value="gmail">{t('comm.channels.chGmail')}</option>
            <option value="whatsapp">{t('comm.channels.chWhatsApp')}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | DeliveryStatus)}
            className="h-8 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-800 focus:border-brand-green focus:outline-none"
          >
            <option value="all">{t('comm.channels.allStatuses')}</option>
            <option value="pending">{t('comm.channels.status_pending')}</option>
            <option value="sent_accepted">{t('comm.channels.status_sent_accepted')}</option>
            <option value="delivered_confirmed">{t('comm.channels.status_delivered_confirmed')}</option>
            <option value="read_confirmed">{t('comm.channels.status_read_confirmed')}</option>
            <option value="delivered_local">{t('comm.channels.status_delivered_local')}</option>
            <option value="demo_preview">{t('comm.channels.status_demo_preview')}</option>
            <option value="failed">{t('comm.channels.status_failed')}</option>
            <option value="blocked_consent">{t('comm.channels.status_blocked_consent')}</option>
            <option value="skipped_disabled">{t('comm.channels.status_skipped_disabled')}</option>
            <option value="skipped_duplicate">{t('comm.channels.status_skipped_duplicate')}</option>
          </select>
        </div>

        {filteredHistory.length === 0 ? (
          <EmptyState
            title={t('comm.channels.deliveryEmptyTitle')}
            description={t('comm.channels.deliveryEmptyDesc')}
          />
        ) : (
          <ul className="divide-y divide-sage-400/50">
            {filteredHistory.map((item) => {
              const showRetryBtn =
                canRetry && (item.status === 'failed' || item.status === 'blocked_consent');
              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[11px] font-semibold uppercase text-sage-700">
                        {item.channel.replace('_', '-')}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[item.status]}`}
                      >
                        {t(`comm.channels.status_${item.status}`)}
                      </span>
                      {item.taskId && (
                        <span className="font-mono text-[11px] font-semibold text-dusad-green-700">
                          {item.taskId}
                        </span>
                      )}
                      <span className="font-mono text-[11px] tabular-nums text-sage-600">
                        {item.lastAttemptAt} · #{item.attemptCount}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-sage-900">
                      {item.eventType} → {item.recipientName} ({item.recipientTarget})
                    </p>
                    <p className="truncate font-mono text-[11px] text-sage-700">
                      {item.subjectOrTemplate}
                    </p>
                    {item.errorDetail && (
                      <p className="flex items-start gap-1.5 rounded bg-status-danger/8 px-2 py-1 text-[11px] text-status-danger">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{item.errorDetail}</span>
                      </p>
                    )}
                  </div>

                  {showRetryBtn && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => onRetryDelivery(item.id)}
                    >
                      {t('comm.channels.retryBtn')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      {/* Escalation Configuration */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-400/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-sage-900">
            {t('comm.channels.escalationTitle')}
          </h3>
          <p className="text-xs text-sage-700">{t('comm.channels.escalationDesc')}</p>
        </div>

        <ul className="divide-y divide-sage-400/50">
          {channelState.escalationRules.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-sage-900">{rule.name}</span>
                  <span className="rounded border border-sage-400 bg-sage-100 px-1.5 py-0.5 font-mono text-[10px] text-sage-800">
                    +{rule.triggerAfterHours}h
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-sage-700">
                  {rule.eventType} → {rule.targetRole.replace('_', ' ')} ·{' '}
                  {rule.channels.map((ch) => ch.replace('_', '-')).join(', ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-sage-800">
                  <input
                    type="checkbox"
                    disabled={!canEditRules}
                    checked={rule.active}
                    onChange={(e) => onToggleEscalation(rule.id, e.target.checked)}
                    className="h-4 w-4 accent-brand-green disabled:opacity-60"
                  />
                  <span>{rule.active ? t('comm.channels.activeLabel') : t('comm.channels.pausedLabel')}</span>
                </label>
                {canEditRules && (
                  <button
                    type="button"
                    aria-label={`Remove ${rule.name}`}
                    onClick={() => onRemoveEscalation(rule.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-sage-400 text-sage-700 hover:border-status-danger/40 hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        {canEditRules && (
          <form
            onSubmit={handleCreateRule}
            className="border-t border-sage-400/70 bg-sage-100/70 p-4"
          >
            <p className="mb-2.5 text-xs font-semibold text-sage-900">
              {t('comm.channels.addRuleTitle')}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                value={ruleName}
                onChange={(e) => {
                  setRuleName(e.target.value);
                  if (ruleError) setRuleError(null);
                }}
                placeholder={t('comm.channels.ruleNamePlaceholder')}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
              <select
                value={ruleEvent}
                onChange={(e) => setRuleEvent(e.target.value as NotificationEventType)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {NOTIFICATION_EVENT_TYPES.map((ev) => (
                  <option key={ev.type} value={ev.type}>
                    {ev.type}
                  </option>
                ))}
              </select>
              <select
                value={ruleTarget}
                onChange={(e) => setRuleTarget(e.target.value as EscalationTargetRole)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                <option value="reviewer">Reviewer</option>
                <option value="team_leader">Team Leader</option>
                <option value="department_manager">Department Manager</option>
                <option value="director">Director</option>
              </select>
              <input
                type="number"
                min={1}
                max={720}
                value={ruleHours}
                onChange={(e) => setRuleHours(Number(e.target.value))}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-sage-800">
                {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                  <label key={ch} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={ruleChannels.includes(ch)}
                      onChange={() => handleToggleRuleChannel(ch)}
                      className="h-3.5 w-3.5 accent-brand-green"
                    />
                    <span className="capitalize">{ch.replace('_', '-')}</span>
                  </label>
                ))}
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {t('comm.channels.addRuleBtn')}
              </Button>
            </div>
            {ruleError && (
              <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
                {ruleError}
              </p>
            )}
          </form>
        )}
      </Surface>
    </div>
  );
}
