import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { DepartmentRecord, EmployeeRecord } from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  detectActiveMentionQuery,
  filterMentionCandidates,
  getEmployeeMentionHandle,
  insertMentionAtCursor,
  type ActiveMentionRange,
} from '../../utils/communication';

interface MentionTextareaProps {
  id: string;
  value: string;
  rows?: number;
  placeholder?: string;
  ariaLabel?: string;
  employees: EmployeeRecord[];
  departments: DepartmentRecord[];
  excludeEmployeeId?: string;
  onChange: (nextValue: string) => void;
  className?: string;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\s*\(demo\)\s*/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MentionTextarea({
  id,
  value,
  rows = 3,
  placeholder,
  ariaLabel,
  employees,
  departments,
  excludeEmployeeId,
  onChange,
  className,
}: MentionTextareaProps) {
  const { t } = useLanguage();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mentionRange, setMentionRange] = useState<ActiveMentionRange | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const deptMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments]
  );

  const candidates = useMemo(() => {
    if (!mentionRange) {
      return [];
    }
    return filterMentionCandidates(employees, mentionRange.query, excludeEmployeeId, 6);
  }, [employees, mentionRange, excludeEmployeeId]);

  const showPopup = Boolean(mentionRange && candidates.length > 0);
  const safeIndex =
    candidates.length > 0 ? Math.min(activeIndex, candidates.length - 1) : 0;

  function syncMentionState(text: string, cursorPos: number | null) {
    if (cursorPos === null) {
      setMentionRange(null);
      return;
    }
    const detected = detectActiveMentionQuery(text, cursorPos);
    setMentionRange(detected);
    if (!detected) {
      setActiveIndex(0);
    }
  }

  function applyCandidate(emp: EmployeeRecord) {
    if (!mentionRange) {
      return;
    }
    const { nextText, nextCursorPos } = insertMentionAtCursor(value, mentionRange, emp);
    onChange(nextText);
    setMentionRange(null);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!showPopup) {
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % candidates.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      applyCandidate(candidates[safeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMentionRange(null);
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        id={id}
        rows={rows}
        value={value}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showPopup}
        aria-controls={showPopup ? `${id}-mention-list` : undefined}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next);
          syncMentionState(next, e.target.selectionStart);
        }}
        onClick={(e) => syncMentionState(value, e.currentTarget.selectionStart)}
        onKeyUp={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
            return;
          }
          syncMentionState(e.currentTarget.value, e.currentTarget.selectionStart);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setTimeout(() => setMentionRange(null), 150);
        }}
        placeholder={placeholder}
        className={
          className ??
          'w-full rounded-lg border border-sage-500 bg-white px-3 py-2 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20'
        }
      />

      {showPopup && (
        <div
          id={`${id}-mention-list`}
          role="listbox"
          aria-label={t('comm.discussion.mentionListAria')}
          className="absolute bottom-full left-0 z-30 mb-1.5 w-full max-w-sm overflow-hidden rounded-lg border border-sage-400 bg-white shadow-lg"
        >
          <p className="border-b border-sage-400/70 bg-sage-100 px-3 py-1.5 text-[11px] font-medium text-sage-700">
            {t('comm.discussion.mentionPopupTitle')}
          </p>
          <ul className="max-h-56 overflow-y-auto divide-y divide-sage-400/40">
            {candidates.map((emp, idx) => {
              const handle = getEmployeeMentionHandle(emp);
              const isActive = idx === safeIndex;
              const deptName = deptMap.get(emp.departmentId) ?? emp.departmentId;
              return (
                <li key={emp.id} role="option" aria-selected={isActive}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyCandidate(emp);
                    }}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                      isActive ? 'bg-dusad-green-100/80' : 'hover:bg-sage-100/80'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-green text-[11px] font-semibold text-white">
                      {getInitials(emp.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-sage-900">
                        {emp.name}
                      </span>
                      <span className="block truncate text-[11px] text-sage-700">
                        <span className="font-mono text-dusad-green-700">@{handle}</span> ·{' '}
                        {deptName}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
