import type { TaskStatus } from '../../types/domain';
import { computeTaskProgressRing, type ProgressRingTone } from '../../utils/planning';

const PROGRESS_RING_STROKE: Record<ProgressRingTone, string> = {
  complete: 'stroke-brand-green',
  danger: 'stroke-status-danger',
  review: 'stroke-dusad-warm-500',
  active: 'stroke-brand-lime',
  hold: 'stroke-sage-700/75',
  neutral: 'stroke-brand-green/60',
};

const PROGRESS_RING_TEXT: Record<ProgressRingTone, string> = {
  complete: 'text-dusad-green-700',
  danger: 'text-status-danger',
  review: 'text-[#9E470A]',
  active: 'text-dusad-green-700',
  hold: 'text-sage-700',
  neutral: 'text-sage-700',
};

interface ProgressRingProps {
  taskId: string;
  progressPercent: number;
  status: TaskStatus;
  statusLabel: string;
  overdue: boolean;
  closedIncomplete: boolean;
  size?: number;
  strokeWidth?: number;
  testId?: string;
}

export function ProgressRing({
  taskId,
  progressPercent,
  status,
  statusLabel,
  overdue,
  closedIncomplete,
  size = 38,
  strokeWidth = 3.5,
  testId,
}: ProgressRingProps) {
  const ring = computeTaskProgressRing({
    progressPercent,
    status,
    overdue,
    closedIncomplete,
    size,
    strokeWidth,
  });

  return (
    <div
      role="progressbar"
      aria-valuenow={ring.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${taskId} progress: ${ring.percent}% (${statusLabel})`}
      title={`${ring.percent}% · ${statusLabel}`}
      data-testid={testId ?? `progress-ring-${taskId}`}
      data-ring-tone={ring.tone}
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: ring.size, height: ring.size }}
    >
      <svg
        width={ring.size}
        height={ring.size}
        viewBox={`0 0 ${ring.size} ${ring.size}`}
        className="block"
        aria-hidden="true"
      >
        <circle
          cx={ring.center}
          cy={ring.center}
          r={ring.radius}
          fill="none"
          strokeWidth={ring.strokeWidth}
          className="stroke-sage-300 dark:stroke-sage-500/40"
        />
        {ring.percent > 0 && (
          <circle
            cx={ring.center}
            cy={ring.center}
            r={ring.radius}
            fill="none"
            strokeWidth={ring.strokeWidth}
            strokeLinecap="round"
            strokeDasharray={ring.circumference}
            strokeDashoffset={ring.dashOffset}
            transform={`rotate(-90 ${ring.center} ${ring.center})`}
            className={`${PROGRESS_RING_STROKE[ring.tone]} transition-[stroke-dashoffset] duration-300 ease-out`}
          />
        )}
      </svg>
      <span
        className={`pointer-events-none absolute font-mono text-[9px] font-bold leading-none tabular-nums ${PROGRESS_RING_TEXT[ring.tone]}`}
      >
        {ring.percent}%
      </span>
    </div>
  );
}
