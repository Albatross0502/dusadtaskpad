# DUSAD TASKPAD — Phase 17 Performance & Capacity Testing Report

**Date:** 2027-01-02  
**Status:** **Local Compute, Express Burst & Bundle Benchmarks Measured · Live Cloud Load Tests NOT Yet Executed**  
**Targets Evaluated:** **150 simultaneous employees** (initial) · **500 employees** (future) · **1,000 tasks/day**  
**Gmail Integration:** Remains **PAUSED** until owner completes Google account switch.

> **Honest Completion Status:** Per Phase 17 rules, **live cloud capacity targets are NOT claimed as achieved yet** because Firebase/Firestore, Supabase, Google Sheets, and Google Drive credentials are not connected in this container. All numbers below are **real measured local results** clearly separated from **untested live cloud estimates**.

---

## 1. Real Measured Local Benchmarks

### A. Express API Concurrent Request Burst (`http://localhost:3000`)
| Endpoint & Concurrency | OK / Fail | Total Time | p50 | p95 | p99 | Max |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /api/auth/policy` × **150** | 150 / 0 (0% fail) | 256.5 ms | 105.4 ms | 118.7 ms | 119.3 ms | 182.9 ms |
| `GET /api/storage/status` × **150** | 150 / 0 (0% fail) | 147.8 ms | 69.4 ms | 112.8 ms | 114.5 ms | 115.0 ms |
| `GET /api/auth/policy` × **500** | 500 / 0 (0% fail) | 590.5 ms | 300.6 ms | 357.8 ms | 362.4 ms | 369.4 ms |

### B. Core Application Engines (Node.js v22, single thread)
| Operation | Scale | Measured Time | Heap Δ / Output Size |
| --- | --- | --- | --- |
| Dashboard KPI summary | 1,000 tasks | 7.23 ms | +0.93 MB |
| Dashboard KPI summary | 5,000 tasks | 28.04 ms | +2.08 MB |
| Dashboard KPI summary | 10,000 tasks | 36.04 ms | +1.96 MB |
| Department summaries (32 depts) | 1,000 / 10,000 tasks | 2.12 ms / 33.91 ms | +1.27 MB / −2.49 MB |
| Employee summaries (before fix, $O(E \times T)$) | 500 emp × 5,000 / 10,000 tasks | 101.08 ms / 179.81 ms | +1.58 MB / +10.01 MB |
| Employee summaries (after fix, $O(E + T)$) | 500 emp × 5,000 / 10,000 tasks | 96.46 ms / **105.81 ms** | Single-pass `Map` (41% faster at 10k) |
| Search & filter | 1,000 / 10,000 tasks | 0.38 ms / 0.75 ms | +0.01 MB / 0.00 MB |
| Report filter (32 depts) | 10,000 tasks | 12.52 ms | +0.11 MB |
| Status distribution chart data | 10,000 tasks | 4.53 ms | +0.40 MB |
| Task sort (`due_asc`) | 10,000 tasks | 6.58 ms | +0.80 MB |
| CSV export | 1,000 tasks | 17.82 ms | 180.1 KB |
| XLSX workbook export | 1,000 tasks | 37.90 ms | 560.0 KB (+4.13 MB heap) |
| XLSX workbook export | 5,000 tasks | 100.06 ms | 2,802.4 KB (+10.48 MB heap) |
| Google Sheets sync planner | 150 / 500 employees | 50.32 ms / 82.81 ms | −14.64 MB / +1.74 MB |
| Migration transform + chunk (`<= 450`/batch) | 500 emp, 1,000 tasks | 11.57 ms | 7 Firestore batches (+3.62 MB) |

### C. Production Frontend Bundle Sizes (`dist/assets/`)
| Asset | Raw Size | Gzip Size | Notes |
| --- | --- | --- | --- |
| `module-admin-system-*.js` | **3,519.5 KB** | **754.4 KB** | **Watch item:** near 4,096 KB PWA precache cap |
| `module-performance-*.js` | 1,285.6 KB | 279.1 KB | Includes charts/performance |
| `index-*.js` | 1,108.6 KB | 174.6 KB | Main app shell |
| `module-reports-*.js` | 777.8 KB | 185.6 KB | Reports & export logic |
| `vendor-pdf-*.js` | 762.9 KB | 162.3 KB | Lazy-loaded jsPDF stack |
| `vendor-react-*.js` | 525.9 KB | 99.3 KB | React runtime |
| `module-org-docs-comm-*.js` | 451.8 KB | 74.3 KB | Org, Drive, Comms |
| `index-*.css` | 148.5 KB | 19.1 KB | Tailwind CSS |
| Remaining small chunks | 87.2 KB | 17.8 KB | Icons, foundation, runtime |
| **Total JS + CSS** | **~8.67 MB** | **~1.77 MB** | Split recommended before live mobile rollout |

---

## 2. Bottlenecks Found & Actions Taken

1. **CRITICAL — Office-NAT Simultaneous Login Block (Fixed):**
   - `companyAuthRoutes.ts` previously limited `POST /api/auth/company-login` to **25 requests / 15 min per IP**. If 150 employees signed in simultaneously from one office Wi-Fi / NAT IP, **125 employees (83.3%)** would be blocked with HTTP `429`.
   - **Fix:** Raised `loginIpLimiter` to a configurable default of **250 / 15 min** (`LOGIN_IP_RATE_LIMIT_MAX`, bounded 25–2000) while keeping per-Login-ID brute-force limiting strict at **12 / 15 min** and DB lockout intact.
2. **Performance — `computeEmployeeSummaries` $O(E \times T)$ Scaling (Fixed):**
   - Rewrote from nested `employees.map(emp => tasks.filter(...))` to a single-pass `Map<string, TaskRecord[]>` index with per-task assignee deduplication.
3. **Database Scaling — Missing Composite Indexes (Prepared):**
   - Added `firestore.indexes.json` defining 8 composite indexes across `tasks`, `notifications`, `activityLogs`, `syncQueue`, and `employees` (ready to deploy with Firebase).
4. **Frontend Watch Item — Bundle Size Near PWA Limit (Documented):**
   - `module-admin-system` (`3.52 MB raw`) sits 480 KB below Workbox's 4 MB precache ceiling. Split Firebase/Supabase SDKs and lazy-load admin screens before scaling beyond 150 mobile staff.

---

## 3. Cloud Quotas, Usage & Estimated Monthly Cost (Projected — Not Live Tested)

| Component | 150 Employees · 1,000 tasks/day | 500 Employees · 1,000 tasks/day | Limit / Quota Note |
| --- | --- | --- | --- |
| **Firestore Writes/day** | ~4,000–8,000 (task + history + notif + audit) | ~8,000–15,000 | Spark free: 20k/day (tight at 500 emp) |
| **Firestore Reads/day** | ~40,000–90,000 (with pagination & listeners) | ~120,000–250,000 | **Exceeds Spark 50k/day → Blaze required** |
| **Firestore Storage** | ~0.5–1.5 GB/year (metadata only, no blobs) | ~1.5–3.0 GB/year | Blaze includes 1 GB free, then ~$0.18/GB |
| **Google Sheets API** | 1 batched sync (~1–5 writes/sync) | 1 batched sync (~1–5 writes/sync) | 60 writes/min limit — **must use `batchUpdate`** |
| **Google Drive Storage** | ~2–15 GB/month (attachments) | ~5–40 GB/month | Google Workspace / Drive storage plan needed |
| **Cloudflare Workers / Pages** | Free / $5/mo Paid | $5/mo Paid | Fast edge caching for static assets |
| **Estimated Monthly Total (excl. WhatsApp/Drive plan)** | **~$0–$20 / mo** (Blaze pay-as-you-go) | **~$25–$85 / mo** (Blaze + Functions) | Actual cost depends on unpaginated reads & listeners |

> **Important Quota Warning:** Never load all historical tasks via live `onSnapshot` listeners for 150–500 concurrent tabs. Always paginate task lists (25–50 rows/page) and scope real-time listeners to today's/active items only.

---

## 4. Not Yet Live-Tested (Pending Live Credentials / Account Switch)

The following **require real connected cloud infrastructure** and must be re-run after Phase 15 live migration & Firebase/Google setup:
- Simultaneous live Firebase Auth logins (150 concurrent sessions)
- Live Firestore concurrent writes, transaction contention, and cold listener fan-out
- Real Google Drive multipart upload/download throughput & concurrency
- Live Google Sheets API `batchUpdate` sync latency & retry behavior under 429 throttling
- Real mobile 4G/3G Lighthouse & Core Web Vitals on the deployed Cloudflare Worker URL
