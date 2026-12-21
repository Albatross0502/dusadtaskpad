import type { DistributionItem } from '../../utils/performance';

const BAR_FILL: Record<DistributionItem['tone'], string> = {
  green: 'bg-brand-green',
  gold: 'bg-brand-gold',
  danger: 'bg-status-danger',
  info: 'bg-status-info',
  slate: 'bg-charcoal-500',
};

interface BarListProps {
  items: {
    id: string;
    label: string;
    valueText: string;
    percent: number;
    tone: DistributionItem['tone'];
    sublabel?: string;
  }[];
  emptyLabel?: string;
}

export function HorizontalBarList({
  items,
  emptyLabel = 'No records available for the selected window.',
}: BarListProps) {
  if (items.length === 0) {
    return <p className="py-4 text-sm text-charcoal-500">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-col gap-3.5">
      {items.map((item) => {
        const clamped = Math.max(0, Math.min(100, item.percent));
        return (
          <li key={item.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-charcoal-900">{item.label}</p>
                {item.sublabel && (
                  <p className="truncate text-[11px] text-charcoal-500">{item.sublabel}</p>
                )}
              </div>
              <span className="shrink-0 font-mono text-xs tabular-nums text-charcoal-700">
                {item.valueText}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-charcoal-100"
              role="progressbar"
              aria-label={item.label}
              aria-valuenow={clamped}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${BAR_FILL[item.tone]}`}
                style={{ width: `${clamped}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
