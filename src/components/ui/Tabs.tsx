export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  activeId: T;
  ariaLabel: string;
  onChange: (id: T) => void;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  activeId,
  ariaLabel,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`no-print flex flex-wrap items-center gap-1.5 border-b border-sage-500 pb-3 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-all duration-150 active:scale-[0.985] ${
              active
                ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100 hover:text-sage-900'
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-dusad-green-700' : 'text-sage-700'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
