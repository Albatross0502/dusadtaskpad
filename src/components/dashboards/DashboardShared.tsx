import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { TaskPriority, TaskRecord, TaskStatus } from '../../types/domain';
import { isTaskOverdue } from '../../utils/dashboard';
import type { DepartmentSummaryRow, TaskSummaryMetrics } from '../../utils/dashboard';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import { Surface } from '../ui/StateDisplay';

interface KpiCardProps {
  label: string;
  value: number | string;
  subtext?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  icon?: ReactNode;
  onClick?: () => void;
}

const TONE_ACCENT_BAR: Record<NonNullable<KpiCardProps['tone']>, string> = {
  neutral: 'bg-grad-leaf',
  success: 'bg-brand-green',
  warning: 'bg-brand-orange',
  danger: 'bg-status-danger',
};

const TONE_ICON_BOX: Record<NonNullable<KpiCardProps['tone']>, string> = {
  neutral: 'bg-sage-100 text-sage-800 border-sage-300',
  success: 'bg-dusad-green-100 text-dusad-green-700 border-brand-green/20',
  warning: 'bg-brand-orange-soft text-brand-orange-text border-dusad-warm-200',
  danger: 'bg-status-danger/8 text-status-danger border-status-danger/20',
};

const TONE_VALUE_CLASS: Record<NonNullable<KpiCardProps['tone']>, string> = {
  neutral: 'text-sage-900',
  success: 'text-status-success',
  warning: 'text-dusad-warm-700',
  danger: 'text-status-danger',
};

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'neutral',
  icon,
  onClick,
}: KpiCardProps) {
  const inner = (
    <>
      <div className={`h-[3px] w-full shrink-0 ${TONE_ACCENT_BAR[tone]}`} aria-hidden="true" />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-medium leading-snug text-sage-700">{label}</p>
          {icon && (
            <span
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${TONE_ICON_BOX[tone]}`}
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <p className={`font-mono text-2xl font-semibold leading-none tabular-nums ${TONE_VALUE_CLASS[tone]}`}>
            {value}
          </p>
        </div>
        {subtext && <p className="mt-1.5 truncate text-[11px] text-sage-700">{subtext}</p>}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="surface-card flex h-full w-full flex-col overflow-hidden text-left transition-all duration-150 hover:border-brand-green/50 hover:shadow-[0_10px_28px_rgba(15,41,26,0.1)]"
      >
        {inner}
      </button>
    );
  }

  return (
    <Surface className="flex h-full flex-col overflow-hidden">{inner}</Surface>
  );
}

export function DashboardHero({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <div className="bg-grad-hero flex flex-col gap-3 rounded-xl border border-sage-500 px-5 py-4 shadow-[0_4px_16px_rgba(15,41,26,0.04)] sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-col gap-0.5 text-[11px] sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
          <span className="font-semibold uppercase tracking-wider text-dusad-green-700">
            {eyebrow}
          </span>
          <span className="hidden text-sage-700 sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="font-medium text-brand-orange-text">
            {t('dashboard.shared.demoDataBadge')}
          </span>
        </div>
        <h2 className="mt-1 font-display text-lg font-semibold text-sage-900 sm:text-xl">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-sage-700">{description}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function DemoDataNote({ scopeLabel }: { scopeLabel: string }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-500 bg-white px-4 py-2.5 text-xs text-sage-800 shadow-[0_2px_10px_rgba(15,41,26,0.03)]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-brand-orange-text">
          {t('dashboard.shared.demoDataBadge')}
        </span>
        <span aria-hidden="true" className="text-sage-500">
          ·
        </span>
        <span>
          {scopeLabel} All figures are calculated live from fictional browser-side records.
        </span>
      </div>
    </div>
  );
}

export function PriorityText({ priority }: { priority: TaskPriority }) {
  const { language } = useLanguage();
  const style =
    priority === 'High'
      ? 'text-status-danger bg-status-danger/8 border-status-danger/20'
      : priority === 'Medium'
        ? 'text-brand-orange-text bg-brand-orange-soft border-dusad-warm-200'
        : 'text-sage-800 bg-sage-100 border-sage-500';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${style}`}
    >
      {getTaskPriorityLabel(language, priority)}
    </span>
  );
}

export function StatusText({
  status,
  overdue,
  closedIncomplete,
}: {
  status: TaskStatus;
  overdue?: boolean;
  closedIncomplete?: boolean;
}) {
  const { language, t } = useLanguage();
  const isIncompleteClosed = status === 'Closed But Incomplete' || Boolean(closedIncomplete);
  const displayKey = isIncompleteClosed ? 'Closed But Incomplete' : status;
  const label = getTaskStatusLabel(language, displayKey);
  const color = overdue
    ? 'text-status-danger'
    : isIncompleteClosed
      ? 'text-[#7A3B08]'
      : status === 'Completed'
        ? 'text-status-success'
        : status === 'Under Review' || status === 'Changes Requested'
          ? 'text-dusad-warm-700'
          : status === 'In Progress'
            ? 'text-dusad-green-700'
            : 'text-sage-800';

  return (
    <span className={`text-xs font-semibold ${color}`}>
      {overdue ? `${label} (${t('taskMeta.overdueSuffix')})` : label}
    </span>
  );
}

export function TaskStatusBreakdownBar({
  summary,
  title,
  subtitle,
  columns = 3,
}: {
  summary: TaskSummaryMetrics;
  title?: string;
  subtitle?: string;
  columns?: 2 | 3;
}) {
  const { t } = useLanguage();
  const segments = [
    { key: 'completed', label: t('dashboard.shared.segCompleted'), count: summary.completed, color: '#008A2E' },
    { key: 'progress', label: t('dashboard.shared.segInProgress'), count: summary.inProgress, color: '#7BC943' },
    { key: 'review', label: t('dashboard.shared.segUnderReview'), count: summary.awaitingApproval, color: '#F58634' },
    { key: 'returned', label: t('dashboard.shared.segReturned'), count: summary.returned, color: '#ED3237' },
    { key: 'hold', label: t('dashboard.shared.segOnHold'), count: summary.onHold, color: '#647A6D' },
    { key: 'incomplete', label: t('dashboard.shared.segClosedIncomplete'), count: summary.closedIncomplete, color: '#9E470A' },
    { key: 'open', label: t('dashboard.shared.segNotStarted'), count: summary.notStarted, color: '#CFE0D4' },
  ];

  const total = summary.total;

  return (
    <Surface className="flex h-full flex-col overflow-hidden">
      <PanelHeader
        title={title ?? t('dashboard.shared.statusDistributionTitle')}
        subtitle={subtitle ?? t('dashboard.shared.statusDistributionSubtitle')}
        action={
          <span className="font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
            {t('dashboard.shared.completePct', { pct: summary.completionRate })}
          </span>
        }
      />
      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div>
          {total === 0 ? (
            <div className="flex h-4 w-full items-center justify-center rounded-full bg-sage-300/70 text-[10px] font-medium text-sage-700">
              {t('dashboard.shared.noTasksInScope')}
            </div>
          ) : (
            <div
              role="img"
              aria-label={t('dashboard.shared.breakdownAria', { count: total })}
              className="flex h-3.5 w-full overflow-hidden rounded-full bg-sage-300/70"
            >
              {segments.map((seg) => {
                if (seg.count === 0) return null;
                const pct = (seg.count / total) * 100;
                return (
                  <div
                    key={seg.key}
                    title={`${seg.label}: ${seg.count} (${Math.round(pct)}%)`}
                    style={{ width: `${pct}%`, backgroundColor: seg.color }}
                    className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
                  />
                );
              })}
            </div>
          )}

          <dl
            className={`mt-4 grid gap-x-4 gap-y-2.5 ${
              columns === 2
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2'
                : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
            }`}
          >
            {segments.map((seg) => {
              const pct = total === 0 ? 0 : Math.round((seg.count / total) * 100);
              return (
                <div
                  key={seg.key}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                    seg.key === 'incomplete'
                      ? 'border-dusad-warm-200 bg-brand-orange-soft/55'
                      : 'border-sage-300/80 bg-sage-100/60'
                  }`}
                >
                  <dt className="flex min-w-0 items-center gap-2 text-xs text-sage-800">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{seg.label}</span>
                  </dt>
                  <dd className="shrink-0 font-mono text-xs font-semibold tabular-nums text-sage-900">
                    {seg.count}
                    <span className="ml-1 text-[10px] font-normal text-sage-700">({pct}%)</span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-sage-300 pt-3 text-[11px] text-sage-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {t('dashboard.shared.verifiedCompletions')}{' '}
              <strong className="font-mono tabular-nums text-status-success">
                {summary.verifiedCompleted}
              </strong>{' '}
              {t('dashboard.shared.ofCount')}{' '}
              <strong className="font-mono tabular-nums text-sage-900">{summary.completed}</strong>
            </span>
            <span>
              {t('dashboard.shared.pastDeadline')}{' '}
              <strong className="font-mono tabular-nums text-status-danger">
                {summary.overdue}
              </strong>
            </span>
          </div>
          <p className="text-[11px] text-sage-700/90">
            {t('dashboard.shared.closureSummaryNote')}
          </p>
        </div>
      </div>
    </Surface>
  );
}

export function DepartmentCompletionChart({
  rows,
  onViewAll,
}: {
  rows: DepartmentSummaryRow[];
  onViewAll?: () => void;
}) {
  const { t } = useLanguage();
  return (
    <Surface className="flex h-full flex-col overflow-hidden">
      <PanelHeader
        title={t('dashboard.shared.deptCompletionTitle')}
        subtitle={t('dashboard.shared.deptCompletionSubtitle')}
        action={
          onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="inline-flex min-h-8 items-center text-xs font-semibold text-brand-green hover:underline"
            >
              {t('dashboard.shared.viewPerformance')}
            </button>
          )
        }
      />
      <div className="flex flex-1 flex-col justify-center gap-3 p-5">
        {rows.length === 0 ? (
          <p className="py-4 text-center text-xs text-sage-700">
            {t('dashboard.shared.noDepartmentData')}
          </p>
        ) : (
          rows.map((row) => (
            <div key={row.departmentId} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-sage-900">{row.departmentName}</span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-sage-700">
                  {row.completed}/{row.total} ·{' '}
                  <strong className="text-dusad-green-700">{row.completionPercent}%</strong>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sage-300/80">
                <div
                  className="bg-grad-leaf h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${row.completionPercent}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </Surface>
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
  const { t } = useLanguage();
  if (tasks.length === 0) {
    return <p className="px-5 py-7 text-center text-xs text-sage-700">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-sage-300/80">
      {tasks.map((task) => {
        const overdue = isTaskOverdue(task, todayIso);
        return (
          <li key={task.id}>
            <button
              type="button"
              onClick={() => onSelectTask(task)}
              className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-sage-100/85"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-sage-900 group-hover:text-dusad-green-700">
                  {task.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sage-700">
                  <span className="font-mono text-[11px] tabular-nums">{task.id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{getSubtitle(task)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                  <PriorityText priority={task.priority} />
                  <StatusText
                    status={task.status}
                    overdue={overdue}
                    closedIncomplete={Boolean(task.closedIncomplete)}
                  />
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      overdue ? 'font-semibold text-status-danger' : 'text-sage-700'
                    }`}
                  >
                    {t('dashboard.shared.duePrefix', { date: task.dueDate })}
                  </span>
                </div>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-sage-500 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-green"
                aria-hidden="true"
              />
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
  icon,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-sage-300 bg-sage-100/45 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && (
          <span className="mt-0.5 shrink-0 text-brand-green" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-sage-900 sm:text-[15px]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
