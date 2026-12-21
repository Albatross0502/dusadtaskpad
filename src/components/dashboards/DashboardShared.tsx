import type { ReactNode } from 'react';
import type { TaskPriority, TaskRecord, TaskStatus } from '../../types/domain';
import { Surface } from '../ui/StateDisplay';

interface KpiCardProps {
  label: string;
  value: number | string;
  subtext?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  onClick?: () => void;
}

const TONE_VALUE_CLASS: Record<NonNullable<KpiCardProps['tone']>, string> = {
  neutral: 'text-charcoal-900',
  success: 'text-status-success',
  warning: 'text-status-warning',
  danger: 'text-status-danger',
};

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'neutral',
  onClick,
}: KpiCardProps) {
  const inner = (
    <>
      <p className="text-xs font-medium text-charcoal-500">{label}</p>
      <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${TONE_VALUE_CLASS[tone]}`}>
        {value}
      </p>
      {subtext && <p className="mt-1 truncate text-xs text-charcoal-500">{subtext}</p>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full rounded-xl border border-charcoal-100 bg-white p-4 text-left transition-colors hover:border-charcoal-300 sm:p-5"
      >
        {inner}
      </button>
    );
  }

  return <Surface className="p-4 sm:p-5">{inner}</Surface>;
}

export function DemoDataNote({ scopeLabel }: { scopeLabel: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-charcoal-200 bg-white px-4 py-2.5 text-xs text-charcoal-600">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-brand-gold-text">Demonstration Data</span>
        <span aria-hidden="true">·</span>
        <span>
          {scopeLabel} All figures are calculated live from fictional browser-side records.
        </span>
      </div>
    </div>
  );
}

export function PriorityText({ priority }: { priority: TaskPriority }) {
  const color =
    priority === 'High'
      ? 'text-status-danger'
      : priority === 'Medium'
        ? 'text-status-warning'
        : 'text-charcoal-600';

  return <span className={`text-xs font-semibold ${color}`}>{priority}</span>;
}

export function StatusText({ status, overdue }: { status: TaskStatus; overdue?: boolean }) {
  const color = overdue
    ? 'text-status-danger'
    : status === 'Completed'
      ? 'text-status-success'
      : status === 'Under Review' || status === 'Changes Requested'
        ? 'text-status-warning'
        : status === 'In Progress'
          ? 'text-status-info'
          : 'text-charcoal-700';

  return (
    <span className={`text-xs font-semibold ${color}`}>
      {overdue ? `${status} (Overdue)` : status}
    </span>
  );
}

export function TaskCompactList({
  tasks,
  todayIso,
  emptyText,
  getSubtitle,
  onSelectTask,
}: {
  tasks: TaskRecord[];
  todayIso: string;
  emptyText: string;
  getSubtitle: (task: TaskRecord) => string;
  onSelectTask: (task: TaskRecord) => void;
}) {
  if (tasks.length === 0) {
    return <p className="px-6 py-8 text-center text-sm text-charcoal-500">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-charcoal-100">
      {tasks.map((task) => {
        const overdue = task.status !== 'Completed' && task.dueDate < todayIso;
        return (
          <li key={task.id}>
            <button
              type="button"
              onClick={() => onSelectTask(task)}
              className="flex w-full flex-col gap-1.5 px-6 py-3.5 text-left transition-colors hover:bg-charcoal-50/70 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-charcoal-900">{task.title}</p>
                <p className="mt-0.5 truncate text-xs text-charcoal-500">
                  <span className="font-mono tabular-nums">{task.id}</span> · {getSubtitle(task)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <PriorityText priority={task.priority} />
                <span className="text-charcoal-300" aria-hidden="true">
                  ·
                </span>
                <StatusText status={task.status} overdue={overdue} />
                <span className="text-charcoal-300" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-charcoal-600">{task.dueDate}</span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-charcoal-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-base font-semibold text-charcoal-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-charcoal-500">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
