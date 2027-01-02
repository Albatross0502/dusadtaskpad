import { useMemo, useState } from 'react';
import { BellRing, Clock, ShieldCheck } from 'lucide-react';
import type { DemoDataset, UserRole } from '../../types/domain';
import {
  canConfigureEscalationRules,
  evaluatePendingApprovalEscalations,
  validateApprovalEscalationPolicy,
  type ApprovalEscalationPolicy,
  type EscalationTargetRole,
} from '../../utils/approvalEscalation';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface ApprovalEscalationPanelProps {
  dataset: DemoDataset;
  currentRole: UserRole;
  policy: ApprovalEscalationPolicy;
  gmailConnected?: boolean;
  whatsappEnabled?: boolean;
  onSavePolicy: (next: ApprovalEscalationPolicy) => void;
  onRunCycle: () => void;
}

export function ApprovalEscalationPanel({
  dataset,
  currentRole,
  policy,
  gmailConnected = false,
  whatsappEnabled = false,
  onSavePolicy,
  onRunCycle,
}: ApprovalEscalationPanelProps) {
  const canConfigure = canConfigureEscalationRules(currentRole);
  const [deadlineHours, setDeadlineHours] = useState(String(policy.approvalDeadlineHours));
  const [reminderHours, setReminderHours] = useState(String(policy.reminderAfterHours));
  const [escalateToRole, setEscalateToRole] = useState<EscalationTargetRole>(policy.escalateToRole);
  const [notifyInApp, setNotifyInApp] = useState(policy.notifyInApp);
  const [notifyGmail, setNotifyGmail] = useState(policy.notifyGmail);
  const [notifyWhatsApp, setNotifyWhatsApp] = useState(policy.notifyWhatsApp);
  const [enabled, setEnabled] = useState(policy.enabled);
  const [error, setError] = useState<string | null>(null);

  const items = useMemo(
    () => evaluatePendingApprovalEscalations(dataset.tasks, dataset.employees, policy),
    [dataset.tasks, dataset.employees, policy]
  );

  const reminderCount = items.filter((i) => i.status === 'reminder_due').length;
  const escalateCount = items.filter((i) => i.status === 'overdue_escalate').length;

  function handleSave() {
    const nextDeadline = Number(deadlineHours);
    const nextReminder = Number(reminderHours);
    const validation = validateApprovalEscalationPolicy({
      approvalDeadlineHours: nextDeadline,
      reminderAfterHours: nextReminder,
    });
    if (!validation.valid) {
      setError(validation.error ?? 'Invalid escalation settings.');
      return;
    }
    setError(null);
    onSavePolicy({
      ...policy,
      enabled,
      approvalDeadlineHours: nextDeadline,
      reminderAfterHours: nextReminder,
      escalateToRole,
      notifyInApp,
      notifyGmail,
      notifyWhatsApp,
      autoApproveEnabled: false,
    });
  }

  return (
    <Surface className="p-5" data-testid="approval-escalation-panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Approval SLA &amp; Escalation
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <Clock className="h-4 w-4 text-dusad-warm-700" aria-hidden="true" />
            Pending Approval Escalation Rules
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Remind approvers before deadlines and escalate overdue reviews to the next authorised
            person. Tasks are never automatically approved.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-brand-green/35 bg-dusad-green-100/70 px-2.5 py-1 text-[11px] font-semibold text-dusad-green-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Auto-Approve Disabled
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Pending Approvals</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-sage-900">{items.length}</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Reminders Due</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-warm-700">
            {reminderCount}
          </p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Overdue (Escalate)</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-status-danger">
            {escalateCount}
          </p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Approval Deadline</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {policy.approvalDeadlineHours}h
          </p>
        </div>
      </div>

      {canConfigure && (
        <div className="mt-4 rounded-xl border border-sage-400/70 bg-sage-50/60 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-sage-900 sm:col-span-2 lg:col-span-4">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-sage-500 accent-brand-green"
              />
              Enable Automatic Reminder &amp; Escalation Evaluation
            </label>
            <div>
              <label
                htmlFor="esc-reminder-hours"
                className="block text-xs font-semibold text-sage-800"
              >
                Reminder After (Hours)
              </label>
              <input
                id="esc-reminder-hours"
                type="number"
                min={1}
                max={167}
                value={reminderHours}
                onChange={(e) => setReminderHours(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div>
              <label
                htmlFor="esc-deadline-hours"
                className="block text-xs font-semibold text-sage-800"
              >
                Escalation Deadline (Hours)
              </label>
              <input
                id="esc-deadline-hours"
                type="number"
                min={2}
                max={168}
                value={deadlineHours}
                onChange={(e) => setDeadlineHours(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div className="lg:col-span-2">
              <label
                htmlFor="esc-target-role"
                className="block text-xs font-semibold text-sage-800"
              >
                Fallback Escalation Role
              </label>
              <select
                id="esc-target-role"
                value={escalateToRole}
                onChange={(e) => setEscalateToRole(e.target.value as EscalationTargetRole)}
                className="mt-1 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="department_manager">Department Manager</option>
                <option value="director">Director</option>
                <option value="super_admin">Super Administrator</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-sage-800">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifyInApp}
                onChange={(e) => setNotifyInApp(e.target.checked)}
                className="h-3.5 w-3.5 accent-brand-green"
              />
              In-App Alerts
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifyGmail}
                onChange={(e) => setNotifyGmail(e.target.checked)}
                className="h-3.5 w-3.5 accent-brand-green"
              />
              Gmail ({gmailConnected ? 'Connected' : 'Paused'})
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={notifyWhatsApp}
                onChange={(e) => setNotifyWhatsApp(e.target.checked)}
                className="h-3.5 w-3.5 accent-brand-green"
              />
              WhatsApp ({whatsappEnabled ? 'Live Enabled' : 'Demo / Not Live'})
            </label>
          </div>

          {error && (
            <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
              {error}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={handleSave}>
              Save Escalation Rules
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<BellRing className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onRunCycle}
            >
              Send Reminders &amp; Escalate Overdue
            </Button>
          </div>
        </div>
      )}

      {/* Pending Approvals Watchlist */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-sage-400/60">
        <table className="w-full text-left text-xs">
          <thead className="bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
            <tr>
              <th className="px-3 py-2">Task</th>
              <th className="px-3 py-2">Approver</th>
              <th className="px-3 py-2">Escalate To</th>
              <th className="px-3 py-2">Waiting</th>
              <th className="px-3 py-2">SLA Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-300/70">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-3 text-center text-sage-700">
                  No pending approvals awaiting review right now.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.taskId} className="hover:bg-sage-50/70">
                  <td className="px-3 py-2 font-medium text-sage-900">
                    {item.taskTitle}
                    <span className="block font-mono text-[11px] text-sage-600">
                      {item.taskId}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-sage-800">{item.currentApproverName}</td>
                  <td className="px-3 py-2 text-sage-800">{item.nextApproverName}</td>
                  <td className="px-3 py-2 font-mono text-sage-800">{item.waitingHours}h</td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${
                        item.status === 'overdue_escalate'
                          ? 'bg-status-danger/10 text-status-danger'
                          : item.status === 'reminder_due'
                            ? 'bg-brand-orange-soft text-dusad-warm-700'
                            : 'bg-dusad-green-100 text-dusad-green-800'
                      }`}
                    >
                      {item.status === 'overdue_escalate'
                        ? 'Overdue · Escalate'
                        : item.status === 'reminder_due'
                          ? 'Reminder Due'
                          : 'On Track'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Surface>
  );
}
