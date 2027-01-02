import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  CheckSquare,
  Clock,
  Eye,
  EyeOff,
  IdCard,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { DEMO_USERS, ROLE_SHORT_LABELS } from '../../constants/demoUsers';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  signInWithCompanyId,
  submitForgotPasswordRequest,
} from '../../lib/auth/companyAuthClient';
import {
  signInSuperAdminWithGmail,
  SUPER_ADMIN_GMAIL,
} from '../../lib/firebase/superAdminAuth';
import type { DemoUser, EmployeeRecord } from '../../types/domain';
import { authenticateDemoUser } from '../../utils/auth';
import {
  DEFAULT_COMPANY_AUTH_POLICY,
  PRIMARY_ADMIN_LOGIN_ID,
  normalizeLoginId,
  validateCompanyLoginId,
  type CompanyAuthPolicyConfig,
} from '../../utils/companyAuth';
import { appendFailedLogin } from '../../utils/reliability';
import { Button } from '../ui/Button';
import { CompanyLogo } from '../ui/CompanyLogo';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { ThemeToggle } from '../ui/ThemeToggle';

interface LoginScreenProps {
  onLoginSuccess: (
    user: DemoUser,
    rememberMe: boolean,
    options?: { mustChangePassword?: boolean; employee?: EmployeeRecord }
  ) => void;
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
  const { t } = useLanguage();

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ loginId?: string; password?: string }>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [gmailSubmitting, setGmailSubmitting] = useState(false);

  const [policy] = useState<CompanyAuthPolicyConfig>(DEFAULT_COMPANY_AUTH_POLICY);

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [forgotLoginId, setForgotLoginId] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  async function handleSuperAdminGmailLogin() {
    setAuthError(null);
    if (onDismissSessionNotice) {
      onDismissSessionNotice();
    }
    setGmailSubmitting(true);
    const res = await signInSuperAdminWithGmail();
    setGmailSubmitting(false);
    if (!res.ok || !res.user) {
      const reason = res.error ?? 'Gmail sign-in failed.';
      appendFailedLogin(
        SUPER_ADMIN_GMAIL,
        reason,
        new Date().toISOString().replace('T', ' ').slice(0, 16)
      );
      setAuthError(reason);
      return;
    }
    onLoginSuccess(res.user, true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    if (onDismissSessionNotice) {
      onDismissSessionNotice();
    }

    const trimmedId = loginId.trim();
    if (!trimmedId || !password) {
      setFieldErrors({
        loginId: !trimmedId ? t('companyAuth.loginIdRequired') : undefined,
        password: !password ? t('login.errors.passwordRequired') : undefined,
      });
      return;
    }
    if (normalizeLoginId(trimmedId) === PRIMARY_ADMIN_LOGIN_ID || trimmedId.toLowerCase() === SUPER_ADMIN_GMAIL) {
      setFieldErrors({});
      setAuthError(
        `Super Admin signs in directly with verified Gmail (${SUPER_ADMIN_GMAIL}). Click "Sign In with Gmail (Super Admin)" above, or use Instant Preview Access below to explore the app right now.`
      );
      return;
    }
    setFieldErrors({});
    setSubmitting(true);

    // 1. Try live server-side Company Login ID verification first.
    const liveRes = await signInWithCompanyId(trimmedId, password);
    if (liveRes.ok && liveRes.user) {
      setSubmitting(false);
      onLoginSuccess(liveRes.user, true, {
        mustChangePassword: liveRes.mustChangePassword,
        employee: liveRes.employee,
      });
      return;
    }

    if (
      liveRes.code === 'account_locked' ||
      liveRes.code === 'account_deactivated' ||
      liveRes.code === 'account_temp_locked'
    ) {
      setSubmitting(false);
      const reason = liveRes.message ?? 'Sign-in blocked.';
      appendFailedLogin(
        trimmedId,
        reason,
        new Date().toISOString().replace('T', ' ').slice(0, 16)
      );
      setAuthError(reason);
      return;
    }

    // 2. Fallback to built-in demo credentials when not matched on server.
    const result = authenticateDemoUser(trimmedId, password);
    setSubmitting(false);
    if (result.error || !result.user) {
      const reason =
        liveRes.code === 'invalid_credentials'
          ? liveRes.message ?? t('login.errors.genericSignIn')
          : result.error ?? t('login.errors.genericSignIn');
      appendFailedLogin(
        trimmedId,
        reason,
        new Date().toISOString().replace('T', ' ').slice(0, 16)
      );
      setAuthError(reason);
      return;
    }
    onLoginSuccess(result.user, true);
  }

  function handleInstantPreviewLogin(user: DemoUser) {
    setAuthError(null);
    setFieldErrors({});
    if (onDismissSessionNotice) {
      onDismissSessionNotice();
    }
    onLoginSuccess(user, true);
  }

  async function handleForgotSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    const check = validateCompanyLoginId(forgotLoginId);
    if (!check.valid) {
      setForgotError(check.error ?? t('companyAuth.loginIdRequired'));
      return;
    }

    setForgotSubmitting(true);
    const res = await submitForgotPasswordRequest(check.normalized, forgotNote.trim() || undefined);
    setForgotSubmitting(false);

    if (!res.ok) {
      setForgotError(res.message);
      return;
    }
    setForgotSuccess(res.message);
  }

  return (
    <div className="bg-grad-hero grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Brand Panel — Deep Pine Green (#0F291A) */}
      <aside className="relative flex flex-col justify-between overflow-hidden bg-dusad-green-900 text-[#DCECE1] lg:col-span-5">
        <div className="bg-grad-leaf h-[3px] w-full shrink-0" aria-hidden="true" />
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
                {t('companyAuth.workspaceTag')}
              </p>
              <h1 className="mt-2 font-display text-xl font-semibold leading-tight text-white sm:text-3xl">
                {t('login.subtitle')}
              </h1>
              <p className="mt-2.5 max-w-md text-xs leading-relaxed text-[#DCECE1]/85 sm:mt-3.5 sm:text-sm">
                {t('login.heroDescription')}
              </p>
            </div>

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

          <div className="mt-5 border-t border-white/10 pt-3.5 sm:mt-8 sm:pt-5 lg:mt-12">
            <p className="text-xs font-semibold text-[#DCECE1]">
              {t('companyAuth.securityNoticeTitle')}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#9FC0AA] sm:mt-1.5 sm:text-xs">
              {t('companyAuth.securityNoticeBody')}
            </p>
          </div>
        </div>
      </aside>

      {/* Sign-In Panel — Firebase Gmail (Super Admin) + Instant Preview + Demo/ID Login */}
      <main className="flex items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12 lg:py-10">
        <div className="surface-card w-full max-w-[448px] overflow-hidden">
          <div className="bg-grad-leaf h-1 w-full" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            {mode === 'login' ? (
              <>
                <div>
                  <h2 className="font-display text-xl font-semibold text-sage-900 sm:text-[22px]">
                    {t('companyAuth.loginTitle')}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-sage-700">
                    {t('companyAuth.loginSubtitle')}
                  </p>
                </div>

                <div className="mt-5 rounded-xl border border-brand-green/30 bg-dusad-green-100/45 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-800">
                    Super Admin Gmail Access (@gmail.com only)
                  </p>
                  <button
                    type="button"
                    data-testid="super-admin-gmail-login-btn"
                    disabled={gmailSubmitting || submitting}
                    onClick={() => void handleSuperAdminGmailLogin()}
                    className="mt-2 flex min-h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-sage-400 bg-white px-4 py-2 text-sm font-semibold text-sage-900 shadow-xs transition-colors hover:border-brand-green/60 hover:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>
                      {gmailSubmitting
                        ? 'Signing in with Gmail...'
                        : 'Sign In with Gmail (Super Admin)'}
                    </span>
                  </button>
                  <p className="mt-1.5 text-[11px] leading-snug text-sage-700">
                    Direct full-access login strictly for verified{' '}
                    <span className="font-mono font-semibold text-sage-900">
                      {SUPER_ADMIN_GMAIL}
                    </span>
                    .
                  </p>
                </div>

                {/* Instant Preview Access — lets the owner explore every role immediately */}
                <div className="mt-4 rounded-xl border border-sage-400/80 bg-sage-100/70 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                      Instant Preview Access (Demo Roles)
                    </p>
                    <span className="text-[10px] font-medium text-sage-600">
                      Explore immediately
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-sage-700">
                    Open the workspace right now with local sample data to test any role and feature.
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {[
                      ...DEMO_USERS.filter((u) => u.role === 'super_admin'),
                      ...DEMO_USERS.filter((u) => u.role !== 'super_admin'),
                    ].map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        data-testid={`quick-demo-${user.role}`}
                        disabled={gmailSubmitting || submitting}
                        onClick={() => handleInstantPreviewLogin(user)}
                        className={`min-h-9 rounded-lg border px-2.5 py-1.5 text-center text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30 disabled:cursor-not-allowed disabled:opacity-60 ${
                          user.role === 'super_admin'
                            ? 'border-brand-green/50 bg-brand-green text-white hover:bg-brand-green-hover'
                            : 'border-sage-400 bg-white text-sage-900 hover:border-brand-green/50 hover:bg-dusad-green-100/40'
                        }`}
                      >
                        {ROLE_SHORT_LABELS[user.role]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-sage-600">
                  <span className="h-px flex-1 bg-sage-300" aria-hidden="true" />
                  <span>Or Demo Email / Login ID</span>
                  <span className="h-px flex-1 bg-sage-300" aria-hidden="true" />
                </div>

                {sessionExpired && (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-3 rounded-lg border border-dusad-warm-200 bg-dusad-warm-100 px-4 py-3 text-sm text-[#7A3B08]"
                  >
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">{t('companyAuth.sessionExpiredTitle')}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#9E470A]">
                        {t('companyAuth.sessionExpiredBody')}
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
                        {authError}
                      </p>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleSubmit(e)}
                  noValidate
                  className="mt-6 flex flex-col gap-4"
                >
                  {/* Company Login ID */}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="login-company-id" className="text-sm font-medium text-sage-900">
                      {t('companyAuth.loginIdLabel')} <span className="text-status-danger">*</span>
                    </label>
                    <div className="relative">
                      <IdCard
                        className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors ${
                          fieldErrors.loginId ? 'text-status-danger' : 'text-sage-700'
                        }`}
                        aria-hidden="true"
                      />
                      <input
                        id="login-company-id"
                        name="loginId"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={loginId}
                        disabled={submitting}
                        onChange={(e) => {
                          setLoginId(e.target.value);
                          if (fieldErrors.loginId) {
                            setFieldErrors((prev) => ({ ...prev, loginId: undefined }));
                          }
                          if (authError) setAuthError(null);
                        }}
                        aria-invalid={Boolean(fieldErrors.loginId)}
                        aria-describedby={fieldErrors.loginId ? 'login-id-error' : undefined}
                        placeholder={t('companyAuth.loginIdPlaceholder')}
                        className={`min-h-11 w-full rounded-lg border py-2 pl-10 pr-3.5 text-sm text-sage-900 placeholder:text-sage-700/70 placeholder:normal-case placeholder:font-sans placeholder:tracking-normal transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-sage-300/60 disabled:text-sage-700 ${
                          fieldErrors.loginId
                            ? 'border-status-danger bg-status-danger/5 focus:border-status-danger focus:ring-2 focus:ring-status-danger/20'
                            : 'border-sage-500 bg-sage-100/60 hover:border-brand-green/50 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20'
                        }`}
                      />
                    </div>
                    {fieldErrors.loginId && (
                      <p
                        id="login-id-error"
                        role="alert"
                        className="flex items-center gap-1.5 text-xs font-medium text-status-danger"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{fieldErrors.loginId}</span>
                      </p>
                    )}
                  </div>

                  {/* Password */}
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
                          if (authError) setAuthError(null);
                        }}
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                        placeholder={t('companyAuth.passwordPlaceholder')}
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
                        <span>{fieldErrors.password}</span>
                      </p>
                    )}
                  </div>

                  {/* Login Button */}
                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    icon={<LogIn className="h-4 w-4" aria-hidden="true" />}
                    className="mt-2 min-h-11 w-full"
                  >
                    {submitting ? t('login.signingIn') : t('companyAuth.loginButton')}
                  </Button>

                  {/* Forgot Password — shown only when enabled by administrator */}
                  {policy.forgotPasswordEnabled && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setForgotLoginId(loginId);
                          setForgotError(null);
                          setForgotSuccess(null);
                        }}
                        className="text-xs font-medium text-dusad-green-700 hover:underline focus-visible:outline-none focus-visible:underline"
                      >
                        {t('companyAuth.forgotPassword')}
                      </button>
                    </div>
                  )}
                </form>
              </>
            ) : (
              <>
                <div>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-sage-700 hover:text-sage-900"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('companyAuth.backToLogin')}</span>
                  </button>
                  <h2 className="font-display text-xl font-semibold text-sage-900">
                    {t('companyAuth.forgotTitle')}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-sage-700">
                    {t('companyAuth.forgotSubtitle')}
                  </p>
                </div>

                {forgotError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3.5 py-2.5 text-xs text-status-danger"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{forgotError}</span>
                  </div>
                )}

                {forgotSuccess && (
                  <div
                    role="status"
                    className="mt-4 flex items-start gap-2.5 rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/75 px-3.5 py-2.5 text-xs text-dusad-green-800"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{forgotSuccess}</span>
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleForgotSubmit(e)}
                  noValidate
                  className="mt-5 flex flex-col gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="forgot-login-id" className="text-sm font-medium text-sage-900">
                      {t('companyAuth.loginIdLabel')} <span className="text-status-danger">*</span>
                    </label>
                    <input
                      id="forgot-login-id"
                      type="text"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={forgotLoginId}
                      disabled={forgotSubmitting}
                      onChange={(e) => setForgotLoginId(normalizeLoginId(e.target.value))}
                      placeholder={t('companyAuth.loginIdPlaceholder')}
                      className="min-h-11 rounded-lg border border-sage-500 bg-sage-100/60 px-3.5 font-mono text-sm uppercase tracking-wide text-sage-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="forgot-note" className="text-sm font-medium text-sage-900">
                      {t('companyAuth.forgotNoteLabel')}
                    </label>
                    <input
                      id="forgot-note"
                      type="text"
                      maxLength={180}
                      value={forgotNote}
                      disabled={forgotSubmitting}
                      onChange={(e) => setForgotNote(e.target.value)}
                      placeholder={t('companyAuth.forgotNotePlaceholder')}
                      className="min-h-11 rounded-lg border border-sage-500 bg-sage-100/60 px-3.5 text-sm text-sage-900 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    loading={forgotSubmitting}
                    className="min-h-11 w-full"
                  >
                    {forgotSubmitting ? t('companyAuth.sendingRequest') : t('companyAuth.sendResetRequest')}
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
