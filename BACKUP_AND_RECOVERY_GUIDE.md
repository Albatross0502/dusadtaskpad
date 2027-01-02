# DUSAD TASKPAD — Phase 2 Backup, Recovery & Rollback Guide

**Created:** 2027-01-02 (UTC)  
**Purpose:** Pre-migration safety baseline before any Firebase, Google Sheets, or Google Drive migration work begins.  
**Secrets policy:** This document and all backup archives in `.backups/` contain **zero** passwords, API keys, service-account keys, or private `.env` files.

---

## 1. Current Production Baseline (Recorded)

| Item | Current Value |
| --- | --- |
| Application | DUSAD TASKPAD (`package.json` version `0.0.0`) |
| Production Hosting | Cloudflare Workers (`dusadtaskopad`) |
| Production URL | `https://dusadtaskopad.hardikgautam-2002.workers.dev` |
| Existing Backend DB | Supabase project `wfhfybleqtvfzohswosa` |
| Database Schema | 8 SQL migrations (`0001`–`0008`), 39 tables |
| File Storage | Supabase private bucket `task-attachments` (25 MiB limit) |
| Navigation & Roles | 13 groups / 51 screens, 6 roles, 12 permission keys |
| Env Vars (Names Only) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGIN`, `GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_DRIVE_PRIVATE_KEY`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`, `DISABLE_HMR` |

---

## 2. Verified Source-Code & Configuration Backup

| Field | Value |
| --- | --- |
| Archive | `.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.tar.gz` |
| Checksum Manifest | `.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.sha256` |
| Metadata Snapshot | `.backups/dusad-taskpad-phase2-metadata-20270102T032553Z.json` |
| SHA-256 | `b88ecf9622a91eee3a5a97fa71ef0d1744e4672c6febce6c0c113401e8710b52` |
| Size | `5,120,029` bytes (~4.88 MB) |
| Contents | All source code, `worker.ts`, `server.ts`, `wrangler.jsonc`, `vite.config.ts`, `.env.example`, all 8 SQL migrations, `public/` assets, tests, and audit docs (**350 entries**) |
| Excluded | `node_modules/`, `dist/`, `.backups/`, `.git/`, test screenshots, and any secret `.env` / `.env.local` / `.env.production` files |

### Restore Verification Test (Passed)
- Verified SHA-256 checksum via `sha256sum -c` → **OK**.
- Extracted archive into an isolated temporary folder → **350/350 entries** restored cleanly.
- Verified **18/18 critical files** (`package.json`, `wrangler.jsonc`, `worker.ts`, `server.ts`, `vite.config.ts`, `.env.example`, `src/App.tsx`, `src/constants/navigation.ts`, `src/constants/departmentsMaster.ts`, `src/constants/demoUsers.ts`, and SQL migrations `0001`–`0008`) matched their original SHA-256 byte-for-byte.
- Confirmed **zero** `.env` / `.env.local` / `.env.production` secret files were inside the archive.
- Removed the temporary restore folder after verification.

---

## 3. Live Supabase Data Backup (Owner Action Required Before Phase 15)

Because this development workspace does **not** hold your live `SUPABASE_SERVICE_ROLE_KEY` or database password, live Supabase data cannot be exported from here automatically. **Keep these backups in a private, company-owned Google Drive folder (never email or chat secrets).**

### A. Quick Export from Supabase Dashboard (No Coding Needed)
1. Open your Supabase project (`wfhfybleqtvfzohswosa`) → **Table Editor**.
2. Export each table as CSV (click the table → **Export → Export as CSV**):
   - **Organisation & Accounts:** `departments`, `sub_departments`, `employees`, `employee_department_transfers`
   - **Roles & Permissions:** `permission_matrix`, `department_permissions`, `permission_policy`
   - **Tasks & History:** `tasks`, `task_additional_assignees`, `task_dependencies`, `task_checklist_items`, `task_checklist_history`, `task_approval_stage_history`, `task_closure_history`, `task_field_change_history`, `task_extension_requests`, `task_handover_history`, `task_delay_reasons`, `task_work_evidence`, `task_management_notes`, `task_comments`, `task_drafts`, `saved_task_views`
   - **Templates & Documents:** `recurring_templates`, `task_templates`, `task_attachments`, `linked_documents`
   - **Activity, Notifications & Audit:** `activity_logs`, `auth_login_audit_logs`, `notifications`, `notification_prefs`, `notification_channels`, `escalation_rules`
   - **Settings & Imports:** `system_settings`, `calendar_config`, `operations_state`, `import_batches`, `import_batch_records`
3. Open **Storage → `task-attachments`** and download all uploaded company files.
4. Open **Authentication → Users** and record total active user count (never export passwords). Note: password hashes cannot be retrieved via the dashboard table view.
5. Open **Project Settings → General** and confirm whether **Database Backups** are enabled; download a copy of the latest backup if your plan allows.

### B. Full Technical SQL Backup (Optional — Developer / Owner CLI)
```bash
# Run on a trusted computer only; never commit the resulting .sql file to GitHub
supabase db dump --db-url "postgresql://postgres:<DB_PASSWORD>@db.wfhfybleqtvfzohswosa.supabase.co:5432/postgres" --data-only -f dusad-supabase-data-backup.sql
```
*(Store `dusad-supabase-data-backup.sql` encrypted inside your company-owned backup folder.)*

### C. Restore Verification Checklist for Live Exports
- Open each exported CSV and confirm row count matches the Supabase Table Editor count.
- Save a copy of the **checksum / file list + total row counts** inside the backup folder.
- Keep **two independent copies**: (1) company-owned Google Drive backup folder, (2) offline encrypted company hard drive/computer.

---

## 4. Environment Separation Plan (Never Touch Only Copy of Production)

| Environment | Purpose | Firebase Project | Cloudflare Deployment | Data |
| --- | --- | --- | --- | --- |
| **Development** | Building & unit testing | `dusad-taskpad-dev` (created in Phase 4) | Local preview / dev branch | Fictional / anonymized test data only |
| **Staging** | Full owner testing, migration rehearsal, 150-user load tests | `dusad-taskpad-staging` | Separate staging Worker URL (e.g., `dusadtaskopad-staging...`) | Copy of exported data (tested, disposable) |
| **Production** | Live company website (150–500 employees) | `dusad-taskpad-prod` | Existing `https://dusadtaskopad.hardikgautam-2002.workers.dev` | Live authoritative data |

**Golden Rule:** Existing Supabase production (`wfhfybleqtvfzohswosa`) and the live Cloudflare Worker remain untouched and operational until **Phase 34** cutover passes final acceptance testing and stays available as a rollback safety net during the agreed post-cutover window.

---

## 5. Recovery & Rollback Procedures

### A. Restore Source Code From Phase 2 Backup
1. Verify integrity: `sha256sum -c .backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.sha256`
2. Extract into a **new** folder (never overwrite your only copy):
   `mkdir -p restore-check && tar -xzf .backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.tar.gz -C restore-check`
3. Reinstall dependencies: `npm install`
4. Verify: `npm run lint && npm test && npm run build`

### B. Rollback During Migration (Before Supabase Is Retired)
1. **Before cutover (Phases 3–33):** Production continues pointing at the existing Supabase + Cloudflare setup. If any dev/staging test fails, no employee data is affected.
2. **At cutover (Phase 34):** Before switching production traffic, freeze writes briefly, take a final backup of Supabase and Firestore, and record the previous Cloudflare Worker deployment version.
3. **If a critical issue appears after cutover:**
   - Immediately roll back the Cloudflare Worker deployment in **Cloudflare Dashboard → Workers & Pages → `dusadtaskopad` → Deployments → Rollback** to the last Supabase-backed deployment.
   - Notify staff not to re-submit duplicate records while reconciling any entries created after cutover.
   - Never delete the Supabase project or Firestore backups until the rollback period closes and Super Admin signs off in writing.

---

## 6. Pending Items Tracking
- **Done & Verified:** Source-code backup archive, SHA-256 checksum, production baseline record, config documentation, restore test (350/350 entries, 18/18 critical files verified), recovery & rollback guide.
- **Pending Owner Action (before Phase 15 migration):** Export live Supabase CSV/SQL tables & `task-attachments` files into company-owned Google Drive; record exact row counts.
- **Pending Later Phases:** Create separate remote Firebase dev/staging/prod projects (Phase 4) and staging Cloudflare deployment (Phase 3/4).
