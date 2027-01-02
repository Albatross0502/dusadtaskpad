# DUSAD TASKPAD — Phase 3 Final Backend Architecture

**Status:** Proposal awaiting owner approval (no code, Firebase, or hosting changes made yet).  
**Target Scale:** 150 employees initially → 500 employees future · 1,000 tasks/day · Non-technical administrator · Zero SQL management required.  
**Website Preservation:** Existing Cloudflare Worker URL (`https://dusadtaskopad.hardikgautam-2002.workers.dev`), all 51 screens, 13 navigation groups, 6 roles, 32 departments, bilingual EN/HI UI, and `Closed But Incomplete` workflow remain intact.

---

## 1. High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    EMPLOYEES & SUPER ADMIN (Desktop / Mobile PWA)       │
│        Existing React 19 + Vite UI (51 screens · EN/HI · Cloudflare)    │
└───────────────────┬───────────────────────────────────────┬─────────────┘
                    │ HTTPS (public assets + /api/*)        │ Authenticated
                    ▼                                       │ client SDK
┌──────────────────────────────────────────────┐            │ (strictly
│  CLOUDFLARE WORKERS (Existing Hosting)       │            │  guarded by
│  https://dusadtaskopad.hardikgautam-2002     │            │  Firestore
│  .workers.dev                                │            │  Rules +
│  • Serves compiled SPA (./dist)              │            │  App Check)
│  • API Gateway (/api/*) with CORS, auth      │            │
│    check & input validation                  │            │
│  • Optional Cron Triggers (scheduled jobs)   │            │
└───────────────────┬──────────────────────────┘            │
                    │ Authenticated server-to-server calls  │
                    ▼                                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        FIREBASE (Authoritative Backend)                 │
│  ┌──────────────────────┐  ┌────────────────────────┐  ┌─────────────┐  │
│  │ Firebase Auth        │  │ Cloud Firestore        │  │ App Check   │  │
│  │ Company Login ID     │  │ SINGLE SOURCE OF TRUTH │  │ Abuse / bot │  │
│  │ mapped server-side   │  │ • Security Rules       │  │ protection  │  │
│  │ + Custom Role Claims │  │ • Real-time listeners  │  └─────────────┘  │
│  └──────────────────────┘  │ • Soft-delete / Trash  │                   │
│                            │ • Append-only audits   │                   │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Firebase Cloud Functions (Server-Side Protected Logic & Jobs)    │   │
│  │ • Account creation, reset, lock/unlock, session revocation       │   │
│  │ • Permission enforcement & department transfer rules             │   │
│  │ • Recurring task generator & approval escalation scheduler       │   │
│  │ • Sync queue worker (retries + idempotency + failure tracking)   │   │
│  │ • Notification dispatcher (Gmail + official WhatsApp Business)   │   │
│  │ • Scheduled automated backups + health checks                    │   │
│  └────────────────────┬────────────────────┬────────────────────────┘   │
└───────────────────────┼────────────────────┼────────────────────────────┘
                        │                    │
         Server-side    │                    │ Server-side
         Service Acct   ▼                    ▼ Official APIs only
┌──────────────────────────────────┐  ┌───────────────────────────────────┐
│ GOOGLE WORKSPACE (Company-Owned) │  │ COMMUNICATIONS                    │
│ • Google Sheets                  │  │ • Gmail API (authorised OAuth)    │
│   Synced Admin/Reporting Layer   │  │ • WhatsApp Business Cloud API     │
│   (NOT a competing database)     │  │   (official provider, no bots)    │
│ • Google Drive                   │  │ • Delivery log & retry dashboard  │
│   Official File Storage          │  │   (Asia/Kolkata timestamps)       │
│   (DUSAD TASKPAD/Dept/Category)  │  └───────────────────────────────────┘
│ • Apps Script (minimal optional  │
│   formatting/protection helper)  │
└──────────────────────────────────┘
```

---

## 2. Data Flow Diagrams

### A. Employee Login & Protected Action Flow
```
Employee enters Company Login ID + Password
  → POST /api/auth/company-login (server checks rate limit + lock status)
  → Server looks up private `authIdentities/{normalizedLoginId}` → internal Auth email
  → Verifies password against Firebase Auth (never checks plaintext passwords)
  → Records login event in `loginHistory` (success/failure/device, never password)
  → Issues Firebase session token with verified role & department claims
  → Every subsequent read/write checks BOTH Firestore Security Rules AND server logic
```

### B. Employee & Task Synchronisation (Website → Firestore → Google Sheets)
```
Admin creates/edits employee (or task updates)
  → Authenticated server validates input + unique Employee ID / Login ID / Task ID
  → Writes atomically to Firestore (AUTHORITATIVE RECORD)
  → Enqueues job in `syncQueue` (idempotency key = recordId + updatedAt)
  → Sync worker updates matching row in Google Sheet using permanent Employee ID / Task ID
     (Asia/Kolkata timestamp · never relies solely on row numbers)
  → On API failure: marks `pending_retry`, retries with backoff, shows error & Manual Retry
     button in Admin Health Monitor — never silently drops data or creates duplicates.
```

### C. Deletion Safety Rules (One-Way Protection)
```
Delete row in Google Sheet   ──✕──  Does NOT delete employee/task in Firestore
Delete column / whole Sheet  ──✕──  Does NOT delete Firestore fields or records
Delete/archive in Website    ────▶  Soft-deletes in Firestore (moves to Recycle Bin)
                                    + marks archived/trashed in Sheet & Drive
                                    + logs who deleted & when (recoverable)
Permanent Delete             ────▶  Restricted to authorised Super Admin / Director only,
                                    after confirmation & retention policy check.
```

### D. File Upload & Download Flow (Google Drive)
```
User attaches file (PDF/Excel/Word/Image, up to 25 MiB)
  → Server verifies role & task access + file type/size
  → Uploads via service account to private company Google Drive folder:
       DUSAD TASKPAD / <Department> / <Category or Task ID> / <attachmentId>-<name>
  → Stores Drive file ID, folder path, size, MIME, uploader in Firestore `attachments`
  → Zero public sharing links; downloads stream securely through authenticated endpoint
  → Removing attachment moves record to Recycle Bin + trashes file in Drive (fixes Phase 1 bug)
```

---

## 3. Service Responsibility & Data Ownership Table

| Data / Function | Authoritative Owner | Supporting Services | Never Allowed |
| --- | --- | --- | --- |
| Employee profiles, departments, sub-departments | **Firestore** | Google Sheets (read/sync mirror) | Sheet edits overwriting roles or deleting accounts |
| Authentication, passwords, session revocation | **Firebase Auth** | Cloud Functions / Worker API | Storing/sending passwords in frontend or audit logs |
| Tasks, subtasks, approvals, `Closed But Incomplete`, comments | **Firestore** | Google Sheets (reporting summary) | Skipping backend permission/transition checks |
| Roles (6) & Permissions (12 + dept overrides) | **Firestore** + Auth Claims | Security Rules + Server API | Relying on hidden UI buttons alone |
| Files, PDFs, Excel workbooks, images | **Google Drive** | Firestore (file metadata & links) | Storing large files in `localStorage`/Firestore or public URLs |
| Admin Employee Register & reporting exports | **Google Sheets** (mirror) | Sync worker + Apps Script (format) | Competing as an independent database |
| Gmail & WhatsApp notifications | **Cloud Functions** queue | Gmail API + WhatsApp Cloud API | Unofficial WhatsApp automation or duplicate sends |
| Audit logs, login history, sync errors, backups | **Firestore** (append-only) + Cloud Backup | Admin Health Monitor UI | Client-side edit/delete of historical logs |
| Website hosting, routing, public URL | **Cloudflare Workers** | `./dist` static build + `/api/*` | Replacing existing public URL without approval |
| Local UI preferences (theme, language, menu mode) | Browser `localStorage` | — | Storing authoritative company records in browser |

---

## 4. Planned Firestore Collections (Overview for Phase 4)

All records use **permanent IDs** (matching existing IDs during Phase 15 migration) and soft-delete flags (`archived`, `deletedAt`, `deletedById`, `restoreUntil`) — no silent permanent deletes:

- `departments`, `subDepartments`, `departmentTransfers` *(keeps all 32 existing dept entries verbatim)*
- `employees` *(Company Login ID, Employee Code, dept, role, status, exit metadata)*
- `authIdentities` *(server-only — never readable from browser)*
- `roles`, `permissionMatrix`, `departmentPermissions` *(exact 6 roles, 12 keys)*
- `tasks` *(with subcollections: `checklists`, `approvalHistory`, `closureHistory`, `fieldHistory`, `comments`, `extensions`, `handovers`, `evidence`, `notes`)*
- `recurringTemplates`, `taskTemplates`
- `attachments` *(Drive file IDs + folder paths)*, `linkedDocuments`
- `notifications`, `notificationLogs` *(Gmail/WhatsApp delivery + retry)*, `notificationTemplates` *(EN/HI)*
- `activityLogs`, `loginHistory` *(append-only server writes — never store passwords)*
- `systemSettings` *(company profile, `Asia/Kolkata`, Maintenance Mode, backup retention, auth policy)*, `calendarConfig`, `escalationRules`, `operationsState` *(Announcements, Policies, Objectives, SLA)*
- `syncQueue` *(idempotent Sheets/Drive/Comms jobs + failure tracking)*, `recycleBin`, `backups`, `importBatches`
- `branches` *(optional empty schema slot for future multi-branch readiness — Phase 32)*

---

## 5. Security Design

1. **Backend-Only Secrets:** All Firebase Admin keys, Google Drive/Sheets service-account keys, Gmail OAuth tokens, and WhatsApp Business tokens live strictly in server-side secret stores (Cloudflare Worker Secrets / Firebase Secret Manager). Zero secrets in frontend code or `VITE_*` variables.
2. **Defense-in-Depth Authorisation:** Every protected read/write passes **3 layers**: (a) UI role visibility, (b) Firestore Security Rules (`request.auth.token.role`, `departmentId`, participant checks), and (c) Server-side validation in Cloud Functions/Worker API.
3. **Zero Privilege Escalation:** Employees cannot edit their own `role`, `departmentId`, `active`, or permission docs. Google Sheets imports **never** auto-apply permission changes or grant `super_admin`/`director` access.
4. **Abuse & Session Protection:** Firebase App Check on web client, server-side rate limiting (durable store — fixing the Phase 0 in-memory isolate limiter risk), automatic lockout on repeated failed logins, and server-side token revocation for deactivated/logged-out employees.
5. **Single Source of API Logic (Fixes Dual Backend Drift):** Consolidate API handlers into one clean server codebase rather than duplicating routes across `src/server/*` and `worker.ts`.
6. **Optional 2FA / Maintenance Mode:** Supports optional two-step verification for Super Admin/Director accounts and server-enforced Maintenance Mode blocking ordinary staff while letting admins work safely.
7. **Audit Integrity:** Append-only `activityLogs` and `loginHistory` written exclusively by backend services; passwords are never logged anywhere.
8. **Company Account Ownership:** Firebase project, Google Drive root folder, Google Sheets register, Gmail/WhatsApp accounts, and Cloudflare Workers must all live under **company-owned accounts** — never a developer's personal account.

### Crucial Security Decision Required Before Phase 5/6: Password Google Sheet
Firebase Authentication uses irreversible one-way password hashing — **it can never retrieve an existing password or an employee-changed password.**

| Option | How It Works | Risk Level | Recommendation |
| --- | --- | --- | --- |
| **Option A — Safe Register (No Plaintext Passwords)** | Google Sheet tracks: `Employee ID`, `Name`, `Login ID`, `Password Status` (`Temporary` / `Changed by Employee` / `Reset Pending`), `Last Updated (Asia/Kolkata)`. Admin resets forgotten passwords in 1 click inside the website and shares a one-time temporary password (forced change at next login). | **Low (Industry Standard)** | **STRONGLY RECOMMENDED** |
| **Option B — Encrypted Recoverable Vault → Sheet** | Website sends newly set/changed password through a KMS-encrypted server vault and writes clear-text password into a restricted Google Sheet. | **CRITICAL** — Sheet leak/mis-share exposes every employee's live password (including Director/Super Admin) and enables full impersonation. | **Not recommended.** Requires your separate explicit written approval acknowledging this risk before Phase 5. |

---

## 6. Estimated Monthly Running Costs (Transparent Planning)

> *Estimates based on typical usage for 150 active employees / ~1,000 tasks per day, scaling to 500 employees. Actual billing depends on exact read/write patterns, attachment sizes, and WhatsApp message counts. **No paid services will be turned on without your approval.***

| Service | Plan Needed | 150 Employees · 1,000 Tasks/Day | 500 Employees · ~3,300 Tasks/Day | Notes |
| --- | --- | --- | --- | --- |
| **Cloudflare Workers & Hosting** | Free (or Paid `$5/mo`) | `$0 – $5 / mo` *(₹0 – ₹420)* | `$5 / mo` *(₹420)* | Preserves existing `dusadtaskopad` URL |
| **Firebase Auth** | Free tier | `$0` | `$0` | Free up to 50,000 monthly active users |
| **Cloud Firestore** | Blaze (pay-as-you-go; free daily quota applies first) | `$0 – $5 / mo` *(₹0 – ₹420)* | `$10 – $25 / mo` *(₹840 – ₹2,100)* | Free: 50K reads, 20K writes, 1 GiB storage/day |
| **Firebase Cloud Functions / Scheduler** | Blaze (requires billing card even inside free tier) | `$0 – $3 / mo` *(₹0 – ₹250)* | `$5 – $12 / mo` *(₹420 – ₹1,000)* | Free: 2M invocations/mo + 3 scheduler jobs |
| **Google Sheets API** | Free | `$0` | `$0` | Standard API quotas easily cover 150–500 staff |
| **Google Drive Storage** | Existing Google account / Workspace | `$0` extra *(or ~₹130–₹650/mo for 100 GB–2 TB)* | Existing company Workspace plan | Depends on total PDFs/images uploaded |
| **Gmail API** | Free (with company Gmail/Workspace) | `$0` | `$0` | Check Workspace daily send limits (500–2,000/day) |
| **WhatsApp Business Cloud API** | Meta pay-per-message | *Variable:* `~₹300 – ₹1,500 / mo` | *Variable:* `~₹1,000 – ₹5,000 / mo` | Depends on Meta India utility-template volume |
| **Automated Backups (Cloud Storage)** | Blaze (tiny compressed exports) | `$0 – $1 / mo` *(₹0 – ₹85)* | `$1 – $3 / mo` *(₹85 – ₹250)* | Recommended daily export + 30-day retention |
| **Estimated Total (excluding WhatsApp usage)** | — | **~$0 – $14 / mo *(₹0 – ₹1,200)*** | **~$21 – $45 / mo *(₹1,750 – ₹3,800)*** | Verify live quotas during Phase 17 load test |

---

## 7. Supabase Retirement Rule
- Existing Supabase project (`wfhfybleqtvfzohswosa`) and all 8 SQL migrations stay **completely intact** throughout Phases 4–33.
- Supabase is only removed in **Phase 34**, after live cutover, verified data counts, passing acceptance tests, and your written sign-off.
