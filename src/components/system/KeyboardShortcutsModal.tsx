import { Keyboard } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { KEYBOARD_SHORTCUTS } from '../../utils/reliability';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface KeyboardShortcutsModalProps {
  open: boolean;
  shortcutsEnabled: boolean;
  onToggleShortcutsEnabled: (enabled: boolean) => void;
  onClose: () => void;
}

export function KeyboardShortcutsModal({
  open,
  shortcutsEnabled,
  onToggleShortcutsEnabled,
  onClose,
}: KeyboardShortcutsModalProps) {
  const { t } = useLanguage();

  const groups: { id: 'navigation' | 'actions' | 'help'; labelKey: string }[] = [
    { id: 'navigation', labelKey: 'p15.shortcuts.catNavigation' },
    { id: 'actions', labelKey: 'p15.shortcuts.catActions' },
    { id: 'help', labelKey: 'p15.shortcuts.catHelp' },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('p15.shortcuts.title')}
      subtitle={t('p15.shortcuts.subtitle')}
      maxWidthClass="max-w-xl"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('p15.prefs.closeBtn')}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-sage-400 bg-sage-100/75 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <span className="text-xs font-semibold text-sage-900">
              {shortcutsEnabled ? t('p15.shortcuts.enabledLabel') : t('p15.shortcuts.disabledLabel')}
            </span>
          </div>
          <input
            type="checkbox"
            checked={shortcutsEnabled}
            onChange={(e) => onToggleShortcutsEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-sage-500 accent-brand-green"
          />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {groups.map((group) => {
            const items = KEYBOARD_SHORTCUTS.filter((s) => s.category === group.id);
            const spanFull = group.id === 'navigation';
            return (
              <div
                key={group.id}
                className={`rounded-lg border border-sage-400/80 bg-white p-3.5 ${
                  spanFull ? 'sm:col-span-2' : ''
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
                  {t(group.labelKey)}
                </p>
                <ul className="mt-2.5 divide-y divide-sage-200">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0"
                    >
                      <span className="text-sage-800">{t(item.descriptionKey)}</span>
                      <kbd className="inline-flex min-w-[28px] shrink-0 items-center justify-center rounded-md border border-sage-500 bg-sage-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sage-900 shadow-xs">
                        {item.keyLabel}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
