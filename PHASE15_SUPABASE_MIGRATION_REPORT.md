# DUSAD TASKPAD — Phase 15 Supabase → Firebase Migration Report & Rollback Plan

**Date:** 2027-01-02  
**Status:** **PREPARED & DRY-RUN VERIFIED · LIVE MIGRATION BLOCKED PENDING OWNER CREDENTIALS / EXPORT**  
**Target Firebase Project:** `inlaid-summit-g61wv`  
**Sole Owner / Bootstrap Admin:** `hardikgautam.2002@gmail.com`  
**Gmail Integration:** Remains **PAUSED** until owner completes Google account switch.

> **Honest Completion Status:** No live Supabase data was pulled or written to Firestore during this turn because `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` are all **unset** in this workspace environment. No existing Supabase credentials, migrations, storage buckets, or production services were modified or deleted.

---

## 1. Live Environment Verification

| Check | Result |
| --- | --- |
| `SUPABASE_URL` / `VITE_SUPABASE_URL` | **UNSET** in workspace |
| `SUPABASE_SERVICE_ROLE_KEY` / `VITE_SUPABASE_ANON_KEY` | **UNSET** in workspace |
| Historical Supabase Project Ref (from `SUPABASE_CUTOVER_RUNBOOK.md`) | `wfhfybleqtvfzohswosa` (`https://wfhfybleqtvfzohswosa.supabase.co`) |
| Target Firebase Project (`firebase-applet-config.json`) | `inlaid-summit-g61wv` |
| Source Code Backup (`.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.tar.gz`) | Present & SHA-256 verified (`liveDatabaseExportIncluded: false`) |
| Live Supabase Data Migration Executed? | **NO — awaiting live export / credentials from owner** |

---

## 2. Complete Production Schema Inventory (from `supabase/migrations/0001`–`0008`)

- **39 PostgreSQL tables** (38 `public.*` + 1 `private.company_auth_identities`)
- **1 private Storage bucket:** `task-attachments` (`public = false`, 25 MiB limit)
- **21 SQL function definitions** (18 distinct names; 3 replaced in `0005`)
- **9 explicit triggers** (plus dynamic `trg_<table>_updated_at` triggers generated in `0001`)
- **2 Supabase Edge Functions:** `admin-user-provisioning`, `import-master-data`

### Critical Blueprint Discrepancies Discovered During Audit

1. **`Task.status` Enum Mismatch (MUST FIX before live import):**
   - **Supabase (`0001_initial_schema.sql`) & Live App (8 canonical statuses):**
     `Assigned`, `Not Started`, `In Progress`, `Under Review`, `Changes Requested`, `On Hold`, `Closed But Incomplete`, `Completed`
   - **Current `firebase-blueprint.json` (7 statuses — mismatched):**
     `Not Started`, `In Progress`, `Waiting`, `Submitted for Review`, `Returned for Correction`, `Completed`, `Closed But Incomplete`
   - **Action before live import:** Align `firebase-blueprint.json` and `firestore.rules` to the 8 canonical statuses so imported tasks pass validation without renaming any status.

2. **9 Tables Needing Explicit Schema Entries in `firebase-blueprint.json`:**
   - `import_batch_records` → `/importBatches/{batch_id}/records/{id}`
   - `permission_policy` → `/systemSettings/permissionPolicy`
   - `calendar_config` → `/systemSettings/calendarConfig`
   - `notification_prefs` → `/employees/{employee_id}/private/notificationPrefs`
   - `notification_channels` → `/systemSettings/notificationChannels`
   - `escalation_rules` → `/systemSettings/escalationRules_{id}`
   - `operations_state` → `/systemSettings/operationsState`
   - `saved_task_views` → `/employees/{owner_employee_id}/private/savedView_{id}`
   - `task_drafts` → `/employees/{owner_employee_id}/private/draft_{id}`

---

## 3. Source-to-Destination Table Mapping (Ordered by FK Dependency)

Full executable mapping lives in `src/utils/supabaseMigration.ts` (`SUPABASE_TABLE_INVENTORY`, unit-tested against every `CREATE TABLE` in `supabase/migrations/*.sql`):

| Batch | Supabase Table | Primary Key | Firestore Destination Path | Strategy |
| --- | --- | --- | --- | --- |
| 1 | `public.departments` | `id` | `departments/{id}` | Direct |
| 1 | `public.sub_departments` | `id` | `subDepartments/{id}` | Direct |
| 1 | `public.import_batches` | `id` | `importBatches/{id}` | Direct |
| 2 | `public.import_batch_records` | `id` | `importBatches/{batch_id}/records/{id}` | Subcollection (blueprint gap) |
| 2 | `public.employees` | `id` | `employees/{id}` + `employees/{id}/private/contact` | Split PII |
| 2 | `private.company_auth_identities` | `login_id_normalized` | `authIdentities/{login_id_normalized}` | Private Auth (no browser read) |
| 2 | `public.employee_department_transfers` | `id` | `departmentTransfers/{id}` | Direct (immutable audit) |
| 3 | `public.permission_matrix` | `id` | `permissionMatrix/{id}` | Direct |
| 3 | `public.department_permissions` | `id` | `departmentPermissions/{id}` | Direct |
| 3 | `public.permission_policy` | `id` | `systemSettings/permissionPolicy` | Singleton (blueprint gap) |
| 3 | `public.system_settings` | `id` | `systemSettings/global` | Singleton |
| 3 | `public.calendar_config` | `id` | `systemSettings/calendarConfig` | Singleton (blueprint gap) |
| 3 | `public.notification_prefs` | `employee_id` | `employees/{employee_id}/private/notificationPrefs` | Subcollection (blueprint gap) |
| 3 | `public.notification_channels` | `id` | `systemSettings/notificationChannels` | Singleton (blueprint gap) |
| 3 | `public.escalation_rules` | `id` | `systemSettings/escalationRules_{id}` | Singleton/Collection (blueprint gap) |
| 3 | `public.operations_state` | `id` | `systemSettings/operationsState` | Singleton (blueprint gap) |
| 3 | `public.recurring_templates` | `id` | `recurringTemplates/{id}` | Direct |
| 3 | `public.task_templates` | `id` | `taskTemplates/{id}` | Direct |
| 4 | `public.tasks` | `id` | `tasks/{id}` | Direct (blueprint enum alignment required) |
| 4 | `public.task_additional_assignees` | `id` | `tasks/{task_id}.additionalAssigneeIds` | Embed in parent Task |
| 4 | `public.task_dependencies` | `id` | `tasks/{task_id}.dependencyTaskIds` | Embed in parent Task |
| 5 | `public.task_checklist_items` | `id` | `tasks/{task_id}/checklists/{id}` | Subcollection |
| 5 | `public.task_checklist_history` | `id` | `tasks/{task_id}/history/chk_{id}` | Subcollection |
| 5 | `public.task_approval_stage_history` | `id` | `tasks/{task_id}/history/apr_{id}` | Subcollection |
| 5 | `public.task_closure_history` | `id` | `tasks/{task_id}/history/cls_{id}` | Subcollection |
| 5 | `public.task_field_change_history` | `id` | `tasks/{task_id}/history/chg_{id}` | Subcollection |
| 5 | `public.task_extension_requests` | `id` | `tasks/{task_id}/history/ext_{id}` | Subcollection |
| 5 | `public.task_handover_history` | `id` | `tasks/{task_id}/history/hnd_{id}` | Subcollection |
| 5 | `public.task_delay_reasons` | `id` | `tasks/{task_id}/history/dly_{id}` | Subcollection |
| 5 | `public.task_work_evidence` | `id` | `tasks/{task_id}/history/evd_{id}` | Subcollection |
| 5 | `public.task_management_notes` | `id` | `tasks/{task_id}/history/mgn_{id}` | Subcollection |
| 5 | `public.task_attachments` | `id` | `tasks/{task_id}/attachments/{id}` | Subcollection (`supabase` → `supabase_legacy`) |
| 5 | `public.linked_documents` | `id` | `linkedDocuments/{id}` | Direct |
| 5 | `public.task_comments` | `id` | `tasks/{task_id}/comments/{id}` | Subcollection |
| 6 | `public.notifications` | `id` | `notifications/{id}` | Direct |
| 6 | `public.activity_logs` | `id` | `activityLogs/{id}` | Direct (immutable audit) |
| 6 | `public.auth_login_audit_logs` | `id` | `loginHistory/{id}` | Direct (admin-only audit) |
| 6 | `public.saved_task_views` | `id` | `employees/{owner_employee_id}/private/savedView_{id}` | Subcollection (blueprint gap) |
| 6 | `public.task_drafts` | `id` | `employees/{owner_employee_id}/private/draft_{id}` | Subcollection (blueprint gap) |

---

## 4. Storage, Triggers, Functions & Auth Dependencies

- **Storage Bucket (`task-attachments`, private, 25 MiB):** Existing rows in `task_attachments` have `storage_provider = 'supabase'` (or `'google_drive'` after migration `0007`). During Firestore import, `'supabase'` maps to `'supabase_legacy'` while preserving `supabaseStoragePath`, soft-delete metadata (`deleted_at`, `deleted_by_id`), and any existing Google Drive metadata (`drive_file_id`, `drive_folder_id`, `drive_folder_path`, `drive_web_view_link`). Binary bytes remain safe in Supabase Storage until copied to Google Drive and checksum-verified.
- **Auth Dependencies:** Supabase `auth.users` UUIDs cannot carry password hashes into Firebase Auth directly without a compatible hash export/scrypt import or issuing one-time password resets (Option A: zero plaintext passwords). `private.company_auth_identities` maps to `/authIdentities/{loginIdNormalized}` (server/admin-only).
- **Triggers & Server Functions to Replace:**
  - `trg_prevent_department_hard_delete` → Firestore Security Rules denying `delete` on `/departments`.
  - `trg_prevent_archived_employee_assignment` → Rules + server/UI validation blocking assignment to archived employees.
  - `trg_enforce_task_privileged_columns` → Firestore Rules field-level guards on approval/closure/status fields.
  - `trg_employees_protect_auth_columns` & `trg_employees_normalize_login_id_insert` → Server/admin write paths + Rules.
  - `trg_prevent_transfer_into_restricted_department` & `trg_log_employee_department_transfer` → Server/admin transfer action + immutable `/departmentTransfers`.
  - `company_auth_*` RPCs & `company_auth_revoke_user_sessions` → Firebase Admin SDK / Cloud Functions (`revokeRefreshTokens`).
  - Edge Functions (`admin-user-provisioning`, `import-master-data`) → Firebase Cloud Functions / protected server routes (requires Blaze if deployed as Cloud Functions).

---

## 5. Controlled Batch Migration Runbook (Ready for Live Execution)

1. **Pre-Flight Backup:** Export full live Supabase database dump (`pg_dump` / Supabase JSON export) + download `task-attachments` bucket inventory to offline encrypted storage. Export a clean pre-import Firestore snapshot.
2. **Schema Alignment:** Fix the 8-status `Task.status` enum and add the 9 missing subcollection/settings entries in `firebase-blueprint.json` and `firestore.rules`.
3. **Dry Run:** Run `transformSupabaseExportToFirestore(snapshot)` against the real export. Require `validation.ok === true` (zero plaintext password keys, zero orphan FKs, exact count match, exact `Closed But Incomplete` count match).
4. **Staging Batch Import:** Write batches `1 → 6` in order (`<= 450` writes per Firestore batch). Record the checksum (`validation.checksum`).
5. **Post-Import Verification:**
   - Compare every table count via `reconcileMigrationCounts(...)`.
   - Spot-check sample departments, employees (public vs. private PII split), tasks (dates, timestamps, `Closed But Incomplete`), history entries, comments, attachments, and audit logs.
   - Sign in with test accounts across all **6 roles** to verify read/write boundaries.
6. **File Migration (Parallel):** Copy `supabase_legacy` attachment bytes from Supabase Storage → Google Drive folders, verify sizes/checksums, then flip `storageProvider` from `'supabase_legacy'` to `'google_drive'`.

---

## 6. Rollback Plan & Preservation Guarantees

- **Zero Destructive Actions:** Supabase project `wfhfybleqtvfzohswosa`, all `supabase/migrations/0001`–`0008`, `supabase/functions/*`, Storage bucket `task-attachments`, and Cloudflare Worker fallback remain intact and untouched until **Phase 19** formal acceptance.
- **Rollback Triggers:** Any count mismatch, status drift (`Closed But Incomplete`), orphan FK, PII leak to public employee profile, unauthorized cross-role access, or attachment failure during acceptance testing.
- **Rollback Steps:**
  1. Freeze writes on the Firebase cutover environment (enable Maintenance Mode if active).
  2. Point frontend / Cloudflare Worker back to existing Supabase production endpoint (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
  3. Restore Firestore to its pre-import snapshot (or clear only records stamped `migratedFromSupabase: true` after exporting logs).
  4. Verify normal production access in Supabase across all 6 roles before lifting Maintenance Mode.
