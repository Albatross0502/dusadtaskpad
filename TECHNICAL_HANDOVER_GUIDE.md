# DUSAD TASKPAD — Technical Handover Guide (For Future Developer)

**Application:** DUSAD TASKPAD (`DUSAD AGROFOOD PVT. LTD.`)  
**Production URL (must be preserved):** `https://dusadtaskopad.hardikgautam-2002.workers.dev`  
**Sole Owner / Bootstrap Admin:** `hardikgautam.2002@gmail.com` *(never re-introduce legacy emails)*  
**Secrets Policy:** This guide contains **zero** passwords, API keys, service-account keys, or private tokens.

---

## 1. Final Target Architecture Diagram

```text
  ┌─────────────────────────────────────────────────────────────────────┐
  │  Employee Devices (Desktop / Mobile PWA · EN | हिंदी · 51 Screens) │
  │  React 19 + TypeScript 7 + Vite 8 + Tailwind CSS v4 + Workbox PWA  │
  └──────────────────────────────┬──────────────────────────────────────┘
                                 │ HTTPS
                                 ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  Cloudflare Workers (`dusadtaskopad` · wrangler.jsonc / worker.ts)  │
  │  • Serves static SPA bundle (`./dist`) + security headers           │
  │  • Routes `/api/*` first (`run_worker_first: ["/api/*"]`)           │
  └──────────────────────────────┬──────────────────────────────────────┘
                                 │
          ┌──────────────────────┼───────────────────────┐
          ▼                      ▼                       ▼
  ┌──────────────────┐  ┌──────────────────┐   ┌───────────────────────┐
  │ Express API      │  │ Firebase         │   │ Google Workspace      │
  │ (`server.ts`)    │  │ `inlaid-summit-  │   │ (Owner account:       │
  │ • Auth routes    │  │  g61wv`          │   │  hardikgautam.2002@   │
  │ • Drive routes   │  │ • Firebase Auth  │   │  gmail.com)           │
  │ • Rate limiters  │  │ • Cloud Firestore│   │ • Google Drive files  │
  │ • Safe headers   │  │   (rules+indexes)│   │ • Google Sheets sync  │
  └────────┬─────────┘  └──────────────────┘   │   (Option A: no pass) │
           │                                   │ • Gmail (PAUSED until │
           │ Fallback / Rollback (RETAINED!)   │   account switch)     │
           ▼                                   └───────────────────────┘
  ┌─────────────────────────────────────────────────────────────────────┐
  │  Existing Supabase Production (`wfhfybleqtvfzohswosa`)              │
  │  • 39 SQL tables (`supabase/migrations/0001`–`0008`)                │
  │  • Private bucket `task-attachments` (25 MiB)                       │
  │  • Edge Functions: `admin-user-provisioning`, `import-master-data`  │
  │  STATUS: 100% PRESERVED until Phase 19 live acceptance + 30d soak   │
  └─────────────────────────────────────────────────────────────────────┘
```

### Core Stack & Business Invariants (Do Not Break)
- **6 roles:** Director, Super Administrator, Department Manager, Team Leader, Employee, Authorised Reviewer
- **32 departments:** 30 master names + 2 legacy entries (**add & restrict only — zero hard deletes**)
- **13 nav groups / 51 screens:** defined in `src/constants/navigation.ts` (`APP_NAVIGATION`)
- **8 canonical task statuses:** `Assigned`, `Not Started`, `In Progress`, `Under Review`, `Changes Requested`, `On Hold`, `Closed But Incomplete`, `Completed`
- **Option A security:** zero plaintext passwords in Firestore, Google Sheets, backups, or UI
- **i18n:** English & simple Hindi with 100% key parity

---

## 2. Required Accounts & Ownership Transfers

| Service | Identifier / URL | Current Owner / Action |
| --- | --- | --- |
| **Company Owner Identity** | `hardikgautam.2002@gmail.com` | Sole owner & bootstrap `super_admin`; enable **2FA/MFA** |
| **Firebase Project** | `inlaid-summit-g61wv` | Confirm Owner IAM = `hardikgautam.2002@gmail.com`; enable Email/Password Auth |
| **Cloudflare Workers** | `dusadtaskopad` (`https://dusadtaskopad.hardikgautam-2002.workers.dev`) | Preserve URL; set production secrets in Cloudflare dashboard |
| **Google Workspace (Drive / Sheets / Gmail)** | Company root Drive folder + Register Sheet | Transfer/bind to `hardikgautam.2002@gmail.com`; **Gmail OAuth remains PAUSED** until owner confirms account switch |
| **Supabase (Legacy Rollback)** | `wfhfybleqtvfzohswosa` | Keep active read-only until Phase 19 acceptance + 30-day soak + written sign-off |
| **GitHub Repository** | `Albatross0502/dusadtaskpad` | Confirm admin access & branch protection |

---

## 3. Billing & Quota Considerations

- **Cloudflare Workers:** Free/Paid tier depending on request volume; static assets + `/api/*` routing handled by `wrangler.jsonc`.
- **Firebase (Spark vs. Blaze):**
  - Spark (free) is sufficient only for small dev testing.
  - **Blaze (pay-as-you-go)** is required for production scale (150–500 employees, ~1,000 tasks/day), scheduled exports/backups, and Cloud Functions. Configure **budget alerts** in Google Cloud Billing before cutover.
- **Google Drive / Workspace:** Ensure sufficient shared/company-owned Drive quota for historical `task-attachments` plus ongoing 25 MB uploads.
- **Supabase (`wfhfybleqtvfzohswosa`):** Keep billing active during migration + 30-day rollback window to prevent auto-pause or data loss.

---

## 4. Environment Variable Inventory (Names Only — Zero Secret Values)

Defined in `.env.example` and referenced by `server.ts`, `src/server/companyAuthRoutes.ts`, and `src/server/driveStorageRoutes.ts`:

| Variable | Scope | Purpose |
| --- | --- | --- |
| `ALLOWED_ORIGIN` | Server | CORS origin allowlist for API requests |
| `DISABLE_HMR` | Dev | Disables HMR websocket in constrained environments |
| `GOOGLE_DRIVE_PRIVATE_KEY` | Server secret | Service account private key for Google Drive API |
| `GOOGLE_DRIVE_ROOT_FOLDER_ID` | Server | Root Drive folder ID holding company attachments |
| `GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL` | Server | Service account email authorised on the Drive root folder |
| `SUPABASE_SERVICE_ROLE_KEY` | Server secret | Legacy Supabase admin key (server-side only; never expose to browser) |
| `SUPABASE_URL` | Server | Legacy Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Client public | Legacy Supabase public anon key (RLS-scoped) |
| `VITE_SUPABASE_URL` | Client public | Legacy Supabase project URL for frontend fallback |
| `LOGIN_IP_RATE_LIMIT_MAX` | Server (optional) | Per-IP login limiter ceiling (defaults to `250` / 15 min for office NATs; `loginIdLimiter` stays strict at `12` / 15 min) |
| `PORT` | Server (optional) | Defaults to `3000` |
| `NODE_ENV` | Server (optional) | `production` enables static serving |

Firebase client configuration metadata is stored in `firebase-applet-config.json` (non-secret project routing).

---

## 5. Local Development, Testing & Deployment Instructions

### Verification Commands (Run Before Every Deploy)
```bash
npm install
npm run lint      # TypeScript check (tsc --noEmit)
npm test          # Unit & integration suites (340/340 passing as of Phase 17/18)
npm run build     # Production Vite + PWA build into ./dist
```

### Runtime / Server Commands
- **Development:** `npm run dev` (`tsx server.ts`) — mounts Vite middleware and Express on port `3000`
- **Production Node Server:** `npm start` (`node server.ts`)

### Cloudflare Workers Deployment
`wrangler.jsonc` deploys `./dist` (SPA fallback) with `run_worker_first: ["/api/*"]` pointing to `./worker.ts`:
```bash
npm run build
npx wrangler deploy
```
*(Always keep the previous Worker version ID recorded for instant rollback via Cloudflare Dashboard → Deployments → Rollback.)*

### Firebase Rules & Indexes Deployment (Once Live Cutover Begins)
```bash
# Deploy hardened rules (8 canonical statuses, active==true isAdmin(), isSuperAdmin() guards)
firebase deploy --only firestore:rules --project inlaid-summit-g61wv

# Deploy all 8 composite indexes for scale queries
firebase deploy --only firestore:indexes --project inlaid-summit-g61wv
```
*(Use `deploy_firebase` / Firebase CLI only when ready for live rollout.)*

---

## 6. Key Architecture & Security Files

- `firestore.rules` — Hardened rules: 8 canonical statuses, `active == true` on `isAdmin()`, `isSuperAdmin()` protecting `/admins`, `/authIdentities`, `/permissionMatrix`, `/departmentPermissions`, and `/systemSettings/global`.
- `firestore.indexes.json` — 8 composite indexes for task/report/audit queries.
- `firebase-blueprint.json` — Firestore schema blueprint (needs 9 remaining table entries added before live import — see Section 8).
- `src/utils/supabaseMigration.ts` — FK-ordered batch importer (batches 1–6, `<= 450` writes/batch, PII split, Option A password scanner, orphan FK detector, dual FNV-1a checksum, `reconcileMigrationCounts`).
- `src/server/companyAuthHelpers.ts` & `src/server/companyAuthRoutes.ts` — `canManageTargetRole`, configurable `LOGIN_IP_RATE_LIMIT_MAX` (250/15m), strict `loginIdLimiter` (12/15m).
- `src/server/driveStorageHelpers.ts` & `src/server/driveStorageRoutes.ts` — `resolveSafeDownloadHeaders` (`nosniff`/`no-store`, `attachment` for non-safe MIME types), upload rate limiter (30/15m per actor).
- `public/_headers` — Baseline security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`).
- `src/utils/dashboard.ts` — Single-pass $O(E + T)$ `computeEmployeeSummaries` (41% faster at 500 emp × 10k tasks).

---

## 7. Backup, Recovery & Rollback Procedures

- **Pre-migration source backup:** `.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.tar.gz` (SHA-256 verified, 350 entries, zero secrets). Full steps in `BACKUP_AND_RECOVERY_GUIDE.md`.
- **Live cutover & rollback runbook:** See `PHASE19_PRODUCTION_CUTOVER_GATE_REPORT.md` (T−24h → T+60m window, write freeze, reconciliation, rollback triggers, 30-day soak).
- **Supabase retirement rule:** Zero Supabase code, migrations, buckets, or services may be deleted until **Gates 1–19 pass** and `hardikgautam.2002@gmail.com` gives written sign-off.

---

## 8. Known Limitations & Pending Live Blockers (Honest Status)

1. **Live Supabase export not executed:** `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are unset in this workspace. `supabaseMigration.ts` is dry-run verified only.
2. **9 missing blueprint entries:** `firebase-blueprint.json` still needs explicit entries for `import_batch_records`, `permission_policy`, `calendar_config`, `notification_prefs`, `notification_channels`, `escalation_rules`, `operations_state`, `saved_task_views`, and `task_drafts` (documented in `PHASE15_SUPABASE_MIGRATION_REPORT.md`).
3. **Firebase Console setup pending:** Email/Password Auth provider toggle, 2FA/MFA enforcement on `hardikgautam.2002@gmail.com`, Blaze plan budget alerts, and live deploy of `firestore.rules` + `firestore.indexes.json` are pending.
4. **Gmail integration paused:** OAuth setup intentionally deferred until the owner completes switching Google accounts to `hardikgautam.2002@gmail.com`.
5. **Large admin chunk warning:** `module-admin-system` bundle is `3,519.5 KB` raw (approaching Workbox's 4 MB precache ceiling) — plan code-splitting if the admin module grows further.
6. **Live 150–500 user cloud load test pending:** Local Express burst benchmarks and unit tests pass; real cloud latency/quota testing against live Firebase remains pending.
7. **No automated malware scanning:** Uploaded files validate extension, size (25 MB), and safe download headers (`nosniff`, `attachment`), without server-side antivirus scanning.
8. **Dev-only audit advisories:** `bun audit` showed **0 critical, 0 high** (4 moderate, 1 low in dev/build-only `glob` / `minimatch`).
9. **Supabase still active in codebase:** `@supabase/supabase-js`, `supabase/migrations/0001`–`0008`, and Edge Functions remain intentionally preserved until post-cutover soak completes.
