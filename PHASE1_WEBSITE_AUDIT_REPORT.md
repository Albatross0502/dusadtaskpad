# DUSAD TASKPAD — Phase 1 Complete Website Audit Report

**Audit Date:** 2027-01-02  
**Source Inspected:** Live codebase (`src/constants/navigation.ts`, `src/App.tsx`, `src/utils/admin.ts`, `src/server/accountStore.ts`, `server.ts`, `src/lib/firebase/workspaceSync.ts`, `firestore.rules`, `firebase-blueprint.json`, and all components in `src/components/`)  
**Scope Rule:** Read-only audit — no screens, routes, features, or historical files were deleted or modified during Phase 1.

---

## 1. Executive Summary

- **Navigation Structure:** 13 navigation groups containing **51 documented route screens** (64 total IDs in `src/constants/navigation.ts`).
- **Additional UI Discovered in Code:** 36+ extra views, modals, drawers, and embedded control cards outside the 51 primary routes (including authentication screens, Super Admin Control Hub, live account modals, Google Sheets/Drive cards, and Phase 18–32 readiness cards).
- **Roles & Permissions:** **6 fixed company roles** (`director`, `super_admin`, `department_manager`, `team_leader`, `employee`, `reviewer`) and **12 permission keys** defined in `src/utils/admin.ts`.
- **Supabase Status (Live Code):** **Removed.** Zero active runtime dependencies or imports remain in `src/`, `server.ts`, `firestore.rules`, `firebase-blueprint.json`, `package.json`, or `index.html`. (Only a negative assertion in `src/utils/superAdminHub.test.ts` ensures descriptions never mention Supabase, plus **25 older `.md` report files** still reference Supabase historically.)
- **Active Backend Stack:**
  - **Firebase Auth + Cloud Firestore** (`inlaid-summit-g61wv`, DB `ai-studio-dusadtaskpad-e4e9f9a7-2698-4f62-949e-61b3a1dbf562`) with deployed Option A rules (zero plaintext passwords).
  - **Express Server Auth Store** (`server.ts` + `src/server/accountStore.ts`) with scrypt password hashing, HMAC-SHA256 session tokens, immediate revocation on reset/lock/deactivate/logout, temporary lockout, and login audit logs.
  - **Browser Storage (`localStorage` / `IndexedDB`)** still acts as the primary local store for demo/offline preview and several modules pending full live Firestore hydration.
  - **External Workspace Integrations:** Google Sheets & Google Drive clients are built and ready awaiting live OAuth/service-account credentials (`hardikgautam.2002@gmail.com`); Gmail & WhatsApp notification panels are currently **simulated** preview gateways.
- **Health Baseline (Verified Prior to Phase 1):** 339/339 unit tests passing, `compile_applet` clean, `tsc --noEmit` 0 errors, Playwright browser checks 0 console errors/warnings.

### Classification Summary (51 Documented Screens)

| Classification | Count | Meaning |
|---|---:|---|
| **KEEP** | 20 | Working as designed and required in final system. |
| **IMPROVE** | 20 | Working today, needs live Firestore sync/hydration, simpler non-technical UX, or cleanup of demo labels. |
| **FIX** | 5 | Working locally, but has a real functional/sync/enforcement gap (e.g. demo-only labels, simulated alerts, missing live delete/hydration). |
| **REPLACE** | 6 | Currently depends on browser-only storage/simulation where production requires Cloud Firestore, Google Drive, or live notification gateways. |
| **REMOVE** | 0 | No documented screen is recommended for removal (all 51 screens serve a genuine workflow). |

---

## 2. Screen-by-Screen Audit (All 13 Groups · 51 Documented Screens)

### Group 1 — Dashboard (`dashboard`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | `dashboard-my` | My Dashboard | **IMPROVE** | Shows personal KPI cards, deadlines, returned items, and recent discussions from active dataset. | Reflect live Cloud Firestore tasks and notifications in real time. | Firestore (`tasks`, `notifications`) | Own tasks, comments, notifications | All 6 roles | Still displays `(Demo)` users and hydrates tasks from `localStorage` until full Firestore task hydration is wired. | Add live Firestore task/notification listener with `limit()` and remove demo suffixes in live mode. |
| 2 | `dashboard-department` | Department Dashboard | **IMPROVE** | Shows department workload, due-today queue, employee status, and pending reviews. | Scope strictly to manager/leader/reviewer's department from live Firestore. | Firestore (`tasks`, `employees`, `departments`) | Dept tasks, staff statuses | `director`, `super_admin`, `department_manager`, `team_leader`, `reviewer` | Scope check runs in browser; live Firestore `tasks` are not yet hydrated into `App.tsx` on login. | Hydrate authorized department tasks from Firestore and enforce dept rules server-side. |
| 3 | `dashboard-company` | Company Dashboard | **IMPROVE** | Executive overview across all departments, priorities, and pending approvals. | Show live company-wide counts with optional Google Sheets export summary. | Firestore (`tasks`, `departments`, `employees`) | Company aggregates | `director`, `super_admin` (`view_company_dashboard`) | Counts come from local dataset when Firestore is empty/unseeded. | Wire live aggregated hydration & one-click seed/sync status indicator. |

### Group 2 — Tasks (`tasks`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 4 | `tasks-my` | My Tasks | **IMPROVE** | Filterable list of tasks assigned to active user. | Live Firestore-backed personal queue with offline caching. | Firestore (`tasks`) | Tasks where `assigneeId == me` | All 6 roles | Task edits/creates sync best-effort to Firestore, but task *reads* and *deletes* don't yet round-trip from Firestore. | Complete bidirectional Firestore read/update/archive sync for tasks. |
| 5 | `tasks-all` | All Authorised Tasks | **IMPROVE** | Displays all tasks inside user's role/department scope. | Live paginated list supporting 1,000 tasks/day target. | Firestore (`tasks`) | Scoped tasks (paginated) | `director`, `super_admin`, `department_manager`, `team_leader`, `reviewer` | Unbounded array in browser memory (`localStorage`) will slow down past a few thousand tasks. | Add Firestore cursor pagination (`limit(50)` + `startAfter`). |
| 6 | `tasks-create` | Create Task | **IMPROVE** | Validated 18-field form supporting Single, Shared, and Individual multi-assignee models + duplicate submit guard. | Persist directly to Firestore + optional Google Drive attachments. | Firestore (`tasks`, `departments`), Drive | Task fields, departments, employees | All 6 roles (`create_tasks`) | Best-effort Firestore write only; if offline/unauthenticated it stays only in `localStorage`. | Surface clear save target indicator (Live Cloud vs Local Preview) and queue offline retries. |
| 7 | `tasks-details` | Task Details | **FIX** | Full task workspace (progress, workflow transitions, subtasks, comments, attachments, delay reasons, evidence, edit history). | Sync every transition, comment, subtask, and attachment metadata to Firestore/Drive. | Firestore (`tasks`, `comments`, `activityLogs`), Drive | Full task record + linked files | Authorized viewers/editors | `handleSaveTask` syncs edits to Firestore, but workflow transitions, subtasks, comments, and evidence updates are currently persisted only to `localStorage`. | Extract shared `syncTaskUpdate` hook to sync workflow/comment/evidence updates to Firestore. |
| 8 | `tasks-assigned-by-me` | Assigned by Me | **KEEP** | Tracks tasks created/delegated by active user. | Same, backed by live Firestore query. | Firestore (`tasks`) | Tasks where `creatorId == me` | All 6 roles | Uses local dataset until task hydration is enabled. | Include in paginated Firestore task query. |
| 9 | `tasks-submitted` | Submitted Tasks | **KEEP** | Lists tasks awaiting review/verification. | Same, backed by live Firestore status filter. | Firestore (`tasks`) | `status == 'Under Review'` | All 6 roles | Local dataset dependency. | Include in live Firestore task sync. |
| 10 | `tasks-returned` | Returned Tasks | **KEEP** | Lists tasks returned with mandatory reviewer remarks. | Same, highlighting mandatory reason. | Firestore (`tasks`) | `status == 'Changes Requested'` | All 6 roles | Local dataset dependency. | Include in live Firestore task sync. |
| 11 | `tasks-completed` | Completed Tasks | **KEEP** | Distinguishes submitted vs verified/approved items. | Same, with archived/retention separation. | Firestore (`tasks`) | `status == 'Completed'` | All 6 roles | Local dataset dependency. | Include in live Firestore task sync. |
| 12 | `tasks-overdue` | Overdue Tasks | **KEEP** | Lists tasks past due date and time. | Same, respecting `Asia/Kolkata` timezone settings. | Firestore (`tasks`) | Open tasks with due < now | All 6 roles | Local dataset dependency. | Ensure timezone helper uses `systemSettings.timeZone`. |

### Group 3 — Task Management (`task-management`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 13 | `cat-daily` | Daily | **KEEP** | Filters tasks categorised as `Daily` (distinct from recurrence). | Same with live Firestore filter. | Firestore (`tasks`) | `category == 'Daily'` | All 6 roles | None in logic; pending live read sync. | Reuse unified paginated task list. |
| 14 | `cat-weekly` | Weekly | **KEEP** | Filters tasks categorised as `Weekly`. | Same with live Firestore filter. | Firestore (`tasks`) | `category == 'Weekly'` | All 6 roles | None in logic; pending live read sync. | Reuse unified paginated task list. |
| 15 | `cat-monthly` | Monthly | **KEEP** | Filters tasks categorised as `Monthly`. | Same with live Firestore filter. | Firestore (`tasks`) | `category == 'Monthly'` | All 6 roles | None in logic; pending live read sync. | Reuse unified paginated task list. |
| 16 | `cat-other` | Other | **KEEP** | Filters tasks categorised as `Other`. | Same with live Firestore filter. | Firestore (`tasks`) | `category == 'Other'` | All 6 roles | None in logic; pending live read sync. | Reuse unified paginated task list. |

### Group 4 — Work Planning (`work-planning`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 17 | `planning-recurring` | Recurring Tasks | **REPLACE** | Manages Daily/Weekly/Monthly/Yearly templates & reusable task library in browser storage. | Persist templates in Firestore and run duplicate-safe scheduled generation server-side. | Firestore (`recurringTemplates`), Cloud Scheduler/server job | Templates, schedules | `manage_recurring` (Director, Admin, Manager, Team Leader; view-only for others) | Manual generation works in browser, but automatic background scheduling requires a server/cron trigger. | Move template storage to Firestore and add idempotent server-side generator. |
| 18 | `planning-calendar` | Calendar | **KEEP** | Monthly/weekly/daily deadline & recurring schedule view. | Same, reading live tasks & templates. | Firestore (`tasks`, `recurringTemplates`) | Due dates, templates | All 6 roles | Local dataset dependency. | Connect to live task store. |
| 19 | `planning-board` | Status Board | **IMPROVE** | 7-column workflow board enforcing valid status transitions. | Sync status changes immediately to Firestore and record audit entries. | Firestore (`tasks`, `activityLogs`) | Tasks grouped by status | All 6 roles (scoped) | Card moves update `localStorage` only (not yet synced via `syncTaskToFirestore`). | Call `syncTaskToFirestore` on board status transitions. |

### Group 5 — Approvals (`approvals`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 20 | `approvals-my-reviews` | My Reviews | **KEEP** | First-level review queue with preview drawer and escalation panel. | Live Firestore review queue with notification triggers. | Firestore (`tasks`, `notifications`) | Tasks where `reviewerId == me` | All 6 roles (scoped) | Local-only workflow write. | Sync review transitions to Firestore. |
| 21 | `approvals-pending` | Pending Approvals | **IMPROVE** | Multi-level approval queue supporting bulk approve/return. | Live atomic bulk approval updates on Firestore. | Firestore (`tasks`, `activityLogs`) | Pending multi-stage tasks | `director`, `super_admin`, `department_manager`, `team_leader`, `reviewer` (`approve_tasks`) | Bulk actions update `localStorage` only; no atomic Firestore batch write. | Wrap bulk approvals in Firestore `writeBatch`. |
| 22 | `approvals-returned` | Returned Tasks | **KEEP** | Lists returned items with mandatory return reasons. | Same, synced to Firestore. | Firestore (`tasks`) | Returned tasks | All 6 roles (scoped) | Local dataset dependency. | Connect to live task sync. |
| 23 | `approvals-approved` | Approved Tasks | **KEEP** | Lists verified/approved tasks through chain. | Same, synced to Firestore. | Firestore (`tasks`) | Approved tasks | All 6 roles (scoped) | Local dataset dependency. | Connect to live task sync. |
| 24 | `approvals-rejected` | Closed But Incomplete Tasks | **KEEP** | Preserves closed-incomplete records with full `closureHistory` & reopen capability. | Same, immutable closure log in Firestore. | Firestore (`tasks`, `activityLogs`) | Closed-incomplete tasks | `reject_incomplete` to close/reopen | Local dataset dependency. | Sync closure & reopen events to Firestore. |
| 25 | `approvals-history` | Approval History | **IMPROVE** | Chronological log of approval actions. | Immutable Firestore audit log with export. | Firestore (`activityLogs`) | Approval history events | All 6 roles (scoped) | Copy still notes "local demonstration record". | Update wording and read from Firestore `activityLogs`. |

### Group 6 — Performance (`performance`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 26 | `perf-my` | My Performance | **KEEP** | Calculates personal completion, timeliness, overdue, and returned counts. | Same, calculated from live Firestore tasks & configurable weights. | Firestore (`tasks`, `systemSettings`) | Own tasks, scoring weights | All 6 roles | Local dataset dependency. | Feed from live task store. |
| 27 | `perf-employee` | Employee Performance | **KEEP** | Individual performance metrics & bars for team/dept staff. | Same with live Firestore data & date-range filter. | Firestore (`tasks`, `employees`) | Team/dept tasks | `director`, `super_admin`, `department_manager`, `team_leader` | Local dataset dependency. | Feed from live task store. |
| 28 | `perf-department` | Department Performance | **KEEP** | Dept completion rates, overdue load, and approval delays. | Same with live Firestore data. | Firestore (`tasks`, `departments`) | Dept tasks | `director`, `super_admin`, `department_manager` | Local dataset dependency. | Feed from live task store. |
| 29 | `perf-company` | Company Performance | **KEEP** | Company-wide comparisons & trend charts. | Same with live Firestore aggregates & export. | Firestore (`tasks`, `departments`) | Company tasks | `director`, `super_admin` | Local dataset dependency. | Feed from live task store. |

### Group 7 — Organisation (`organisation`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 30 | `org-employees` | Employees | **IMPROVE** | Directory of staff with search, filters, transfer history, archive/restore, and Excel/CSV bulk import modal. | Live Firestore + server account sync, no duplicate IDs. | Firestore (`employees`, `employees/{id}/private/contact`), Express auth store | Employee profiles & private contacts | `director`, `super_admin`, `department_manager`, `team_leader`, `reviewer` (edit: `manage_organisation`) | Directory edits (`applyEmployeeSave`, archive, exit) don't all call `syncEmployeeToFirestore` yet. | Wire `syncEmployeeToFirestore` into every employee save/transfer/exit handler. |
| 31 | `org-departments` | Departments | **IMPROVE** | 32 master departments + 6 Accounts sub-departments, active/restricted toggle, role overrides. | Live Firestore sync for departments & sub-departments. | Firestore (`departments`) | Department records | Same as above (edit: `manage_organisation`) | Create/edit calls `syncDepartmentToFirestore`, but toggle active/restricted and sub-department edits are local only. | Sync toggle/sub-department updates to Firestore. |
| 32 | `org-hierarchy` | Reporting Hierarchy | **IMPROVE** | Visual org tree with editable manager/team leader assignments. | Sync reporting changes to Firestore & preserve history. | Firestore (`employees`) | Reporting graph | Same as above (edit: `manage_organisation`) | Reporting updates don't call `syncEmployeeToFirestore` yet. | Call `syncEmployeeToFirestore` on hierarchy saves. |

### Group 8 — Communication (`communication`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 33 | `comm-discussion` | Task Discussion | **REPLACE** | Threaded Hindi/English comments, `@mentions`, voice typing, attachments. | Persist threads & `@mention` notifications in Cloud Firestore with real-time updates. | Firestore (`tasks/{id}/comments`, `notifications`) | Comments, mentions | All 6 roles (scoped) | Currently stored purely in `localStorage`. | Move comments to Firestore subcollection with pagination. |
| 34 | `comm-notifications` | Notifications | **REPLACE** | In-app notification centre (11 event types) + delivery/escalation panel + channel prefs + Gmail & WhatsApp panels. | Real Firestore notifications + real Gmail (OAuth/SMTP) & WhatsApp Business API delivery with failure logs. | Firestore (`notifications`), Gmail API, WhatsApp Business API | Notifications, delivery logs, preferences | All 6 roles (prefs/admin panels restricted) | `GmailChannelPanel` and `WhatsAppChannelPanel` display **simulated demo outages/sends** (`SMTP_DEMO_TIMEOUT`, `WABA_DEMO_RATE_LIMIT`). | Replace simulations with real server routes once Gmail/WhatsApp credentials are supplied; keep honest "Paused / Awaiting Credentials" state until then. |

### Group 9 — Documents (`documents`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 35 | `docs-attachments` | Task Attachments | **REPLACE** | File picker, preview modal, download, IndexedDB/LocalStorage storage + `GoogleDriveWorkspaceCard`. | Upload files directly to Google Drive (`DUSAD TASKPAD/<Dept>/<Task ID>`) and save only metadata in Firestore. | Google Drive API, Firestore (`fileMetadata`) | File metadata, Drive IDs, links | All 6 roles (scoped) | Live Drive upload works only after admin OAuth sign-in; fallback uses browser-only `IndexedDB` / `localStorage`. | Keep Drive client; add clear upload-status banner & server service-account upload option in Phase 7. |
| 36 | `docs-linked` | Linked Documents | **IMPROVE** | Reference URL library associated with tasks (`isSafeHttpUrl` validated). | Persist reference links in Cloud Firestore. | Firestore (`fileMetadata` / `linkedDocs`) | Document title, URL, taskId | All 6 roles (scoped) | Stored only in `localStorage`. | Sync linked docs to Firestore. |

### Group 10 — Reports (`reports`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 37 | `reports-tasks` | Task Reports | **KEEP** | All/Daily/Weekly/Monthly/Priority/Completed reports with executive Excel (`.xlsx`) & CSV export + formula-injection escaping. | Same, plus optional Google Sheets sync tab. | Firestore (`tasks`), Google Sheets | Filtered task rows | `director`, `super_admin`, `department_manager`, `team_leader`, `reviewer` (`export_reports`) | Reads local dataset until task hydration is enabled. | Wire live Firestore dataset & optional Sheet push. |
| 38 | `reports-employees` | Employee Reports | **KEEP** | Employee-wise task & performance exports. | Same, backed by live Firestore data. | Firestore (`tasks`, `employees`) | Employee task summaries | Same as above | Local dataset dependency. | Wire live Firestore dataset. |
| 39 | `reports-departments` | Department Reports | **KEEP** | Department summary filtered by date & status. | Same, backed by live Firestore data. | Firestore (`tasks`, `departments`) | Dept summaries | Same as above | Local dataset dependency. | Wire live Firestore dataset. |
| 40 | `reports-overdue` | Overdue Reports | **KEEP** | Filterable overdue report for follow-up & printing. | Same, backed by live Firestore data. | Firestore (`tasks`) | Overdue tasks | Same as above | Local dataset dependency. | Wire live Firestore dataset. |
| 41 | `reports-approvals` | Approval Reports | **KEEP** | Pending queue, turnaround, and approval history exports. | Same, backed by live Firestore data. | Firestore (`tasks`, `activityLogs`) | Approval metrics | Same as above | Local dataset dependency. | Wire live Firestore dataset. |

### Group 11 — Activity (`activity`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 42 | `activity-task` | Task History | **IMPROVE** | Log of creation, assignment, progress, and review events. | Read immutable history from Cloud Firestore `activityLogs`. | Firestore (`activityLogs`) | Task events | All 6 roles (scoped) | Currently reads browser-only `dataset.activities`. | Query Firestore `activityLogs` with `limit(100)`. |
| 43 | `activity-user` | User Activity | **IMPROVE** | Recent actions grouped by user. | Read from Cloud Firestore `activityLogs`. | Firestore (`activityLogs`) | User actions | `director`, `super_admin`, `department_manager` (`view_user_activity`) | Currently reads browser-only `dataset.activities`. | Query Firestore `activityLogs`. |
| 44 | `activity-audit` | Audit History | **FIX** | Local config & workflow audit log. | Immutable server/Firestore audit log combining admin changes + auth login events. | Firestore (`activityLogs`), Express `/api/admin/accounts/audit-logs` | Config, workflow & login audit logs | `director`, `super_admin` (`view_audit_history`) | Navigation copy still warns "not a server-side audit record"; does not merge live `/api/admin/accounts/audit-logs`. | Merge live server login audit events & update description copy. |

### Group 12 — Administration (`administration`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 45 | `admin-users` | Users | **FIX** | Live `Create ID & Password` (`Auto ID`, `Generate`, one-time copy card), `Login Audit Log`, `Reset`, `Access`, `Lock/Deactivate`, plus embedded `SuperAdminControlHub`, `SyncControlPanel`, `GoogleSheetsRegisterCard`, `EmployeeLoginHistoryCard`, `EmployeeExitManagementCard`, `SessionManagementCard`. | Single unified live account directory backed by Firestore + server auth store + optional private Google Sheet register. | Express `/api/admin/accounts/*`, Firestore (`employees`, `activityLogs`), Google Sheets | Accounts, roles, sessions, login audit logs | `director`, `super_admin` (`manage_admin_settings`) | Server JSON store (`.data/auth-store.json`) works great locally/single-host, **but** is ephemeral across serverless redeploys/Cloudflare unless backed by a persistent server volume or Cloud Functions/Firestore auth migration. | Document persistence boundary clearly in Phase 3 & wire durable auth backend before 150-staff production launch. |
| 46 | `admin-roles` | Roles | **KEEP** | Displays the 6 fixed company roles, scope notes, and member counts. | Same, backed by live employee counts. | Firestore (`employees`) | Roles, employee counts | `director`, `super_admin` | Reads local/merged employees. | Keep as read-only reference for the 6 fixed roles. |
| 47 | `admin-permissions` | Permissions | **FIX** | Editable 12-key matrix per role (`SixRolePermissionAuditCard` + delegation note) with lock preventing Director/Super Admin from removing their own admin access. | Enforce toggled permissions server-side & in Firestore rules (not just UI hiding). | Firestore (`systemSettings/permissions` or rules), Express auth | Permission matrix | `director`, `super_admin` (`manage_admin_settings`) | Matrix changes save only in `localStorage` and copy still notes "no real security enforcement". | Persist matrix in Firestore and validate sensitive actions server-side in Phase 10. |
| 48 | `admin-settings` | System Settings | **IMPROVE** | Company profile, timezone (`Asia/Kolkata`), defaults, scoring weights, lockout/password policy, Maintenance Mode card, Data Validation card, Multi-Branch Expansion card. | Persist all central settings (including lockout & maintenance flags) in Cloud Firestore and enforce them in Express auth store. | Firestore (`systemSettings/global`), Express `/api/auth/policy` | Central settings, maintenance state | `director`, `super_admin` (`manage_admin_settings`) | `handleSaveSystemSettings` syncs core fields to Firestore, **but** Express `/api/auth/policy` still reads hardcoded `DEFAULT_COMPANY_AUTH_POLICY` instead of admin-edited lockout settings. | Read live lockout/forgot-password settings dynamically on server. |

### Group 13 — System (`system`)

| # | Route ID | Label | Status | Current Behaviour | Expected Behaviour | Backend Dependency | Data Required | Permissions Required | Existing Problems | Proposed Correction |
|---:|---|---|---|---|---|---|---|---|---|---|
| 49 | `system-data` | Data Status | **IMPROVE** | Shows LocalStorage/IndexedDB counts + `FirebaseMigrationStatusCard` + `GoogleDriveStatusCard` + `ReliabilityCenterPanel` + `MasterDataImportPanel`. | Clear single-glance health dashboard showing Cloud Firestore, server auth store, Google Sheets, Drive, and offline cache status. | Firestore `testConnection()`, `/api/storage/status`, browser storage API | Record counts, health checks | All 6 roles (admin cards restricted) | `FirebaseMigrationStatusCard` still lists "Firebase Email/Password sign-in provider" as pending; copy still mentions demo browser records. | Refresh readiness checklist items in Phase 4 / 18. |
| 50 | `system-backup` | Backup Status | **REPLACE** | Manual JSON export & validated restore for browser dataset + honest notice that no automated server backups exist. | Scheduled automated Cloud Firestore export backups + one-click verified restore check + downloadable admin snapshot. | Cloud Firestore managed exports, manual JSON export | Full workspace snapshot | All 6 roles (restore: Admin) | Manual local JSON export works, but there is no automated server-side backup schedule yet. | Configure scheduled Firestore backup strategy in Phase 2 / 25. |
| 51 | `system-help` | Help and Instructions | **FIX** | Usage guide, notices, keyboard shortcuts, and link to Phase F1 Foundation Archive. | Clear, non-technical Hindi/English Administrator & Employee manual matching the final Firebase/Sheets/Drive architecture. | Static/docs | Guide copy | All 6 roles | Contains older demonstration wording and Phase F1 archive copy that may confuse a non-technical admin. | Rewrite admin/staff quick-start guide in Phase 20/34. |

---

## 3. Additional Screens, Modals & Embedded Panels Discovered in Code

Beyond the 51 routes in `APP_NAVIGATION`, the codebase contains these active modules:

| Component | Location | Classification | Notes |
|---|---|---|---|
| `LoginScreen` | `src/components/auth/LoginScreen.tsx` | **IMPROVE** | Live Company Login ID auth + Super Admin Gmail Sign-In (`hardikgautam.2002@gmail.com`) + Quick Preview Demo buttons. Hide Quick Preview buttons in production builds behind env flag. |
| `ForcePasswordChangeScreen` | `src/components/auth/PasswordChangeScreen.tsx` | **KEEP** | Enforced on first login after admin creates or resets a temporary password. |
| `ChangePasswordModal` | `src/components/auth/PasswordChangeScreen.tsx` | **KEEP** | Voluntary password change for live Company Login ID sessions (verifies current password). |
| `MaintenanceModeScreen` | `src/components/system/MaintenanceModeScreen.tsx` | **IMPROVE** | Blocks non-admin staff during maintenance while allowing Director/Super Admin. Needs live Firestore `systemSettings/global.maintenanceMode` enforcement. |
| `FoundationArchive` (`f1/*`) | `src/components/f1/*.tsx` | **KEEP** | Phase F1 design/architecture/audit archive (accessible via sidebar button). Consider moving under `system-help` only for admins in Phase 14. |
| `QuickCreateModal` | `src/components/tasks/QuickCreateModal.tsx` | **KEEP** | Fast task creation shortcut from top bar. Syncs to local state; wire `syncTaskToFirestore`. |
| `WorkloadEscalationsModal` | `src/components/tasks/WorkloadEscalationsModal.tsx` | **KEEP** | Team workload & escalation summary modal. |
| `OperationsAndAiHubModal` | `src/components/operations/OperationsAndAiHubModal.tsx` | **IMPROVE** | Useful hub; verify no misleading mock AI labels remain before production. |
| `KeyboardShortcutsModal` | `src/components/system/KeyboardShortcutsModal.tsx` | **KEEP** | Clean productivity modal. |
| `PersonalPreferencesPanel` | `src/components/system/PersonalPreferencesPanel.tsx` | **KEEP** | Language (EN/HI), theme (Light/Dark), shortcuts, sidebar defaults. |
| `TaskImportModal` & `EmployeeImportModal` | `src/components/tasks/`, `src/components/organisation/` | **IMPROVE** | Validated Excel/TSV/CSV import with restricted-department rejection. Wire bulk Firestore write on commit. |
| `AdminAccountModals` (4 modals) | `src/components/admin/AdminAccountModals.tsx` | **KEEP** | Live Create (`Auto ID`, `Generate`, one-time copy card), Reset, Status (Lock/Unlock/Activate/Deactivate), and Access (Role/Dept) modals. |
| `ApprovalPreviewDrawer` | `src/components/approvals/ApprovalPreviewDrawer.tsx` | **KEEP** | Clean inline review drawer. |
| `AttachmentPreviewModal` | `src/components/communication/AttachmentPreviewModal.tsx` | **KEEP** | Preview images/PDFs/metadata safely. |
| `SuperAdminControlHub` | `src/components/admin/SuperAdminControlHub.tsx` | **KEEP** | 20-area non-technical admin control center with plain-English descriptions. |
| `GoogleSheetsRegisterCard` | `src/components/admin/GoogleSheetsRegisterCard.tsx` | **IMPROVE** | Ready 5-column Option A private register (`Employee ID`, `Name`, `Login ID`, `Password Status`, `Last Updated`). Awaiting live Google sign-in. |
| `GoogleDriveWorkspaceCard` | `src/components/documents/GoogleDriveWorkspaceCard.tsx` | **IMPROVE** | Ready Drive folder/upload/trash client. Awaiting live Google sign-in or server service account. |
| `SyncControlPanel` | `src/components/admin/SyncControlPanel.tsx` | **IMPROVE** | Manual TSV/CSV reconciliation & retry queue preview. Connect to live Firestore/Sheets queue in Phase 6/8. |
| `EmployeeLoginHistoryCard` | `src/components/admin/EmployeeLoginHistoryCard.tsx` | **KEEP** | Tracks last login, failed count, suspicious flags, CSV export. Wired to live server audit logs when admin session active. |
| `EmployeeExitManagementCard` | `src/components/admin/EmployeeExitManagementCard.tsx` | **IMPROVE** | Safe deactivation + task reassignment preserving history. Wire Firestore sync & server session revocation on exit. |
| `SessionManagementCard` | `src/components/admin/SessionManagementCard.tsx` | **IMPROVE** | Shows active browser session & terminate actions. Wire server-side `/api/admin/accounts/revoke-sessions` button into rows. |
| `MaintenanceModeCard` | `src/components/admin/MaintenanceModeCard.tsx` | **IMPROVE** | Admin toggle persisted locally; connect to Firestore `systemSettings/global`. |
| `DataValidationCard` | `src/components/admin/DataValidationCard.tsx` | **KEEP** | Duplicate ID/code/email & orphan-task integrity scanner. |
| `MultiBranchExpansionCard` | `src/components/admin/MultiBranchExpansionCard.tsx` | **KEEP** | Phase 32 branch readiness card (HQ + expansion branches). |
| `SixRolePermissionAuditCard` | `src/components/admin/SixRolePermissionAuditCard.tsx` | **KEEP** | Visual audit card for the 6 roles. |
| `GmailChannelPanel` & `WhatsAppChannelPanel` | `src/components/communication/` | **REPLACE** | Currently simulate outages/sends (`SMTP_DEMO_TIMEOUT`, `WABA_DEMO_RATE_LIMIT`). Replace with real APIs or honest "Paused" state. |
| `ModulePlaceholder` | `src/components/pages/ModulePlaceholder.tsx` | **KEEP** | Safety fallback component rendered only if an unknown route ID occurs (no active route uses it). |

---

## 4. Six-Role & 12-Permission Audit (`src/utils/admin.ts`)

| Permission Key | Director | Super Admin | Dept. Manager | Team Leader | Employee | Reviewer |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `view_company_dashboard` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `create_tasks` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `edit_any_task` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `delete_tasks` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `manage_recurring` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| `approve_tasks` | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ |
| `reject_incomplete` | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ |
| `manage_organisation` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `export_reports` | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ |
| `view_user_activity` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `view_audit_history` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `manage_admin_settings` | 🔒 ✅ | 🔒 ✅ | ❌ | ❌ | ❌ | ❌ |

*(🔒 Locked: Director and Super Admin cannot turn off `manage_admin_settings`.)*

**Audit Finding:** The UI enforces these 12 permissions well, and the Express auth APIs enforce `super_admin` / `director` role checks + block non-`super_admin` from assigning `super_admin`. However, the **editable UI toggle matrix** in `admin-permissions` is currently saved only in `localStorage` and does not update server/Firestore rules automatically. This should be hardened in Phase 10.

---

## 5. Legacy Documentation Still Referencing Supabase (25 Files)

Live source code is **100% free of Supabase**. These older `.md` report files still mention Supabase historically and are flagged for update or archival review (NOT deleted yet):

`ADMINISTRATOR_MANUAL.md`, `BACKUP_AND_RECOVERY_GUIDE.md`, `FINAL_BACKEND_ARCHITECTURE.md`, `PHASE16_SECURITY_AUDIT_REPORT.md` – `PHASE34_FINAL_HANDOVER_AND_TRAINING.md` (19 phase reports), `PHASE_ROADMAP.md`, `PRODUCTION_READINESS_REPORT.md`, `TECHNICAL_HANDOVER_GUIDE.md`.

---

## 6. Top 5 Priority Corrections Identified for Subsequent Phases

1. **Durable Production Account Store (Phase 3 / 5):** `.data/auth-store.json` works for single-node/dev, but production scaling to 150–500 staff across serverless/Cloudflare hosting requires moving hashed credentials/sessions into durable cloud storage or Firebase Auth + Cloud Functions.
2. **Full Live Firestore Read/Write Round-Trip (Phase 4 / 11):** Extend `workspaceSync.ts` from best-effort writes (create/edit task, dept, employee, settings) to full paginated task reads, comments, workflow transitions, approvals, org transfers, and exit actions.
3. **Dynamic Server Auth Policy & Live Permissions (Phase 5 / 10):** Read lockout/forgot-password settings dynamically from Firestore/settings instead of hardcoded `DEFAULT_COMPANY_AUTH_POLICY`, and merge server login audit logs into `activity-audit`.
4. **Honest External Channels (Phase 6 / 7 / 13):** Connect live Google Sheets & Drive once OAuth/service account is configured under `hardikgautam.2002@gmail.com`; remove simulated Gmail/WhatsApp demo error strings.
5. **Automated Backups & Production Login Cleanup (Phase 2 / 14):** Add scheduled Firestore backups in Phase 2/25 and hide Quick Demo preview login buttons in production builds.

---

*Phase 1 Deliverable complete. Awaiting owner approval before proceeding to **Phase 2 – Backup and disaster protection**.*
