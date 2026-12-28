import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Columns3, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  PAGE_SIZE_OPTIONS,
  type PageSizeOption,
  type PaginationMeta,
} from '../../utils/tableControls';

export interface ColumnOption {
  id: string;
  label: string;
  locked?: boolean;
}

export function TablePaginationBar({
  meta,
  pageSize,
  onPageChange,
  onPageSizeChange,
  testIdPrefix = 'table-pagination',
}: {
  meta: PaginationMeta;
  pageSize: PageSizeOption;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: PageSizeOption) => void;
  testIdPrefix?: string;
}) {
  const { t } = useLanguage();

  if (meta.totalItems === 0) return null;

  return (
    <div
      data-testid={testIdPrefix}
      className="no-print flex flex-col gap-2.5 border-t border-sage-300 bg-sage-100/60 px-4 py-2.5 text-xs text-sage-800 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono tabular-nums text-sage-700">
          {t('table.showingRange', {
            start: meta.rangeStart,
            end: meta.rangeEnd,
            total: meta.totalItems,
          })}
        </span>
        <label className="inline-flex items-center gap-1.5 text-sage-700">
          <span>{t('table.rowsPerPage')}</span>
          <select
            data-testid={`${testIdPrefix}-size`}
            aria-label={t('table.rowsPerPage')}
            value={String(pageSize)}
            onChange={(e) => {
              const raw = e.target.value;
              onPageSizeChange(raw === 'all' ? 'all' : (Number(raw) as PageSizeOption));
            }}
            className="h-8 rounded-md border border-sage-500 bg-white px-2 font-mono text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {opt === 'all' ? t('table.allRows') : String(opt)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {meta.totalPages > 1 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid={`${testIdPrefix}-prev`}
            disabled={meta.page <= 1}
            onClick={() => onPageChange(meta.page - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-sage-500 bg-white px-2.5 font-medium text-sage-800 transition-colors hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('table.prev')}</span>
          </button>
          <span className="min-w-[82px] text-center font-mono tabular-nums text-sage-800">
            {t('table.pageOf', { page: meta.page, total: meta.totalPages })}
          </span>
          <button
            type="button"
            data-testid={`${testIdPrefix}-next`}
            disabled={meta.page >= meta.totalPages}
            onClick={() => onPageChange(meta.page + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-sage-500 bg-white px-2.5 font-medium text-sage-800 transition-colors hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>{t('table.next')}</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function ColumnToggleMenu({
  columns,
  hiddenColumnIds,
  onToggleColumn,
  onReset,
  testId = 'column-toggle-btn',
}: {
  columns: ColumnOption[];
  hiddenColumnIds: string[];
  onToggleColumn: (columnId: string) => void;
  onReset: () => void;
  testId?: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const hiddenCount = hiddenColumnIds.filter((id) => columns.some((c) => c.id === id)).length;

  return (
    <div ref={rootRef} className="no-print relative inline-flex">
      <button
        type="button"
        data-testid={testId}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sage-500 bg-white px-2.5 text-xs font-medium text-sage-800 transition-colors hover:bg-sage-100"
      >
        <Columns3 className="h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
        <span>{t('table.columns')}</span>
        {hiddenCount > 0 && (
          <span className="rounded bg-dusad-green-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-dusad-green-700">
            -{hiddenCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="anim-dropdown-enter absolute right-0 top-10 z-30 w-56 overflow-hidden rounded-xl border border-sage-500 bg-white shadow-[var(--shadow-popover)]"
        >
          <div className="flex items-center justify-between border-b border-sage-300 bg-sage-100/75 px-3 py-2">
            <span className="text-[11px] font-semibold text-sage-800">
              {t('table.toggleColumns')}
            </span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-green hover:underline"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {t('table.resetColumns')}
              </button>
            )}
          </div>
          <ul className="max-h-64 divide-y divide-sage-300/60 overflow-y-auto py-1">
            {columns.map((col) => {
              const visible = !hiddenColumnIds.includes(col.id);
              return (
                <li key={col.id}>
                  <label
                    className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-sage-100 ${
                      col.locked ? 'cursor-not-allowed opacity-60' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={col.locked}
                      onChange={() => {
                        if (!col.locked) onToggleColumn(col.id);
                      }}
                      className="h-4 w-4 rounded border-sage-500 accent-brand-green"
                    />
                    <span className="truncate font-medium text-sage-900">{col.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
