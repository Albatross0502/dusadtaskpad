# Security Summary

**Reviewed Files**: 14 (Firestore rules, blueprint, validation helpers, Express auth & Drive routes, Drive/Sheets client helpers, UI link components, HTTP headers)  
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
| --- | --- | --- | --- | --- | --- | --- |
| Privilege Boundary | `firestore.rules` | 38–615 | Normal admins (`director`) and deactivated admin docs could satisfy admin checks and modify `/admins`, `/authIdentities`, `/permissionMatrix`, `/departmentPermissions`, and `/systemSettings/global`. | High | Fixed | Added `active == true` verification inside `isAdmin()`, introduced `isSuperAdmin()`, and restricted privileged collections to `isSuperAdmin()`. |
| Task Status Validation | `firestore.rules`, `firebase-blueprint.json`, `src/lib/firebase/validation.ts` | 195, 176, 36 | Validation schemas used 7 mismatched task statuses instead of the app's 8 canonical statuses. | High | Fixed | Synchronized all three files to the exact 8 canonical statuses while preserving `Closed But Incomplete`. |
| Admin Role Escalation | `src/server/companyAuthHelpers.ts`, `src/server/companyAuthRoutes.ts` | 282, 1006, 1177, 1274 | Admin account create, reset-password, and status endpoints allowed a `director` to create or modify `super_admin` and `director` accounts. | High | Fixed | Added `canManageTargetRole(actorRole, targetRole)` and enforced it on all three account-management routes. |
| File Download & Upload Safety | `src/server/driveStorageHelpers.ts`, `src/server/driveStorageRoutes.ts` | 171, 357, 455, 632 | Drive proxy routes lacked upload rate limiting and baseline headers, and served stored MIME types directly without forcing unsafe/unknown types to download. | Medium | Fixed | Added sliding-window upload rate limiting (30 / 15 min per user), `nosniff` + `no-store` headers, and `resolveSafeDownloadHeaders` forcing `attachment` + `application/octet-stream` for non-safe MIME types. |
| External Link Safety | `src/components/documents/GoogleDriveWorkspaceCard.tsx`, `src/components/admin/GoogleSheetsRegisterCard.tsx` | 386, 327 | External Drive and Sheet links used `rel="noreferrer"` and lacked explicit `https://` protocol checks before rendering `href`. | Medium | Fixed | Added `isSafeHttpUrl` / `https://docs.google.com/` guards and upgraded links to `rel="noopener noreferrer"`. |
| Browser Security Headers | `public/_headers` | 1–6 | Cloudflare headers file set cache headers only without baseline browser protection headers. | Medium | Fixed | Added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`. |

### Safeguards Verified
| Area | File | How It's Protected |
| --- | --- | --- |
| Secrets & Owner Identity | `.env.example`, `firestore.rules`, `server.ts` | Private credentials stay in server environment variables; sole owner email is `hardikgautam.2002@gmail.com`; zero hardcoded private keys or plaintext passwords. |
| Employee Privacy (PII) | `firestore.rules` | Email, phone, and exit details live strictly inside `/employees/{id}/private/contact`, readable only by the matching account owner or an active admin. |
| Google Sheets Tampering | `src/lib/google/sheetsHelpers.ts` | One-way 5-column Option A register with header validation and formula escaping; spreadsheet edits cannot alter roles or permissions. |
| Dependency Health | `bun.lock` (`bun audit`) | Zero critical or high advisories; 4 moderate and 1 low advisories are limited to dev/build-time packages (`glob`, `minimatch`). |

## PoC Verification

### Director Attempting to Create or Reset a Super Admin Account

#### Summary
| Field | Value |
| --- | --- |
| Issue Type | Missing Role-Level Authorization Check |
| Impact | High |
| Affected File | `src/server/companyAuthRoutes.ts:1006, 1177, 1274` |
| Test Scenario | A signed-in `director` sends `POST /api/admin/accounts/create` with `{ role: "super_admin" }` or calls `reset-password` / `status` targeting a `super_admin` employee ID. |

#### How It Was Fixed
Added `canManageTargetRole(actorRole, targetRole)` and called it in the create, reset-password, and status endpoints before any auth provider or database mutation occurs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
| --- | --- | --- |
| 1 | Request passes `requireAdmin` (valid active `director`). | Enters route handler |
| 2 | Handler resolves target role and calls `canManageTargetRole('director', 'super_admin')` at `companyAuthRoutes.ts`. | Guard returns `{ allowed: false }` |
| 3 | Route immediately replies HTTP `403` without touching Auth or DB. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by `src/utils/securityAudit.test.ts`; non-`super_admin` callers can no longer create, reset passwords for, lock, or deactivate `super_admin` or `director` accounts.

### Unsafe MIME Type Inline Rendering via Proxy Download

#### Summary
| Field | Value |
| --- | --- |
| Issue Type | Unsafe File Download Header Handling |
| Impact | Medium |
| Affected File | `src/server/driveStorageHelpers.ts:171`, `src/server/driveStorageRoutes.ts:632` |
| Test Scenario | A legacy attachment record specifies `mime_type: "text/html"` or `"image/svg+xml"` and a user requests `/api/storage/drive/files/:fileId` without `?download=1`. |

#### How It Was Fixed
Added `resolveSafeDownloadHeaders`, restricting inline rendering solely to PDF, PNG, JPEG, and WebP, and forcing `application/octet-stream` + `Content-Disposition: attachment` alongside `X-Content-Type-Options: nosniff` for all other types.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
| --- | --- | --- |
| 1 | Proxy download loads attachment metadata containing `mime_type: "text/html"`. | Reaches header builder |
| 2 | `resolveSafeDownloadHeaders('text/html', 'payload.html', false)` checks allowlists. | Downgrades type & sets `attachment` |
| 3 | Browser receives `application/octet-stream`, `attachment`, and `nosniff`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by `src/utils/securityAudit.test.ts`; legacy or unexpected MIME types cannot execute inline on the application origin.
