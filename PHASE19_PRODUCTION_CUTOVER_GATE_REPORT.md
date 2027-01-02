# DUSAD TASKPAD — Phase 19 Production Cutover Gate & Supabase Preservation Report

**Date:** 2027-01-02  
**Cutover Decision:** **HOLD (NO-GO for Supabase Removal / Live Traffic Switch)**  
**Supabase Status:** **100% PRESERVED** (`@supabase/supabase-js`, `supabase/migrations/0001`–`0008`, `supabase/functions/*`, Storage bucket `task-attachments`, and Cloudflare fallback untouched)  
**Target Firebase Project:** `inlaid-summit-g61wv`  
**Sole Owner / Bootstrap Admin:** `hardikgautam.2002@gmail.com`  
**Gmail Integration:** Remains **PAUSED** until owner completes Google account switch.

> **Protection Guarantee:** Per Phase 19 rules, **Supabase must NOT be removed or deleted** until live data migration, live authentication, permissions, Google Drive/Sheets sync, monitoring, and rollback acceptance checks have ALL passed with explicit owner sign-off.

---

## 1. All 20 Phase 19 Cutover Gates

| # | Gate | Status | Evidence / Blocker |
| --- | --- | --- | --- |
| 1 | New production backend ready | **HOLD** | `firestore.rules` (hardened, 8 canonical statuses) & `firestore.indexes.json` prepared locally, **not yet deployed** to `inlaid-summit-g61wv`; 9 blueprint entries from Phase 15 still pending. |
| 2 | Backups available | **PARTIAL** | Source backups verified in `.backups/` (`pre-phase1`, `phase2-pre-firebase` + `.sha256`). **Live Supabase database export** (`pg_dump` / JSON) & `task-attachments` binary archive still pending. |
| 3 | All data migrated | **BLOCKED** | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` unset in container. Migration engine (`supabaseMigration.ts`) dry-run verified only. |
| 4 | Authentication works | **HOLD** | Email/Password provider toggle pending in Firebase Console (`inlaid-summit-g61wv`); `authAccounts.ts` not yet wired as live default login UI. |
| 5 | Employee permissions work | **LOCAL PASS / LIVE HOLD** | Verified in unit tests & hardened `firestore.rules` (`isSuperAdmin()`, `active == true`). Live 6-role Firestore sign-in test pending. |
| 6 | Task workflows work | **LOCAL PASS / LIVE HOLD** | Verified across 340 unit tests & browser create/checklist/reload/logout (`TSK-121`). Live multi-user Firestore test pending. |
| 7 | Google Sheets sync works | **LOCAL PASS / LIVE HOLD** | Option A 5-column planner & tamper protection verified locally. Live OAuth sync pending owner account switch. |
| 8 | Google Drive storage works | **LOCAL PASS / LIVE HOLD** | Upload validation, rate limiting, and safe download headers verified locally. Live Drive credentials & `supabase_legacy` copy pending. |
| 9 | Reports work | **LOCAL PASS / LIVE HOLD** | CSV/XLSX/PDF + Custom Dates verified locally across 51 screens. Live Firestore report accuracy pending migration. |
| 10 | Monitoring works | **HOLD** | Local error logging & health UI present. Production Firebase/Cloudflare uptime & error alerting not yet configured. |
| 11 | Rollback procedures verified | **READY (Doc)** | Rollback steps documented in `PHASE15_SUPABASE_MIGRATION_REPORT.md` & below. Requires live dry-run during staging window. |
| 12 | Production cutover prepared | **READY (Doc)** | Controlled cutover window runbook defined in Section 2 below. |
| 13 | Controlled migration window scheduled | **PENDING OWNER** | Owner must pick a low-traffic window (e.g., Sunday evening IST). |
| 14 | Freeze conflicting writes during final transfer | **PENDING CUTOVER** | Enable Maintenance Mode on Supabase before final delta export. |
| 15 | Verify final record counts | **PENDING CUTOVER** | Run `reconcileMigrationCounts(...)` and verify exact `Closed But Incomplete` match. |
| 16 | Switch production traffic | **HOLD** | Keep Cloudflare Worker (`dusadtaskopad.hardikgautam-2002.workers.dev`) on current backend until Gates 1–15 pass. |
| 17 | Test production website | **HOLD** | Execute full 6-role live smoke check immediately after cutover. |
| 18 | Monitor errors | **HOLD** | Observe production errors, quota usage, and sync logs for agreed soak period. |
| 19 | Keep Supabase available during rollback period | **ACTIVE** | Retain Supabase `wfhfybleqtvfzohswosa` read-only for minimum **30 days** post-cutover. |
| 20 | Remove Supabase dependencies | **BLOCKED (Do Not Run)** | Requires explicit written owner sign-off **after** Gates 1–19 succeed. |

---

## 2. Controlled Cutover Window Runbook (Execute Only After Gates 1–11 Pass)

1. **T−24h:** Confirm Blaze plan, composite indexes (`firestore.indexes.json`), hardened `firestore.rules`, Email/Password Auth, and 2FA/MFA on `hardikgautam.2002@gmail.com`.
2. **T−1h:** Take fresh full live Supabase DB dump + `task-attachments` bucket backup + clean pre-import Firestore snapshot.
3. **T+0 (Write Freeze):** Enable Maintenance Mode on production to block conflicting writes during final delta transfer.
4. **T+10m:** Export final Supabase snapshot, run `transformSupabaseExportToFirestore(snapshot)` dry-run → require `validation.ok === true` (zero forbidden password keys, zero orphan FKs, exact `Closed But Incomplete` count).
5. **T+20m:** Import batches `1 → 6` (`<= 450` writes/batch), record deterministic checksum, run `reconcileMigrationCounts(...)`.
6. **T+45m:** Smoke test all 6 roles, task create/approve/`Closed But Incomplete`/reopen, Sheets sync, Drive upload/download, and Reports (with Custom Dates) against live Firebase.
7. **T+60m:** Switch production Cloudflare environment to Firebase, lift Maintenance Mode, monitor logs closely for 24–72 hours.
8. **Rollback Trigger (Any Time in 30-Day Soak):** Count mismatch, permission leak, `Closed But Incomplete` drift, auth failure, or attachment failure → re-enable Maintenance Mode, point Cloudflare env back to Supabase, keep Firestore export for root-cause inspection, verify normal access.

---

## 3. Supabase Retirement Approval Checklist (All Must Be Checked Before Step 20)

- [ ] Gates 1–19 all **PASS** in live production
- [ ] Live `task-attachments` files copied to Google Drive and checksum-verified
- [ ] Minimum **30-day rollback soak period** completed with zero unresolved critical/high defects
- [ ] Offline encrypted archive of final Supabase DB dump + Storage files stored safely outside the app
- [ ] Explicit written owner approval signed by `hardikgautam.2002@gmail.com`

**Result Today:** **0 Supabase files, packages, migrations, buckets, or services were removed.**
