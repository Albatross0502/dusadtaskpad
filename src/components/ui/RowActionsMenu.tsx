import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export interface RowActionItem {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  dividerBefore?: boolean;
  dotIndicator?: boolean;
  testId?: string;
}

interface RowActionsMenuProps {
  ariaLabel: string;
  items: RowActionItem[];
  triggerLabel?: string;
  triggerTestId?: string;
}

interface MenuCoords {
  top: number;
  left: number;
}

const MENU_MIN_WIDTH = 192;
const VIEWPORT_MARGIN = 8;
const MENU_OFFSET = 6;

const TONE_CLASSES: Record<NonNullable<RowActionItem['tone']>, string> = {
  default: 'text-sage-900 hover:bg-sage-100',
  warning: 'text-[#9E470A] hover:bg-brand-orange-soft/75',
  danger: 'text-status-danger hover:bg-status-danger/8',
  success: 'text-dusad-green-700 hover:bg-dusad-green-100/75',
};

export function RowActionsMenu({
  ariaLabel,
  items,
  triggerLabel,
  triggerTestId,
}: RowActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  function computeCoords(menuHeight: number): MenuCoords | null {
    const trigger = triggerRef.current;
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuHeight + MENU_OFFSET + VIEWPORT_MARGIN && rect.top > menuHeight + MENU_OFFSET + VIEWPORT_MARGIN;

    const top = openUp
      ? Math.max(VIEWPORT_MARGIN, rect.top - menuHeight - MENU_OFFSET)
      : Math.min(window.innerHeight - menuHeight - VIEWPORT_MARGIN, rect.bottom + MENU_OFFSET);

    const menuWidth = menuRef.current?.offsetWidth ?? MENU_MIN_WIDTH;
    const preferredLeft = rect.right - menuWidth;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(window.innerWidth - menuWidth - VIEWPORT_MARGIN, preferredLeft),
    );

    return { top, left };
  }

  useLayoutEffect(() => {
    if (!open) return;
    const estimatedHeight = menuRef.current?.offsetHeight ?? items.length * 36 + 16;
    setCoords(computeCoords(estimatedHeight));
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleRepositionClose() {
      setOpen(false);
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleRepositionClose);
    window.addEventListener('scroll', handleRepositionClose, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleRepositionClose);
      window.removeEventListener('scroll', handleRepositionClose, true);
    };
  }, [open]);

  function handleToggle() {
    setOpen((prev) => {
      if (prev) {
        setCoords(null);
      }
      return !prev;
    });
  }

  if (items.length === 0) return null;

  return (
    <div className="inline-flex">
      <button
        ref={triggerRef}
        type="button"
        data-testid={triggerTestId}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        className={`inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors ${
          triggerLabel
            ? 'min-h-8 border-sage-500/80 bg-white px-2.5 text-sage-800 hover:border-brand-green/50 hover:bg-sage-100 hover:text-sage-900'
            : 'h-8 w-8 border-transparent text-sage-700 hover:border-sage-400 hover:bg-sage-100 hover:text-sage-900'
        }`}
      >
        {triggerLabel && <span>{triggerLabel}</span>}
        <MoreVertical className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            style={{
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
            }}
            className="fixed z-50 min-w-48 rounded-lg border border-sage-500 bg-white py-1 shadow-lg"
          >
            {items.map((item) => (
              <div key={item.key}>
                {item.dividerBefore && (
                  <div className="my-1 border-t border-sage-300/80" role="separator" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  data-testid={item.testId}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition-colors ${
                    TONE_CLASSES[item.tone ?? 'default']
                  }`}
                >
                  <span className="shrink-0 opacity-85">{item.icon}</span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.dotIndicator && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-brand-orange"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
