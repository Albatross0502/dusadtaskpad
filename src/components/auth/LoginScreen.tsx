import { useState, type FormEvent } from 'react';
import { AlertCircle, Clock, Eye, EyeOff, LogIn } from 'lucide-react';
import { APP_NAME, APP_SUBTITLE, COMPANY_NAME } from '../../constants/foundation';
import { DEMO_PASSWORD, DEMO_USERS } from '../../constants/demoUsers';
import type { DemoUser } from '../../types/domain';
import {
  authenticateDemoUser,
  validateLoginInputs,
  type LoginValidationErrors,
} from '../../utils/auth';
import { CompanyLogo } from '../ui/CompanyLogo';
import { Button } from '../ui/Button';

interface LoginScreenProps {
  onLoginSuccess: (user: DemoUser, rememberMe: boolean) => void;
  sessionExpired?: boolean;
  onDismissSessionNotice?: () => void;
}

export function LoginScreen({
  onLoginSuccess,
  sessionExpired = false,
  onDismissSessionNotice,
}: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<LoginValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
        setAuthError(result.error ?? 'Unable to sign in with those credentials.');
        return;
      }

      onLoginSuccess(result.user, rememberMe);
    }, 400);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-charcoal-50 lg:grid-cols-12">
      {/* Brand Panel */}
      <aside className="flex flex-col justify-between bg-charcoal-900 px-6 py-8 text-white sm:px-10 lg:col-span-5 lg:px-12 lg:py-12">
        <div>
          <div className="flex items-center gap-4">
            <CompanyLogo size="md" />
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold tracking-wide text-white">
                {APP_NAME}
              </p>
              <p className="text-xs text-charcoal-300">{COMPANY_NAME}</p>
            </div>
          </div>

          <div className="mt-10 lg:mt-16">
            <p className="text-xs font-medium text-brand-gold">
              Frontend Demonstration Environment
            </p>
            <h1 className="mt-3 font-display text-2xl font-semibold leading-tight text-white sm:text-3xl">
              {APP_SUBTITLE}
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-charcoal-300">
              Organise tasks, manage approvals, track department workloads, and review employee
              performance from a single workspace.
            </p>
          </div>
        </div>

        <div className="mt-8 border-t border-white/10 pt-6 lg:mt-12">
          <p className="text-xs font-semibold text-charcoal-200">
            Important Demonstration Notice
          </p>
          <p className="mt-2 text-xs leading-relaxed text-charcoal-400">
            This login simulates role-based navigation inside your browser only. It does not
            provide real password security, server authentication, or cross-device sync.
          </p>
        </div>
      </aside>

      {/* Sign-In Form Area */}
      <main className="flex items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md rounded-xl border border-charcoal-100 bg-white p-6 sm:p-8">
          <div>
            <h2 className="font-display text-xl font-semibold text-charcoal-900">
              Sign in to demonstration workspace
            </h2>
            <p className="mt-1 text-sm text-charcoal-500">
              Use a demo account email and password, or choose a role below to pre-fill credentials.
            </p>
          </div>

          {sessionExpired && (
            <div
              role="status"
              className="mt-5 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
              <div>
                <p className="font-medium">Session expired (demonstration)</p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Your simulated session ended. Sign in again to return to the application shell.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-status-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{authError}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-sm font-medium text-charcoal-900">
                Email / Account ID <span className="text-status-danger">*</span>
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                placeholder="director@dusad-demo.local"
                className={`min-h-11 w-full rounded-lg border bg-white px-3.5 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 transition-colors ${
                  fieldErrors.email
                    ? 'border-status-danger'
                    : 'border-charcoal-200 hover:border-charcoal-300 focus:border-brand-green'
                }`}
              />
              {fieldErrors.email && (
                <p id="login-email-error" role="alert" className="text-xs font-medium text-status-danger">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-password" className="text-sm font-medium text-charcoal-900">
                Password <span className="text-status-danger">*</span>
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  placeholder="Enter demo password (demo123)"
                  className={`min-h-11 w-full rounded-lg border bg-white py-2 pl-3.5 pr-11 text-sm text-charcoal-900 placeholder:text-charcoal-400 transition-colors ${
                    fieldErrors.password
                      ? 'border-status-danger'
                      : 'border-charcoal-200 hover:border-charcoal-300 focus:border-brand-green'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-charcoal-500 hover:text-charcoal-900"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="login-password-error" role="alert" className="text-xs font-medium text-status-danger">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-charcoal-700">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-charcoal-300 accent-brand-green"
                />
                <span>Remember me on this browser</span>
              </label>
            </div>

            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              icon={<LogIn className="h-4 w-4" aria-hidden="true" />}
              className="mt-1 min-h-11 w-full"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          {/* Quick-Fill Demo Role Accounts */}
          <div className="mt-7 border-t border-charcoal-100 pt-5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold text-charcoal-800">
                Quick-Fill Demonstration Roles
              </p>
              <span className="font-mono text-[11px] text-charcoal-500">
                Password: {DEMO_PASSWORD}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO_USERS.map((demoUser) => {
                const isSelected = email.toLowerCase() === demoUser.email.toLowerCase();
                return (
                  <button
                    key={demoUser.id}
                    type="button"
                    onClick={() => handleQuickFill(demoUser)}
                    className={`min-h-10 rounded-lg border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-brand-gold bg-brand-gold-soft text-charcoal-900'
                        : 'border-charcoal-200 bg-charcoal-50/60 text-charcoal-700 hover:border-charcoal-300 hover:bg-charcoal-50'
                    }`}
                  >
                    <p className="truncate text-xs font-semibold text-charcoal-900">
                      {demoUser.roleLabel}
                    </p>
                    <p className="truncate text-[11px] text-charcoal-500">{demoUser.department}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
