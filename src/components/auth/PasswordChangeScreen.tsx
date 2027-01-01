import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, LogOut, X } from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import { changeOwnPassword } from '../../lib/auth/companyAuthClient';
import { validatePasswordPolicy } from '../../utils/companyAuth';
import { Button } from '../ui/Button';
import { CompanyLogo } from '../ui/CompanyLogo';

interface ForcePasswordChangeScreenProps {
  userName: string;
  onSuccess: () => void;
  onSignOut: () => void;
}

export function ForcePasswordChangeScreen({
  userName,
  onSuccess,
  onSignOut,
}: ForcePasswordChangeScreenProps) {
  const { t } = useLanguage();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const check = validatePasswordPolicy(newPassword);
    if (!check.valid) {
      setError(check.error ?? t('companyAuth.passwordMinError'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('companyAuth.passwordsMismatch'));
      return;
    }

    setSubmitting(true);
    const res = await changeOwnPassword({ newPassword });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.message ?? t('companyAuth.changeFailed'));
      return;
    }

    onSuccess();
  }

  return (
    <div className="bg-grad-hero flex min-h-screen items-center justify-center px-4 py-10">
      <div className="surface-card w-full max-w-[460px] overflow-hidden">
        <div className="bg-grad-leaf h-1 w-full" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <CompanyLogo size="sm" />
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-sage-900">{APP_NAME}</p>
              <p className="text-xs text-sage-700">{COMPANY_NAME}</p>
            </div>
          </div>

          <div className="mt-6">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-dusad-green-100 text-dusad-green-700">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-3 font-display text-xl font-semibold text-sage-900">
              {t('companyAuth.forceChangeTitle')}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-sage-700">
              {t('companyAuth.forceChangeBody', { name: userName })}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3.5 py-2.5 text-xs text-status-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="force-new-password" className="text-sm font-medium text-sage-900">
                {t('companyAuth.newPasswordLabel')} <span className="text-status-danger">*</span>
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                  aria-hidden="true"
                />
                <input
                  id="force-new-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  disabled={submitting}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('companyAuth.newPasswordPlaceholder')}
                  className="min-h-11 w-full rounded-lg border border-sage-500 bg-sage-100/60 py-2 pl-10 pr-12 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? t('login.hidePassword') : t('login.showPassword')}
                  className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-sage-700 hover:bg-sage-300/70"
                >
                  {showNew ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-sage-700">{t('companyAuth.passwordHint')}</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="force-confirm-password" className="text-sm font-medium text-sage-900">
                {t('companyAuth.confirmPasswordLabel')} <span className="text-status-danger">*</span>
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                  aria-hidden="true"
                />
                <input
                  id="force-confirm-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  disabled={submitting}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('companyAuth.confirmPasswordPlaceholder')}
                  className="min-h-11 w-full rounded-lg border border-sage-500 bg-sage-100/60 py-2 pl-10 pr-3.5 text-sm text-sage-900 placeholder:text-sage-700/70 focus:border-brand-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" loading={submitting} className="mt-1 min-h-11 w-full">
              {submitting ? t('companyAuth.updatingPassword') : t('companyAuth.saveNewPassword')}
            </Button>

            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 text-xs font-medium text-sage-700 hover:text-status-danger"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('shell.signOut')}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

export function ChangePasswordModal({ open, onClose, onChanged }: ChangePasswordModalProps) {
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  function resetAndClose() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setSuccess(false);
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    if (!currentPassword) {
      setError(t('companyAuth.currentPasswordRequired'));
      return;
    }
    const check = validatePasswordPolicy(newPassword);
    if (!check.valid) {
      setError(check.error ?? t('companyAuth.passwordMinError'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('companyAuth.passwordsMismatch'));
      return;
    }
    if (currentPassword === newPassword) {
      setError(t('companyAuth.samePasswordError'));
      return;
    }

    setSubmitting(true);
    const res = await changeOwnPassword({ currentPassword, newPassword });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.message ?? t('companyAuth.changeFailed'));
      return;
    }

    setSuccess(true);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    onChanged?.();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-modal-title"
    >
      <div className="surface-card w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between border-b border-sage-400/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <h2 id="change-password-modal-title" className="font-display text-base font-semibold text-sage-900">
              {t('companyAuth.changePasswordTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={t('companyAuth.close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-3.5 p-5">
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/70 px-3 py-2 text-xs text-dusad-green-800">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('companyAuth.passwordUpdatedSuccess')}</span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="chg-current-password" className="text-xs font-medium text-sage-900">
              {t('companyAuth.currentPasswordLabel')}
            </label>
            <input
              id="chg-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="chg-new-password" className="text-xs font-medium text-sage-900">
              {t('companyAuth.newPasswordLabel')}
            </label>
            <input
              id="chg-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
            <p className="text-[11px] text-sage-700">{t('companyAuth.passwordHint')}</p>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="chg-confirm-password" className="text-xs font-medium text-sage-900">
              {t('companyAuth.confirmPasswordLabel')}
            </label>
            <input
              id="chg-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="mt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={resetAndClose}>
              {t('companyAuth.close')}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              {submitting ? t('companyAuth.updatingPassword') : t('companyAuth.saveNewPassword')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
