# DUSAD TASKPAD — Phase 27 Central System Settings Report

**Date:** 2027-01-02  
**Status:** **COMPLETE (Built, Unit-Verified & Browser-Checked on Desktop and Mobile)**  
**Sole Owner / Bootstrap Admin:** `hardikgautam.2002@gmail.com`  
**Gmail Integration:** Remains **PAUSED** until explicitly requested.  
**Supabase Preservation:** **100% preserved** (zero resources modified or removed).

---

## 1. Phase 27 Requirements Verification (All 12 Areas)

| # | Central Setting Area | Status | Notes |
| --- | --- | --- | --- |
| 1 | Company name and details | **PASS** | `companyName`, `appTitle`, and new `companyDetails` (max 240 chars, secret-pattern guard). |
| 2 | Date format | **PASS** | `DD/MM/YYYY` (default), `YYYY-MM-DD`, `DD MMM YYYY` with live preview (`formatDateWithSystemSetting`). |
| 3 | Time zone (`Asia/Kolkata` initial) | **PASS** | Defaults to `Asia/Kolkata`, with allow-listed IANA options and live formatted clock (`formatNowInTimeZone`). |
| 4 | English and Hindi language settings | **PASS** | Instant `EN / हिंदी` switcher card at the top of `System Settings`. |
| 5 | Notification preferences | **PASS** | Direct hub link in Central Control Directory to `notifications-center`. |
| 6 | Gmail and WhatsApp configuration | **PASS** | Direct hub link to channel monitoring; Gmail remains paused until owner reconnects. |
| 7 | Employee account settings | **PASS** | Forgot password toggle, self-service password change toggle, max failed login attempts (3–20), lockout duration (1–1440 min), plus hub link to `admin-users`. |
| 8 | Department & sub-department configuration | **PASS** | Direct hub link to `org-departments` (32 active/restricted units). |
| 9 | Task status and workflow settings | **PASS** | Defaults (`category`, `priority`, `dueTime`, `dueSoonWarningDays`), return-reason enforcement, multi-level approval chains, and performance scoring weights. |
| 10 | Backup and retention settings | **PASS** | `backupRetentionDays` (default 90, allowed 7–3650) and `auditRetentionDays` (default 365, allowed 90–3650) plus hub link to `system-backup`. |
| 11 | Maintenance settings | **PASS** | Embedded Phase 26 `MaintenanceModeCard` inside `System Settings`. |
| 12 | Change protection & audit log | **PASS** | Secret-like strings rejected in validation/sanitization; zero API keys stored or shown; `diffSystemSettings` logs exact `before → after` diffs into the permanent audit trail on every save. |

---

## 2. Files Modified
- `src/utils/admin.ts` — Extended `SystemSettings` (`companyDetails`, `dateFormat`, `timeZone`, `backupRetentionDays`, `auditRetentionDays`), added `SYSTEM_DATE_FORMAT_OPTIONS`, `SYSTEM_TIME_ZONE_OPTIONS`, `hasSecretLikeValue`, `formatDateWithSystemSetting`, `formatNowInTimeZone`, and `diffSystemSettings`.
- `src/components/admin/AdminSettingsView.tsx` — Added Central Control Directory card, company details / date format / time zone fields with live previews, and Backup, Retention & Sensitive Configuration Protection card.
- `src/App.tsx` — Updated `handleSaveSystemSettings` to format `updatedAt` in the configured time zone and log exact field diffs via `appendAdminAuditEvent`; passed `onOpenRoute={handleNavigate}` to `AdminSettingsView`.
- `src/utils/admin.test.ts` — Added Phase 27 unit test covering defaults, formatting, secret blocking, retention bounds, sanitization, and audit diffs.

---

## 3. Verification Results
- **Unit tests (`npm test`):** **349 / 349 passed** (including new Phase 27 test).
- **Production build (`compile_applet`):** **Build succeeded**.
- **Type check (`lint_applet` / `tsc --noEmit`):** **Passed (0 errors)**.
- **Real Browser Check (Playwright Chromium):**
  - Desktop (`1440×900`): Central Control Directory, regional defaults (`Asia/Kolkata` + `DD/MM/YYYY`), and retention card rendered with zero horizontal overflow and zero console errors.
  - Interactive Save: Changing date format to `DD MMM YYYY` and backup retention to `180` updated the preview to `02 Jan 2027`, persisted to `localStorage`, and stamped `2027-01-02 14:47 (Asia/Kolkata)`.
  - Mobile (`390×844`): Stacked cleanly with zero horizontal overflow (`scrollW === innerW === 390`).
- **Honest Scope Note:** Settings persist locally in browser `localStorage` (`dusad_taskpad_settings_v1`) until live Cloud Firestore deployment syncs global settings across all devices.
