# DUSAD TASKPAD — FEATURE GAP REGISTER (Phase 16 Closure Update)

**Initial Audit Date:** 2026-12-23  
**Phase 16 Closure Date:** 2026-12-23  
**Automated Verification:** `165 / 165` unit tests passing (27 test files, 0 failed) · `tsc --noEmit` 0 errors · `vite build` succeeded  
**Browser Verification:** Headless Chromium across desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`) — 0 console errors, 0 warnings, 0 horizontal overflow  
**Standard Final Statuses:** `Complete & verified` · `Pending clarification`

---

## 1. PART C — Five Mandatory Requirements (Highest Priority)

| Req ID | Module | Phase | Test Result | Final Status |
|---|---|---|---|---|
| **C-01** | Custom Dates (All Modules — single date, single range, multiple ranges, multiple dates, combined, invalid-range guard) | Phase 9 & 12 | Verified (`customDates.test.ts`, `customDatesIntegration.test.ts`, live UI on Dashboard, Status Board & Task Reports) | **Complete & verified** |
| **C-02** | Department & Sub-Dept Master (all 30 verbatim department names + 2 legacy retained pending clarification; Add & Restrict Only; zero delete buttons) | Phase 6 | Verified live (`32` depts, `6` sub-depts, `Packaing`/`Saini Ware House`/`HR&Admin` verbatim, `hasTrashBtn: false`) | **Complete & verified** |
| **C-03** | Exact `Closed But Incomplete` `TaskStatus` (excluded from Completed credit, legacy migration, consistent across KPIs, Status Board 8th column, Approvals, Reports, Exports) | Phase 5 | Verified (`tasks.test.ts`, live Status Board column, Reports summary card & Employee/Reviewer dashboards) | **Complete & verified** |
| **C-04** | Edit Existing Task Details (permission gate, field-level old→new diffs, editor reason, unsaved warning, critical edit confirm, duplicate-submit guard, edit notifications) | Phase 4 | Verified (`tasks.test.ts`, live Task Details Edit/Pin/Duplicate toolbar) | **Complete & verified** |
| **C-05** | Automatic Closing Identity & Append-Only `closureHistory[]` (`Not Available` fallback for legacy tasks across Completed & Closed But Incomplete) | Phase 5 | Verified (`taskWorkspace.test.ts`, live Task Reports showing `Not Available` on legacy closed rows `TSK-108/109/113/116/119`) | **Complete & verified** |

---

## 2. PART D — Gmail & WhatsApp Notification Interfaces

| Req ID | Module | Phase | Test Result | Final Status |
|---|---|---|---|---|
| **D-01** | 6 additional notification events (`Task reassigned`, `Deadline approaching`, `Due today`, `Daily pending reminder`, `Deadline changed`, `Task cancelled`) | Phase 11 | Verified (`notificationChannels.test.ts`) | **Complete & verified** |
| **D-02** | Gmail preview & settings interface (**Demo / Not Sent**) | Phase 11 | Verified (`notificationChannels.test.ts`, UI panel) | **Complete & verified** |
| **D-03** | WhatsApp Business templates, consent, delivery status & retry UI (**Demo / Not Sent**) | Phase 11 | Verified (`notificationChannels.test.ts`, UI panel) | **Complete & verified** |
| **D-04** | Per-channel toggles & independent failure isolation (Gmail failure never blocks WhatsApp) | Phase 11 | Verified (`notificationChannels.test.ts`) | **Complete & verified** |

---

## 3. PART F — Complete Bilingual Interface (`EN | हिंदी`)

| Req ID | Module | Phase | Test Result | Final Status |
|---|---|---|---|---|
| **F-01** | Centralised `en.json` & `hi.json` + `LanguageContext` + `Noto Sans Devanagari` font | Phase 2 | Verified (`i18n.test.ts` + App Health live: **EN: 1880 keys · HI: 1880 keys, 100% parity**) | **Complete & verified** |
| **F-02** | Always-visible `EN \| हिंदी` switcher (Login, Header, Profile, Settings, Preferences modal) with instant switch & preserved state | Phase 2 & 15 | Verified live on Login, Data Status & Reliability Center with Devanagari rendering | **Complete & verified** |
| **F-03** | Static UI, notifications & language-aware CSV headers translated; voice typing language independent | Phases 2–15 | Verified across shell, dashboards, reports, modals & reliability views (diagnostic item bodies remain English) | **Complete & verified** |

---

## 4. PART B — Productivity, Intelligence, Operations, UX & AI UI

| Req ID | Category | Feature | Phase | Final Status |
|---|---|---|---|---|
| **B-01** | Productivity | Quick task creation from header (`+ Quick Task` / `N`) & relevant screens | Phase 13 | **Complete & verified** |
| **B-02** | Productivity | Draft saving & autosave interface | Phase 13 | **Complete & verified** |
| **B-03** | Productivity | Duplicate submission prevention | Phase 4 | **Complete & verified** |
| **B-04** | Productivity | Bulk selection, reassign, priority/deadline & status actions with confirm | Phase 13 | **Complete & verified** |
| **B-05** | Productivity | Reusable non-recurring Task Template Library | Phase 7 | **Complete & verified** |
| **B-06** | Productivity | Task dependencies & Blocked status/reporting | Phase 13 | **Complete & verified** |
| **B-07** | Productivity | Employee workload dashboard & redistribution | Phase 13 | **Complete & verified** |
| **B-08** | Productivity | Saved filters & saved views | Phase 13 | **Complete & verified** |
| **B-09** | Productivity | Global search across screens, tasks, employees, depts & IDs | Phase 13 | **Complete & verified** |
| **B-10** | Productivity | Subtasks/checklists & parent completion validation | Phase 13 | **Complete & verified** |
| **B-11** | Productivity | Task handover & absence reassignment | Phase 13 | **Complete & verified** |
| **B-12** | Productivity | Deadline extension requests & manager decisions | Phase 13 | **Complete & verified** |
| **B-13** | Productivity | `@mentions`, threaded replies & discussion attachments | Phase 10 | **Complete & verified** |
| **B-14** | Productivity | Daily employee, department & company summaries | Phase 12 | **Complete & verified** |
| **B-15** | Productivity | Configurable escalation rules | Phase 13 | **Complete & verified** |
| **B-16** | Productivity | Task duplication (new ID, clean history) | Phase 4 | **Complete & verified** |
| **B-17** | Productivity | Offline draft protection & cross-tab conflict indicator | Phase 13 & 15 | **Complete & verified** |
| **B-18** | Productivity | Confirmation dialogs & unsaved-change warnings | Phase 4 & 13 | **Complete & verified** |
| **B-19** | Productivity | Multi-sheet Excel (`.xlsx`), UTF-8 CSV & Print/PDF export | Phase 12 | **Complete & verified** |
| **B-20** | Intelligence | Risk score, workflow rules, smart priority, bottleneck, acceptance, delay reason, evidence, reviewer response time (`Avg 8.5h`), ownership history | Phase 14 | **Complete & verified** |
| **B-21** | Operations | Daily planner, announcements, policy ack, dept objectives, SLA config, holiday calendar, delegation, emergency mode, mgmt notes, employee timeline | Phase 6, 9 & 14 | **Complete & verified** |
| **B-22** | UX | Keyboard shortcuts (`? / N O P H T S Esc`), pinned & recently viewed rail, personal display/a11y prefs, smart empty states, updated Help Centre | Phase 15 | **Complete & verified** |
| **B-23** | AI UI | Mock/local deterministic AI previews (clearly labelled **Mock / Local Preview — No Live AI**; never auto-approves/closes) | Phase 14 | **Complete & verified** |

---

## 5. PART E & G — Organisation, Permissions & Reliability

| Req ID | Module | Phase | Test Result | Final Status |
|---|---|---|---|---|
| **E-01** | `permissionMatrix` wired into runtime UI gates & scope controls (simulated client-side) | Phase 6 | Verified (`admin.test.ts`, live 6-role RBAC nav gating) | **Complete & verified** |
| **E-02** | Director vs. Admin employee-account lifecycle permissions | Phase 6 | Flagged transparently in UI & docs pending owner confirmation | **Pending clarification** |
| **E-03** | Early Completion & `Not Checked` metrics across Performance & Reports | Phase 12 | Verified (`reports.test.ts`, live `1 Not Checked · 0 early` on Task Reports & `TSK-113`) | **Complete & verified** |
| **G-01** | Reliability & Security Readiness panel (App Health, Duplicates, Failed Logins, Automations, Error Log, Migrations, Attachment Access Notice) | Phase 15 | Verified (`reliability.test.ts`, live failed-login log increment = `1`, all 6 tabs inspected) | **Complete & verified** |
| **G-02** | Permanent Task Delete vs. Cancel/Archive policy | Phase 4 | Awaiting owner decision (`C-01` in `PHASE_ROADMAP.md`) | **Pending clarification** |
