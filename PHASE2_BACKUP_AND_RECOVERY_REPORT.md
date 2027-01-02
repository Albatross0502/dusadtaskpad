# DUSAD TASKPAD — Phase 2 Backup and Disaster Protection Report

**Completed:** 2027-01-02 (`20270102T110220Z` UTC · `Asia/Kolkata`)  
**Scope:** Complete source-code backup, structured baseline data export, SHA-256 verification, isolated restore test, environment separation plan, recovery guide, and rollback plan.  
**Security Guarantee:** Zero plaintext passwords, password hashes, API keys, service-account keys, or `.env` secret files are stored in any backup archive or in this report.

---

## 1. Verified Backup Artifacts (`.backups/`)

All **4 prior backups** remain untouched and preserved alongside the new Phase 2 backup bundle:

### New Phase 2 Verified Bundle (`dusad-taskpad-phase2-20270102T110220Z`)

| File | Size | SHA-256 Checksum | Purpose |
|---|---:|---|---|
| `.backups/dusad-taskpad-phase2-source-20270102T110220Z.tar.gz` | 3,158,924 bytes (335 files) | `d058a05c0ed5c32a8b49ab0f079fa74355018effb9d44a091c51d8a2bde60e6f` | Full source code, `server.ts`, `firestore.rules`, `firebase-blueprint.json`, `firestore.indexes.json`, `.env.example`, and Phase 1 report. |
| `.backups/dusad-taskpad-phase2-data-export-20270102T110220Z.json` | 42,998 bytes | `90a7744611cce3e26ab2e500a226e8f9f85622fdd81cb70e780a9c362ab0816d` | Structured JSON export of departments, sub-departments, employees, tasks, activities, comments, notifications, recurring/task templates, 6 roles, 12 permissions, and default settings. |
| `.backups/dusad-taskpad-phase2-metadata-20270102T110220Z.json` | Manifest | `0215cd62e787ee54cb04c6b7b0abc31bbcb0b2e7b0b9047b33491aba4fc066bc` | Version, Firebase project/database IDs, exclusion list, counts, and prior backup inventory. |
| `.backups/dusad-taskpad-phase2-backup-20270102T110220Z.sha256` | Checksums | Verified `OK` | Standard `sha256sum -c` integrity file. |

### Preserved Prior Backups (Untouched)
- `.backups/dusad-taskpad-pre-phase1.tar.gz`
- `.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.tar.gz`
- `.backups/dusad-taskpad-phase2-pre-firebase-20270102T032553Z.sha256`
- `.backups/dusad-taskpad-phase2-metadata-20270102T032553Z.json`

### Explicitly Excluded for Security & Cleanliness
`.env`, `.env.local`, `.env.*.local`, `.data/` (runtime auth hash store), `*.pem`, `*.key`, `node_modules/`, `dist/`, `.git/`, `.backups/`, and `.playwright-cli/`.

---

## 2. Exported Record Counts (Verified)

| Entity | Exported Count |
|---|---:|
| Exact Master Departments | 30 |
| Accounts Sub-Departments | 6 |
| Active Dataset Departments | 32 |
| Baseline Employees | 10 |
| Baseline Tasks | 20 |
| Activity Events | 6 |
| Task Comments | 4 |
| Notifications | 4 |
| Recurring Templates | 4 |
| Task Templates | 4 |
| Fixed Company Roles | 6 |
| Permission Definitions | 12 |

*(Note: Live Cloud Firestore currently holds schema/rules ready for `inlaid-summit-g61wv` / DB `ai-studio-dusadtaskpad-e4e9f9a7-2698-4f62-949e-61b3a1dbf562`. Production employee/task documents should also be exported via scheduled Cloud Firestore backups once populated and upgraded to Firebase Blaze if automated GCS exports are desired.)*

---

## 3. Restore Verification Test (Passed)

An isolated temporary restore test was executed against the new backup bundle:

1. **Checksum integrity:** `sha256sum -c .backups/dusad-taskpad-phase2-backup-20270102T110220Z.sha256` → **ALL 3 `OK`**.
2. **Archive extraction:** Extracted `.tar.gz` cleanly to an isolated temporary directory (**335 files** restored) and removed the temp dir afterward.
3. **Critical file presence check:** Confirmed `server.ts`, `src/App.tsx`, `src/server/accountStore.ts`, `src/lib/firebase/workspaceSync.ts`, `firestore.rules`, `firebase-blueprint.json`, `firestore.indexes.json`, `.env.example`, `package.json`, and `PHASE1_WEBSITE_AUDIT_REPORT.md` all exist intact.
4. **Secret-leak audit:** Confirmed **zero** `.env`, `.env.local`, or `.data/auth-store.json` files exist inside the archive, and **zero** `passwordHash`, `scrypt$`, or `BEGIN PRIVATE KEY` strings appear inside the JSON data export.

---

## 4. Environment Separation Plan (Dev / Staging / Production)

| Environment | Purpose | Database & Rules | Hosting |
|---|---|---|---|
| **Development** (current) | Build & verify each phase safely. | Firebase `inlaid-summit-g61wv` (DB `ai-studio-dusadtaskpad-...`) + local browser/server preview. | AI Studio Preview (`localhost:3000`) |
| **Staging** (pre-cutover) | Real-data rehearsal & acceptance testing with sample staff accounts. | Separate staging Firestore DB or separate Firebase staging project (`dusad-taskpad-staging`). | Preview deployment branch (Cloudflare preview URL) |
| **Production** (live company) | 150 initial staff → 500 future staff. | Dedicated production Firestore DB with scheduled daily exports & App Check. | Existing Cloudflare hosting preserving public URL |

---

## 5. Step-by-Step Recovery Procedure

### A. Restore Source Code
1. Verify checksums:
   ```bash
   sha256sum -c .backups/dusad-taskpad-phase2-backup-20270102T110220Z.sha256
   ```
2. Extract into a fresh recovery directory (never overwrite the only live folder):
   ```bash
   mkdir -p /tmp/dusad-recovery && tar -xzf .backups/dusad-taskpad-phase2-source-20270102T110220Z.tar.gz -C /tmp/dusad-recovery
   ```
3. Reinstall packages (`npm install`), recreate `.env` from `.env.example` with your private values, then verify (`npm test`, `npm run lint`, `npm run build`).

### B. Restore Browser / Baseline Data
- Open **System → Backup Status** inside DUSAD TASKPAD and upload either the JSON export downloaded from the app or restore the validated baseline dataset structure.

### C. Restore Firestore Rules
- Deploy `firestore.rules` and `firestore.indexes.json` from the recovered folder to the target Firebase project (`inlaid-summit-g61wv`).

### D. Recommended Off-Site Protection (Owner Action)
1. Download a copy of the `.backups/dusad-taskpad-phase2-*` files to a **private, admin-only Google Drive folder** owned by `hardikgautam.2002@gmail.com` (never share publicly).
2. Also click **System → Backup Status → Export Backup** inside the app after every major data import.
3. For 150-employee live production, enable daily scheduled Cloud Firestore exports (requires Firebase Blaze plan + a private Google Cloud Storage bucket).

---

## 6. Migration Rollback Plan

- **Before any major phase change** (especially Phases 4, 5, 11, or cutover), take a fresh timestamped tarball + SHA-256 checksum inside `.backups/`.
- **Never delete** prior backup bundles or overwrite the only copy of production data.
- **If a deployment fails or causes data errors:**
  1. Toggle **Maintenance Mode** ON (blocks ordinary staff while keeping Director/Super Admin access open).
  2. Roll back Cloudflare deployment to the previous working build.
  3. Restore previous `firestore.rules` from the verified `.backups/` archive.
  4. Re-verify `npm test`, critical login flows, and task counts before turning Maintenance Mode OFF.

---

*Phase 2 Deliverable complete. Awaiting owner approval before proceeding to **Phase 3 – Final backend architecture**.*
