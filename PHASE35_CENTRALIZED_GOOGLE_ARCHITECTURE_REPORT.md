# Phase 35 — Centralized Google Integration Architecture Report

**Date:** 2027-01-02  
**Phase Sequence:** 1/16 (Phase 35–50 roadmap from `addons__930b3a3d.pdf`)  
**Status:** Complete & ready for approval (**STOPPED before Phase 36**)

---

## 1. Phase Number and Name
**Phase 35 – Centralized Google Integration Architecture**

## 2. Features Implemented
- **Central Backend Integration Layer (`src/server/googleIntegrationStore.ts` & `src/utils/googleArchitecture.ts`):**
  - Locks the central company Google integration identity strictly to **`hardikgautam.2002@gmail.com`**.
  - Requires **MFA attestation** and **verified Super Admin** caller for connect, disconnect, reconnect, policy edits, and manual retries.
  - Registers all **12 modular Google services** (`gmail`, `calendar`, `drive`, `sheets`, `docs`, `tasks`, `forms`, `meet`, `chat`, `contacts`, `apps_script`, `admin_sdk`). Disconnecting or failing one service never affects Firebase data, employee logins, or other Google services.
  - **Honest availability detection:** Automatically flags Workspace-only services (`admin_sdk`, `chat`) as `unavailable` on standard consumer `@gmail.com` accounts and notes that `gmail` covers the shared central mailbox only (not individual employee personal inboxes).
  - **Honest connection state:** Never fakes a live connection — returns HTTP `503` (`backend_credentials_missing`) until real server-side OAuth env vars are configured.
  - **Strict secret protection:** OAuth client secrets, refresh tokens, and access tokens stay exclusively in server environment variables; metadata-only JSON persists in gitignored `.data/google-integrations.json` (mode `0600`), and `redactSensitiveFields` / `stripSensitiveKeys` scrub tokens from logs and errors.
  - **Audit logging & idempotent retry queue:** Logs every connect, disconnect, test, policy update, denied access, employee-initiated operation, deduplication, failure, and retry (capped at 500 records). Deterministic `idempotencyKey` prevents duplicate Google records during retries; exponential backoff runs 5s → 10 minutes.
- **Secured Backend API Routes (`server.ts`):**
  - `GET /api/google/services/available` (authenticated caller; returns only authorized enabled/available flags — zero emails, tokens, scopes, or settings)
  - `GET /api/google/architecture/status` (Super Admin / Director only; `403` otherwise)
  - `POST /api/google/architecture/connect` (Super Admin only; `403` otherwise)
  - `POST /api/google/architecture/disconnect` (Super Admin only; supports central account or single-service modular disconnect)
  - `POST /api/google/architecture/reconnect` (Super Admin only)
  - `POST /api/google/architecture/test` (Super Admin / Director only)
  - `POST /api/google/architecture/services/:serviceId/policy` (Super Admin only)
  - `POST /api/google/architecture/sync/enqueue` (authenticated + role/department policy checked; deduplicated by `idempotencyKey`)
  - `POST /api/google/architecture/sync/:jobId/retry` (Super Admin only)
- **Client Wrapper (`src/lib/google/architectureClient.ts`):**
  - Typed helpers attaching existing session auth headers, storing **zero** Google tokens/secrets in browser storage, and degrading gracefully when disconnected.
- **Environment Placeholders (`.env.example`):**
  - Added empty placeholders only: `GOOGLE_CENTRAL_ACCOUNT_EMAIL`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`.

## 3. Features Tested
- **Unit tests (`src/utils/googleArchitecture.test.ts` + full suite):** **352/352 passed** (12 suites, 0 failed), verifying all 12 service definitions, honest consumer-Gmail eligibility flags, Super Admin-only management, wrong-email block, MFA check, honest missing-credentials behavior, zero token leakage, role/department enforcement, idempotency deduplication, exponential backoff, retry protection, secret redaction, and modular service disconnect isolation.
- **Type-check & build:** `tsc --noEmit` (**0 errors**) and `compile_applet` (**succeeded**).
- **Live server endpoint checks (`http://localhost:3000`):**
  - `GET /api/google/services/available` (unauth) → **HTTP 401**
  - `GET /api/google/architecture/status` (unauth) → **HTTP 403**
  - `POST /api/google/architecture/connect` (unauth) → **HTTP 403**
  - `POST /api/google/architecture/disconnect` (unauth) → **HTTP 403**
  - `POST /api/google/architecture/sync/enqueue` (unauth) → **HTTP 401**
  - `POST /api/google/architecture/sync/GJOB-1/retry` (unauth) → **HTTP 403**
  - `GET /api/auth/policy` (preserved) → **HTTP 200**
- **Browser check (`playwright-cli`, `1440×900`):** Sign-in screen preserves Company Login ID + Super Admin Gmail access; Employee dashboard confirms **Google Integration Center is NOT visible** (`empSeesIntegrationCenter: false`); **0 console errors, 0 warnings**.

## 4. Features Not Completed (Intentionally Deferred to Later Phases / Live Env)
- **Live backend OAuth token exchange:** Requires you to configure real `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REFRESH_TOKEN` values on the server host (never committed to source).
- **Full 12-card Google Integration Center UI:** Reserved for **Phase 36** per the PDF sequence.
- **Service-specific UIs (`My Emails`, `My Calendar`, `My Files`, etc.):** Reserved for **Phases 37–45**.
- **Durable cloud storage for `.data/google-integrations.json`:** Move to Firestore/cloud storage before multi-instance production hosting (150+ staff).

## 5. Errors Discovered & Fixed
- **None** during Phase 35 build, lint, unit tests, API checks, or browser verification.

## 6. Files Modified / Created
- Created: `src/utils/googleArchitecture.ts`
- Created: `src/server/googleIntegrationStore.ts`
- Created: `src/lib/google/architectureClient.ts`
- Created: `src/utils/googleArchitecture.test.ts`
- Created: `PHASE35_CENTRALIZED_GOOGLE_ARCHITECTURE_REPORT.md`
- Modified: `server.ts` (added 9 secured `/api/google/*` routes)
- Modified: `.env.example` (added 4 empty backend Google OAuth placeholder keys)

## 7. Database Changes
- **None** in Firestore (Firebase remains the primary source of truth for identities, tasks, and permissions; zero Supabase added). Server integration metadata persists locally in gitignored `.data/google-integrations.json` (mode `0600`) during development.

## 8. API Permissions Required (When Connecting Live Account)
- Least-privilege scopes per service (requested only when enabled by Super Admin):
  - `drive.file`, `spreadsheets`, `calendar.events`, `documents`, `tasks`, `forms.body.readonly`, `forms.responses.readonly`, `contacts.readonly`, `gmail.readonly` / `gmail.send` (central mailbox only), `script.processes` (Super Admin only).
  - Workspace-only (not available on ordinary `@gmail.com`): `chat.spaces.readonly`, `admin.directory.user.readonly`.

## 9. Additional Costs
- **$0** added by Phase 35 architecture (uses existing Express server, Firebase setup, and standard Google API free quotas). Optional future Google Workspace plan is only needed if you choose to enable Admin SDK or enterprise Chat.

## 10. Confirmation of Existing Functionality Preservation
- Employee Company Login ID + Password login preserved untouched.
- Existing 6 roles, 12 permissions, tasks, approvals, departments, reports, and Sheets/Drive helpers remain intact.
- Employees never see Google Integration Center, credentials, OAuth tokens, or integration settings.
- **352/352 tests pass** with **0 build/lint/console errors**.

## 11. Approval Status
**Phase 35 is ready for your approval.** Reply **Phase 36** to proceed to **Super Admin Google Integration Center**.
