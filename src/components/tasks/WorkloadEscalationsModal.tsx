import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  Plus,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DemoDataset,
  EscalationRuleRecord,
  EscalationTrigger,
  TaskRecord,
  UserRole,
} from '../../types/domain';
import {
  computeEmployeeWorkload,
  evaluateEscalationRules,
  loadEscalationRules,
  saveEscalationRules,
} from '../../utils/productivity';
import { isClosedIncompleteTask } from '../../utils/foundationSchema';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';

type TabKey = 'workload' | 'handover' | 'escalations';

interface WorkloadEscalationsModalProps {
  open: boolean;
  initialTab?: TabKey;
  dataset: DemoDataset;
  tasks: TaskRecord[];
  todayIso: string;
  onClose: () => void;
  onExecuteHandover: (fromEmployeeId: string, toEmployeeId: string, reason: string) => void;
  onOpenTask?: (taskId: string) => void;
}

export function WorkloadEscalationsModal({
  open,
  initialTab = 'workload',
  dataset,
  tasks,
  todayIso,
  onClose,
  onExecuteHandover,
  onOpenTask,
}: WorkloadEscalationsModalProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [rules, setRules] = useState<EscalationRuleRecord[]>(() => loadEscalationRules());
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleTrigger, setNewRuleTrigger] = useState<EscalationTrigger>('overdue_days');
  const [newRuleDays, setNewRuleDays] = useState(2);
  const [newRuleRole, setNewRuleRole] = useState<UserRole>('director');

  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.active),
    [dataset.employees]
  );

  const [fromEmpId, setFromEmpId] = useState(activeEmployees[0]?.id ?? '');
  const [toEmpId, setToEmpId] = useState(activeEmployees[1]?.id ?? activeEmployees[0]?.id ?? '');
  const [handoverReason, setHandoverReason] = useState('');
  const [confirmHandoverOpen, setConfirmHandoverOpen] = useState(false);

  const workloadRows = useMemo(
    () => computeEmployeeWorkload(dataset, tasks, todayIso),
    [dataset, tasks, todayIso]
  );

  const impactedTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.assigneeId === fromEmpId &&
          task.status !== 'Completed' &&
          !isClosedIncompleteTask(task)
      ),
    [tasks, fromEmpId]
  );

  const triggeredEscalations = useMemo(
    () => evaluateEscalationRules(tasks, rules, todayIso),
    [tasks, rules, todayIso]
  );

  function toggleRule(ruleId: string) {
    const next = rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r));
    setRules(next);
    saveEscalationRules(next);
  }

  function addRule() {
    const clean = newRuleName.trim();
    if (!clean) return;
    const rule: EscalationRuleRecord = {
      id: `esc-${Date.now()}`,
      name: clean,
      trigger: newRuleTrigger,
      thresholdDays: Math.max(0, Number(newRuleDays) || 0),
      notifyRole: newRuleRole,
      enabled: true,
      autoBumpPriority: false,
      createdAt: todayIso,
    };
    const next = [rule, ...rules];
    setRules(next);
    saveEscalationRules(next);
    setNewRuleName('');
  }

  function handleConfirmHandover() {
    if (!fromEmpId || !toEmpId || fromEmpId === toEmpId || impactedTasks.length === 0) {
      setConfirmHandoverOpen(false);
      return;
    }
    onExecuteHandover(
      fromEmpId,
      toEmpId,
      handoverReason.trim() || 'Absence / Leave Handover'
    );
    setHandoverReason('');
    setConfirmHandoverOpen(false);
  }

  const fromEmpName = activeEmployees.find((e) => e.id === fromEmpId)?.name ?? '';
  const toEmpName = activeEmployees.find((e) => e.id === toEmpId)?.name ?? '';

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t('p13.hub.title')}
        maxWidthClass="max-w-4xl"
      >
        <div className="flex flex-col gap-4">
          <div role="tablist" className="flex flex-wrap gap-1.5 border-b border-sage-300 pb-2">
            {(
              [
                { id: 'workload', label: t('p13.hub.tabWorkload'), Icon: Users },
                { id: 'handover', label: t('p13.hub.tabHandover'), Icon: ArrowRightLeft },
                {
                  id: 'escalations',
                  label: `${t('p13.hub.tabEscalations')} (${triggeredEscalations.length})`,
                  Icon: BellRing,
                },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-brand-green bg-brand-green-soft text-dusad-green-700'
                      : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          {activeTab === 'workload' && (
            <div className="flex flex-col gap-3">
              <p className="text-xs text-sage-700">{t('p13.workload.subtitle')}</p>
              <div className="overflow-x-auto rounded-lg border border-sage-400/70">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="border-b border-sage-300 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                    <tr>
                      <th className="px-3 py-2">{t('p13.workload.colEmployee')}</th>
                      <th className="px-3 py-2">{t('p13.workload.colDept')}</th>
                      <th className="px-3 py-2 text-right">{t('p13.workload.colOpen')}</th>
                      <th className="px-3 py-2 text-right">{t('p13.workload.colHigh')}</th>
                      <th className="px-3 py-2 text-right">{t('p13.workload.colOverdue')}</th>
                      <th className="px-3 py-2 text-right">{t('p13.workload.colBlocked')}</th>
                      <th className="px-3 py-2">{t('p13.workload.colLoad')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sage-300/70 bg-white">
                    {workloadRows.map((row) => {
                      const barClass =
                        row.status === 'Overloaded'
                          ? 'bg-status-danger'
                          : row.status === 'Balanced'
                          ? 'bg-dusad-warm-500'
                          : 'bg-brand-green';
                      const textClass =
                        row.status === 'Overloaded'
                          ? 'text-status-danger'
                          : row.status === 'Balanced'
                          ? 'text-dusad-warm-600'
                          : 'text-dusad-green-700';
                      return (
                        <tr key={row.employee.id} className="hover:bg-sage-100/50">
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-sage-900">{row.employee.name}</p>
                            <p className="text-[11px] text-sage-600">{row.employee.designation}</p>
                          </td>
                          <td className="px-3 py-2.5 text-sage-700">{row.departmentName}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sage-900">
                            {row.activeCount}/{row.capacity}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sage-800">
                            {row.highPriorityCount}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold ${
                              row.overdueCount > 0 ? 'text-status-danger' : 'text-sage-600'
                            }`}
                          >
                            {row.overdueCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sage-700">
                            {row.blockedCount}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-sage-200">
                                <div
                                  className={`h-full rounded-full ${barClass}`}
                                  style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
                                />
                              </div>
                              <span className={`whitespace-nowrap text-[11px] font-semibold ${textClass}`}>
                                {row.status} ({row.utilizationPercent}%)
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'handover' && (
            <div className="flex flex-col gap-4">
              <p className="text-xs text-sage-700">{t('p13.handover.subtitle')}</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="handover-from"
                    className="mb-1 block text-xs font-semibold text-sage-800"
                  >
                    {t('p13.handover.fromEmployee')}
                  </label>
                  <select
                    id="handover-from"
                    value={fromEmpId}
                    onChange={(e) => setFromEmpId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900"
                  >
                    {activeEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="handover-to"
                    className="mb-1 block text-xs font-semibold text-sage-800"
                  >
                    {t('p13.handover.toEmployee')}
                  </label>
                  <select
                    id="handover-to"
                    value={toEmpId}
                    onChange={(e) => setToEmpId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900"
                  >
                    {activeEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="handover-reason"
                  className="mb-1 block text-xs font-semibold text-sage-800"
                >
                  {t('p13.handover.reasonLabel')}
                </label>
                <input
                  id="handover-reason"
                  type="text"
                  value={handoverReason}
                  onChange={(e) => setHandoverReason(e.target.value)}
                  placeholder={t('p13.handover.reasonPlaceholder')}
                  className="h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900"
                />
              </div>

              <div className="rounded-lg border border-sage-400/70 bg-sage-100/70 p-3">
                <p className="text-xs font-semibold text-sage-900">
                  {t('p13.handover.impactCount', { count: impactedTasks.length })}
                </p>
                {impactedTasks.length === 0 ? (
                  <p className="mt-1 text-xs text-sage-600">{t('p13.handover.none')}</p>
                ) : (
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-sage-800">
                    {impactedTasks.map((tk) => (
                      <li key={tk.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          <span className="font-mono font-semibold text-dusad-green-700">
                            {tk.id}
                          </span>{' '}
                          {tk.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-sage-600">{tk.dueDate}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    impactedTasks.length === 0 || !fromEmpId || !toEmpId || fromEmpId === toEmpId
                  }
                  icon={<ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setConfirmHandoverOpen(true)}
                >
                  {t('p13.handover.submitBtn')}
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'escalations' && (
            <div className="flex flex-col gap-4">
              <p className="text-xs text-sage-700">{t('p13.escalations.subtitle')}</p>

              {/* Existing Rules */}
              <div className="space-y-2">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-400/70 bg-white px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-sage-900">{rule.name}</p>
                      <p className="text-[11px] text-sage-600">
                        {rule.trigger.replace(/_/g, ' ')} · ≥ {rule.thresholdDays}d · Notify:{' '}
                        {rule.notifyRole.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleRule(rule.id)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        rule.enabled
                          ? 'border-brand-green bg-brand-green-soft text-dusad-green-700'
                          : 'border-sage-400 bg-sage-100 text-sage-700'
                      }`}
                    >
                      {rule.enabled ? t('p13.escalations.enabled') : t('p13.escalations.paused')}
                    </button>
                  </div>
                ))}
              </div>

              {/* Add Rule */}
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-sage-400/70 bg-sage-100/60 p-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                  placeholder={t('p13.escalations.ruleNamePlaceholder')}
                  className="h-9 rounded-lg border border-sage-500 bg-white px-2.5 text-xs sm:col-span-4"
                />
                <select
                  value={newRuleTrigger}
                  onChange={(e) => setNewRuleTrigger(e.target.value as EscalationTrigger)}
                  className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs sm:col-span-3"
                >
                  <option value="overdue_days">Overdue Days</option>
                  <option value="review_pending">Pending Review</option>
                  <option value="blocked_dependency">Blocked Dependency</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={newRuleDays}
                  onChange={(e) => setNewRuleDays(Number(e.target.value))}
                  className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs sm:col-span-1"
                  title="Threshold days"
                />
                <select
                  value={newRuleRole}
                  onChange={(e) => setNewRuleRole(e.target.value as UserRole)}
                  className="h-9 rounded-lg border border-sage-500 bg-white px-2 text-xs sm:col-span-2"
                >
                  <option value="department_manager">Manager</option>
                  <option value="director">Director</option>
                  <option value="super_admin">Admin</option>
                  <option value="reviewer">Reviewer</option>
                </select>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={addRule}
                  className="sm:col-span-2"
                >
                  {t('p13.escalations.addRule')}
                </Button>
              </div>

              {/* Triggered Escalations Preview */}
              <div className="rounded-lg border border-sage-400/70 bg-white p-3">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-sage-900">
                  {triggeredEscalations.length > 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-brand-green" aria-hidden="true" />
                  )}
                  {t('p13.escalations.triggeredTitle', { count: triggeredEscalations.length })}
                </p>
                {triggeredEscalations.length === 0 ? (
                  <p className="text-xs text-sage-600">{t('p13.escalations.noneTriggered')}</p>
                ) : (
                  <ul className="max-h-44 divide-y divide-sage-200 overflow-y-auto text-xs">
                    {triggeredEscalations.map((item, idx) => (
                      <li
                        key={`${item.ruleId}-${item.taskId}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenTask?.(item.taskId);
                              onClose();
                            }}
                            className="font-semibold text-dusad-green-700 hover:underline"
                          >
                            {item.taskId} — {item.taskTitle}
                          </button>
                          <p className="text-[11px] text-sage-600">
                            {item.ruleName} · {item.reason}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-status-danger">
                          Notify {item.notifyRole.replace(/_/g, ' ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmHandoverOpen}
        title={t('p13.handover.confirmTitle')}
        description={t('p13.handover.confirmDesc', {
          count: impactedTasks.length,
          from: fromEmpName,
          to: toEmpName,
        })}
        confirmLabel={t('p13.handover.submitBtn')}
        onConfirm={handleConfirmHandover}
        onClose={() => setConfirmHandoverOpen(false)}
      />
    </>
  );
}
