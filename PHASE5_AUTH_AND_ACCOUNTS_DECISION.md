# DUSAD TASKPAD — Phase 5 Authentication & Employee Accounts Decision Record

**Approved Security Option:** **OPTION A — Safe Password Status Register (NO Plaintext Passwords)**  
**Approved By:** Owner (`hardikgautam.2002@gmail.com`)  
**Authorized Super Admin / Sheet-Owner Email:**
- `hardikgautam.2002@gmail.com`

---

## 1. Password Storage Decision (Clearly Documented)
- **Passwords are NEVER stored in plain text** in Firestore, Google Sheets, activity logs, login history, or browser storage.
- Firebase Authentication hashes passwords irreversibly — nobody (including developers or admins) can read back an existing password.
- The private Google Sheet register will contain **exactly 5 columns**:
  1. `Employee ID`
  2. `Employee Name`
  3. `Login ID`
  4. `Password Status` (`Temporary` · `Changed by Employee` · `Reset Pending`)
  5. `Last Updated` (`Asia/Kolkata` timezone)
- **1-Click Admin Reset inside the website:**
  - Super Admin can click **Reset Password** for any employee.
  - System updates `passwordStatus` to `Reset Pending`, records the timestamp in `Asia/Kolkata`, logs a password-free audit event in `loginHistory`, queues a Google Sheets status update, and sends a Firebase password-reset email (or generates a strong 12-character temporary password displayed once on screen — never saved to the database or Sheet).

## 2. All 11 Required Employee Account Fields (Enforced in Firestore + Blueprint)
1. Unique Employee ID (`id` + `employeeCode`)
2. Unique Login ID (`loginId` normalised uppercase, indexed in `/authIdentities/{loginId}`)
3. Employee Name (`name`)
4. Department (`departmentId`, optional `subDepartment`)
5. Designation (`designation`)
6. Role (`director`, `super_admin`, `department_manager`, `team_leader`, `employee`, `reviewer`)
7. Account Status (`active`, `archived`, exit reason/date in isolated private PII doc)
8. Authentication Reference (`authUid`)
9. Account Creation Date (`createdAt`, server timestamp)
10. Last Login Date (`lastLoginAt`, private contact doc)
11. Password Update Date (`passwordChangedAt` + `passwordStatus`)

## 3. Security Rules Enforcement
- `isAdmin()` verifies `request.auth.token.email_verified == true` AND either an `/admins/{uid}` marker document or the approved owner email (`hardikgautam.2002@gmail.com`).
- Employees **cannot** change their own `role`, `departmentId`, `active`, `archived`, or permission docs.
- Employees **cannot** read another employee's `/employees/{id}/private/contact` PII doc.
- Deleting/archiving an employee is **soft-delete only** (adds a record to `recycleBin` and keeps all historical tasks and audit logs intact).

## 4. Required Owner Action Before Live Company Login ID Sign-In
1. Open **Firebase Console** → project `inlaid-summit-g61wv` → **Authentication → Sign-in method**.
2. Turn ON **Email/Password** provider (Google Sign-In is already active).
3. For automatic server-side **forced temporary-password setting** across all 150 employees without email reset links, upgrade to **Firebase Blaze** (in Phase 6/15 under your company Google account) so Cloud Functions can invoke `admin.auth().updateUser(...)`.
