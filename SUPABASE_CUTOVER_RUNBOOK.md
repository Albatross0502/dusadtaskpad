# DUSAD TASKPAD — Live Supabase Cutover Runbook (Prod Phase 7)

**Status:** **LIVE SUPABASE CONNECTED (Migrations `0001`–`0004` Applied · Cutover Phases A–D Code Verified · Edge Functions, Cloudflare Env & Live Multi-Role Verification Pending)**  
The workspace is connected to live Supabase project `wfhfybleqtvfzohswosa` (`https://wfhfybleqtvfzohswosa.supabase.co`) using the public publishable key in gitignored `.env.local`. Migrations `0001_initial_schema.sql`, `0002_rls_and_storage_policies.sql`, `0003_grants_and_permission_matrix.sql` (`72` seeded permissions), and `0004_seed_singleton_config_rows.sql` (3 `'global'` singleton rows) are applied by the user. Passwordless role switching, quick-fill demo buttons, `demo123` shortcuts, and `?autostart=1` are disabled. Org master data, Tasks/Checklists/Comments/Approvals/Activity Logs, Templates, Linked Document inserts, Notification read-state & prefs, Permission Matrix/Policy, System Settings, Operations State, Master Data Import, and private `task-attachments` Storage uploads sync directly to Supabase under RLS.

---

## Step 1 — Create Your Supabase Project ✅

- Project Ref: `wfhfybleqtvfzohswosa`
- Endpoint: `https://wfhfybleqtvfzohswosa.supabase.co`
- **Action needed:** Confirm in **Authentication → Sign In / Providers → Email** that **public signups are disabled** (`enable_signup = false`).

## Step 2 — Apply Database Migrations (In Order) ✅

Confirmed applied in Supabase SQL Editor:
1. `supabase/migrations/0001_initial_schema.sql` — 36 tables, `ON DELETE RESTRICT` guards, archived-employee assignment trigger, privileged-column trigger, checklist history, and import batch provenance tables.
2. `supabase/migrations/0002_rls_and_storage_policies.sql` — Row Level Security on every table, private helper functions, zero permanent delete policies on audit/history tables, and private `task-attachments` Storage bucket (`public = false`).
3. `supabase/migrations/0003_grants_and_permission_matrix.sql` — Locks down `anon`, grants `authenticated` schema/function/table privileges (`SELECT, INSERT, UPDATE` only, zero `DELETE`/`TRUNCATE`), and seeds all 72 default `public.permission_matrix` rows.
4. `supabase/migrations/0004_seed_singleton_config_rows.sql` — Idempotently seeds the 3 `'global'` singleton rows (`system_settings`, `permission_policy`, `operations_state`) so `UPDATE`-only RLS policies persist immediately.

## Step 3 — Configure Environment Variables (Local ✅ · Cloudflare Pending)

Local `.env.local` (gitignored) is configured with only the **two public values**:

```bash
VITE_SUPABASE_URL=https://wfhfybleqtvfzohswosa.supabase.co
VITE_SUPABASE_ANON_KEY=<public-publishable-key>
```

**Action needed for live Cloudflare deployment:** Add those exact two public variables (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) in Cloudflare environment settings and redeploy. Never commit `.env.local` and never place `sb_secret_...` / `service_role` keys in frontend env vars.

Keep server-side secrets **exclusively inside Supabase Edge Function Secrets**:

```bash
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
ALLOWED_ORIGIN=<your-live-deployment-origin>
```

## Step 4 — Provision First Director / Super Admin Account ✅

1. In **Supabase Dashboard → Authentication → Users**, create your first Director user (e.g. `hardikgautam.2002@gmail.com`) and copy its **User UID**.
2. Insert a matching department and linked `public.employees` row in **Supabase SQL Editor**, replacing `<AUTH_USER_UUID>` with the real Auth user UID:

```sql
INSERT INTO public.departments (id, name, active)
VALUES ('dept-director', 'Director / Company Management', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.employees (
  id, employee_code, name, email, department_id, designation, role,
  active, archived, auth_user_id
)
VALUES (
  'emp-director-001',
  'DA-DIR-001',
  'Hardik Gautam',
  'hardikgautam.2002@gmail.com',
  'dept-director',
  'Director',
  'director',
  true,
  false,
  '<AUTH_USER_UUID>'
);
```

3. Sign in on the app's login screen with that real email & password — it will authenticate directly against Supabase Auth and verify `public.employees` + RLS row counts on **System → Data Status**.

## Step 5 — Deploy Edge Functions & Complete Team Cutover

1. Deploy `supabase/functions/admin-user-provisioning/index.ts` and `supabase/functions/import-master-data/index.ts` after setting Edge Function secrets.
2. Import your authoritative Excel/CSV company workbooks via **System → Data Status → Master Data Import & Preservation** (preserving exact original spellings, source filenames, and batch audit logs).
3. Verify live RLS isolation with real test accounts across all 6 roles (`director`, `super_admin`, `department_manager`, `team_leader`, `employee`, `reviewer`).
4. Local demo quick-fill / passwordless role switching are already disabled; retire `Reset Demo Data` once all real staff accounts are active.
5. Enable daily Supabase PostgreSQL backups / PITR and confirm a staging restore before declaring full production sign-off.

