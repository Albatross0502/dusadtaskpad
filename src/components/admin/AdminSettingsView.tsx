import { useState, type FormEvent } from 'react';
import { Info, RotateCcw, Save } from 'lucide-react';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type { TaskCategory, TaskPriority } from '../../types/domain';
import {
  getDefaultPerformanceScoring,
  getDefaultSystemSettings,
  validateSystemSettings,
  type AdminRouteId,
  type PerformanceScoringConfig,
  type SystemSettings,
  type SystemSettingsErrors,
} from '../../utils/admin';
import { useLanguage } from '../../contexts/LanguageContext';
import type { UserPreferences } from '../../utils/reliability';
import { Button } from '../ui/Button';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { Surface } from '../ui/StateDisplay';
import { PersonalPreferencesPanel } from '../system/PersonalPreferencesPanel';
import { AdminSubNav } from './AdminSubNav';

interface AdminSettingsViewProps {
  settings: SystemSettings;
  onNavigate: (routeId: AdminRouteId) => void;
  onSaveSettings: (next: Omit<SystemSettings, 'updatedAt' | 'updatedBy'>) => boolean;
  onResetSettings: () => void;
  userPrefs?: UserPreferences;
  onUpdateUserPrefs?: (next: UserPreferences) => void;
}

const CATEGORIES: TaskCategory[] = ['Daily', 'Weekly', 'Monthly', 'Other'];
const PRIORITIES: TaskPriority[] = ['High', 'Medium', 'Low'];

export function AdminSettingsView({
  settings,
  onNavigate,
  onSaveSettings,
  onResetSettings,
  userPrefs,
  onUpdateUserPrefs,
}: AdminSettingsViewProps) {
  const { t } = useLanguage();
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [appTitle, setAppTitle] = useState(settings.appTitle);
  const [defaultTaskCategory, setDefaultTaskCategory] = useState<TaskCategory>(
    settings.defaultTaskCategory
  );
  const [defaultTaskPriority, setDefaultTaskPriority] = useState<TaskPriority>(
    settings.defaultTaskPriority
  );
  const [defaultTaskDueTime, setDefaultTaskDueTime] = useState(settings.defaultTaskDueTime);
  const [dueSoonWarningDays, setDueSoonWarningDays] = useState(
    String(settings.dueSoonWarningDays)
  );
  const [requireReturnReason, setRequireReturnReason] = useState(
    settings.requireReturnReason
  );
  const [allowMultiLevelApproval, setAllowMultiLevelApproval] = useState(
    settings.allowMultiLevelApproval
  );
  const [scoringEnabled, setScoringEnabled] = useState(
    settings.performanceScoring?.enabled ?? true
  );
  const [completionWeight, setCompletionWeight] = useState(
    String(settings.performanceScoring?.completionWeight ?? 40)
  );
  const [onTimeWeight, setOnTimeWeight] = useState(
    String(settings.performanceScoring?.onTimeWeight ?? 35)
  );
  const [verificationWeight, setVerificationWeight] = useState(
    String(settings.performanceScoring?.verificationWeight ?? 15)
  );
  const [earlyWeight, setEarlyWeight] = useState(
    String(settings.performanceScoring?.earlyWeight ?? 10)
  );
  const [overduePenalty, setOverduePenalty] = useState(
    String(settings.performanceScoring?.overduePenalty ?? 5)
  );
  const [reworkPenalty, setReworkPenalty] = useState(
    String(settings.performanceScoring?.reworkPenalty ?? 3)
  );
  const [forgotPasswordEnabled, setForgotPasswordEnabled] = useState(
    settings.forgotPasswordEnabled ?? true
  );
  const [employeePasswordChangeEnabled, setEmployeePasswordChangeEnabled] = useState(
    settings.employeePasswordChangeEnabled ?? true
  );
  const [maxFailedLoginAttempts, setMaxFailedLoginAttempts] = useState(
    String(settings.maxFailedLoginAttempts ?? 5)
  );
  const [lockoutMinutes, setLockoutMinutes] = useState(
    String(settings.lockoutMinutes ?? 15)
  );
  const [errors, setErrors] = useState<SystemSettingsErrors>({});

  const liveWeightSum =
    (Number(completionWeight) || 0) +
    (Number(onTimeWeight) || 0) +
    (Number(verificationWeight) || 0) +
    (Number(earlyWeight) || 0);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const performanceScoring: PerformanceScoringConfig = {
      enabled: scoringEnabled,
      completionWeight: Number(completionWeight),
      onTimeWeight: Number(onTimeWeight),
      verificationWeight: Number(verificationWeight),
      earlyWeight: Number(earlyWeight),
      overduePenalty: Number(overduePenalty),
      reworkPenalty: Number(reworkPenalty),
    };
    const payload = {
      companyName: companyName.trim(),
      appTitle: appTitle.trim(),
      defaultTaskCategory,
      defaultTaskPriority,
      defaultTaskDueTime,
      dueSoonWarningDays: Number(dueSoonWarningDays),
      requireReturnReason,
      allowMultiLevelApproval,
      performanceScoring,
      forgotPasswordEnabled,
      employeePasswordChangeEnabled,
      maxFailedLoginAttempts: Number(maxFailedLoginAttempts),
      lockoutMinutes: Number(lockoutMinutes),
    };
    const nextErrors = validateSystemSettings(payload);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    onSaveSettings(payload);
  }

  function handleResetClick() {
    const defaults = getDefaultSystemSettings();
    const defaultScoring = getDefaultPerformanceScoring();
    setCompanyName(defaults.companyName);
    setAppTitle(defaults.appTitle);
    setDefaultTaskCategory(defaults.defaultTaskCategory);
    setDefaultTaskPriority(defaults.defaultTaskPriority);
    setDefaultTaskDueTime(defaults.defaultTaskDueTime);
    setDueSoonWarningDays(String(defaults.dueSoonWarningDays));
    setRequireReturnReason(defaults.requireReturnReason);
    setAllowMultiLevelApproval(defaults.allowMultiLevelApproval);
    setScoringEnabled(defaultScoring.enabled);
    setCompletionWeight(String(defaultScoring.completionWeight));
    setOnTimeWeight(String(defaultScoring.onTimeWeight));
    setVerificationWeight(String(defaultScoring.verificationWeight));
    setEarlyWeight(String(defaultScoring.earlyWeight));
    setOverduePenalty(String(defaultScoring.overduePenalty));
    setReworkPenalty(String(defaultScoring.reworkPenalty));
    setForgotPasswordEnabled(defaults.forgotPasswordEnabled ?? true);
    setEmployeePasswordChangeEnabled(defaults.employeePasswordChangeEnabled ?? true);
    setMaxFailedLoginAttempts(String(defaults.maxFailedLoginAttempts ?? 5));
    setLockoutMinutes(String(defaults.lockoutMinutes ?? 15));
    setErrors({});
    onResetSettings();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            Administration
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            System Settings
          </h2>
          <p className="mt-1 text-sm text-sage-700">
            {isSupabaseClientEnabled()
              ? 'Configure workspace defaults for company labels, task creation, reminders, and approval rules synced to Supabase.'
              : 'Configure local demonstration defaults for company labels, task creation, reminders, and approval rules.'}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={handleResetClick}
        >
          Reset Defaults
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sage-500/80 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>
          {isSupabaseClientEnabled() ? (
            <>
              <span className="font-semibold text-sage-900">Supabase global settings:</span> Global
              system settings sync to Supabase under RLS, while display/language preferences stay
              per browser. Last updated: <span className="font-mono">{settings.updatedAt}</span> by{' '}
              {settings.updatedBy}.
            </>
          ) : (
            <>
              <span className="font-semibold text-sage-900">Local preference store:</span> Settings
              persist in browser <span className="font-mono">LocalStorage</span> and apply to this
              device only. Last updated: <span className="font-mono">{settings.updatedAt}</span> by{' '}
              {settings.updatedBy}.
            </>
          )}
        </p>
      </div>

      <AdminSubNav activeRouteId="admin-settings" onNavigate={onNavigate} />

      {/* Instant Bilingual Language Preference (applies immediately without saving or reloading) */}
      <Surface className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-sage-900">
              {t('settings.languageCardTitle')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              {t('settings.languageCardSubtitle')}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
            <span className="text-[11px] font-semibold text-sage-700">
              {t('settings.languagePreferenceLabel')}
            </span>
            <LanguageSwitcher variant="light" size="md" />
          </div>
        </div>
        <p className="mt-3 border-t border-sage-300 pt-2.5 text-[11px] text-sage-700">
          {t('settings.languageScopeNote')} <span className="font-medium text-sage-800">{t('settings.languageSavedHint')}</span>
        </p>
      </Surface>

      {userPrefs && onUpdateUserPrefs && (
        <PersonalPreferencesPanel
          prefs={userPrefs}
          onChange={onUpdateUserPrefs}
          showLanguageSwitcher={false}
          embedded
        />
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Identity */}
        <Surface className="p-5">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Company &amp; Application Identity
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Display labels used across the workspace. The supplied company logo is preserved
            separately.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-company-name"
                className="block text-xs font-semibold text-sage-800"
              >
                Company Name
              </label>
              <input
                id="setting-company-name"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              {errors.companyName && (
                <p className="mt-1 text-xs text-status-danger">{errors.companyName}</p>
              )}
            </div>
            <div>
              <label
                htmlFor="setting-app-title"
                className="block text-xs font-semibold text-sage-800"
              >
                Application Title
              </label>
              <input
                id="setting-app-title"
                type="text"
                value={appTitle}
                onChange={(e) => setAppTitle(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              {errors.appTitle && (
                <p className="mt-1 text-xs text-status-danger">{errors.appTitle}</p>
              )}
            </div>
          </div>
        </Surface>

        {/* Task Defaults */}
        <Surface className="p-5">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Task Defaults &amp; Reminders
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Task Category (Daily, Weekly, Monthly, Other) remains strictly separate from Recurrence
            Frequency (None, Daily, Weekly, Monthly, Yearly).
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="setting-default-category"
                className="block text-xs font-semibold text-sage-800"
              >
                Default Category
              </label>
              <select
                id="setting-default-category"
                value={defaultTaskCategory}
                onChange={(e) => setDefaultTaskCategory(e.target.value as TaskCategory)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="setting-default-priority"
                className="block text-xs font-semibold text-sage-800"
              >
                Default Priority
              </label>
              <select
                id="setting-default-priority"
                value={defaultTaskPriority}
                onChange={(e) => setDefaultTaskPriority(e.target.value as TaskPriority)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="setting-due-time"
                className="block text-xs font-semibold text-sage-800"
              >
                Default Due Time
              </label>
              <input
                id="setting-due-time"
                type="time"
                value={defaultTaskDueTime}
                onChange={(e) => setDefaultTaskDueTime(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              {errors.defaultTaskDueTime && (
                <p className="mt-1 text-xs text-status-danger">{errors.defaultTaskDueTime}</p>
              )}
            </div>
            <div>
              <label
                htmlFor="setting-warning-days"
                className="block text-xs font-semibold text-sage-800"
              >
                Due-Soon Warning (Days)
              </label>
              <input
                id="setting-warning-days"
                type="number"
                min={1}
                max={14}
                value={dueSoonWarningDays}
                onChange={(e) => setDueSoonWarningDays(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              {errors.dueSoonWarningDays && (
                <p className="mt-1 text-xs text-status-danger">{errors.dueSoonWarningDays}</p>
              )}
            </div>
          </div>
        </Surface>

        {/* Workflow Rules */}
        <Surface className="p-5">
          <h3 className="font-display text-base font-semibold text-sage-900">
            Workflow &amp; Review Rules
          </h3>
          <div className="mt-3 divide-y divide-sage-500/45">
            <label className="flex cursor-pointer items-start justify-between gap-4 py-3 first:pt-1">
              <div>
                <p className="text-sm font-medium text-sage-900">
                  Require Mandatory Reason When Returning Tasks
                </p>
                <p className="text-xs text-sage-700">
                  Reviewers must enter remarks when returning work or rejecting incomplete tasks.
                </p>
              </div>
              <input
                type="checkbox"
                checked={requireReturnReason}
                onChange={(e) => setRequireReturnReason(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
              />
            </label>
            <label className="flex cursor-pointer items-start justify-between gap-4 py-3 last:pb-1">
              <div>
                <p className="text-sm font-medium text-sage-900">
                  Enable Multi-Level Approval Chains
                </p>
                <p className="text-xs text-sage-700">
                  Allows tasks to pass sequentially through Reviewer, Manager, and Director stages.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowMultiLevelApproval}
                onChange={(e) => setAllowMultiLevelApproval(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
              />
            </label>
          </div>
        </Surface>

        {/* Company Login & Password Policy */}
        <Surface className="p-5" data-testid="admin-auth-policy-settings">
          <h3 className="font-display text-base font-semibold text-sage-900">
            {t('companyAuth.policySectionTitle')}
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            {t('companyAuth.policySectionSubtitle')}
          </p>
          <div className="mt-3 divide-y divide-sage-500/45">
            <label className="flex cursor-pointer items-start justify-between gap-4 py-3 first:pt-1">
              <div>
                <p className="text-sm font-medium text-sage-900">
                  {t('companyAuth.policyForgotLabel')}
                </p>
                <p className="text-xs text-sage-700">
                  {t('companyAuth.policyForgotDesc')}
                </p>
              </div>
              <input
                id="setting-forgot-password-enabled"
                type="checkbox"
                checked={forgotPasswordEnabled}
                onChange={(e) => setForgotPasswordEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
              />
            </label>
            <label className="flex cursor-pointer items-start justify-between gap-4 py-3 last:pb-1">
              <div>
                <p className="text-sm font-medium text-sage-900">
                  {t('companyAuth.policySelfChangeLabel')}
                </p>
                <p className="text-xs text-sage-700">
                  {t('companyAuth.policySelfChangeDesc')}
                </p>
              </div>
              <input
                id="setting-employee-password-change-enabled"
                type="checkbox"
                checked={employeePasswordChangeEnabled}
                onChange={(e) => setEmployeePasswordChangeEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
              />
            </label>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-sage-300/80 pt-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-max-failed-attempts"
                className="block text-xs font-semibold text-sage-800"
              >
                {t('companyAuth.policyMaxAttemptsLabel')}
              </label>
              <input
                id="setting-max-failed-attempts"
                type="number"
                min={3}
                max={20}
                step={1}
                value={maxFailedLoginAttempts}
                onChange={(e) => setMaxFailedLoginAttempts(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              <p className="mt-1 text-[11px] text-sage-700">
                {t('companyAuth.policyMaxAttemptsHint')}
              </p>
              {errors.maxFailedLoginAttempts && (
                <p role="alert" className="mt-1 text-xs font-medium text-status-danger">
                  {errors.maxFailedLoginAttempts}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="setting-lockout-minutes"
                className="block text-xs font-semibold text-sage-800"
              >
                {t('companyAuth.policyLockoutMinutesLabel')}
              </label>
              <input
                id="setting-lockout-minutes"
                type="number"
                min={1}
                max={1440}
                step={1}
                value={lockoutMinutes}
                onChange={(e) => setLockoutMinutes(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              <p className="mt-1 text-[11px] text-sage-700">
                {t('companyAuth.policyLockoutMinutesHint')}
              </p>
              {errors.lockoutMinutes && (
                <p role="alert" className="mt-1 text-xs font-medium text-status-danger">
                  {errors.lockoutMinutes}
                </p>
              )}
            </div>
          </div>
        </Surface>

        {/* Performance Scoring Rules */}
        <Surface className="p-5" data-testid="admin-scoring-settings">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-sage-900">
                Performance Scoring &amp; Appraisal Weights
              </h3>
              <p className="mt-0.5 text-xs text-sage-700">
                Configure how weighted performance scores (0–100) are calculated across My,
                Employee, Department, and Company Performance views.
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center rounded-md px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                liveWeightSum === 100
                  ? 'bg-dusad-green-100 text-dusad-green-700'
                  : 'bg-status-danger/10 text-status-danger'
              }`}
            >
              Total: {liveWeightSum}%
            </span>
          </div>

          <label className="mt-4 flex cursor-pointer items-start justify-between gap-4 border-y border-sage-300/80 py-3">
            <div>
              <p className="text-sm font-medium text-sage-900">
                Enable Weighted Performance Score
              </p>
              <p className="text-xs text-sage-700">
                When off, Performance screens display task counts and completion rates only.
              </p>
            </div>
            <input
              type="checkbox"
              checked={scoringEnabled}
              onChange={(e) => setScoringEnabled(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 rounded border-sage-500 accent-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
            />
          </label>

          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div>
              <label
                htmlFor="setting-weight-completion"
                className="block text-xs font-semibold text-sage-800"
              >
                Completion Weight (%)
              </label>
              <input
                id="setting-weight-completion"
                type="number"
                min={0}
                max={100}
                value={completionWeight}
                onChange={(e) => setCompletionWeight(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div>
              <label
                htmlFor="setting-weight-ontime"
                className="block text-xs font-semibold text-sage-800"
              >
                On-Time Weight (%)
              </label>
              <input
                id="setting-weight-ontime"
                type="number"
                min={0}
                max={100}
                value={onTimeWeight}
                onChange={(e) => setOnTimeWeight(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div>
              <label
                htmlFor="setting-weight-verification"
                className="block text-xs font-semibold text-sage-800"
              >
                Verified Approval (%)
              </label>
              <input
                id="setting-weight-verification"
                type="number"
                min={0}
                max={100}
                value={verificationWeight}
                onChange={(e) => setVerificationWeight(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div>
              <label
                htmlFor="setting-weight-early"
                className="block text-xs font-semibold text-sage-800"
              >
                Early Completion (%)
              </label>
              <input
                id="setting-weight-early"
                type="number"
                min={0}
                max={100}
                value={earlyWeight}
                onChange={(e) => setEarlyWeight(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </div>
          {errors.scoringWeights && (
            <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
              {errors.scoringWeights}
            </p>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-penalty-overdue"
                className="block text-xs font-semibold text-sage-800"
              >
                Overdue Penalty (pts / task)
              </label>
              <input
                id="setting-penalty-overdue"
                type="number"
                min={0}
                max={25}
                value={overduePenalty}
                onChange={(e) => setOverduePenalty(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
            <div>
              <label
                htmlFor="setting-penalty-rework"
                className="block text-xs font-semibold text-sage-800"
              >
                Returned / Rework Penalty (pts / task)
              </label>
              <input
                id="setting-penalty-rework"
                type="number"
                min={0}
                max={25}
                value={reworkPenalty}
                onChange={(e) => setReworkPenalty(e.target.value)}
                disabled={!scoringEnabled}
                className="mt-1.5 h-10 w-full rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm tabular-nums text-sage-900 disabled:bg-sage-100 disabled:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </div>
          {errors.scoringPenalties && (
            <p role="alert" className="mt-2 text-xs font-medium text-status-danger">
              {errors.scoringPenalties}
            </p>
          )}
          <p className="mt-3 text-[11px] text-sage-700">
            Formula: (Completion × {completionWeight}% + On-Time × {onTimeWeight}% + Verified ×{' '}
            {verificationWeight}% + Early × {earlyWeight}%) − ({overduePenalty} × Overdue +{' '}
            {reworkPenalty} × Returned), clamped to 0–100.
          </p>
        </Surface>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="submit"
            variant="primary"
            icon={<Save className="h-4 w-4" aria-hidden="true" />}
          >
            Save Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
