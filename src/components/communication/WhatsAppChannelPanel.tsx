import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Pencil,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { DemoDataset, LanguageCode, TaskRecord, UserRole } from '../../types/domain';
import type { NotificationEventType } from '../../utils/communication';
import {
  canEditNotificationTemplates,
  isValidMobileFormat,
  renderWhatsAppTemplateBody,
  type NotificationChannelState,
  type WhatsAppChannelConfig,
  type WhatsAppConsentStatus,
} from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface WhatsAppChannelPanelProps {
  dataset: DemoDataset;
  authorisedTasks: TaskRecord[];
  currentRole: UserRole;
  channelState: NotificationChannelState;
  onUpdateWhatsAppConfig: (patch: Partial<WhatsAppChannelConfig>) => void;
  onToggleTemplateStatus: (templateId: string) => void;
  onUpdateTemplateBody: (
    templateId: string,
    patch: { bodyEn: string; bodyHi: string }
  ) => { ok: boolean; error?: string };
  onUpdateConsent: (employeeId: string, consent: WhatsAppConsentStatus) => void;
  onSimulateSend: (params: {
    eventType: NotificationEventType;
    recipientId: string;
    task?: TaskRecord;
    subjectOrTemplate?: string;
    channels: ('in_app' | 'gmail' | 'whatsapp')[];
  }) => void;
}

const CONSENT_STYLES: Record<WhatsAppConsentStatus, string> = {
  opted_in: 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700',
  pending: 'border-dusad-warm-500/40 bg-dusad-warm-500/10 text-dusad-warm-700',
  opted_out: 'border-status-danger/35 bg-status-danger/10 text-status-danger',
};

export function WhatsAppChannelPanel({
  dataset,
  authorisedTasks,
  currentRole,
  channelState,
  onUpdateWhatsAppConfig,
  onToggleTemplateStatus,
  onUpdateTemplateBody,
  onUpdateConsent,
  onSimulateSend,
}: WhatsAppChannelPanelProps) {
  const { t } = useLanguage();
  const { whatsapp, templates, consents } = channelState;
  const canEditTemplates = canEditNotificationTemplates(currentRole);

  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.active),
    [dataset.employees]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState(templates[0]?.id ?? '');
  const [selectedRecipientId, setSelectedRecipientId] = useState(
    activeEmployees[0]?.id ?? ''
  );
  const [selectedTaskId, setSelectedTaskId] = useState(
    authorisedTasks[0]?.id ?? dataset.tasks[0]?.id ?? ''
  );
  const [previewLang, setPreviewLang] = useState<LanguageCode>(whatsapp.defaultLanguage);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editHi, setEditHi] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const selectedTemplate =
    templates.find((tpl) => tpl.id === selectedTemplateId) ?? templates[0];
  const selectedRecipient =
    activeEmployees.find((e) => e.id === selectedRecipientId) ?? activeEmployees[0];
  const selectedTask =
    authorisedTasks.find((task) => task.id === selectedTaskId) ??
    authorisedTasks[0] ??
    dataset.tasks[0];

  const isFailed = whatsapp.simulatedHealth === 'simulated_failure';

  const renderedPreview =
    selectedTemplate && selectedRecipient && selectedTask
      ? renderWhatsAppTemplateBody(selectedTemplate, previewLang, {
          recipientName: selectedRecipient.name,
          taskId: selectedTask.id,
          taskTitle: selectedTask.title,
          dueDate: `${selectedTask.dueDate} ${selectedTask.dueTime}`,
        })
      : '';

  const consentSummary = useMemo(() => {
    let optedIn = 0;
    let pending = 0;
    let optedOut = 0;
    for (const emp of activeEmployees) {
      const status = consents[emp.id] ?? 'pending';
      if (status === 'opted_in') optedIn += 1;
      else if (status === 'opted_out') optedOut += 1;
      else pending += 1;
    }
    return { optedIn, pending, optedOut };
  }, [activeEmployees, consents]);

  return (
    <div className="flex flex-col gap-4">
      {/* Honest Demo / Not Sent Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-dusad-warm-500/45 bg-dusad-warm-500/8 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-sage-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <p>
            <strong className="font-semibold text-sage-900">{t('comm.channels.demoNotSentBadge')}:</strong>{' '}
            {t('comm.channels.waBanner')}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
            isFailed
              ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
              : whatsapp.enabled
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
              : whatsapp.enabled
                ? t('comm.channels.statusDemoReady')
                : t('comm.channels.statusPaused')}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Platform Settings */}
        <Surface className="flex flex-col gap-4 p-4 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-sage-400/70 pb-3">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-brand-green" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-sage-900">
                {t('comm.channels.waSettingsTitle')}
              </h3>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-sage-800">
              <input
                type="checkbox"
                checked={whatsapp.enabled}
                onChange={(e) => onUpdateWhatsAppConfig({ enabled: e.target.checked })}
                className="h-4 w-4 accent-brand-green"
              />
              <span>{t('comm.channels.enabledLabel')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.waBusinessName')}
              </span>
              <input
                type="text"
                value={whatsapp.businessDisplayName}
                onChange={(e) =>
                  onUpdateWhatsAppConfig({ businessDisplayName: e.target.value })
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.waPhoneId')}
              </span>
              <input
                type="text"
                value={whatsapp.phoneNumberIdPlaceholder}
                onChange={(e) =>
                  onUpdateWhatsAppConfig({ phoneNumberIdPlaceholder: e.target.value })
                }
                className="h-9 rounded-lg border border-sage-500 bg-white px-3 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-sage-800">
                {t('comm.channels.waDefaultLang')}
              </span>
              <select
                value={whatsapp.defaultLanguage}
                onChange={(e) => {
                  const next = e.target.value === 'hi' ? 'hi' : 'en';
                  onUpdateWhatsAppConfig({ defaultLanguage: next });
                  setPreviewLang(next);
                }}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                <option value="en">English</option>
                <option value="hi">हिंदी (Hindi)</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 border-t border-sage-400/70 pt-3">
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-sage-400/80 bg-sage-100/70 p-2.5">
              <span className="text-xs">
                <span className="block font-medium text-sage-900">
                  {t('comm.channels.waOptInRequired')}
                </span>
                <span className="block text-[11px] text-sage-700">
                  {t('comm.channels.waOptInRequiredDesc')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={whatsapp.optInRequired}
                onChange={(e) => onUpdateWhatsAppConfig({ optInRequired: e.target.checked })}
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-green"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-status-danger/35 bg-status-danger/5 p-2.5">
              <span className="text-xs">
                <span className="block font-semibold text-status-danger">
                  {t('comm.channels.simulateWaFailure')}
                </span>
                <span className="block text-[11px] text-sage-700">
                  {t('comm.channels.simulateWaFailureDesc')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={isFailed}
                onChange={(e) =>
                  onUpdateWhatsAppConfig({
                    simulatedHealth: e.target.checked ? 'simulated_failure' : 'demo_ready',
                    lastError: e.target.checked
                      ? 'WABA_DEMO_RATE_LIMIT — Simulated WhatsApp gateway outage.'
                      : null,
                  })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-status-danger"
              />
            </label>
          </div>

          {whatsapp.lastError && (
            <p className="rounded-lg border border-status-danger/35 bg-status-danger/8 px-3 py-2 font-mono text-[11px] text-status-danger">
              {whatsapp.lastError}
            </p>
          )}
        </Surface>

        {/* Template Preview & Test Notification */}
        <Surface className="flex flex-col gap-4 p-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sage-400/70 pb-3">
            <h3 className="text-sm font-semibold text-sage-900">
              {t('comm.channels.waPreviewTitle')}
            </h3>
            <div className="inline-flex rounded-lg border border-sage-500/70 bg-sage-200/70 p-0.5">
              <button
                type="button"
                onClick={() => setPreviewLang('en')}
                className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium ${
                  previewLang === 'en' ? 'bg-white text-dusad-green-700 shadow-xs' : 'text-sage-800'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setPreviewLang('hi')}
                className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium ${
                  previewLang === 'hi' ? 'bg-white text-dusad-green-700 shadow-xs' : 'text-sage-800'
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sage-700">
                {t('comm.channels.waTemplateLabel')}
              </span>
              <select
                value={selectedTemplate?.id ?? ''}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 font-mono text-[11px] text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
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

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-sage-700">
                {t('comm.channels.previewTask')}
              </span>
              <select
                value={selectedTask?.id ?? ''}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              >
                {authorisedTasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.id} · {task.title.slice(0, 24)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* WhatsApp-styled Demo Bubble */}
          {selectedTemplate && selectedRecipient && (
            <div className="rounded-xl border border-sage-400 bg-sage-200/60 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sage-700">
                <span className="font-mono">
                  {selectedRecipient.phone || '—'} ·{' '}
                  {isValidMobileFormat(selectedRecipient.phone)
                    ? t('comm.channels.phoneValid')
                    : t('comm.channels.phoneInvalid')}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    CONSENT_STYLES[consents[selectedRecipient.id] ?? 'pending']
                  }`}
                >
                  {t(`comm.channels.consent_${consents[selectedRecipient.id] ?? 'pending'}`)}
                </span>
              </div>

              <div className="max-w-lg rounded-2xl rounded-tl-sm border border-brand-green/25 bg-white p-3.5 shadow-xs">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                  {whatsapp.businessDisplayName} · {selectedTemplate.name}
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-sage-900">
                  {renderedPreview}
                </p>
                <p className="mt-2 text-right font-mono text-[10px] text-sage-600">
                  {t('comm.channels.demoNotSentBadge')}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-sage-700">
              {t('comm.channels.waConsentSummary', {
                optedIn: consentSummary.optedIn,
                pending: consentSummary.pending,
                optedOut: consentSummary.optedOut,
              })}
            </p>
            <Button
              variant="primary"
              size="sm"
              disabled={!selectedTemplate || !selectedRecipient || !selectedTask}
              icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => {
                if (!selectedTemplate || !selectedRecipient || !selectedTask) return;
                onSimulateSend({
                  eventType: selectedTemplate.eventType,
                  recipientId: selectedRecipient.id,
                  task: selectedTask,
                  subjectOrTemplate: selectedTemplate.name,
                  channels: ['whatsapp'],
                });
              }}
            >
              {t('comm.channels.sendWaTestBtn')}
            </Button>
          </div>
        </Surface>
      </div>

      {/* Approved Templates Management */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-400/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-sage-900">
            {t('comm.channels.waTemplatesTitle')}
          </h3>
          <p className="text-xs text-sage-700">{t('comm.channels.waTemplatesDesc')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-sage-400/70 bg-sage-100/80 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                <th className="px-4 py-2.5">{t('comm.channels.colTemplate')}</th>
                <th className="px-4 py-2.5">{t('comm.channels.colEvent')}</th>
                <th className="px-4 py-2.5">{t('comm.channels.colCategory')}</th>
                <th className="px-4 py-2.5">{t('comm.channels.colStatus')}</th>
                <th className="px-4 py-2.5 text-right">{t('comm.channels.colAction')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {templates.map((tpl) => {
                const approved = tpl.status === 'approved_demo';
                return (
                  <tr key={tpl.id} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2.5 font-mono font-medium text-sage-900">{tpl.name}</td>
                    <td className="px-4 py-2.5 text-sage-800">{tpl.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-sage-700">
                      {tpl.category}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          approved
                            ? 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700'
                            : 'border-sage-500 bg-sage-200 text-sage-700'
                        }`}
                      >
                        {approved
                          ? t('comm.channels.templateApprovedDemo')
                          : t('comm.channels.templatePaused')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canEditTemplates && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTplId(tpl.id);
                              setEditEn(tpl.bodyEn);
                              setEditHi(tpl.bodyHi);
                              setEditError(null);
                            }}
                            aria-label={`Edit template ${tpl.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-sage-500 bg-white px-2.5 py-1 text-[11px] font-medium text-sage-800 hover:bg-sage-100"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleTemplateStatus(tpl.id)}
                          className="rounded-md border border-sage-500 bg-white px-2.5 py-1 text-[11px] font-medium text-sage-800 hover:bg-sage-100"
                        >
                          {approved
                            ? t('comm.channels.pauseBtn')
                            : t('comm.channels.activateBtn')}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editingTplId && canEditTemplates && (
          <div className="border-t border-sage-400/70 bg-sage-100/70 p-4">
            <p className="mb-2 text-xs font-semibold text-sage-900">
              Edit Bilingual Template ({templates.find((x) => x.id === editingTplId)?.name})
            </p>
            <p className="mb-3 text-[11px] text-sage-700">
              Available variables: <code className="font-mono">{'{{1}}'}</code> Recipient,{' '}
              <code className="font-mono">{'{{2}}'}</code> Reference/Task ID,{' '}
              <code className="font-mono">{'{{3}}'}</code> Title/Message,{' '}
              <code className="font-mono">{'{{4}}'}</code> Date.
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-sage-800">English Template Body</span>
                <textarea
                  rows={3}
                  value={editEn}
                  onChange={(e) => {
                    setEditEn(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="rounded-lg border border-sage-500 bg-white p-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-sage-800">Hindi Template Body (हिंदी)</span>
                <textarea
                  rows={3}
                  value={editHi}
                  onChange={(e) => {
                    setEditHi(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="rounded-lg border border-sage-500 bg-white p-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
                />
              </label>
            </div>
            {editError && (
              <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
                {editError}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditingTplId(null);
                  setEditError(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const res = onUpdateTemplateBody(editingTplId, {
                    bodyEn: editEn,
                    bodyHi: editHi,
                  });
                  if (!res.ok) {
                    setEditError(res.error ?? 'Could not save template.');
                    return;
                  }
                  setEditingTplId(null);
                  setEditError(null);
                }}
              >
                Save Template
              </Button>
            </div>
          </div>
        )}
      </Surface>

      {/* Mobile Number & Consent Registry */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-400/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-sage-900">
            {t('comm.channels.waConsentTitle')}
          </h3>
          <p className="text-xs text-sage-700">{t('comm.channels.waConsentDesc')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-sage-400/70 bg-sage-100/80 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                <th className="px-4 py-2.5">{t('comm.channels.colEmployee')}</th>
                <th className="px-4 py-2.5">{t('comm.channels.colMobile')}</th>
                <th className="px-4 py-2.5">{t('comm.channels.colFormat')}</th>
                <th className="px-4 py-2.5 text-right">{t('comm.channels.colConsent')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {activeEmployees.map((emp) => {
                const valid = isValidMobileFormat(emp.phone);
                const consent = consents[emp.id] ?? 'pending';
                return (
                  <tr key={emp.id} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2.5 font-medium text-sage-900">{emp.name}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-sage-800">
                      {emp.phone || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-[11px] font-medium ${
                          valid ? 'text-dusad-green-700' : 'text-status-danger'
                        }`}
                      >
                        {valid ? t('comm.channels.phoneValid') : t('comm.channels.phoneInvalid')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <select
                        aria-label={`WhatsApp consent for ${emp.name}`}
                        value={consent}
                        onChange={(e) =>
                          onUpdateConsent(emp.id, e.target.value as WhatsAppConsentStatus)
                        }
                        className={`h-8 rounded-md border px-2 text-[11px] font-semibold focus:outline-none ${CONSENT_STYLES[consent]}`}
                      >
                        <option value="opted_in">{t('comm.channels.consent_opted_in')}</option>
                        <option value="pending">{t('comm.channels.consent_pending')}</option>
                        <option value="opted_out">{t('comm.channels.consent_opted_out')}</option>
                      </select>
                    </td>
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
