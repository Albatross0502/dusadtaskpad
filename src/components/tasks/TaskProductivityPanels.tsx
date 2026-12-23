import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Link2,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DemoDataset,
  TaskRecord,
} from '../../types/domain';
import {
  computeSubtaskSummary,
  getDependencyState,
  wouldCreateDependencyCycle,
} from '../../utils/productivity';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface TaskProductivityPanelsProps {
  task: TaskRecord;
  dataset: DemoDataset;
  canDecideExtension: boolean;
  onAddSubtask: (title: string) => void;
  onToggleSubtask: (subtaskId: string) => void;
  onRemoveSubtask: (subtaskId: string) => void;
  onAddDependency: (dependencyTaskId: string) => void;
  onRemoveDependency: (dependencyTaskId: string) => void;
  onRequestExtension: (newDueDate: string, reason: string) => void;
  onDecideExtension: (requestId: string, decision: 'approved' | 'rejected', note: string) => void;
  onOpenTask?: (taskId: string) => void;
}

export function TaskProductivityPanels({
  task,
  dataset,
  canDecideExtension,
  onAddSubtask,
  onToggleSubtask,
  onRemoveSubtask,
  onAddDependency,
  onRemoveDependency,
  onRequestExtension,
  onDecideExtension,
  onOpenTask,
}: TaskProductivityPanelsProps) {
  const { t } = useLanguage();
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [depPick, setDepPick] = useState('');
  const [depError, setDepError] = useState('');
  const [extDate, setExtDate] = useState('');
  const [extReason, setExtReason] = useState('');
  const [extError, setExtError] = useState('');
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  const subSummary = computeSubtaskSummary(task);
  const depState = getDependencyState(task, dataset.tasks);
  const availableDependencies = dataset.tasks.filter(
    (other) =>
      other.id !== task.id && !(task.dependsOnTaskIds ?? []).includes(other.id)
  );

  function handleAddSub() {
    const clean = subtaskDraft.trim();
    if (!clean) return;
    onAddSubtask(clean);
    setSubtaskDraft('');
  }

  function handleAddDep() {
    if (!depPick) return;
    if (wouldCreateDependencyCycle(task.id, depPick, dataset.tasks)) {
      setDepError(t('p13.deps.cycleError'));
      return;
    }
    setDepError('');
    onAddDependency(depPick);
    setDepPick('');
  }

  function handleSubmitExt() {
    if (!extDate || extDate <= task.dueDate) {
      setExtError(t('p13.ext.dateError'));
      return;
    }
    if (!extReason.trim()) {
      setExtError(t('p13.ext.reasonError'));
      return;
    }
    setExtError('');
    onRequestExtension(extDate, extReason.trim());
    setExtDate('');
    setExtReason('');
  }

  return (
    <div className="flex flex-col gap-4">
      {/* B-10: Subtasks / Checklist */}
      <Surface>
        <div className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
              <CheckSquare className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              {t('p13.subtasks.title')}
            </h3>
            {subSummary.total > 0 && (
              <span className="font-mono text-xs font-semibold text-dusad-green-700">
                {subSummary.completed}/{subSummary.total} ({subSummary.percent}%)
              </span>
            )}
          </div>
          {subSummary.total > 0 && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sage-200">
              <div
                className="h-full rounded-full bg-brand-green transition-all"
                style={{ width: `${subSummary.percent}%` }}
              />
            </div>
          )}

          {(task.subtasks ?? []).length === 0 ? (
            <p className="mt-2.5 text-xs text-sage-600">{t('p13.subtasks.empty')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-sage-200">
              {(task.subtasks ?? []).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => onToggleSubtask(item.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-sage-900"
                  >
                    {item.completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-green" aria-hidden="true" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-sage-500" aria-hidden="true" />
                    )}
                    <span className={item.completed ? 'line-through text-sage-600' : ''}>
                      {item.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.title}`}
                    onClick={() => onRemoveSubtask(item.id)}
                    className="rounded p-1 text-sage-500 hover:bg-sage-100 hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSub();
                }
              }}
              placeholder={t('p13.subtasks.placeholder')}
              className="h-9 flex-1 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900"
            />
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleAddSub}
            >
              {t('p13.subtasks.addBtn')}
            </Button>
          </div>
          {subSummary.remaining > 0 && (
            <p className="mt-2 text-[11px] text-dusad-warm-600">
              {t('p13.subtasks.guardNote', { count: subSummary.remaining })}
            </p>
          )}
        </div>
      </Surface>

      {/* B-06: Dependencies & Blocked Status */}
      <Surface>
        <div className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
              <Link2 className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              {t('p13.deps.title')}
            </h3>
            {depState.isBlocked && (
              <span className="inline-flex items-center gap-1 rounded-md border border-status-danger/30 bg-status-danger/10 px-2 py-0.5 text-[11px] font-semibold text-status-danger">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {t('p13.deps.blockedBadge')}
              </span>
            )}
          </div>

          {depState.blockingTasks.length === 0 && depState.resolvedDependencies.length === 0 ? (
            <p className="mt-2 text-xs text-sage-600">{t('p13.deps.empty')}</p>
          ) : (
            <ul className="mt-2.5 space-y-1.5 text-xs">
              {[...depState.blockingTasks, ...depState.resolvedDependencies].map((dep) => {
                const open = depState.blockingTasks.some((b) => b.id === dep.id);
                return (
                  <li
                    key={dep.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-sage-300 bg-sage-100/60 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTask?.(dep.id)}
                      className="min-w-0 truncate text-left font-medium text-sage-900 hover:text-dusad-green-700"
                    >
                      <span className="font-mono font-semibold text-dusad-green-700">{dep.id}</span>{' '}
                      {dep.title}{' '}
                      <span className={open ? 'text-status-danger' : 'text-brand-green'}>
                        ({dep.status})
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove dependency ${dep.id}`}
                      onClick={() => onRemoveDependency(dep.id)}
                      className="shrink-0 rounded p-1 text-sage-500 hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-3 flex items-center gap-2">
            <select
              aria-label={t('p13.deps.selectLabel')}
              value={depPick}
              onChange={(e) => {
                setDepPick(e.target.value);
                setDepError('');
              }}
              className="h-9 w-full min-w-0 flex-1 truncate rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900"
            >
              <option value="">{t('p13.deps.selectPlaceholder')}</option>
              {availableDependencies.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.id} — {other.title} ({other.status})
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={handleAddDep}
              disabled={!depPick}
            >
              {t('p13.deps.linkBtn')}
            </Button>
          </div>
          {depError && (
            <p role="alert" className="mt-1.5 text-[11px] font-medium text-status-danger">
              {depError}
            </p>
          )}
        </div>
      </Surface>

      {/* B-12: Deadline Extension Requests */}
      <Surface>
        <div className="p-4">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
            <CalendarClock className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            {t('p13.ext.title')}
          </h3>

          <div className="mt-3 flex flex-col gap-2">
            <input
              type="text"
              value={extReason}
              onChange={(e) => {
                setExtReason(e.target.value);
                setExtError('');
              }}
              placeholder={t('p13.ext.reasonPlaceholder')}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900"
            />
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label={t('p13.ext.newDateLabel')}
                value={extDate}
                onChange={(e) => {
                  setExtDate(e.target.value);
                  setExtError('');
                }}
                className="h-9 min-w-0 flex-1 rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900"
              />
              <Button
                variant="secondary"
                size="sm"
                className="shrink-0"
                onClick={handleSubmitExt}
              >
                {t('p13.ext.requestBtn')}
              </Button>
            </div>
          </div>
          {extError && (
            <p role="alert" className="mt-1.5 text-[11px] font-medium text-status-danger">
              {extError}
            </p>
          )}

          {(task.extensionRequests ?? []).length > 0 && (
            <ul className="mt-3 space-y-2">
              {(task.extensionRequests ?? []).map((req) => (
                <li
                  key={req.id}
                  className="rounded-lg border border-sage-300 bg-sage-100/60 p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sage-900">
                      {req.currentDueDate} → {req.requestedDueDate}
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        req.status === 'approved'
                          ? 'text-brand-green'
                          : req.status === 'rejected'
                          ? 'text-status-danger'
                          : 'text-dusad-warm-600'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sage-700">{req.reason}</p>
                  <p className="mt-0.5 text-[11px] text-sage-600">
                    {req.requestedByName} · {req.requestedAt}
                  </p>
                  {req.status === 'pending' && canDecideExtension && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder={t('p13.ext.decisionNotePlaceholder')}
                        value={decisionNotes[req.id] ?? ''}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        className="h-8 flex-1 rounded-md border border-sage-400 bg-white px-2 text-[11px]"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          onDecideExtension(req.id, 'approved', decisionNotes[req.id] ?? '')
                        }
                      >
                        {t('p13.ext.approveBtn')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onDecideExtension(req.id, 'rejected', decisionNotes[req.id] ?? '')
                        }
                      >
                        {t('p13.ext.rejectBtn')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Surface>

      {/* B-11: Handover History (shown when present) */}
      {(task.handoverHistory ?? []).length > 0 && (
        <Surface>
          <div className="p-4">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-sage-900">
              <ArrowRightLeft className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              {t('p13.handover.historyTitle')}
            </h3>
            <ul className="mt-2.5 divide-y divide-sage-200 text-xs">
              {(task.handoverHistory ?? []).map((ho) => (
                <li key={ho.id} className="py-2">
                  <p className="font-medium text-sage-900">
                    {ho.fromEmployeeName} → {ho.toEmployeeName}
                  </p>
                  <p className="text-[11px] text-sage-600">
                    {ho.reason} · By {ho.handedOverByName} ({ho.handedOverAt})
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </Surface>
      )}
    </div>
  );
}
