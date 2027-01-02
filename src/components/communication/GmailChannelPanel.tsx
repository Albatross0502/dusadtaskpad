import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from '../../utils/communication';
import {
  buildGmailPreviewPayload,
  type GmailChannelConfig,
  type NotificationChannelState,
} from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { CompanyLogo } from '../ui/CompanyLogo';
import { Surface } from '../ui/StateDisplay';

interface GmailChannelPanelProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  channelState: NotificationChannelState;
  onUpdateGmailConfig: (patch: Partial<GmailChannelConfig>) => void;
  onSimulateSend: (params: {
    eventType: NotificationEventType;
    recipientId: string;
    task?: TaskRecord;
    subjectOrTemplate?: string;
    channels: ('in_app' | 'gmail' | 'whatsapp')[];
  }) => void;
}

export function GmailChannelPanel({
  dataset,
  authorisedTasks,
  channelState,
  onUpdateGmailConfig,
  onSimulateSend,
}: GmailChannelPanelProps) {
  const { t } = useLanguage();
  const { gmail } = channelState;

  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.active),
    [dataset.employees]
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    authorisedTasks[0]?.id ?? dataset.tasks[0]?.id ?? ''
  );
  const [selectedEvent, setSelectedEvent] = useState<NotificationEventType>('Task assigned');
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>(
    authorisedTasks[0]?.assigneeId ?? activeEmployees[0]?.id ?? ''
  );
  const [sendAlsoWhatsApp, setSendAlsoWhatsApp] = useState(true);

  const selectedTask =
    authorisedTasks.find((task) => task.id === selectedTaskId) ??
    authorisedTasks[0] ??
    dataset.tasks[0];

  const selectedRecipient =
    activeEmployees.find((e) => e.id === selectedRecipientId) ?? activeEmployees[0];

  const preview = useMemo(() => {
    if (!selectedTask || !selectedRecipient) {
      return null;
    }
    return buildGmailPreviewPayload(dataset, gmail, {
      task: selectedTask,
      recipient: selectedRecipient,
      eventType: selectedEvent,
    });
  }, [dataset, gmail, selectedTask, selectedRecipient, selectedEvent]);

  const isFailed = gmail.simulatedHealth === 'simulated_failure';

  return (
    <div className="flex flex-col gap-4">
      {/* Honest Demo / Not Sent Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-dusad-warm-500/45 bg-dusad-warm-500/8 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-sage-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>
            <strong className="font-semibold text-sage-900">{t('comm.channels.demoNotSentBadge')}:</strong>{' '}
            {t('comm.channels.gmailBanner')}{' '}
            <span className="font-semibold text-dusad-warm-700">
              Live Gmail sending is paused until you complete your Google account switch (hardikgautam.2002@gmail.com).
            </span>
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
            isFailed
              ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
              : gmail.enabled
                ? 'border-brand-green/40 bg-dusad-green-100 text-dusad-green-700'
                : 'border-sage-500 bg-sage-200 text-sage-700'
          }`}
        >
          {isFailed ? (
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {isFailed
              ? t('comm.channels.statusSimFail')
              : gmail.enabled
                ? t('comm.channels.statusDemoReady')
                : t('comm.channels.statusPaused')}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Settings Column */}
        <Surface className="flex flex-col gap-4 p-4 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-sage-400/70 pb-3">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-brand-green" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-sage-900">
                {t('comm.channels.gmailSettingsTitle')}
              </h3>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-sage-800">
              <input
                type="checkbox"
                checked={gmail.enabled}
                onChange={(e) => onUpdateGmailConfig({ enabled: e.target.checked })}
                className="h-4 w-4 accent-brand-green"
              />
              <span>{t('comm.channels.enabledLabel')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.gmailSenderName')}
              </span>
              <input
                type="text"
                value={gmail.senderDisplayName}
                onChange={(e) => onUpdateGmailConfig({ senderDisplayName: e.target.value })}
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.gmailSenderEmail')}
              </span>
              <input
                type="email"
                value={gmail.senderAddressPlaceholder}
                onChange={(e) =>
                  onUpdateGmailConfig({ senderAddressPlaceholder: e.target.value })
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.gmailReplyTo')}
              </span>
              <input
                type="email"
                value={gmail.replyToPlaceholder}
                onChange={(e) => onUpdateGmailConfig({ replyToPlaceholder: e.target.value })}
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-sage-400/70 pt-3">
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-sage-400/80 bg-sage-100/70 p-2.5">
              <span className="text-xs">
                <span className="block font-medium text-sage-900">
                  {t('comm.channels.gmailManagerAlerts')}
                </span>
                <span className="block text-[11px] text-sage-700">
                  {t('comm.channels.gmailManagerAlertsDesc')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={gmail.includeManagerAlerts}
                onChange={(e) =>
                  onUpdateGmailConfig({ includeManagerAlerts: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-green"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-sage-400/80 bg-sage-100/70 p-2.5">
              <span className="text-xs">
                <span className="block font-medium text-sage-900">
                  {t('comm.channels.gmailSecureLink')}
                </span>
                <span className="block text-[11px] text-sage-700">
                  {t('comm.channels.gmailSecureLinkDesc')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={gmail.includeSecureTaskLink}
                onChange={(e) =>
                  onUpdateGmailConfig({ includeSecureTaskLink: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-green"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-status-danger/35 bg-status-danger/5 p-2.5">
              <span className="text-xs">
                <span className="block font-semibold text-status-danger">
                  {t('comm.channels.simulateGmailFailure')}
                </span>
                <span className="block text-[11px] text-sage-700">
                  {t('comm.channels.simulateGmailFailureDesc')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={isFailed}
                onChange={(e) =>
                  onUpdateGmailConfig({
                    simulatedHealth: e.target.checked ? 'simulated_failure' : 'demo_ready',
                    lastError: e.target.checked
                      ? 'SMTP_DEMO_TIMEOUT — Simulated Gmail gateway outage.'
                      : null,
                  })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-status-danger"
              />
            </label>
          </div>

          {gmail.lastError && (
            <p className="rounded-lg border border-status-danger/35 bg-status-danger/8 px-3 py-2 font-mono text-[11px] text-status-danger">
              {gmail.lastError}
            </p>
          )}
        </Surface>

        {/* Branded Email Preview Column */}
        <Surface className="flex flex-col gap-4 p-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sage-400/70 pb-3">
            <h3 className="text-sm font-semibold text-sage-900">
              {t('comm.channels.gmailPreviewTitle')}
            </h3>
            <span className="rounded bg-dusad-warm-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-dusad-warm-700">
              {t('comm.channels.demoNotSentBadge')}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sage-700">
                {t('comm.channels.previewTask')}
              </span>
              <select
                value={selectedTask?.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedTaskId(nextId);
                  const found = authorisedTasks.find((task) => task.id === nextId);
                  if (found) {
                    setSelectedRecipientId(found.assigneeId);
                  }
                }}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {authorisedTasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.id} · {task.title.slice(0, 28)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sage-700">
                {t('comm.channels.previewEvent')}
              </span>
              <select
                value={selectedEvent}
                onChange={(e) => setSelectedEvent(e.target.value as NotificationEventType)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {NOTIFICATION_EVENT_TYPES.map((ev) => (
                  <option key={ev.type} value={ev.type}>
                    {ev.type}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sage-700">
                {t('comm.channels.previewRecipient')}
              </span>
              <select
                value={selectedRecipient?.id ?? ''}
                onChange={(e) => setSelectedRecipientId(e.target.value)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {preview && (
            <div className="overflow-hidden rounded-xl border border-sage-400 bg-white shadow-xs">
              {/* Envelope Headers */}
              <div className="space-y-1 border-b border-sage-400/70 bg-sage-100/80 px-4 py-3 text-xs">
                <p className="truncate text-sage-700">
                  <strong className="text-sage-900">From:</strong>{' '}
                  <span className="font-mono text-[11px]">{preview.from}</span>
                </p>
                <p className="truncate text-sage-700">
                  <strong className="text-sage-900">To:</strong>{' '}
                  <span className="font-mono text-[11px]">{preview.to}</span>
                </p>
                {preview.cc.length > 0 && (
                  <p className="truncate text-sage-700">
                    <strong className="text-sage-900">CC (Manager Alert):</strong>{' '}
                    <span className="font-mono text-[11px]">{preview.cc.join(', ')}</span>
                  </p>
                )}
                <p className="text-sage-900">
                  <strong>Subject:</strong> {preview.subject}
                </p>
              </div>

              {/* Branded Email Body */}
              <div className="bg-dusad-green-900 px-5 py-3.5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CompanyLogo size="sm" className="rounded bg-white p-0.5" />
                    <div>
                      <p className="font-display text-sm font-semibold leading-tight">
                        DUSAD TASKPAD
                      </p>
                      <p className="text-[10px] tracking-wide text-sage-300">
                        DUSAD AGROFOOD PVT. LTD.
                      </p>
                    </div>
                  </div>
                  <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                    {preview.eventType}
                  </span>
                </div>
              </div>

              <div className="space-y-4 p-5 text-xs text-sage-800">
                <p className="text-sm font-semibold text-sage-900">
                  {preview.taskId} — {preview.taskTitle}
                </p>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg border border-sage-400/70 bg-sage-100/50 p-3 sm:grid-cols-4">
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-sage-600">
                      {t('comm.channels.fieldDept')}
                    </dt>
                    <dd className="mt-0.5 font-medium text-sage-900">
                      {preview.departmentName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-sage-600">
                      {t('comm.channels.fieldPriority')}
                    </dt>
                    <dd className="mt-0.5 font-medium text-sage-900">{preview.priority}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-sage-600">
                      {t('comm.channels.fieldAssigned')}
                    </dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-sage-900">
                      {preview.assignedDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-sage-600">
                      {t('comm.channels.fieldDeadline')}
                    </dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-semibold text-status-danger">
                      {preview.deadline}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-green/30 bg-dusad-green-100/45 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                      {t('comm.channels.secureLinkLabel')}
                    </p>
                    <p className="truncate font-mono text-[11px] text-sage-800">
                      {preview.secureLinkPlaceholder}
                    </p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                </div>

                {preview.managerAlertNote && (
                  <p className="text-[11px] text-sage-700">{preview.managerAlertNote}</p>
                )}

                <p className="border-t border-sage-400/60 pt-2.5 text-[11px] text-sage-600">
                  {t('comm.channels.demoFooterNote')}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-800">
              <input
                type="checkbox"
                checked={sendAlsoWhatsApp}
                onChange={(e) => setSendAlsoWhatsApp(e.target.checked)}
                className="h-4 w-4 accent-brand-green"
              />
              <span>{t('comm.channels.testIsolationToggle')}</span>
            </label>

            <Button
              variant="primary"
              size="sm"
              disabled={!selectedTask || !selectedRecipient || !preview}
              icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => {
                if (!selectedTask || !selectedRecipient || !preview) {
                  return;
                }
                onSimulateSend({
                  eventType: selectedEvent,
                  recipientId: selectedRecipient.id,
                  task: selectedTask,
                  subjectOrTemplate: preview.subject,
                  channels: sendAlsoWhatsApp
                    ? ['in_app', 'gmail', 'whatsapp']
                    : ['in_app', 'gmail'],
                });
              }}
            >
              {t('comm.channels.simulateDispatchBtn')}
            </Button>
          </div>
        </Surface>
      </div>
    </div>
  );
}
