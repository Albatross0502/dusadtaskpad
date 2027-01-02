import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import type { UserRole } from '../../types/domain';
import {
  canToggleMaintenanceMode,
  getBackgroundJobWarning,
  type MaintenanceModeState,
} from '../../utils/maintenance';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface MaintenanceModeCardProps {
  state: MaintenanceModeState;
  currentRole: UserRole;
  pendingJobsCount?: number;
  onUpdate: (input: { enabled: boolean; message: string; endsAt?: string | null }) => void;
}

export function MaintenanceModeCard({
  state,
  currentRole,
  pendingJobsCount = 0,
  onUpdate,
}: MaintenanceModeCardProps) {
  const allowed = canToggleMaintenanceMode(currentRole);
  const [message, setMessage] = useState(state.message);
  const [endsAt, setEndsAt] = useState(state.endsAt ?? '');

  if (!allowed) return null;

  const jobWarning = getBackgroundJobWarning(pendingJobsCount);

  return (
    <Surface className="p-5" data-testid="maintenance-mode-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            System Control
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <Wrench className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Maintenance Mode
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Temporarily restrict ordinary employee access during updates or migration while keeping
            Director and Super Administrator access active. Zero data is ever deleted.
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
            state.enabled
              ? 'border-dusad-warm-500/45 bg-brand-orange-soft text-dusad-warm-700'
              : 'border-brand-green/35 bg-dusad-green-100/70 text-dusad-green-800'
          }`}
        >
          {state.enabled ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Active (Staff Restricted)
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Off (Normal Access)
            </>
          )}
        </span>
      </div>

      {jobWarning && !state.enabled && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2 text-xs text-[#7A3B08]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
          <span>{jobWarning}</span>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="maintenance-message"
            className="block text-xs font-semibold text-sage-800"
          >
            Employee Maintenance Message
          </label>
          <textarea
            id="maintenance-message"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={400}
            className="mt-1 w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>
        <div>
          <label
            htmlFor="maintenance-ends-at"
            className="block text-xs font-semibold text-sage-800"
          >
            Expected End Time (Optional)
          </label>
          <input
            id="maintenance-ends-at"
            type="text"
            placeholder="e.g. 2027-01-02 22:00 IST"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-sage-400/50 pt-3">
        <p className="text-[11px] text-sage-700">
          {state.updatedAt
            ? `Last updated ${state.updatedAt} by ${state.updatedBy ?? 'Admin'}${
                state.startedAt ? ` · Started ${state.startedAt}` : ''
              }`
            : 'Never enabled on this browser yet.'}
        </p>

        <div className="flex items-center gap-2">
          {state.enabled ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onUpdate({ enabled: false, message, endsAt: null })}
            >
              Disable Maintenance Mode
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onUpdate({ enabled: true, message, endsAt: endsAt || null })}
            >
              Enable Maintenance Mode
            </Button>
          )}
        </div>
      </div>
    </Surface>
  );
}
