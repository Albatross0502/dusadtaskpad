import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  GitBranch,
  MessageSquarePlus,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DelayReasonCategory,
  DemoDataset,
  TaskPriority,
  TaskRecord,
} from '../../types/domain';
import {
  buildOwnershipHistory,
  computeTaskRisk,
  DELAY_REASON_CATEGORIES,
  generateMockChecklistSuggestions,
  generateMockTaskDescription,
  suggestTaskPriority,
} from '../../utils/operations';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface TaskIntelligencePanelsProps {
  task: TaskRecord;
  dataset: DemoDataset;
  todayIso: string;
  canManageOps: boolean;
  onAcceptTask: (taskId: string, note: string) => void;
  onAddDelayReason: (taskId: string, category: DelayReasonCategory, detail: string) => void;
  onAddWorkEvidence: (taskId: string, label: string, reference: string) => void;
  onRemoveWorkEvidence: (taskId: string, evidenceId: string) => void;
  onAddManagementNote: (taskId: string, body: string) => void;
  onToggleEmergency: (taskId: string, nextEmergency: boolean, reason: string) => void;
  onApplySuggestedPriority: (taskId: string, priority: TaskPriority) => void;
  onAddSubtaskFromAi?: (taskId: string, title: string) => void;
  section?: 'all' | 'sidebar' | 'primary';
}

export function TaskIntelligencePanels({
  task,
  dataset,
  todayIso,
  canManageOps,
  onAcceptTask,
  onAddDelayReason,
  onAddWorkEvidence,
  onRemoveWorkEvidence,
  onAddManagementNote,
  onToggleEmergency,
  onApplySuggestedPriority,
  onAddSubtaskFromAi,
  section = 'all',
}: TaskIntelligencePanelsProps) {
  const showSidebar = section === 'all' || section === 'sidebar';
  const showPrimary = section === 'all' || section === 'primary';
  const { t } = useLanguage();
  const [acceptNote, setAcceptNote] = useState('');
  const [delayCategory, setDelayCategory] = useState<DelayReasonCategory>('Dependency');
  const [delayDetail, setDelayDetail] = useState('');
  const [evLabel, setEvLabel] = useState('');
  const [evRef, setEvRef] = useState('');
  const [mgmtNote, setMgmtNote] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('');
  const [emergencyError, setEmergencyError] = useState('');
  const [aiDescPreview, setAiDescPreview] = useState('');
  const [aiStepsPreview, setAiStepsPreview] = useState<string[]>([]);

  const risk = computeTaskRisk(task, dataset.tasks, todayIso);
  const suggestion = suggestTaskPriority(task, dataset.tasks, todayIso);
  const ownership = buildOwnershipHistory(task, dataset.employees);
  const deptName = dataset.departments.find((d) => d.id === task.departmentId)?.name ?? '';

  const riskLabel =
    risk.level === 'Critical'
      ? t('p14.risk.levelCritical')
      : risk.level === 'High'
        ? t('p14.risk.levelHigh')
        : risk.level === 'Medium'
          ? t('p14.risk.levelMedium')
          : t('p14.risk.levelLow');

  const riskTone =
    risk.level === 'Critical'
      ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
      : risk.level === 'High'
        ? 'border-dusad-warm-500/40 bg-brand-orange-soft text-[#9E470A]'
        : risk.level === 'Medium'
          ? 'border-dusad-warm-200 bg-brand-orange-soft/60 text-[#7A3B08]'
          : 'border-dusad-green-500/30 bg-brand-green-soft text-dusad-green-700';

  function handleEmergencyToggle() {
    if (task.isEmergency) {
      setEmergencyError('');
      onToggleEmergency(task.id, false, '');
      return;
    }
    if (!emergencyReason.trim()) {
      setEmergencyError(t('p14.emergency.reasonRequired'));
      return;
    }
    setEmergencyError('');
    onToggleEmergency(task.id, true, emergencyReason.trim());
    setEmergencyReason('');
  }

  return (
    <div className={section === 'primary' ? 'grid grid-cols-1 gap-4 md:grid-cols-2' : 'flex flex-col gap-4'}>
      {/* Risk Detection, Smart Priority & Emergency Toggle */}
      {showSidebar && (
      <Surface className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
            <ShieldAlert className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            {t('p14.risk.title')}
          </h3>
          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${riskTone}`}>
            {riskLabel} · {risk.score}
          </span>
        </div>

        <ul className="mt-2 space-y-1 text-xs text-sage-700">
          {risk.reasons.map((reason, idx) => (
            <li key={`${idx}-${reason}`} className="flex items-start gap-1.5">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sage-500" aria-hidden="true" />
              <span>{reason}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 rounded-lg border border-sage-300 bg-sage-100/70 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-sage-900">
              <TrendingUp className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
              {t('p14.risk.suggestionTitle')}
            </p>
            {suggestion.shouldChange && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onApplySuggestedPriority(task.id, suggestion.suggestedPriority)}
              >
                {t('p14.risk.applyPriority', { priority: suggestion.suggestedPriority })}
              </Button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-sage-700">
            {suggestion.shouldChange ? suggestion.reason : t('p14.risk.aligned')}
          </p>
        </div>

        {/* Emergency Task Mode */}
        <div className="mt-3 border-t border-sage-300 pt-3">
          {task.isEmergency ? (
            <div className="rounded-lg border border-status-danger/40 bg-status-danger/10 p-2.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-status-danger">
                <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                {t('p14.emergency.bannerTitle')}
              </p>
              {task.emergencyReason && (
                <p className="mt-1 text-xs text-sage-900">{task.emergencyReason}</p>
              )}
              {task.emergencyFlaggedByName && (
                <p className="mt-0.5 text-[10px] text-sage-700">
                  {t('p14.emergency.flaggedBy', {
                    name: task.emergencyFlaggedByName,
                    time: task.emergencyFlaggedAt ?? '',
                  })}
                </p>
              )}
              {canManageOps && (
                <div className="mt-2">
                  <Button variant="secondary" size="sm" onClick={handleEmergencyToggle}>
                    {t('p14.emergency.disableBtn')}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            canManageOps && (
              <div className="flex flex-col gap-2">
                <label className="sr-only" htmlFor={`emg-reason-${task.id}`}>
                  {t('p14.emergency.reasonPlaceholder')}
                </label>
                <input
                  id={`emg-reason-${task.id}`}
                  type="text"
                  value={emergencyReason}
                  onChange={(e) => {
                    setEmergencyReason(e.target.value);
                    setEmergencyError('');
                  }}
                  placeholder={t('p14.emergency.reasonPlaceholder')}
                  className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
                />
                {emergencyError && <p className="text-[11px] text-status-danger">{emergencyError}</p>}
                <div>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={handleEmergencyToggle}
                  >
                    {t('p14.emergency.enableBtn')}
                  </Button>
                </div>
              </div>
            )
          )}
        </div>
      </Surface>
      )}

      {/* Task Acceptance */}
      {showSidebar && (
      <Surface className="p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
          <CheckCircle2 className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          {t('p14.acceptance.title')}
        </h3>
        {task.acceptance ? (
          <div className="mt-2 rounded-lg border border-dusad-green-500/30 bg-brand-green-soft/60 p-2.5 text-xs">
            <p className="font-semibold text-dusad-green-700">
              {t('p14.acceptance.acceptedBy', {
                name: task.acceptance.acceptedByName,
                time: task.acceptance.acceptedAt,
              })}
            </p>
            {task.acceptance.note && <p className="mt-0.5 text-sage-800">{task.acceptance.note}</p>}
          </div>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            <p className="text-xs text-sage-700">{t('p14.acceptance.pending')}</p>
            <input
              type="text"
              aria-label={t('p14.acceptance.notePlaceholder')}
              value={acceptNote}
              onChange={(e) => setAcceptNote(e.target.value)}
              placeholder={t('p14.acceptance.notePlaceholder')}
              className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
            />
            <div>
              <Button
                size="sm"
                onClick={() => {
                  onAcceptTask(task.id, acceptNote);
                  setAcceptNote('');
                }}
              >
                {t('p14.acceptance.confirmBtn')}
              </Button>
            </div>
          </div>
        )}
      </Surface>
      )}

      {/* Work Evidence */}
      {showPrimary && (
      <Surface className="p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
          <FileCheck2 className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          {t('p14.evidence.title')}
        </h3>
        <div className="mt-2 flex flex-col gap-2">
          <input
            type="text"
            aria-label={t('p14.evidence.labelPlaceholder')}
            value={evLabel}
            onChange={(e) => setEvLabel(e.target.value)}
            placeholder={t('p14.evidence.labelPlaceholder')}
            className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
          />
          <input
            type="text"
            aria-label={t('p14.evidence.refPlaceholder')}
            value={evRef}
            onChange={(e) => setEvRef(e.target.value)}
            placeholder={t('p14.evidence.refPlaceholder')}
            className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
          />
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              disabled={!evLabel.trim() || !evRef.trim()}
              onClick={() => {
                onAddWorkEvidence(task.id, evLabel, evRef);
                setEvLabel('');
                setEvRef('');
              }}
            >
              {t('p14.evidence.addBtn')}
            </Button>
          </div>
        </div>
        {(task.workEvidence ?? []).length === 0 ? (
          <p className="mt-2 text-xs text-sage-600">{t('p14.evidence.empty')}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(task.workEvidence ?? []).map((ev) => (
              <li
                key={ev.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-sage-300 bg-sage-100/60 p-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sage-900">{ev.label}</p>
                  <p className="truncate font-mono text-[11px] text-dusad-green-700">{ev.reference}</p>
                  <p className="mt-0.5 text-[10px] text-sage-600">
                    {ev.submittedByName} · {ev.submittedAt}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove evidence ${ev.label}`}
                  onClick={() => onRemoveWorkEvidence(task.id, ev.id)}
                  className="rounded p-1 text-sage-600 hover:bg-sage-200 hover:text-status-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Surface>
      )}

      {/* Delay Reasons */}
      {showPrimary && (
      <Surface className="p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
          <AlertTriangle className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
          {t('p14.delay.title')}
        </h3>
        <div className="mt-2 flex flex-col gap-2">
          <select
            aria-label={t('p14.delay.categoryLabel')}
            value={delayCategory}
            onChange={(e) => setDelayCategory(e.target.value as DelayReasonCategory)}
            className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
          >
            {DELAY_REASON_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label={t('p14.delay.detailPlaceholder')}
            value={delayDetail}
            onChange={(e) => setDelayDetail(e.target.value)}
            placeholder={t('p14.delay.detailPlaceholder')}
            className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
          />
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={!delayDetail.trim()}
              onClick={() => {
                onAddDelayReason(task.id, delayCategory, delayDetail);
                setDelayDetail('');
              }}
            >
              {t('p14.delay.addBtn')}
            </Button>
          </div>
        </div>
        {(task.delayReasons ?? []).length === 0 ? (
          <p className="mt-2 text-xs text-sage-600">{t('p14.delay.empty')}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(task.delayReasons ?? []).map((entry) => (
              <li
                key={entry.id}
                className="rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/50 p-2 text-xs"
              >
                <p className="font-semibold text-[#9E470A]">{entry.category}</p>
                <p className="mt-0.5 text-sage-900">{entry.detail}</p>
                <p className="mt-0.5 text-[10px] text-sage-700">
                  {entry.recordedByName} · {entry.recordedAt}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Surface>
      )}

      {/* Management Review Notes */}
      {showPrimary && (
      <Surface className="p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
          <MessageSquarePlus className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          {t('p14.notes.title')}
        </h3>
        {canManageOps && (
          <div className="mt-2 flex flex-col gap-2">
            <textarea
              rows={2}
              aria-label={t('p14.notes.placeholder')}
              value={mgmtNote}
              onChange={(e) => setMgmtNote(e.target.value)}
              placeholder={t('p14.notes.placeholder')}
              className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs text-sage-900"
            />
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={!mgmtNote.trim()}
                onClick={() => {
                  onAddManagementNote(task.id, mgmtNote);
                  setMgmtNote('');
                }}
              >
                {t('p14.notes.addBtn')}
              </Button>
            </div>
          </div>
        )}
        {(task.managementNotes ?? []).length === 0 ? (
          <p className="mt-2 text-xs text-sage-600">{t('p14.notes.empty')}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(task.managementNotes ?? []).map((note) => (
              <li
                key={note.id}
                className="rounded-lg border border-sage-300 bg-sage-100/70 p-2 text-xs"
              >
                <p className="text-sage-900">{note.body}</p>
                <p className="mt-0.5 text-[10px] text-sage-600">
                  {note.authorName} · {note.createdAt}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Surface>
      )}

      {/* Ownership History */}
      {showSidebar && (
      <Surface className="p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
          <GitBranch className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
          {t('p14.ownership.title')}
        </h3>
        <ol className="mt-3 space-y-2 border-l border-sage-400 pl-3">
          {ownership.map((ev) => (
            <li key={ev.id} className="relative text-xs">
              <span
                aria-hidden="true"
                className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-dusad-green-500"
              />
              <p className="font-semibold text-sage-900">
                {ev.ownerName} <span className="font-normal text-sage-600">({ev.type})</span>
              </p>
              {ev.note && <p className="text-[11px] text-sage-700">{ev.note}</p>}
              <p className="flex items-center gap-1 text-[10px] text-sage-600">
                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                {ev.timestamp} · {ev.actorName}
              </p>
            </li>
          ))}
        </ol>
      </Surface>
      )}

      {/* Honest Mock AI Assist Card */}
      {showPrimary && (
      <Surface className="border-dusad-green-500/30 bg-sage-100/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-sage-900">
            <Sparkles className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            {t('p14.ai.checklistTitle')}
          </h3>
          <span className="rounded border border-dusad-warm-500/40 bg-brand-orange-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#9E470A]">
            {t('p14.ai.mockBadge')}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-sage-700">{t('p14.ai.disclaimer')}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setAiDescPreview(generateMockTaskDescription(task.title, task.category, deptName))
            }
          >
            {t('p14.ai.descBtn')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setAiStepsPreview(generateMockChecklistSuggestions(task.title, task.category))
            }
          >
            {t('p14.ai.checklistBtn')}
          </Button>
        </div>

        {aiDescPreview && (
          <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-sage-400 bg-white p-2.5 font-sans text-[11px] leading-relaxed text-sage-800">
            {aiDescPreview}
          </pre>
        )}

        {aiStepsPreview.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {aiStepsPreview.map((step) => (
              <li
                key={step}
                className="flex items-center justify-between gap-2 rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs text-sage-800"
              >
                <span className="min-w-0 truncate">{step}</span>
                {onAddSubtaskFromAi && (
                  <button
                    type="button"
                    onClick={() => onAddSubtaskFromAi(task.id, step)}
                    className="shrink-0 rounded bg-brand-green-soft px-2 py-0.5 text-[11px] font-semibold text-dusad-green-700 hover:bg-dusad-green-200/40"
                  >
                    + {t('p14.ai.addStepBtn')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Surface>
      )}
    </div>
  );
}
