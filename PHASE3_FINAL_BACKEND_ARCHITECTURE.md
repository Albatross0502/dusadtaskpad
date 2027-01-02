# DUSAD TASKPAD — Phase 3 Final Backend Architecture

**Date:** 2027-01-02  
**Status:** Design Deliverable — Awaiting Owner Approval (no code changes made in Phase 3)  
**Target Capacity:** 150 employees initially (1,000 tasks/day) → 500 employees future scale  
**Firebase Project:** `inlaid-summit-g61wv`  
**Firestore Database:** `ai-studio-dusadtaskpad-e4e9f9a7-2698-4f62-949e-61b3a1dbf562`  
**Authorized Super Admin Gmail:** `hardikgautam.2002@gmail.com` (`@gmail.com` strictly verified)

---

## 1. Architecture Diagram

```text
+-------------------------------------------------------------------------+
|                  EMPLOYEES & SUPER ADMIN (Browser / PWA)                |
|        React 19 + Vite + TypeScript (EN / Hindi · Light / Dark)         |
+------------------------------------+------------------------------------+
                                     | HTTPS + HSTS + Strict Headers
                                     v
+-------------------------------------------------------------------------+
|                 CLOUDFLARE PAGES (Existing Hosting & URL)               |
|  - Serves static SPA bundle, PWA manifest, service worker & icons       |
|  - Security headers from public/_headers (nosniff, HSTS, Referrer)      |
|  - Preserves existing public domain & zero-downtime deployment flow     |
+---------------------+-----------------------------------+---------------+
                      | Authenticated Client SDK          | Bearer Token (HTTPS)
                      | (No privileged admin keys)        v
                      |             +-------------------------------------+
                      |             | PROTECTED SERVER LAYER              |
                      |             | - Dev/Current: Express (server.ts)  |
                      |             | - Production: Cloud Functions (2nd) |
                      |             |   (Auth, Accounts, Bulk Jobs, Sync, |
                      |             |    Drive/Sheets/Gmail/WhatsApp)     |
                      |             +--+-------------+-------------+------+
                      |                |             |             |
                      v                v             v             v
+----------------------------------------+  +--------------+  +-----------+
|           FIREBASE PLATFORM            |  | GOOGLE       |  | MESSAGING |
|  - Cloud Firestore (Authoritative DB)  |  | WORKSPACE    |  | (Optional)|
|    28 collections · 8 composite idx    |  | - Sheets:    |  | - Gmail   |
|  - Firebase Auth (Super Admin Gmail +  |  |   5-col reg. |  |   API     |
|    Company Login ID mapping)           |  |   & reports  |  | - Official|
|  - Firestore Security Rules (Option A) |  | - Drive:     |  |   WhatsApp|
|  - App Check (production bot defense)  |  |   Dept/Task  |  |   Business|
|  - Cloud Logging & Error Reporting     |  |   file store |  |   API     |
|  - Daily Managed Exports (GCS backup)  |  | - Apps Script|  |           |
+----------------------------------------+  |   (optional) |  +-----------+
                                            +--------------+
```

**Core Principle:** No privileged Firebase Admin keys, Google service-account JSONs, SMTP passwords, or WhatsApp tokens ever touch the browser.

---

## 2. Data Flow Diagram

### A. Sign-In & Account Management Flow
1. **Super Admin** signs in via verified Google Gmail (`hardikgautam.2002@gmail.com`). Identity is verified both in `firestore.rules` and server-side via Google Identity Toolkit (`accounts:lookup`).
2. **Employees** sign in with unique **Company Login ID** (e.g., `DUSAD101`) + password:
   - Sent over HTTPS to the protected Auth API (`POST /api/auth/company-login`).
   - Password checked against salted `scrypt` hash (never plain text).
   - Returns short-lived session token (stored in memory, never in `localStorage`) + enforces `mustChangePassword` on first login / after admin reset.
3. **Admin actions** (Create ID & Password, Reset, Lock/Unlock, Activate/Deactivate, Role/Dept Update, Revoke Sessions) run exclusively on the protected server layer, increment `tokenVersion` to cut off old sessions immediately, write audit logs (`loginHistory` / `activityLogs`), and enqueue a `syncQueue` job for Google Sheets.

### B. Task & File Workflow Flow
1. User creates/updates a task → validated by client form + **Firestore Security Rules** (field allowlist, role/department scope, valid status transitions, exact `Closed But Incomplete` status).
2. Binary attachment selected → uploaded through authenticated server/admin Drive client into **`DUSAD TASKPAD/<Department>/<Task ID>/`**.
3. Only **metadata** (`driveFileId`, `name`, `mimeType`, `sizeBytes`, `driveFolderPath`) is saved in Firestore `/tasks/{taskId}/attachments/{attachmentId}` (no large base64 blobs in Firestore!).
4. Task changes append immutable records to `/tasks/{taskId}/history` and `/activityLogs`, create `/notifications` for assignees/reviewers, and queue optional Gmail/WhatsApp jobs in `/notificationLogs`.

### C. Google Sheets Synchronisation Flow (One-Way Mirror + Guarded Admin Reconciliation)
```text
Firestore (Source of Truth)
   │  (Permanent Employee ID / Task ID key — never row number alone)
   ▼
syncQueue (Idempotent job with retry & backoff)
   │
   ▼
Private Google Sheet (Admin-only, Asia/Kolkata timestamps)
   - Employee Register (Option A): Employee ID | Name | Login ID | Password Status | Last Updated
   - Task / Dept Report Tabs: Summary exports & management snapshots
```
- **Deletion safety rule:** Accidentally deleting a row or tab in Google Sheets **never** deletes records from Cloud Firestore. The Admin Panel shows failed/pending sync items in `SyncControlPanel` with manual retry.

---

## 3. Service Responsibility & Data Ownership Table

| Data Type | Authoritative Owner | Mirror / Storage | Who Can Write | Browser Direct Access |
|---|---|---|---|---|
| Employee Profiles (non-PII) | **Firestore** `/employees` | Google Sheets (report) | Super Admin / Director | Scoped Read (Auth) |
| Employee Contact PII (`email`, `phone`, exit reason) | **Firestore** `/employees/{id}/private` | None | Super Admin / Owner | Owner & Admin Only |
| Login IDs & Password Hashes | **Protected Server Auth** (dev `.data/auth-store.json` → prod durable Firebase Auth / Cloud Functions) | None (Option A: zero plaintext) | Super Admin / Server | **Never** |
| Departments, Sub-Dept, Branches | **Firestore** `/departments`, `/subDepartments`, `/branches` | Google Sheets (summary) | Super Admin / Director | Scoped Read |
| Roles & 12-Permission Matrix | **Firestore** `/permissionMatrix`, `/departmentPermissions`, `/admins` | Code defaults (`src/utils/admin.ts`) | Super Admin / Director | Read (Rule-enforced) |
| Tasks, Subtasks, Checklists | **Firestore** `/tasks` & subcollections | Google Sheets (report) | Authorized Role/Dept | Scoped Read/Write |
| Task Comments & History | **Firestore** `/tasks/{id}/comments`, `/history` | None | Authorized Users (History append-only) | Scoped Read/Append |
| File Binaries (PDF, Excel, Images) | **Google Drive** (`DUSAD TASKPAD/<Dept>/<Task ID>`) | None | Server / Verified Drive OAuth | Metadata only in Firestore |
| File Metadata & Linked URLs | **Firestore** `/tasks/{id}/attachments`, `/linkedDocuments` | None | Authorized Uploader | Scoped Read/Write |
| Notifications & Delivery Logs | **Firestore** `/notifications`, `/notificationLogs` | Gmail / WhatsApp APIs | Server / Workflow | Recipient Read |
| Admin Audit & Login History | **Firestore** `/activityLogs`, `/loginHistory` | CSV/Excel export | Server (append-only) | Admin Read Only |
| System Settings & Maintenance Mode | **Firestore** `/systemSettings/global` | None | Super Admin / Director | Read (Settings write: Admin) |
| Sync Queue, Imports, Recycle Bin, Backups | **Firestore** `/syncQueue`, `/importBatches`, `/recycleBin`, `/backups` | GCS Export Bucket (prod) | Server / Admin | Admin Only |
| Public Website Hosting & Assets | **Cloudflare Pages** | GitHub source repo | CI / Deploy pipeline | Public static files |

---

## 4. Security Design

1. **Zero-Claim Role-Based Access Control (RBAC):**
   - Admin privileges verified via `/admins/{uid}` marker docs and strictly verified `hardikgautam.2002@gmail.com` email (`email_verified == true`).
   - Employees cannot edit their own `role`, `departmentId`, `active`, or permissions.
   - Non-`super_admin` callers (including `director`) cannot create or promote any account to `super_admin`.
2. **Credential & Session Security (Option A — Zero Plaintext):**
   - Every password hashed with unique random 16-byte salt + `scrypt` (`timingSafeEqual` comparison).
   - Temporary passwords shown **once** on-screen to the admin to share securely — never stored in Firestore, Sheets, logs, or `localStorage`.
   - Forced password change on first login (`mustChangePassword: true`).
   - Immediate session revocation on logout, password reset, lock, deactivate, or manual terminate.
   - Temporary lockout after repeated failed attempts (`5 attempts / 15 min`, configurable in System Settings).
   - *(Transparency note: Retrieving clear-text current employee passwords for a Google Sheet is impossible with Firebase Auth and unsafe with any auth system; Option A keeps credentials non-retrievable and logs only `Password Status`.)*
3. **Production Hardening Checklist:**
   - Move `accountStore` from local `.data/auth-store.json` to durable **Firebase Auth + Cloud Functions** (or encrypted persistent Cloud SQL/Firestore admin-only store managed solely by Cloud Functions) before 150-staff launch on serverless/Cloudflare.
   - Enable **Firebase App Check** (reCAPTCHA Enterprise) on web client to block automated abuse against Firestore and Functions.
   - Enforce **strict CORS allowlist** (`ALLOWED_ORIGIN` only — never `*`) on all protected APIs.
   - Preserve Cloudflare `public/_headers` (`X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`) and add a strict Content-Security-Policy once external Workspace domains are finalized.
   - Maintain **Firestore Composite Indexes** (all 8 already defined in `firestore.indexes.json`) and bounded `limit()` queries on every collection read.
   - Enforce **soft-delete / Recycle Bin** and **no-permanent-delete** policy for employee history & audit logs.

---

## 5. Estimated Monthly Running Costs (USD — Approximate)

*Estimates assume standard office usage (150 staff initially; 500 staff future target; `Asia/Kolkata` daytime peaks; binary files stored in Google Drive rather than Firestore).*

| Service | Dev / Pilot (≤20 users) | Initial Live (150 staff · ~1,000 tasks/day) | Future Scale (500 staff · ~3,500 tasks/day) |
|---|---:|---:|---:|
| **Cloudflare Pages** (Static SPA + CDN) | **$0** (Free tier) | **$0** (Free tier) | **$0–$20** (Free/Pro optional) |
| **Firebase Auth** (MAU) | **$0** (Free ≤50k MAU) | **$0** (Free ≤50k MAU) | **$0** (Free ≤50k MAU) |
| **Cloud Firestore** (Reads/Writes/Storage) | **$0** (Spark free quota) | **$1–$15** (Blaze pay-as-you-go)* | **$15–$60** (Blaze, with pagination & indexes) |
| **Cloud Functions** (2nd Gen server ops) | **$0** (Free ≤2M invocations) | **$0–$5** | **$5–$20** |
| **Firebase App Check & Monitoring** | **$0** | **$0** | **$0–$10** |
| **GCS Daily Firestore Backup Bucket** | **$0** (manual JSON) | **$1–$3** | **$3–$10** |
| **Google Sheets & Drive** | **$0** (existing Google account) | **Existing Workspace** (~$6–$12/admin seat; files in Shared/company Drive) | **Existing Workspace** (upgrade Drive storage only if needed) |
| **Gmail API Notifications** | **$0** (paused) | **$0** (included in Workspace limits) | **$0–$15** (transactional relay if >2k emails/day) |
| **WhatsApp Business API** (optional) | **$0** (paused) | **~$5–$25** (utility template fees per Meta India rates) | **~$20–$80** (depends on alert volume) |
| **Estimated Total (excluding optional WhatsApp)** | **$0 / month** | **~$2–$23 / month** | **~$23–$120 / month** |

*\*Firestore Blaze plan includes generous daily free quotas (50K reads, 20K writes, 20K deletes/day). Keeping all reads paginated with `limit(50)` and using the 8 composite indexes in `firestore.indexes.json` keeps costs near the bottom of each range.*

---

## 6. Architecture Decision Summary

- **Single Source of Truth:** Cloud Firestore (28 collections mapped in `firebase-blueprint.json`, 8 composite indexes in `firestore.indexes.json`).
- **Reporting Mirror:** Private Google Sheets (Option A 5-column Employee Register + report snapshots; never authoritative for deletions).
- **File Store:** Google Drive folder hierarchy (`DUSAD TASKPAD/<Department>/<Task ID>`); zero binary blobs in Firestore.
- **Hosting:** Existing Cloudflare Pages deployment & public domain preserved unchanged.
- **Admin Simplicity:** Non-technical Super Admin manages everything through DUSAD TASKPAD UI (no SQL, no manual Firestore Console edits).
- **Zero Supabase / Zero SQL:** Completely excluded from final architecture.

---

*Phase 3 Deliverable complete. Awaiting owner approval before proceeding to **Phase 4 – Firebase setup**.*
