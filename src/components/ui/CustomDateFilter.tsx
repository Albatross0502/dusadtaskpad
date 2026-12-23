import { useEffect, useState } from 'react';
import { CalendarDays, Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { CustomDateSelection } from '../../types/domain';
import {
  addCustomDateRange,
  addCustomIndividualDate,
  cloneCustomDateSelection,
  countActiveCustomDateItems,
  createEmptyCustomDateSelection,
  formatCustomDateSummary,
  formatCustomRangeLabel,
  formatShortIsoDate,
  isCustomDateSelectionActive,
  removeCustomDateRange,
  removeCustomIndividualDate,
  updateCustomDateRange,
  type CustomDateErrorCode,
} from '../../utils/customDates';
import { Button } from './Button';
import { Modal } from './Modal';

interface CustomDateFilterProps {
  value: CustomDateSelection;
  onApply: (next: CustomDateSelection) => void;
  onReset?: () => void;
  /** Compact button trigger opening an accessible modal, or always-expanded inline panel */
  variant?: 'button' | 'inline';
  /** Optional custom button label */
  triggerLabel?: string;
  /** Optional className applied to trigger button or inline wrapper */
  className?: string;
  /** Optional id prefix for unique form input IDs when multiple filters render */
  idPrefix?: string;
  /** Controlled open state (used only with variant="button") */
  defaultOpen?: boolean;
}

export function CustomDateFilter({
  value,
  onApply,
  onReset,
  variant = 'button',
  triggerLabel,
  className = '',
  idPrefix = 'custom-dates',
  defaultOpen = false,
}: CustomDateFilterProps) {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState<CustomDateSelection>(() =>
    cloneCustomDateSelection(value)
  );
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [singleDate, setSingleDate] = useState('');
  const [editingRangeId, setEditingRangeId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [errorCode, setErrorCode] = useState<CustomDateErrorCode | null>(null);

  useEffect(() => {
    setDraft(cloneCustomDateSelection(value));
  }, [value, open]);

  function getErrorMessage(code: CustomDateErrorCode | null): string | null {
    if (!code) {
      return null;
    }
    switch (code) {
      case 'invalid_date':
        return t('customDates.errInvalidDate');
      case 'invalid_start':
        return t('customDates.errInvalidStart');
      case 'invalid_end':
        return t('customDates.errInvalidEnd');
      case 'start_after_end':
        return t('customDates.errStartAfterEnd');
      case 'duplicate_date':
        return t('customDates.errDuplicateDate');
      case 'range_not_found':
        return t('customDates.errRangeNotFound');
    }
  }

  function openModal() {
    setDraft(cloneCustomDateSelection(value));
    setEditingRangeId(null);
    setErrorCode(null);
    setOpen(true);
  }

  function handleAddRange() {
    const res = addCustomDateRange(draft, rangeStart, rangeEnd);
    if (!res.ok) {
      setErrorCode(res.errorCode ?? 'start_after_end');
      return;
    }
    setDraft(res.selection);
    setRangeStart('');
    setRangeEnd('');
    setErrorCode(null);
  }

  function handleAddDate() {
    const res = addCustomIndividualDate(draft, singleDate);
    if (!res.ok) {
      setErrorCode(res.errorCode ?? 'invalid_date');
      return;
    }
    setDraft(res.selection);
    setSingleDate('');
    setErrorCode(null);
  }

  function beginEditRange(rangeId: string, start: string, end: string) {
    setEditingRangeId(rangeId);
    setEditStart(start);
    setEditEnd(end);
    setErrorCode(null);
  }

  function saveEditRange() {
    if (!editingRangeId) {
      return;
    }
    const res = updateCustomDateRange(draft, editingRangeId, editStart, editEnd);
    if (!res.ok) {
      setErrorCode(res.errorCode ?? 'start_after_end');
      return;
    }
    setDraft(res.selection);
    setEditingRangeId(null);
    setEditStart('');
    setEditEnd('');
    setErrorCode(null);
  }

  function handleRemoveRange(rangeId: string) {
    setDraft((prev) => removeCustomDateRange(prev, rangeId));
    if (editingRangeId === rangeId) {
      setEditingRangeId(null);
    }
    setErrorCode(null);
  }

  function handleRemoveDate(isoDate: string) {
    setDraft((prev) => removeCustomIndividualDate(prev, isoDate));
    setErrorCode(null);
  }

  function handleClearAll() {
    setDraft(createEmptyCustomDateSelection());
    setEditingRangeId(null);
    setErrorCode(null);
  }

  function handleApply() {
    if (editingRangeId) {
      const editRes = updateCustomDateRange(draft, editingRangeId, editStart, editEnd);
      if (!editRes.ok) {
        setErrorCode(editRes.errorCode ?? 'start_after_end');
        return;
      }
      onApply(editRes.selection);
      setEditingRangeId(null);
      setOpen(false);
      return;
    }
    onApply(cloneCustomDateSelection(draft));
    setErrorCode(null);
    setOpen(false);
  }

  function handleReset() {
    const empty = createEmptyCustomDateSelection();
    setDraft(empty);
    setRangeStart('');
    setRangeEnd('');
    setSingleDate('');
    setEditingRangeId(null);
    setErrorCode(null);
    if (onReset) {
      onReset();
    } else {
      onApply(empty);
    }
    setOpen(false);
  }

  const activeCount = countActiveCustomDateItems(value);
  const summaryText = formatCustomDateSummary(value, language, 2);
  const draftCount = countActiveCustomDateItems(draft);
  const isDraftActive = isCustomDateSelectionActive(draft);
  const errorText = getErrorMessage(errorCode);

  const editorBody = (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-sage-700">
        {t('customDates.helperText')}
      </p>

      {/* Add Date Range */}
      <div className="rounded-lg border border-sage-400/80 bg-sage-100/65 p-3">
        <p className="text-xs font-semibold text-sage-900">
          {t('customDates.addRangeTitle')}
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${idPrefix}-range-start`}
              className="text-[11px] font-medium text-sage-700"
            >
              {t('customDates.startDate')}
            </label>
            <input
              id={`${idPrefix}-range-start`}
              type="date"
              value={rangeStart}
              onChange={(e) => {
                setRangeStart(e.target.value);
                if (errorCode) {
                  setErrorCode(null);
                }
              }}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${idPrefix}-range-end`}
              className="text-[11px] font-medium text-sage-700"
            >
              {t('customDates.endDate')}
            </label>
            <input
              id={`${idPrefix}-range-end`}
              type="date"
              value={rangeEnd}
              onChange={(e) => {
                setRangeEnd(e.target.value);
                if (errorCode) {
                  setErrorCode(null);
                }
              }}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleAddRange}
            className="h-9 w-full sm:w-auto"
          >
            {t('customDates.addRangeBtn')}
          </Button>
        </div>
      </div>

      {/* Add Individual Date */}
      <div className="rounded-lg border border-sage-400/80 bg-sage-100/65 p-3">
        <p className="text-xs font-semibold text-sage-900">
          {t('customDates.addSingleTitle')}
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${idPrefix}-single-date`}
              className="text-[11px] font-medium text-sage-700"
            >
              {t('customDates.individualDate')}
            </label>
            <input
              id={`${idPrefix}-single-date`}
              type="date"
              value={singleDate}
              onChange={(e) => {
                setSingleDate(e.target.value);
                if (errorCode) {
                  setErrorCode(null);
                }
              }}
              className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleAddDate}
            className="h-9 w-full sm:w-auto"
          >
            {t('customDates.addDateBtn')}
          </Button>
        </div>
      </div>

      {/* Inline Validation Alert */}
      {errorText && (
        <p
          role="alert"
          className="rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs font-medium text-status-danger"
        >
          {errorText}
        </p>
      )}

      {/* Selected Dates & Ranges List */}
      <div className="rounded-lg border border-sage-400/80 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-sage-900">
            {t('customDates.selectedTitle', { count: draftCount })}
          </p>
          {isDraftActive && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-status-danger hover:underline"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>{t('customDates.clearAll')}</span>
            </button>
          )}
        </div>

        {!isDraftActive ? (
          <p className="mt-2 text-xs text-sage-700">{t('customDates.emptySelection')}</p>
        ) : (
          <div className="mt-2.5 flex flex-col gap-2">
            {draft.ranges.map((range) => {
              const isEditing = editingRangeId === range.id;
              return (
                <div
                  key={range.id}
                  className="rounded-lg border border-dusad-green-100 bg-dusad-green-100/45 px-2.5 py-2"
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="date"
                          aria-label={t('customDates.editStartAria')}
                          value={editStart}
                          onChange={(e) => {
                            setEditStart(e.target.value);
                            if (errorCode) {
                              setErrorCode(null);
                            }
                          }}
                          className="h-8 w-full rounded-md border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                        />
                        <input
                          type="date"
                          aria-label={t('customDates.editEndAria')}
                          value={editEnd}
                          onChange={(e) => {
                            setEditEnd(e.target.value);
                            if (errorCode) {
                              setErrorCode(null);
                            }
                          }}
                          className="h-8 w-full rounded-md border border-sage-500 bg-white px-2 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingRangeId(null);
                            setErrorCode(null);
                          }}
                        >
                          {t('customDates.cancel')}
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={saveEditRange}
                        >
                          {t('customDates.saveRange')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                          {t('customDates.rangeBadge')}
                        </span>
                        <p className="truncate font-mono text-xs font-medium tabular-nums text-sage-900">
                          {formatCustomRangeLabel(range, language)}{' '}
                          <span className="text-[10px] font-normal text-sage-700">
                            ({range.start} → {range.end})
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={t('customDates.editRangeAria', {
                            start: range.start,
                            end: range.end,
                          })}
                          onClick={() => beginEditRange(range.id, range.start, range.end)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-white hover:text-dusad-green-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={t('customDates.removeRangeAria', {
                            start: range.start,
                            end: range.end,
                          })}
                          onClick={() => handleRemoveRange(range.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/10 hover:text-status-danger"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {draft.dates.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {draft.dates.map((iso) => (
                  <span
                    key={iso}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sage-400 bg-sage-100 px-2 py-1 font-mono text-xs tabular-nums text-sage-900"
                  >
                    <span>
                      {formatShortIsoDate(iso, language)} ({iso})
                    </span>
                    <button
                      type="button"
                      aria-label={t('customDates.removeDateAria', { date: iso })}
                      onClick={() => handleRemoveDate(iso)}
                      className="rounded text-sage-700 transition-colors hover:text-status-danger"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {variant === 'inline' && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sage-300/80 pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleReset}
          >
            {t('customDates.reset')}
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={handleApply}>
            {t('customDates.apply')}
          </Button>
        </div>
      )}
    </div>
  );

  if (variant === 'inline') {
    return (
      <div
        className={`rounded-lg border border-sage-400 bg-sage-100/40 p-3.5 ${className}`}
        data-testid={`${idPrefix}-inline`}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-dusad-green-700">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>{t('customDates.title')}</span>
          </div>
          {summaryText && (
            <span className="truncate font-mono text-[11px] font-medium tabular-nums text-sage-800">
              {summaryText}
            </span>
          )}
        </div>
        {editorBody}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={`${idPrefix}-trigger`}
        className={`inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20 ${
          activeCount > 0
            ? 'border-brand-green bg-dusad-green-100/70 text-dusad-green-700'
            : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
        } ${className}`}
      >
        <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {summaryText || triggerLabel || t('customDates.triggerLabel')}
        </span>
        {activeCount > 0 && (
          <span className="shrink-0 rounded bg-brand-green px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white">
            {activeCount}
          </span>
        )}
      </button>

      <Modal
        open={open}
        title={t('customDates.modalTitle')}
        onClose={() => setOpen(false)}
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleReset}
            >
              {t('customDates.reset')}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setOpen(false)}
              >
                {t('customDates.cancel')}
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={handleApply}>
                {t('customDates.apply')}
              </Button>
            </div>
          </div>
        }
      >
        {editorBody}
      </Modal>
    </>
  );
}
