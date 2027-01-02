import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Shield,
  ShieldAlert,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  adminCreateEmployeeAccount,
  adminResetEmployeePassword,
  adminUpdateAccountAccess,
  adminUpdateAccountStatus,
  fetchNextCompanyLoginId,
} from '../../lib/auth/companyAuthClient';
import { generateTemporaryPassword } from '../../lib/firebase/authAccountsHelpers';
import type { DepartmentRecord, EmployeeRecord, UserRole } from '../../types/domain';
import { ROLE_DISPLAY_LABELS } from '../../utils/activity';
import {
  isAccountCurrentlyLocked,
  normalizeLoginId,
  validateAdminPasswordResetInputs,
  validateCompanyLoginId,
  validatePasswordPolicy,
} from '../../utils/companyAuth';
import { Button } from '../ui/Button';
import { useEscapeKey } from '../ui/Modal';

interface CreateAccountModalProps {
  open: boolean;
  departments: DepartmentRecord[];
  employees: EmployeeRecord[];
  onClose: () => void;
  onCreated: (employee: EmployeeRecord) => void;
}

export function CreateCompanyAccountModal({
  open,
  departments,
  employees,
  onClose,
  onCreated,
}: CreateAccountModalProps) {
  const [loginId, setLoginId] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [confirmInitialPassword, setConfirmInitialPassword] = useState('');
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? '');
  const [designation, setDesignation] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [phone, setPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [managerId, setManagerId] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    loginId: string;
    password: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'all' | 'id' | 'pwd' | null>(null);

  function computeLocalNextLoginId(): string {
    const used = new Set(
      employees.map((e) => normalizeLoginId(e.loginId || e.employeeCode || ''))
    );
    for (let i = 101; i < 9999; i += 1) {
      const candidate = `DUSAD${String(i).padStart(3, '0')}`;
      if (!used.has(candidate)) return candidate;
    }
    return `DUSAD${Date.now().toString().slice(-4)}`;
  }

  async function handleAutoGenerateId() {
    const remote = await fetchNextCompanyLoginId();
    const used = new Set(
      employees.map((e) => normalizeLoginId(e.loginId || e.employeeCode || ''))
    );
    if (remote.ok && remote.nextLoginId && !used.has(normalizeLoginId(remote.nextLoginId))) {
      setLoginId(normalizeLoginId(remote.nextLoginId));
      return;
    }
    setLoginId(computeLocalNextLoginId());
  }

  function handleGeneratePassword() {
    const generated = generateTemporaryPassword(12);
    setInitialPassword(generated);
    setConfirmInitialPassword(generated);
    setShowInitialPassword(true);
    setError(null);
  }

  async function copyText(text: string, field: 'all' | 'id' | 'pwd') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked in restricted browsers — text remains selectable
    }
  }

  function handleClose() {
    setInitialPassword('');
    setConfirmInitialPassword('');
    setShowInitialPassword(false);
    setCreatedCredentials(null);
    setCopiedField(null);
    setError(null);
    onClose();
  }

  useEscapeKey(open && !submitting, handleClose);

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const idCheck = validateCompanyLoginId(loginId);
    if (!idCheck.valid) {
      setError(idCheck.error ?? 'Enter a valid Company Login ID.');
      return;
    }
    const pwdCheck = validatePasswordPolicy(initialPassword);
    if (!pwdCheck.valid) {
      setError(pwdCheck.error ?? 'Enter a valid initial password.');
      return;
    }
    if (confirmInitialPassword !== initialPassword) {
      setError('Initial password and confirm password do not match.');
      return;
    }
    if (!name.trim()) {
      setError('Employee full name is required.');
      return;
    }
    if (!departmentId) {
      setError('Please select a department.');
      return;
    }

    setSubmitting(true);
    const res = await adminCreateEmployeeAccount({
      loginId: idCheck.normalized,
      initialPassword,
      name: name.trim(),
      departmentId,
      designation: designation.trim(),
      role,
      phone: phone.trim(),
      email: contactEmail.trim(),
      managerId: managerId || null,
      mustChangePassword,
    });
    setSubmitting(false);

    if (!res.ok || !res.employee) {
      setError(res.message ?? 'Could not create employee login account.');
      return;
    }

    const issuedLoginId = res.employee.loginId || idCheck.normalized;
    const issuedName = res.employee.name;
    const issuedPassword = initialPassword;

    setLoginId('');
    setInitialPassword('');
    setConfirmInitialPassword('');
    setShowInitialPassword(false);
    setName('');
    setDesignation('');
    setPhone('');
    setContactEmail('');
    setManagerId('');
    setMustChangePassword(true);
    onCreated(res.employee);
    setCreatedCredentials({
      name: issuedName,
      loginId: issuedLoginId,
      password: issuedPassword,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-company-account-title"
    >
      <div className="surface-card max-h-[92vh] w-full max-w-lg overflow-y-auto">
        <div className="flex items-center justify-between border-b border-sage-400/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <h2 id="create-company-account-title" className="font-display text-base font-semibold text-sage-900">
              Create Employee Login Account
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {createdCredentials ? (
          <div className="flex flex-col gap-4 p-5">
            <div className="rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/60 p-4">
              <p className="text-sm font-semibold text-dusad-green-900">
                Account created for {createdCredentials.name}
              </p>
              <p className="mt-1 text-xs text-dusad-green-800">
                Share these one-time credentials with the employee now. For security, the password
                is hashed on the server and will not be shown again after you close this window.
              </p>
              <div className="mt-3 space-y-2 rounded-md border border-sage-400/80 bg-white p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sage-700">Company Login ID</span>
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-sm font-semibold text-sage-900">
                      {createdCredentials.loginId}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(createdCredentials.loginId, 'id')}
                      className="rounded px-1.5 py-0.5 text-[11px] font-medium text-dusad-green-700 hover:bg-sage-100"
                    >
                      {copiedField === 'id' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-sage-200 pt-2">
                  <span className="text-sage-700">Temporary Password</span>
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-sm font-semibold text-sage-900">
                      {createdCredentials.password}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(createdCredentials.password, 'pwd')}
                      className="rounded px-1.5 py-0.5 text-[11px] font-medium text-dusad-green-700 hover:bg-sage-100"
                    >
                      {copiedField === 'pwd' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={copiedField === 'all' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                onClick={() =>
                  void copyText(
                    `DUSAD TASKPAD Login\nLogin ID: ${createdCredentials.loginId}\nTemporary Password: ${createdCredentials.password}`,
                    'all'
                  )
                }
              >
                {copiedField === 'all' ? 'Copied!' : 'Copy Both'}
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={handleClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-3.5 p-5">
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="acc-login-id" className="text-xs font-medium text-sage-900">
                  Company Login ID <span className="text-status-danger">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => void handleAutoGenerateId()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Auto ID
                </button>
              </div>
              <input
                id="acc-login-id"
                type="text"
                value={loginId}
                onChange={(e) => setLoginId(normalizeLoginId(e.target.value))}
                placeholder="e.g. DUSAD101"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 font-mono text-sm uppercase text-sage-900 placeholder:font-sans placeholder:normal-case focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="acc-init-password" className="text-xs font-medium text-sage-900">
                  Initial Password <span className="text-status-danger">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Generate
                </button>
              </div>
              <div className="relative">
                <input
                  id="acc-init-password"
                  type={showInitialPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 pr-10 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
                <button
                  type="button"
                  onClick={() => setShowInitialPassword((v) => !v)}
                  aria-label={showInitialPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-sage-600 hover:text-sage-900"
                >
                  {showInitialPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="acc-confirm-password" className="text-xs font-medium text-sage-900">
              Confirm Initial Password <span className="text-status-danger">*</span>
            </label>
            <input
              id="acc-confirm-password"
              type={showInitialPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmInitialPassword}
              onChange={(e) => setConfirmInitialPassword(e.target.value)}
              placeholder="Re-enter initial password"
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="acc-name" className="text-xs font-medium text-sage-900">
                Full Name <span className="text-status-danger">*</span>
              </label>
              <input
                id="acc-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Employee full name"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="acc-designation" className="text-xs font-medium text-sage-900">
                Designation
              </label>
              <input
                id="acc-designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Coordinator"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="acc-dept" className="text-xs font-medium text-sage-900">
                Department <span className="text-status-danger">*</span>
              </label>
              <select
                id="acc-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="acc-role" className="text-xs font-medium text-sage-900">
                Role <span className="text-status-danger">*</span>
              </label>
              <select
                id="acc-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {(Object.keys(ROLE_DISPLAY_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DISPLAY_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="acc-phone" className="text-xs font-medium text-sage-900">
                Phone (optional)
              </label>
              <input
                id="acc-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Contact number"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="acc-manager" className="text-xs font-medium text-sage-900">
                Reporting Manager (optional)
              </label>
              <select
                id="acc-manager"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                <option value="">None</option>
                {employees.filter((e) => e.active && !e.archived).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="acc-email" className="text-xs font-medium text-sage-900">
              Notification Email (optional — not used for login)
            </label>
            <input
              id="acc-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="Optional email for alerts only"
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs text-sage-800">
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
              className="h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <span>Force password change on first login</span>
          </label>

          <div className="mt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              {submitting ? 'Creating...' : 'Create Account'}
            </Button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

interface ResetPasswordModalProps {
  employee: EmployeeRecord | null;
  onClose: () => void;
  onResetComplete: (
    employeeId: string,
    mustChange: boolean,
    sessionsRevoked?: boolean,
    sessionRevocationNote?: string
  ) => void;
}

export function AdminResetPasswordModal({
  employee,
  onClose,
  onResetComplete,
}: ResetPasswordModalProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mustChange, setMustChange] = useState(true);
  const [revokeSessions, setRevokeSessions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completedPassword, setCompletedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Clear sensitive input whenever the modal opens, closes, or switches employees.
  useEffect(() => {
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setMustChange(true);
    setRevokeSessions(true);
    setError(null);
    setCompletedPassword(null);
    setCopied(false);
  }, [employee?.id]);

  function handleClose() {
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setCompletedPassword(null);
    setCopied(false);
    setError(null);
    onClose();
  }

  function handleGenerateResetPassword() {
    const generated = generateTemporaryPassword(12);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setError(null);
  }

  useEscapeKey(Boolean(employee) && !submitting, handleClose);

  if (!employee) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    setError(null);

    const check = validateAdminPasswordResetInputs({ newPassword, confirmPassword });
    if (!check.valid) {
      setError(check.error ?? 'Enter and confirm a valid new password.');
      return;
    }

    setSubmitting(true);
    const res = await adminResetEmployeePassword({
      employeeId: employee.id,
      newPassword,
      confirmPassword,
      mustChangePassword: mustChange,
      revokeSessions,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(
        res.message ??
          'Could not reset password. Ensure this account exists on the server and you are signed in as Super Admin.'
      );
      return;
    }

    const issuedPwd = newPassword;
    setNewPassword('');
    setConfirmPassword('');
    setCompletedPassword(issuedPwd);
    onResetComplete(employee.id, mustChange, res.sessionsRevoked, res.sessionRevocationNote);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-pwd-modal-title"
    >
      <div className="surface-card max-h-[92vh] w-full max-w-md overflow-y-auto">
        <div className="flex items-center justify-between border-b border-sage-400/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <h2 id="reset-pwd-modal-title" className="font-display text-base font-semibold text-sage-900">
              Reset Password — {employee.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {completedPassword ? (
          <div className="flex flex-col gap-4 p-5">
            <div className="rounded-lg border border-dusad-green-700/30 bg-dusad-green-100/60 p-4">
              <p className="text-sm font-semibold text-dusad-green-900">Password reset saved</p>
              <p className="mt-1 text-xs text-dusad-green-800">
                Share this new temporary password once with{' '}
                <span className="font-semibold">{employee.name}</span>. It is securely hashed and
                never stored in plain text.
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-sage-400/80 bg-white p-3">
                <code className="font-mono text-sm font-semibold text-sage-900">
                  {completedPassword}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(completedPassword);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-dusad-green-700 hover:bg-sage-100"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="primary" size="sm" onClick={handleClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-3.5 p-5">
          <p className="text-xs text-sage-700">
            Login ID:{' '}
            <span className="font-mono font-semibold text-sage-900">
              {employee.loginId || employee.employeeCode}
            </span>
          </p>

          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-dusad-green-700/25 bg-dusad-green-100/60 px-3 py-2 text-xs text-dusad-green-900"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            <span>
              Resets update the server&apos;s salted password hash immediately and can sign out old
              sessions. No plain-text password is ever stored.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="admin-reset-new-pwd" className="text-xs font-medium text-sage-900">
                New Password <span className="text-status-danger">*</span>
              </label>
              <button
                type="button"
                onClick={handleGenerateResetPassword}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Generate
              </button>
            </div>
            <div className="relative">
              <input
                id="admin-reset-new-pwd"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 pr-10 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-sage-600 hover:text-sage-900"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="admin-reset-confirm-pwd" className="text-xs font-medium text-sage-900">
              Confirm New Password <span className="text-status-danger">*</span>
            </label>
            <input
              id="admin-reset-confirm-pwd"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter the new password"
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-800">
            <input
              type="checkbox"
              checked={mustChange}
              onChange={(e) => setMustChange(e.target.checked)}
              className="h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <span>Require employee to change password on next login</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-sage-800">
            <input
              type="checkbox"
              checked={revokeSessions}
              onChange={(e) => setRevokeSessions(e.target.checked)}
              className="h-4 w-4 rounded border-sage-500 accent-brand-green"
            />
            <span>Sign out employee from existing active sessions</span>
          </label>

          <p className="text-[11px] leading-relaxed text-sage-600">
            Passwords are never displayed, emailed, or saved in plain text.
          </p>

          <div className="mt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={submitting}
            >
              {submitting ? 'Saving...' : 'Reset Password'}
            </Button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

interface LockAccountModalProps {
  employee: EmployeeRecord | null;
  onClose: () => void;
  onUpdated: (employee: EmployeeRecord) => void;
}

export function AdminLockAccountModal({
  employee,
  onClose,
  onUpdated,
}: LockAccountModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!employee) return null;

  const locking = !isAccountCurrentlyLocked(employee);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    setError(null);

    setSubmitting(true);
    const res = await adminUpdateAccountStatus({
      employeeId: employee.id,
      action: locking ? 'lock' : 'unlock',
      reason: reason.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.ok || !res.employee) {
      setError(res.message ?? 'Could not update lock status.');
      return;
    }

    setReason('');
    onUpdated(res.employee);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-account-modal-title"
    >
      <div className="surface-card w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between border-b border-sage-400/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-status-danger" aria-hidden="true" />
            <h2 id="lock-account-modal-title" className="font-display text-base font-semibold text-sage-900">
              {locking ? 'Lock Account' : 'Unlock Account'} — {employee.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5 p-5">
          <p className="text-xs leading-relaxed text-sage-700">
            {locking
              ? 'Locking immediately blocks sign-in and database access until an administrator unlocks this account.'
              : 'Unlocking clears the administrative lock and resets failed login attempts so the employee can sign in again.'}
          </p>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="lock-reason-input" className="text-xs font-medium text-sage-900">
              Reason (recorded in audit log)
            </label>
            <input
              id="lock-reason-input"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={locking ? 'e.g. Suspected compromised credentials' : 'e.g. Verified employee identity'}
              className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>

          <div className="mt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={locking ? 'danger' : 'primary'}
              size="sm"
              loading={submitting}
            >
              {submitting ? 'Updating...' : locking ? 'Lock Account' : 'Unlock Account'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditAccessModalProps {
  employee: EmployeeRecord | null;
  departments: DepartmentRecord[];
  currentUserId: string;
  onClose: () => void;
  onUpdated: (employee: EmployeeRecord) => void;
}

export function AdminEditAccessModal({
  employee,
  departments,
  currentUserId,
  onClose,
  onUpdated,
}: EditAccessModalProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [departmentId, setDepartmentId] = useState('');
  const [subDepartment, setSubDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!employee) return;
    setFullName(employee.name ?? '');
    setPhone(employee.phone ?? '');
    setRole(employee.role);
    setDepartmentId(employee.departmentId);
    setSubDepartment(employee.subDepartment ?? '');
    setDesignation(employee.designation ?? '');
    setContactEmail(employee.email ?? '');
    setError(null);
  }, [employee]);

  if (!employee) return null;

  const isSelf = employee.id === currentUserId;
  const selectedDept = departments.find((d) => d.id === departmentId);
  const subDeptOptions = selectedDept?.subDepartments ?? [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    setError(null);

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError('Employee full name is required.');
      return;
    }

    if (isSelf && role !== 'director' && role !== 'super_admin') {
      setError('You cannot remove your own administrator role.');
      return;
    }

    const trimmedEmail = contactEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid optional contact email or leave it blank.');
      return;
    }

    setSubmitting(true);
    const res = await adminUpdateAccountAccess({
      employeeId: employee.id,
      name: trimmedName,
      phone: phone.trim(),
      role,
      departmentId,
      subDepartment: subDepartment.trim() || null,
      designation: designation.trim(),
      email: trimmedEmail,
    });
    setSubmitting(false);

    if (!res.ok || !res.employee) {
      setError(res.message ?? 'Could not update role or department.');
      return;
    }

    onUpdated(res.employee);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dusad-green-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-access-modal-title"
    >
      <div className="surface-card w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-sage-400/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            <h2 id="edit-access-modal-title" className="font-display text-base font-semibold text-sage-900">
              Edit Profile &amp; Access — {employee.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5 p-5">
          <p className="text-xs text-sage-700">
            Login ID:{' '}
            <span className="font-mono font-semibold text-sage-900">
              {employee.loginId || employee.employeeCode}
            </span>{' '}
            (locked once issued; changes are recorded in the audit log).
          </p>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="access-name" className="text-xs font-medium text-sage-900">
                Full Name <span className="text-status-danger">*</span>
              </label>
              <input
                id="access-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="access-phone" className="text-xs font-medium text-sage-900">
                Phone
              </label>
              <input
                id="access-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Optional contact number"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="access-role" className="text-xs font-medium text-sage-900">
                Role
              </label>
              <select
                id="access-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {(Object.keys(ROLE_DISPLAY_LABELS) as UserRole[]).map((r) => (
                  <option
                    key={r}
                    value={r}
                    disabled={isSelf && r !== 'director' && r !== 'super_admin'}
                  >
                    {ROLE_DISPLAY_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="access-dept" className="text-xs font-medium text-sage-900">
                Department
              </label>
              <select
                id="access-dept"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setSubDepartment('');
                }}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            {subDeptOptions.length > 0 && (
              <div className="flex flex-col gap-1">
                <label htmlFor="access-subdept" className="text-xs font-medium text-sage-900">
                  Sub-Department
                </label>
                <select
                  id="access-subdept"
                  value={subDepartment}
                  onChange={(e) => setSubDepartment(e.target.value)}
                  className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                >
                  <option value="">None / General</option>
                  {subDeptOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label htmlFor="access-designation" className="text-xs font-medium text-sage-900">
                Designation
              </label>
              <input
                id="access-designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="access-email" className="text-xs font-medium text-sage-900">
                Contact Email (Optional — notifications only)
              </label>
              <input
                id="access-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="Optional — not used for login"
                className="min-h-10 rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
              />
            </div>
          </div>

          <div className="mt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              {submitting ? 'Saving...' : 'Save Access'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
