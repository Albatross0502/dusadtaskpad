# Phase 5 – Authentication and Employee Accounts Report

**Date:** 2027-01-02  
**Project:** DUSAD TASKPAD (`inlaid-summit-g61wv`)  
**Status:** Complete — awaiting owner approval before Phase 6 (Google Sheets integration)

---

## 1. Required Employee Account Fields (11/11 Covered)

| # | Required Field | Field / Source | Status |
|---|---|---|---|
| 1 | Unique Employee ID | `id` (`EMP-...`) & `employeeCode` | Implemented |
| 2 | Unique Login ID | `loginId` (normalized uppercase, 409 on duplicates, auto-ID generator) | Implemented |
| 3 | Employee Name | `name` (creatable and editable via **Edit Profile & Access**) | Implemented |
| 4 | Department | `departmentId` (+ optional `subDepartment`) | Implemented |
| 5 | Designation | `designation` | Implemented |
| 6 | Role | `role` (strictly validated against the 6 approved company roles) | Implemented |
| 7 | Account Status | `active`, `archived`, `isLocked`, `lockedUntil`, `mustChangePassword` | Implemented |
| 8 | Authentication Reference | `authRef` (`dusad_auth:<employeeId>` opaque non-secret reference; never exposes password hashes or token versions) | Implemented |
| 9 | Account Creation Date | `createdAt` (ISO timestamp, surfaced in admin accounts table) | Implemented |
| 10 | Last Login Date | `lastLoginAt` (updated on sign-in, surfaced in admin accounts table) | Implemented |
| 11 | Password Update Date | `passwordChangedAt` (updated on creation, reset, and self-service change) | Implemented |

---

## 2. Functional & Security Requirements (10/10 Verified)

| # | Requirement | Implementation |
|---|---|---|
| 1 | Super Admin can create employee accounts | `POST /api/admin/accounts/create` + **Create ID & Password** modal with **Auto ID**, **Generate**, and one-time copyable temporary password |
| 2 | Super Admin can edit employee information | `POST /api/admin/accounts/update-access` + **Edit Profile & Access** modal supports `name`, `phone`, `role`, `departmentId`, `subDepartment`, `designation`, and optional contact `email` |
| 3 | Super Admin can activate accounts | `POST /api/admin/accounts/status` (`activate`) |
| 4 | Super Admin can suspend/lock accounts | `POST /api/admin/accounts/status` (`deactivate` / `lock` / `unlock`); immediately revokes active sessions and logs audit reason |
| 5 | Super Admin can reset passwords | `POST /api/admin/accounts/reset-password` with policy validation, confirmation match, forced change option, and optional session revocation |
| 6 | Employees can change their own passwords | `POST /api/auth/change-password`; forced first-login change works without `currentPassword` (rejecting reuse of temporary password); voluntary change requires & verifies `currentPassword` and respects persisted `employeePasswordChangeEnabled` policy |
| 7 | Employees cannot change their own permissions | Self-service endpoints only update password; role/department edits require verified `super_admin`/`director` caller, and only `super_admin` can grant `super_admin` |
| 8 | Employees cannot access another employee's private account info | `GET /api/auth/me` returns only the authenticated caller's own sanitized record (`401` if unauthenticated); `/api/admin/accounts/*` endpoints return `403` to non-admins |
| 9 | Password reset invalidates previous credential & sessions | Replaces salted `scrypt` hash, increments `tokenVersion`, and revokes active in-memory session tokens immediately |
| 10 | Account deletion follows retention & recovery policy | Soft-deactivation / archive (`active: false`, `archived: true`) with employee exit reassignment preserves task history and audit logs instead of destructive deletion |

### Additional Phase 5 Hardening Completed
- **Persisted authentication policy (`GET /api/auth/policy`, `POST /api/admin/auth/policy`):** Stores and enforces `forgotPasswordEnabled`, `employeePasswordChangeEnabled`, `maxFailedLoginAttempts` (clamped 3–20), and `lockoutMinutes` (clamped 1–1440) on the server. Saving or resetting System Settings syncs these values automatically when a live admin session is active.
- **Session termination sync:** `SessionManagementCard` now invokes `POST /api/admin/accounts/revoke-sessions` when a live admin session is active, revoking server-side tokens immediately alongside local session state.
- **Super Admin Gmail gate:** Live Google sign-in remains strictly restricted to verified `hardikgautam.2002@gmail.com` (`@gmail.com`).

---

## 3. Password-Storage Decision & Security Proposal (Option A — Active)

> **Important Disclosure:** The original brief requested a Google Sheet listing clear-text current passwords including employee-changed passwords. **Firebase Authentication does not allow retrieving existing passwords**, and one-way password hashing cannot be reversed. No plaintext passwords are stored, logged, or synced anywhere in this application.

### Current Implemented Design — Option A (Zero Plaintext Passwords)
- Every employee password is stored exclusively as a uniquely salted `scrypt` hash and checked using constant-time comparison (`timingSafeEqual`).
- Newly created or reset passwords are shown **once** inside the admin modal with copy buttons, and employees are prompted to set their own private password on first login.
- Google Sheets register exports include `Employee ID`, `Employee Name`, `Login ID`, **`Password Status`** (`temporary` / `reset_pending` / `changed_by_employee`), and `Last Updated` — **never clear-text passwords**.

### Why Clear-Text / Recoverable Passwords Are Not Implemented Without Explicit Approval
- **Credential theft blast radius:** Any leaked spreadsheet link, compromised Google Drive account, backup copy, or browser download exposes every employee's live password at once.
- **Employee impersonation & audit loss:** If administrators or third parties can read employee-chosen passwords, actions inside the system can no longer be uniquely attributed to the employee.
- **Compliance & password-reuse risk:** Staff often reuse passwords across personal email or banking; exposing clear-text values multiplies external compromise risk.

### Next Decision Required From Owner
- **Keep Option A (Recommended):** Proceed to Phase 6 using `Password Status` in Google Sheets and one-time reset links/temporary passwords when needed.
- **If a recoverable-password vault is still requested:** Explicit written approval and a separate security architecture design (dedicated KMS-encrypted vault, strict dual-access audit logging, and zero spreadsheet plain-text exports) must be approved before building it.

---

## 4. Storage Readiness Note (Dev vs. Production)
- In the AI Studio development environment, server-side accounts and audit logs persist in `.data/auth-store.json` (gitignored, file mode `0600`).
- Before scaling to 150+ staff on serverless/multi-instance hosting (Cloudflare/Cloud Run), migrate this account store to durable cloud-backed storage (Firebase Auth custom claims/IDs or an encrypted Cloud SQL/Firestore admin backend) so sessions and account hashes remain durable across restarts and instances.

---

## 5. Verification Evidence

- **Automated Unit Tests (`npx --yes tsx --test src/utils/*.test.ts`):** **346/346 passed** (11 suites, 0 failed), including new Phase 5 tests for:
  - Editing employee `name` and `phone`
  - Exposing `authRef` and `createdAt` without leaking `passwordHash` or `tokenVersion`
  - `getOwnAccountProfile` restricting profile lookup to the signed-in caller
  - Persisted policy enforcement (`forgotPasswordEnabled`, `employeePasswordChangeEnabled`, custom `maxFailedLoginAttempts`, bounds clamping)
- **Type-Check & Build:** `lint_applet` (`tsc --noEmit`) passed with **0 errors**; `compile_applet` succeeded.
- **Live Server API Checks (`http://localhost:3000`):**
  - `GET /api/auth/policy` → **HTTP 200** (`serverAuthConfigured: true`, policy fields returned)
  - `GET /api/auth/me` (unauthenticated) → **HTTP 401**
  - `POST /api/admin/auth/policy` (unauthenticated) → **HTTP 403**
  - `POST /api/admin/accounts/update-access` (unauthenticated) → **HTTP 403**
- **Browser Check (`playwright-cli` on `#/admin-users` at `1440×900`):**
  - Loaded `"Company Accounts & Access"` with **Create ID & Password** and **Edit** buttons
  - Opened **`Edit Profile & Access — Rajesh Sharma (Demo)`** modal confirming **Full Name**, **Phone**, **Role**, **Department**, **Designation**, and **Contact Email** fields
  - Console: **0 errors, 0 warnings**

---

**STOP:** Phase 5 is complete and ready for your review. Confirm whether to keep **Option A (no plaintext passwords)** and reply **Phase 6** to begin Google Sheets integration.
