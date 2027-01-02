# DUSAD TASKPAD — Phase 16 Security & Privacy Audit Report

**Date:** 2027-01-02  
**Status:** **Completed (Code & Rules Hardened; Live Console Checks Pending Owner Account Switch / Credentials)**  
**Sole Owner / Bootstrap Admin:** `hardikgautam.2002@gmail.com`  
**Gmail Integration:** Remains **PAUSED** until owner completes Google account switch.

---

## 1. Plaintext-Password Register Decision (Separate High-Risk Security Review)

- **Decision Enforced:** **Option A — Zero Plaintext Passwords Anywhere.**
- Verified that `EMPLOYEE_REGISTER_HEADERS` contains strictly 5 columns: `Employee ID | Employee Name | Login ID | Password Status | Last Updated`.
- Restricted Google Sheets access is **not** treated as a security solution for storing passwords. No plaintext passwords exist in Firestore, Google Sheets, backups, audit logs, or the migration engine (`src/utils/supabaseMigration.ts` actively rejects forbidden password keys).

---

## 2. Full 18-Area Security Assessment

| Area | Result | Notes & Remediation |
| --- | --- | --- |
| Authentication | Verified / Action Pending | Server-side identity resolution via private table/collection; Firebase Email/Password toggle still pending in Firebase Console (`inlaid-summit-g61wv`). |
| Authorisation (6 Roles) | **Hardened** | Added `isSuperAdmin()` boundary in `firestore.rules` and `canManageTargetRole()` on server account routes so `director` / normal admins cannot create, reset passwords for, lock, or deactivate `super_admin` or `director` accounts. |
| Firestore Security Rules | **Hardened** | Fixed `Task.status` mismatch from 7 mismatched statuses to the 8 canonical statuses (`Assigned`, `Not Started`, `In Progress`, `Under Review`, `Changes Requested`, `On Hold`, `Closed But Incomplete`, `Completed`); added `active == true` check on `isAdmin()`; locked `/admins`, `/authIdentities`, `/permissionMatrix`, `/departmentPermissions`, and `/systemSettings/global` writes to `isSuperAdmin()`. **Not yet deployed live** (pending owner approval/deployment). |
| Cloud Functions / Express API | **Hardened** | Added per-actor upload rate limiting (30 uploads / 15 min) and `nosniff` + `no-store` middleware on `/api/storage/*`. No Supabase Edge Functions were modified. |
| Google API Access | Verified (Paused) | OAuth access token is kept strictly in JS memory (`workspaceAuth.ts`, never `localStorage`/`sessionStorage`). Gmail OAuth remains paused until owner finishes account switch. |
| Google Drive Permissions | **Hardened** | Scoped to `drive.file`. Upload validates filename sanitization, 25 MB limit, dangerous extensions (`.html`, `.svg`, `.js`, `.exe`, etc.), and MIME allowlist. Proxy downloads now force `attachment` + `application/octet-stream` for non-allowlisted or text MIME types. External `webViewLink` checked with `isSafeHttpUrl` + `rel="noopener noreferrer"`. |
| Google Sheets Permissions | Verified | Header validation rejects tampered columns; formula-injection escaping (`=`, `+`, `-`, `@`) applied to all cells. Sheet sync is one-way (`app → Sheet`) with zero role/permission columns, so unauthorised spreadsheet edits cannot change application permissions. |
| File Upload Security | **Hardened** | Dangerous extensions blocked, MIME checked, rate limit added, download headers hardened. Note: automated antivirus/malware scanning is not yet enabled (explicitly disclosed in UI). |
| Session Management | Verified | Bearer JWT verified server-side; inactive/archived/locked accounts rejected immediately; session revocation supported via RPC/admin action. |
| Password Reset Security | **Hardened** | Option A reset marks `reset_pending` / sends Firebase reset email without logging passwords; server reset enforces min 8 / max 128 chars, confirm match, default `mustChangePassword: true` and `revokeSessions: true`, plus `canManageTargetRole`. |
| Two-Step Verification (2FA/MFA) | **Pending Owner Action** | Not enforced automatically inside preview. Enable MFA on the owner Google account (`hardikgautam.2002@gmail.com`) and Firebase Console before production launch. |
| Audit Logs | Verified | `activityLogs`, `loginHistory`, `departmentTransfers`, and `/tasks/{id}/history` are append-only (`allow update, delete: if false`). |
| Secrets Management | Verified | Zero hardcoded API keys, service-role keys, private keys, or old owner emails (`bpsr501@gmail.com` absent from rules/source). Server secrets read exclusively from `process.env`. |
| API Abuse Protection | **Hardened** | Sliding-window rate limiters protect login (IP + ID), password reset requests, and file uploads. Strict exact-match CORS (never wildcard `*`) on auth/admin routes. |
| Data Exposure & Headers | **Hardened** | Added baseline HTTP headers to `public/_headers` (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`). |
| Cross-Department Access | Verified | Verified via unit tests (`securityAudit.test.ts`): Department Managers cannot access tasks/attachments belonging to other departments. |
| Employee Privacy (PII) | Verified | Employee `email`, `phone`, and `exitReason` live strictly inside `/employees/{id}/private/contact`, readable only by matching `authUid` owner or Admin. Cross-employee task access is blocked. |
| Backup Access | Verified | Source archive SHA-256 verified locally; Firestore `/backups` collection is strictly Admin-only. Live encrypted database export still pending Supabase credentials. |

---

## 3. Mandatory Access-Boundary Tests Executed

1. **Employee accessing another employee's task/info:** Blocked (`canActorAccessTaskRecord` returns `false`; `firestore.rules` restricts `/employees/{id}/private/contact` to owner/admin and `/tasks` to participants/admin).
2. **Department Manager accessing unauthorised departments:** Blocked (`canActorAccessTaskRecord` returns `false` across different `departmentId`).
3. **Normal Admin (`director`) performing Super Admin actions:** Blocked (`canManageTargetRole` returns `false` for `super_admin`/`director` targets; `firestore.rules` restricts `/admins`, `/permissionMatrix`, `/departmentPermissions`, `/authIdentities`, and `/systemSettings/global` writes to `isSuperAdmin()`).
4. **Unauthorised spreadsheet edits altering permissions:** Blocked (strict 5-column header check, zero role/permission columns, one-way sync only, formula escaping).

---

## 4. Dependency Audit Summary (`bun audit`)

- Read-only `bun audit` found **0 critical** and **0 high** issues.
- **4 moderate, 1 low** advisories exist inside **dev/build-time dependencies only** (`glob` under `vite-plugin-pwa > workbox-build`, and `minimatch` under `eslint`, `@firebase/eslint-plugin-security-rules`, and `workbox-build`).
- No runtime production dependency was flagged. Track upgrade of build tooling in pre-launch maintenance (Phase 18/19).

---

## 5. Remaining Risks & Pre-Production Actions Required

1. **Deploy updated `firestore.rules`** to Firebase project `inlaid-summit-g61wv` after reviewing and confirming blueprint alignment (9 remaining subcollection/settings tables noted in Phase 15 should also be added before live data import).
2. **Enable Email/Password Auth & 2FA/MFA** in Firebase Console and on Google account `hardikgautam.2002@gmail.com`.
3. **Live penetration test & cross-role smoke test** across real signed-in Firebase accounts once Phase 15 live data migration runs.
4. **Enable malware scanning** or keep attachment policy warning visible if staff upload untrusted external files.
5. **Rotate any historical credentials** if ever shared outside the server environment before production cutover.
