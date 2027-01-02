import { LogOut, RefreshCw, Wrench } from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import type { MaintenanceModeState } from '../../utils/maintenance';
import { Button } from '../ui/Button';

interface MaintenanceModeScreenProps {
  state: MaintenanceModeState;
  userName: string;
  onRetry: () => void;
  onSignOut: () => void;
}

export function MaintenanceModeScreen({
  state,
  userName,
  onRetry,
  onSignOut,
}: MaintenanceModeScreenProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-sage-100 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-sage-500/70 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-dusad-warm-500" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-orange-soft text-dusad-warm-700">
            <Wrench className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-dusad-warm-700">
            {COMPANY_NAME} · {APP_NAME}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-sage-900">
            Scheduled Maintenance in Progress
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-sage-800">{state.message}</p>

          <dl className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-sage-400/60 bg-sage-50 p-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-medium text-sage-700">Maintenance Started</dt>
              <dd className="mt-0.5 font-mono font-semibold text-sage-900">
                {state.startedAt ?? 'In progress'}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-sage-700">Expected End Time</dt>
              <dd className="mt-0.5 font-mono font-semibold text-sage-900">
                {state.endsAt ?? 'Will resume shortly'}
              </dd>
            </div>
            {state.updatedBy && (
              <div className="sm:col-span-2">
                <dt className="font-medium text-sage-700">Authorised By</dt>
                <dd className="mt-0.5 text-sage-900">{state.updatedBy}</dd>
              </div>
            )}
          </dl>

          <p className="mt-4 text-xs text-sage-700">
            Signed in as <span className="font-semibold text-sage-900">{userName}</span>. All saved
            tasks, employees, and documents remain safely preserved.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onRetry}
            >
              Check Again
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onSignOut}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
