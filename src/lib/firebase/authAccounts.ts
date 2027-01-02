/**
 * Phase 5 — Firebase Authentication & Employee Account Management Service.
 *
 * Approved Security Decision: OPTION A
 * - Zero plaintext passwords stored in Firestore, Google Sheets, or audit logs.
 * - Authorized bootstrap admin email: hardikgautam.2002@gmail.com.
 * - Google Sheet sync jobs carry only: Employee ID, Employee Name, Login ID,
 *   Password Status, and Last Updated (Asia/Kolkata).
 */

import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  isAuthorizedBootstrapAdminEmail,
  normalizeFirebaseLoginId,
  validateEmployeeAccountInput,
  type EmployeeAccountInput,
  type ExistingAccountRef,
  type PasswordStatus,
} from './authAccountsHelpers';
import { auth, db } from './config';
import { OperationType, handleFirestoreError } from './errors';

export {
  AUTHORIZED_BOOTSTRAP_ADMIN_EMAILS,
  EMPLOYEE_REGISTER_HEADERS,
  PASSWORD_STATUS_LABELS,
  buildEmployeeRegisterRow,
  formatAsiaKolkataTimestamp,
  generateTemporaryPassword,
  isAuthorizedBootstrapAdminEmail,
  normalizeFirebaseLoginId,
  validateEmployeeAccountInput,
} from './authAccountsHelpers';

function makeEventId(prefix: string): string {
  const rand = Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, '0');
  return `${prefix}-${Date.now()}-${rand}`;
}

export async function signInWithGoogleAdmin(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  if (!cred.user.emailVerified || !isAuthorizedBootstrapAdminEmail(cred.user.email)) {
    await signOut(auth);
    throw new Error('This Google account is not authorised as a DUSAD TASKPAD Super Admin.');
  }
  return cred.user;
}

export async function signInWithFirebaseEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Creates a Firestore employee profile, isolated private PII contact doc,
 * protected auth identity mapping, activity audit log, and Google Sheets sync job atomically.
 * Never persists any plaintext password.
 */
export async function createEmployeeAccountRecord(params: {
  input: EmployeeAccountInput;
  authUid: string;
  actorUid: string;
  existing?: ExistingAccountRef[];
  passwordStatus?: PasswordStatus;
}): Promise<{ id: string; loginId: string; syncJobId: string }> {
  const check = validateEmployeeAccountInput(params.input, params.existing);
  if (!check.valid) {
    throw new Error(check.errors.join(' '));
  }

  const empId = params.input.id.trim();
  const loginId = check.normalizedLoginId;
  const logId = makeEventId('ACT');
  const syncJobId = makeEventId('SYNC');
  const path = `employees/${empId}`;

  try {
    const existingLogin = await getDoc(doc(db, 'authIdentities', loginId));
    if (existingLogin.exists()) {
      throw new Error(`Login ID "${loginId}" is already registered.`);
    }

    const batch = writeBatch(db);
    const employeeDoc: Record<string, unknown> = {
      id: empId,
      authUid: params.authUid,
      employeeCode: params.input.employeeCode.trim(),
      loginId,
      name: params.input.name.trim(),
      departmentId: params.input.departmentId.trim(),
      role: params.input.role,
      active: true,
      archived: false,
      passwordStatus: params.passwordStatus ?? 'temporary',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.input.subDepartment?.trim()) {
      employeeDoc.subDepartment = params.input.subDepartment.trim();
    }
    if (params.input.designation?.trim()) {
      employeeDoc.designation = params.input.designation.trim();
    }
    if (params.input.managerId?.trim()) {
      employeeDoc.managerId = params.input.managerId.trim();
    }
    if (params.input.teamLeaderId?.trim()) {
      employeeDoc.teamLeaderId = params.input.teamLeaderId.trim();
    }

    batch.set(doc(db, 'employees', empId), employeeDoc);

    const privateContact: Record<string, unknown> = {
      employeeId: empId,
      authUid: params.authUid,
      updatedAt: serverTimestamp(),
    };
    if (params.input.email?.trim()) privateContact.email = params.input.email.trim();
    if (params.input.phone?.trim()) privateContact.phone = params.input.phone.trim();
    batch.set(doc(db, 'employees', empId, 'private', 'contact'), privateContact);

    batch.set(doc(db, 'authIdentities', loginId), {
      loginIdNormalized: loginId,
      employeeId: empId,
      authUid: params.authUid,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'activityLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      departmentId: params.input.departmentId.trim(),
      action: 'employee_account_created',
      targetId: empId,
      detail: `Created employee account ${loginId} with role ${params.input.role}.`,
      source: 'website',
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'syncQueue', syncJobId), {
      id: syncJobId,
      target: 'google_sheets',
      recordId: empId,
      idempotencyKey: `emp-create-${empId}-${Date.now()}`,
      status: 'pending',
      attempts: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { id: empId, loginId, syncJobId };
  } catch (error) {
    if (error instanceof Error && error.message.includes('already registered')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Activate, suspend, or archive (soft-delete) an employee account.
 * Never permanently deletes employee or historical task records.
 */
export async function setEmployeeAccountStatus(params: {
  employeeId: string;
  actorUid: string;
  active: boolean;
  archived?: boolean;
  reason?: string;
  exitDate?: string;
}): Promise<void> {
  const path = `employees/${params.employeeId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'employees', params.employeeId), {
      active: params.active,
      archived: Boolean(params.archived),
      updatedAt: serverTimestamp(),
    });

    if (!params.active && (params.reason?.trim() || params.exitDate?.trim())) {
      const contactUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (params.reason?.trim()) contactUpdate.exitReason = params.reason.trim().slice(0, 300);
      if (params.exitDate?.trim()) contactUpdate.exitDate = params.exitDate.trim().slice(0, 32);
      batch.update(doc(db, 'employees', params.employeeId, 'private', 'contact'), contactUpdate);
    }

    if (params.archived) {
      const binId = makeEventId('BIN');
      batch.set(doc(db, 'recycleBin', binId), {
        id: binId,
        entityType: 'employee',
        originalId: params.employeeId,
        deletedByUid: params.actorUid,
        reason: (params.reason?.trim() || 'Archived via employee exit workflow').slice(0, 500),
        deletedAt: serverTimestamp(),
      });
    }

    const logId = makeEventId('ACT');
    batch.set(doc(db, 'activityLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      action: params.archived
        ? 'employee_archived'
        : params.active
          ? 'employee_activated'
          : 'employee_suspended',
      targetId: params.employeeId,
      detail: (params.reason?.trim() || `Account active=${params.active}, archived=${Boolean(params.archived)}`).slice(0, 1000),
      source: 'website',
      createdAt: serverTimestamp(),
    });

    const syncJobId = makeEventId('SYNC');
    batch.set(doc(db, 'syncQueue', syncJobId), {
      id: syncJobId,
      target: 'google_sheets',
      recordId: params.employeeId,
      idempotencyKey: `emp-status-${params.employeeId}-${Date.now()}`,
      status: 'pending',
      attempts: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Triggers a 1-click Option A password reset:
 * - Sends Firebase password reset email when an email address is provided.
 * - Updates `passwordStatus` to `reset_pending` (zero plaintext passwords saved!).
 * - Logs `password_reset` in `loginHistory` and queues a Google Sheets sync update.
 */
export async function triggerAdminPasswordReset(params: {
  employeeId: string;
  loginId: string;
  email?: string;
  actorUid: string;
}): Promise<{ resetEmailSent: boolean; syncJobId: string }> {
  let resetEmailSent = false;
  if (params.email?.trim()) {
    await sendPasswordResetEmail(auth, params.email.trim());
    resetEmailSent = true;
  }

  const normalizedLogin = normalizeFirebaseLoginId(params.loginId);
  const logId = makeEventId('LOGIN');
  const syncJobId = makeEventId('SYNC');
  const path = `employees/${params.employeeId}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'employees', params.employeeId), {
      passwordStatus: 'reset_pending' satisfies PasswordStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'employees', params.employeeId, 'private', 'contact'), {
      passwordChangedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'loginHistory', logId), {
      id: logId,
      employeeId: params.employeeId,
      loginId: normalizedLogin,
      eventType: 'password_reset',
      success: true,
      reason: resetEmailSent
        ? '1-click reset triggered by admin (reset email sent; no password logged)'
        : '1-click reset status marked by admin (pending temp password delivery)',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'syncQueue', syncJobId), {
      id: syncJobId,
      target: 'google_sheets',
      recordId: params.employeeId,
      idempotencyKey: `emp-reset-${params.employeeId}-${Date.now()}`,
      status: 'pending',
      attempts: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { resetEmailSent, syncJobId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Lets an authenticated employee securely change their own password in Firebase Auth.
 * Never logs or persists the new password anywhere.
 */
export async function changeOwnFirebasePassword(params: {
  employeeId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Sign in required to change your password.');
  }
  if (params.newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long.');
  }
  if (params.currentPassword === params.newPassword) {
    throw new Error('New password must be different from your current password.');
  }

  const credential = EmailAuthProvider.credential(user.email, params.currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, params.newPassword);

  const path = `employees/${params.employeeId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'employees', params.employeeId), {
      passwordStatus: 'changed_by_employee' satisfies PasswordStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
