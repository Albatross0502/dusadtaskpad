import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckSquare,
  Clock,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { DEMO_PASSWORD, DEMO_USERS } from '../../constants/demoUsers';
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoUser } from '../../types/domain';
import {
  authenticateDemoUser,
  validateLoginInputs,
  type LoginValidationErrors,
} from '../../utils/auth';
import { getRoleLabel, translateLoginError } from '../../utils/i18n';
import { appendFailedLogin } from '../../utils/reliability';
import { CompanyLogo } from '../ui/CompanyLogo';
import { Button } from '../ui/Button';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { ThemeToggle } from '../ui/ThemeToggle';

interface LoginScreenProps {
  onLoginSuccess: (user: DemoUser, rememberMe: boolean) => void;
  sessionExpired?: boolean;
  onDismissSessionNotice?: () => void;
}

const CAPABILITY_HIGHLIGHTS = [
  {
    icon: CheckSquare,
    titleKey: 'login.highlight1Title',
    detailKey: 'login.highlight1Detail',
  },
  {
    icon: ShieldCheck,
    titleKey: 'login.highlight2Title',
    detailKey: 'login.highlight2Detail',
  },
  {
    icon: BarChart3,
    titleKey: 'login.highlight3Title',
    detailKey: 'login.highlight3Detail',
  },
];

export function LoginScreen({
  onLoginSuccess,
  sessionExpired = false,
  onDismissSessionNotice,
}: LoginScreenProps) {
  const { language, t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<LoginValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedDemoUser = DEMO_USERS.find(
    (demoUser) => demoUser.email.toLowerCase() === email.trim().toLowerCase()
  );

  function handleQuickFill(user: DemoUser) {
    setEmail(user.email);
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    setAuthError(null);
    if (onDismissSessionNotice) {
      onDismissSessionNotice();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    if (onDismissSessionNotice) {
      onDismissSessionNotice();
    }

    const errors = validateLoginInputs(email, password);
    setFieldErrors(errors);
    if (errors.email || errors.password) {
      return;
    }

    setSubmitting(true);
    window.setTimeout(() => {
      const result = authenticateDemoUser(email, password);
      setSubmitting(false);

      if (result.error || !result.user) {
        const reason = result.error ?? 'Unable to sign in with those credentials.';
        appendFailedLogin(
          email,
          reason,
          new Date().toISOString().replace('T', ' ').slice(0, 16)
        );
        setAuthError(reason);
        return;
      }

      onLoginSuccess(result.user, rememberMe);
    }, 400);
  }

  return (
    <div className="bg-grad-hero grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Brand Panel — Deep Pine Green (#0F291A) */}
      <aside className="relative flex flex-col justify-between overflow-hidden bg-dusad-green-900 text-[#DCECE1] lg:col-span-5">
        <div className="bg-grad-leaf h-[3px] w-full shrink-0" aria-hidden="true" />

        {/* Subtle organic background glow using approved DUSAD greens */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-green/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-brand-lime/10 blur-3xl"
        />

        <div className="relative flex flex-1 flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-12">
          <div>
            {/* Exact Company Logo, Name & Always-Visible EN | हिंदी Switcher */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
                <CompanyLogo size="md" className="shadow-sm" />
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold tracking-wide text-white">
                    {APP_NAME}
                  </p>
                  <p className="text-xs font-medium text-[#9FC0AA]">{COMPANY_NAME}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ThemeToggle variant="dark" compact />
                <LanguageSwitcher variant="dark" size="sm" />
              </div>
            </div>

            <div className="mt-5 sm:mt-8 lg:mt-14">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-lime">
                {t('login.environmentTag')}
              </p>
              <h1 className="mt-2 font-display text-xl font-semibold leading-tight text-white sm:text-3xl">
                {t('login.subtitle')}
              </h1>
              <p className="mt-2.5 max-w-md text-xs leading-relaxed text-[#DCECE1]/85 sm:mt-3.5 sm:text-sm">
                {t('login.heroDescription')}
              </p>
            </div>

            {/* Quiet capability overview (desktop & tablet) */}
            <ul className="mt-8 hidden flex-col gap-4 sm:flex lg:mt-10">
              {CAPABILITY_HIGHLIGHTS.map(({ icon: Icon, titleKey, detailKey }) => (
                <li key={titleKey} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/8 text-brand-lime ring-1 ring-white/10">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">{t(titleKey)}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#9FC0AA]">{t(detailKey)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Honest Demonstration Notice */}
          <div className="mt-5 border-t border-white/10 pt-3.5 sm:mt-8 sm:pt-5 lg:mt-12">
            <p className="text-xs font-semibold text-[#DCECE1]">
              {t('login.noticeTitle')}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#9FC0AA] sm:mt-1.5 sm:text-xs">
              {t('login.noticeBody')}
            </p>
          </div>
        </div>
      </aside>

      {/* Sign-In Form Area */}
      <main className="flex items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12 lg:py-10">
        <div className="surface-card w-full max-w-[468px] overflow-hidden">
          <div className="bg-grad-leaf h-1 w-full" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            <div>
              <h2 className="font-display text-xl font-semibold text-sage-900 sm:text-[22px]">
                {t('login.formTitle')}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-sage-700">
                {t('login.formSubtitle')}
              </p>
            </div>

            {sessionExpired && (
              <div
                role="status"
                className="mt-5 flex items-start gap-3 rounded-lg border border-dusad-warm-200 bg-dusad-warm-100 px-4 py-3 text-sm text-[#7A3B08]"
              >
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">{t('login.sessionExpiredTitle')}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#9E470A]">
                    {t('login.sessionExpiredBody')}
                  </p>
                </div>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-3 rounded-lg border border-status-danger/30 bg-status-danger/8 px-4 py-3 text-sm text-status-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">{t('login.signInFailedTitle')}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-status-danger/90">
                    {translateLoginError(language, authError)}
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
              {/* Email Input */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-email" className="text-sm font-medium text-sage-900">
                  {t('login.emailLabel')} <span className="text-status-danger">*</span>
                </label>
                <div className="relative">
                  <Mail
                    className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors ${
                      fieldErrors.email ? 'text-status-danger' : 'text-sage-700'
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    disabled={submitting}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      }
                      if (authError) {
                        setAuthError(null);
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                    placeholder={t('login.emailPlaceholder')}
                    className={`min-h-11 w-full rounded-lg border py-2 pl-10 pr-3.5 text-sm text-sage-900 placeholder:text-sage-700/70 transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-sage-300/60 disabled:text-sage-700 ${
                      fieldErrors.email
                        ? 'border-status-danger bg-status-danger/5 focus:border-status-danger focus:ring-2 focus:ring-status-danger/20'
                        : 'border-sage-500 bg-sage-100/60 hover:border-brand-green/50 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20'
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p
                    id="login-email-error"
                    role="alert"
                    className="flex items-center gap-1.5 text-xs font-medium text-status-danger"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{translateLoginError(language, fieldErrors.email)}</span>
                  </p>
                )}
              </div>

              {/* Password Input */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-password" className="text-sm font-medium text-sage-900">
                  {t('login.passwordLabel')} <span className="text-status-danger">*</span>
                </label>
                <div className="relative">
                  <Lock
                    className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors ${
                      fieldErrors.password ? 'text-status-danger' : 'text-sage-700'
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    disabled={submitting}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      }
                      if (authError) {
                        setAuthError(null);
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                    placeholder={t('login.passwordPlaceholder', { password: DEMO_PASSWORD })}
                    className={`min-h-11 w-full rounded-lg border py-2 pl-10 pr-12 text-sm text-sage-900 placeholder:text-sage-700/70 transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-sage-300/60 disabled:text-sage-700 ${
                      fieldErrors.password
                        ? 'border-status-danger bg-status-danger/5 focus:border-status-danger focus:ring-2 focus:ring-status-danger/20'
                        : 'border-sage-500 bg-sage-100/60 hover:border-brand-green/50 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-300/70 hover:text-sage-900 disabled:opacity-50"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p
                    id="login-password-error"
                    role="alert"
                    className="flex items-center gap-1.5 text-xs font-medium text-status-danger"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{translateLoginError(language, fieldErrors.password)}</span>
                  </p>
                )}
              </div>

              {/* Remember Me */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-sage-800">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    disabled={submitting}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-sage-500 accent-brand-green"
                  />
                  <span>{t('login.rememberMe')}</span>
                </label>
                <span className="text-[11px] font-medium text-sage-700">
                  {t('login.localDemoOnly')}
                </span>
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                icon={<LogIn className="h-4 w-4" aria-hidden="true" />}
                className="mt-1.5 min-h-11 w-full"
              >
                {submitting ? t('login.signingIn') : t('login.signIn')}
              </Button>
            </form>

            {/* Quick-Fill Demo Role Accounts */}
            <div className="mt-7 border-t border-sage-300 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-sage-900">
                  {t('login.quickFillTitle')}
                </p>
                <span className="rounded-md border border-sage-500 bg-sage-100 px-2 py-0.5 font-mono text-[11px] font-medium text-sage-800">
                  {t('login.passwordChip', { password: DEMO_PASSWORD })}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEMO_USERS.map((demoUser) => {
                  const isSelected = email.trim().toLowerCase() === demoUser.email.toLowerCase();
                  return (
                    <button
                      key={demoUser.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleQuickFill(demoUser)}
                      aria-pressed={isSelected}
                      className={`flex min-h-11 flex-col justify-center rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        isSelected
                          ? 'border-brand-green bg-dusad-green-100/75 text-sage-900'
                          : 'border-sage-500 bg-sage-100/55 text-sage-800 hover:border-brand-green/50 hover:bg-dusad-green-100/35'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <p className="truncate text-xs font-semibold text-sage-900">
                          {getRoleLabel(language, demoUser.role, demoUser.roleLabel)}
                        </p>
                        {isSelected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0 text-brand-green"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-sage-700">{demoUser.department}</p>
                    </button>
                  );
                })}
              </div>

              {selectedDemoUser && (
                <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-dusad-green-700">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('login.selectedPrefix')} <strong>{selectedDemoUser.name}</strong> ({selectedDemoUser.email})
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
