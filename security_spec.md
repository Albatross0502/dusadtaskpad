# DUSAD TASKPAD — Phase 4 Firestore Security Specification

## 1. Core Data Invariants
1. **Default-Deny Catch-All:** Every unmatched Firestore path is denied (`allow read, write: if false`).
2. **No Custom Token Claims / Zero Spoofing:** Admin authority is verified strictly via `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified bootstrap admin email (`request.auth.token.email == 'hardikgautam.2002@gmail.com' && request.auth.token.email_verified == true`).
3. **No Self-Role Escalation:** Ordinary employees can never create or modify `admins`, `permissionMatrix`, `departmentPermissions`, `role`, `active`, or `departmentId` on their own profile.
4. **Strict PII Isolation:** Employee `email`, `phone`, and `exitReason` live strictly inside `/employees/{employeeId}/private/contact`, readable only by the matching `authUid` owner or an Admin.
5. **Protected Auth Identities:** `/authIdentities/{loginId}` is strictly Admin-only (never readable/listable by regular staff).
6. **Master Gate on Task Subcollections:** Access to `/tasks/{taskId}/{comments|checklists|attachments|history}` requires parent task existence and matching participant or admin status.
7. **Terminal State Locking:** Tasks in `Completed` or `Closed But Incomplete` status cannot be modified by non-admins.
8. **Append-Only Audit Trails:** `activityLogs`, `loginHistory`, `departmentTransfers`, and `/tasks/{taskId}/history` cannot be edited or deleted by ordinary users.
9. **Temporal & Structural Integrity:** All `createdAt` / `updatedAt` timestamps must match `request.time`; all IDs match `^[a-zA-Z0-9_\-]+$` and `size() <= 128`; every string has explicit `.size()` bounds; zero shadow fields (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Shadow Field Injection on Task Create:** `{ ..., isVerified: true, secretFlag: 1 }` → rejected by `hasOnly(...)`.
2. **Role Self-Escalation on Employee Update:** Employee updates own `/employees/{id}` with `{ role: "super_admin" }` → rejected by immutable field guard + action allowlist.
3. **Unverified Admin Email Spoof:** Auth token `{ email: "hardikgautam.2002@gmail.com", email_verified: false }` → rejected by `email_verified == true`.
4. **Cross-Employee PII Read:** Employee A reads `/employees/{empB}/private/contact` → rejected by owner/admin check.
5. **ID Poisoning:** Creating `/tasks/` with a 1,500-char junk ID or spaces/slashes → rejected by `isValidId(taskId)`.
6. **Value Poisoning on Task Status Update:** Assignee updates `{ status: 12345 }` or `{ status: "A".repeat(500) }` → rejected because `isValidTask(incoming())` wraps update.
7. **Creator Spoofing:** Employee A creates task with `{ creatorUid: "employee-B" }` → rejected by `incoming().creatorUid == request.auth.uid`.
8. **Terminal State Re-open by Assignee:** Assignee updates a task already marked `Closed But Incomplete` → rejected by terminal state lock.
9. **Orphan Subcollection Write:** Creating `/tasks/nonexistent-task/comments/c1` → rejected by `exists()` parent gate.
10. **Forged Timestamp:** Creating a task or log with `{ createdAt: "2020-01-01T00:00:00Z" }` → rejected by `incoming().createdAt == request.time`.
11. **Audit Log Tampering:** Non-admin updates or deletes `/activityLogs/{id}` → rejected by append-only rule.
12. **Blanket List Scraping:** Employee A calls `list` on `/tasks` without matching `creatorUid`/`assigneeUid`/`reviewerUid` → rejected because `allow list` enforces `resource.data` predicates.
