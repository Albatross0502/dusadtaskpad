import { Accessibility, LayoutDashboard, RotateCcw, Sliders } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  getDefaultUserPreferences,
  type DateFormatPref,
  type FontScale,
  type UiDensity,
  type UserPreferences,
} from '../../utils/reliability';
import { Button } from '../ui/Button';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { Modal } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';

interface PersonalPreferencesPanelProps {
  prefs: UserPreferences;
  onChange: (next: UserPreferences) => void;
  showLanguageSwitcher?: boolean;
  embedded?: boolean;
}

export function PersonalPreferencesPanel({
  prefs,
  onChange,
  showLanguageSwitcher = true,
  embedded = false,
}: PersonalPreferencesPanelProps) {
  const { t } = useLanguage();

  function update<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) {
    onChange({ ...prefs, [key]: value });
  }

  function handleReset() {
    const defaults = getDefaultUserPreferences();
    onChange({
      ...defaults,
      pinnedTaskIds: prefs.pinnedTaskIds,
      recentTaskIds: prefs.recentTaskIds,
    });
  }

  const content = (
    <div className="flex flex-col gap-5">
      {showLanguageSwitcher && (
        <div className="flex flex-col gap-3 rounded-lg border border-sage-400/80 bg-sage-100/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-sage-900">{t('settings.languageCardTitle')}</p>
            <p className="mt-0.5 text-xs text-sage-700">{t('settings.languageCardSubtitle')}</p>
          </div>
          <LanguageSwitcher variant="light" size="md" />
        </div>
      )}

      {/* Display & Density */}
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('p15.prefs.sectionDisplay')}</span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="pref-density" className="block text-xs font-semibold text-sage-800">
              {t('p15.prefs.densityLabel')}
            </label>
            <select
              id="pref-density"
              value={prefs.density}
              onChange={(e) => update('density', e.target.value as UiDensity)}
              className="mt-1.5 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="comfortable">{t('p15.prefs.densityComfortable')}</option>
              <option value="compact">{t('p15.prefs.densityCompact')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="pref-font" className="block text-xs font-semibold text-sage-800">
              {t('p15.prefs.fontScaleLabel')}
            </label>
            <select
              id="pref-font"
              value={prefs.fontScale}
              onChange={(e) => update('fontScale', e.target.value as FontScale)}
              className="mt-1.5 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="normal">{t('p15.prefs.fontNormal')}</option>
              <option value="large">{t('p15.prefs.fontLarge')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="pref-date" className="block text-xs font-semibold text-sage-800">
              {t('p15.prefs.dateFormatLabel')}
            </label>
            <select
              id="pref-date"
              value={prefs.dateFormat}
              onChange={(e) => update('dateFormat', e.target.value as DateFormatPref)}
              className="mt-1.5 h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="iso">{t('p15.prefs.dateIso')}</option>
              <option value="readable">{t('p15.prefs.dateReadable')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Accessibility & Motion */}
      <div className="border-t border-sage-300 pt-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          <Accessibility className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('p15.prefs.sectionAccess')}</span>
        </div>
        <div className="mt-2 divide-y divide-sage-200">
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">{t('p15.prefs.reducedMotion')}</p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.reducedMotionDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => update('reducedMotion', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('p15.prefs.highContrastFocus')}
              </p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.highContrastFocusDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.highContrastFocus}
              onChange={(e) => update('highContrastFocus', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('p15.prefs.shortcutsEnabled')}
              </p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.shortcutsEnabledDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.shortcutsEnabled}
              onChange={(e) => update('shortcutsEnabled', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
        </div>
      </div>

      {/* Dashboard & Layout */}
      <div className="border-t border-sage-300 pt-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('p15.prefs.sectionDashboard')}</span>
        </div>
        <div className="mt-2 divide-y divide-sage-200">
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('p15.prefs.showRecentPinned')}
              </p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.showRecentPinnedDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.showRecentAndPinnedOnDashboard}
              onChange={(e) => update('showRecentAndPinnedOnDashboard', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">{t('p15.prefs.compactKpis')}</p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.compactKpisDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.compactDashboardKpis}
              onChange={(e) => update('compactDashboardKpis', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
          <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sage-900">
                {t('p15.prefs.sidebarCollapsed')}
              </p>
              <p className="text-[11px] text-sage-700">{t('p15.prefs.sidebarCollapsedDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.sidebarDefaultCollapsed}
              onChange={(e) => update('sidebarDefaultCollapsed', e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green"
            />
          </label>
        </div>
      </div>

      {!embedded && (
        <div className="flex justify-end border-t border-sage-300 pt-3">
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleReset}
          >
            {t('p15.prefs.resetBtn')}
          </Button>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <Surface className="p-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-sage-900">
              {t('p15.prefs.title')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">{t('p15.prefs.subtitle')}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleReset}
          >
            {t('p15.prefs.resetBtn')}
          </Button>
        </div>
        {content}
      </Surface>
    );
  }

  return content;
}

interface PersonalPreferencesModalProps {
  open: boolean;
  prefs: UserPreferences;
  onChange: (next: UserPreferences) => void;
  onClose: () => void;
}

export function PersonalPreferencesModal({
  open,
  prefs,
  onChange,
  onClose,
}: PersonalPreferencesModalProps) {
  const { t } = useLanguage();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('p15.prefs.title')}
      subtitle={t('p15.prefs.subtitle')}
      maxWidthClass="max-w-2xl"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('p15.prefs.closeBtn')}
        </Button>
      }
    >
      <PersonalPreferencesPanel prefs={prefs} onChange={onChange} showLanguageSwitcher />
    </Modal>
  );
}
