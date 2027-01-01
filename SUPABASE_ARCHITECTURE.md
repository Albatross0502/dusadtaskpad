# DUSAD TASKPAD — Supabase Production Architecture (Phase 1)

**Current Status:** Blueprint & migrations prepared. **AWAITING LIVE SUPABASE CREDENTIALS.**  
The running application continues to operate cleanly in **browser-local mode** (`localStorage` + `IndexedDB`) with zero disruption to existing screens, workflows, branding, or deployment URL.

---

## 1. What Is Prepared in Phase 1

| Area | File | Status |
|---|---|---|
| Supabase CLI config | `supabase/config.toml` | Prepared (public signups disabled; admin-provisioned only) |
| Initial PostgreSQL schema | `supabase/migrations/0001_initial_schema.sql` | Prepared (not yet applied to a live DB) |
| RLS & Storage policies | `supabase/migrations/0002_rls_and_storage_policies.sql` | Prepared (not yet applied to a live DB) |
| Edge Function blueprint: user provisioning | `supabase/functions/admin-user-provisioning/index.ts` | Contract + validator prepared |
| Edge Function blueprint: master data import | `supabase/functions/import-master-data/index.ts` | Contract + validator prepared |
| Adapter types & contracts | `src/lib/supabase/types.ts` | Prepared |
| Public config validator | `src/lib/supabase/config.ts` | Prepared & unit tested |
| Non-breaking client boundary | `src/lib/supabase/client.ts` | Prepared (`isSupabaseClientEnabled()` stays `false` until Phase 7) |
| Lossless row mappers | `src/lib/supabase/mappers.ts` | Prepared & unit tested |
| Environment placeholders | `.env.example` | Empty public placeholders added |
| Architecture unit tests | `src/utils/supabaseArchitecture.test.ts` | Passing |

---

## 2. Database Schema Overview (`0001_initial_schema.sql`)

All core tables use `ON DELETE RESTRICT` on historical references so audit history cannot be silently wiped:

- **Organisation**: `departments`, `sub_departments`, `employees` (with `auth_user_id` link + Phase 3 `archived`, `archived_at`, `archived_by_id`, `archive_reason`, `restored_at`, `restored_by_id`), `department_permissions`.
- **Templates**: `recurring_templates`, `task_templates` (including `default_checklist`).
- **Tasks & Workflow History**: `tasks`, `task_additional_assignees`, `task_dependencies`, `task_checklist_items` & `task_checklist_history` (Phase 4), `task_approval_stage_history`, `task_closure_history`, `task_field_change_history`, `task_extension_requests`, `task_handover_history`, `task_delay_reasons`, `task_work_evidence`, `task_management_notes`.
- **Collaboration & Files**: `task_comments`, `task_attachments` (metadata pointing to Supabase Storage), `linked_documents` (`http://`/`https://` URL check), `notifications`, `activity_logs`.
- **Master Data Import Provenance (Phase 5)**: `import_batches`, `import_batch_records` (stores exact unmodified raw rows, inconsistencies, approval metadata, and source filename/sheet/row numbers).
- **App Settings & Views**: `system_settings`, `permission_matrix`, `permission_policy`, `calendar_config`, `notification_prefs`, `notification_channels`, `escalation_rules`, `operations_state`, `saved_task_views`, `task_drafts`.

### Built-In Database Integrity Guards
- **No permanent deletion of referenced departments** (`trg_prevent_department_hard_delete`).
- **Archived employees cannot receive new task assignments** unless restored or explicitly overridden (`trg_prevent_archived_employee_assignment`).
- **Privileged task columns protected** (`trg_enforce_task_privileged_columns`): non-authorised users cannot modify verification status, approval stage, archived override flag, archive/incomplete flags, or `creator_id`.

---

## 3. Security & Row Level Security (`0002_rls_and_storage_policies.sql`)

- RLS is enabled on **every table** (fail-closed by default).
- Helper functions live in the `private` schema (not exposed as public API endpoints).
- No permanent `DELETE` policies exist on historical/audit tables.
- Private Storage bucket `task-attachments` (`public = false`, 25 MiB limit, safe document MIME allowlist) enforces access scoped to users authorised for the parent task.
- Client-side config validator refuses placeholder values, non-HTTPS URLs, and secret/`service_role` keys in `VITE_SUPABASE_ANON_KEY`.

---

## 4. Awaiting Live Supabase Connection (Phase 7)

The following items are intentionally **not connected yet** until you create your Supabase project and approve Phase 7:

1. Live `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (configured locally in `.env.local` and in Cloudflare build variables).
2. Server-side Edge Function secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGIN`) stored exclusively in Supabase Edge Function Secrets — never in GitHub or frontend code.
3. Applying migrations `0001_initial_schema.sql` and `0002_rls_and_storage_policies.sql` via Supabase CLI / SQL Editor.
4. Installing `@supabase/supabase-js` and switching `isSupabaseClientEnabled()` on with full auth/data wiring.
5. Provisioning real employee Supabase Auth accounts and linking `employees.auth_user_id`.
6. Running multi-role live RLS verification against real accounts.
