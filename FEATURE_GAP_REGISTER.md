# DUSAD TASKPAD — FEATURE GAP REGISTER (Phase 0)

**Date:** 2026-12-23  
**Standard Statuses Used:** `Existing and verified` · `Existing but incomplete` · `Missing` · `Needs correction` · `Pending clarification`

---

## 1. PART C — Five New Mandatory Requirements (Highest Priority)

| Req ID | Source | Module | Existing Implementation | Missing Functionality / Issue | Required Enhancement | Deps | Permission Req | Acceptance Criteria | Phase | Test Result | Final Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **C-01** | Prompt §11 | Custom Dates (All Modules) | Presets only in Dashboard & Performance; single `dateFrom`/`dateTo` in Reports & Activity; none in Tasks/Approvals/Board/Calendar. | Cannot pick single date, multiple ranges, multiple individual dates, or combined range + individual dates. | Build reusable `CustomDateFilter` component & `matchesCustomDateSelection()` pure utility supporting 5 selection modes; wire into **every** module, chart, report, printout & CSV export; block `start > end`. | `types/domain.ts` | All roles (within authorised scope) | Single date, single range, multiple ranges, multiple dates, combined selection, invalid-range block, clear/reset all match across UI, charts, CSV & print. | Phase 9 & 12 | Not tested | **Missing** |
| **C-02** | Prompt §12 | Department & Sub-Dept Master | 7 seed departments; `DepartmentsView.tsx` has `Trash2` `removeSubDepartment` button; `applyDepartmentSave` clears employee `subDepartment`. | Missing **30-department exact master**; sub-dept deletion exists; no independent sub-dept `active`/restricted state or Active/Restricted filter views. | Seed all **30 exact department names** without renaming/merging; convert sub-departments to structured records `{ id, name, active, restrictedAt?, restrictedById? }`; remove `Trash2` delete; provide **Add & Restrict Only** for Admin & Director; preserve historical refs everywhere. | `types/domain.ts`, `demoDataset.ts`, `organisation.ts` | Admin & Director only (`manage_organisation`) | All 30 names preserved verbatim; Admin & Director can add/restrict depts & sub-depts; zero delete buttons; restricted entries blocked for new assignments but readable in historical tasks/reports. | Phase 6 | Not tested | **Needs correction** |
| **C-03** | Prompt §13 | Task Status: `Closed But Incomplete` | Uses `status: 'On Hold'` + `closedIncomplete: true` flag. | Exact status string **`Closed But Incomplete`** is missing from `TaskStatus`, `TASK_BOARD_COLUMNS`, filters, charts, badges, exports & printouts. | Add `'Closed But Incomplete'` to `TaskStatus`; migrate legacy `closedIncomplete: true` tasks on load; exclude from Completed credit; render consistently across all 10 required views; require reason & confirmation. | `types/domain.ts`, `tasks.ts`, `approvals.ts`, `planning.ts`, `performance.ts`, `reports.ts` | Authorised reviewer / manager / Director / Admin | Exact label `Closed But Incomplete` appears everywhere; never counted as Completed; mandatory reason & history preserved. | Phase 5 | Not tested | **Needs correction** |
| **C-04** | Prompt §14 | Edit Existing Task Details | `TaskForm.tsx` supports edit mode via `handleSaveTask`. | No field-level old→new diff history, no editor reason prompt, no unsaved-change warning, no edit permission gate on button, no edit notifications to affected assignee/reviewer. | Enforce edit permission gate; add dirty-state/unsaved warning; confirm important edits (assignee/deadline/dept/approval chain); append structured `editHistory` diffs (old, new, editor, date/time, reason); trigger notifications; preserve comments/attachments/approvals. | `types/domain.ts`, `tasks.ts`, `TaskForm.tsx`, `TaskWorkspace.tsx` | Role/permission checked (`edit_any_task` or authorised creator) | Only authorised users see Edit; validation + unsaved warning + confirmation work; old→new diffs appear in Task History & Audit Log; prior comments/attachments/approvals untouched. | Phase 4 | Not tested | **Existing but incomplete** |
| **C-05** | Prompt §15 | Automatic Closing Identity & History | `completedAt` (date only, no actor/time); `rejectedById` + `rejectedAt` (date only, no name/time); reopening wipes these fields. | Missing `closedById`, `closedByName`, `closedDate`, `closedTime`, `closureStatus`, `closureReason`, and append-only `closureHistory[]`; no `Not Available` fallback for legacy closures. | Auto-capture actual closing user on both `Completed` and `Closed But Incomplete` transitions; preserve append-only `closureHistory[]` across reopen + re-close; show `Not Available` when legacy identity is missing; include in Task Workspace, Activity, Reports, Exports & Printouts. | `types/domain.ts`, `taskWorkspace.ts`, `approvals.ts`, `reports.ts` | Recorded automatically for any authorised closer | First closure, reopen, second closure all preserved in order; actual closer (not creator/assignee) recorded; legacy tasks show `Not Available`; visible in details, reports, CSV & print. | Phase 5 | Not tested | **Missing** |

---

## 2. PART D — Gmail & WhatsApp Notification Interfaces (§16)

| Req ID | Source | Module | Existing | Missing / Enhancement | Phase | Status |
|---|---|---|---|---|---|---|
| **D-01** | Prompt §16 | Missing Notification Events | 11 events exist in `communication.ts`. | Add 6 missing event types: `Task reassigned`, `Deadline approaching`, `Due today`, `Daily pending reminder`, `Deadline changed`, `Task cancelled`. | Phase 11 | **Existing but incomplete** |
| **D-02** | Prompt §16 | Gmail Interface & Previews | None. | Branded email preview modal/panel showing Task ID, title, dept, priority, assignment date, deadline, secure task link placeholder, manager alert rules (clearly marked **Demo / Not Sent**). | Phase 11 | **Missing** |
| **D-03** | Prompt §16 | WhatsApp Business Interface | None. | Platform settings, approved template list, mobile number & consent status, template preview, simulated test notification, delivery status, failure & retry UI (**Demo / Not Sent**). | Phase 11 | **Missing** |
| **D-04** | Prompt §16 | Channel Preferences & Failure Isolation | Event toggles only (`dusad_taskpad_notification_prefs_v1`). | Per-channel toggles (In-App / Gmail / WhatsApp), independent delivery history, error details, retry controls, provider status banner, escalation config; Gmail failure never blocks WhatsApp & vice versa. | Phase 11 | **Missing** |

---

## 3. PART F — Complete Bilingual Interface: EN | हिंदी (§19)

| Req ID | Source | Module | Existing | Missing / Enhancement | Phase | Status |
|---|---|---|---|---|---|---|
| **F-01** | Prompt §19 | Centralised i18n (`en.json`, `hi.json`) | None. | Create `src/i18n/en.json`, `src/i18n/hi.json`, `LanguageContext` with English fallback, Unicode Devanagari font (`Noto Sans Devanagari` in `index.html`), persisted preference. | Phase 2 | **Missing** |
| **F-02** | Prompt §19 | Always-Visible `EN \| हिंदी` Switcher | None. | Place in Login, Header, Profile menu, and System Settings; instant switch with zero reload/logout, preserving route, session & unsaved form values; do not translate user-entered data/names/IDs/emails. | Phase 2 & 15 | **Missing** |
| **F-03** | Prompt §19 | Static UI, Notifications & Exports Translation | Bilingual comment starters only. | Translate static labels across shell, dashboards, tasks, modals, errors, reports & language-aware CSV headers; keep voice typing language selector independent of UI language. | Phases 2–15 | **Missing** |

---

## 4. PART B — Post-F16 Productivity, Intelligence, Operations, UX & AI (§6–§10)

| Req ID | Category | Feature | Existing | Required Phase | Status |
|---|---|---|---|---|---|
| **B-01** | Productivity §6.1 | Quick task creation from relevant screens | Create button on Director Dashboard only | Phase 13 | **Existing but incomplete** |
| **B-02** | Productivity §6.2 | Draft saving & autosave interface | None | Phase 13 | **Missing** |
| **B-03** | Productivity §6.3 | Duplicate submission prevention | None on `TaskForm` submit | Phase 4 | **Missing** |
| **B-04** | Productivity §6.4–6.7 | Bulk selection, reassign, priority/deadline, status update w/ confirm | None | Phase 13 | **Missing** |
| **B-05** | Productivity §6.8 | Reusable task template library (non-recurring) | Only recurring templates exist | Phase 7 | **Missing** |
| **B-06** | Productivity §6.9–6.10 | Task dependencies & Blocked status/reporting | None | Phase 13 | **Missing** |
| **B-07** | Productivity §6.11–6.12 | Employee workload dashboard & redistribution | Basic counts in org/perf only | Phase 13 | **Missing** |
| **B-08** | Productivity §6.13 | Saved filters & saved views | None | Phase 13 | **Missing** |
| **B-09** | Productivity §6.14 | Global search (tasks, employees, depts, IDs) | Header search searches nav routes only | Phase 13 | **Existing but incomplete** |
| **B-10** | Productivity §6.15–6.16 | Subtasks/checklists & parent completion validation | None | Phase 13 | **Missing** |
| **B-11** | Productivity §6.17 | Task handover & absence reassignment | None | Phase 13 | **Missing** |
| **B-12** | Productivity §6.18 | Deadline extension requests & manager decisions | None | Phase 13 | **Missing** |
| **B-13** | Productivity §6.19 | `@mentions` & threaded comment replies | Flat comments + voice typing only | Phase 10 | **Existing but incomplete** |
| **B-14** | Productivity §6.20–6.22 | Daily employee, dept & company summaries | Dashboards exist; no daily summary view/export | Phase 12 | **Existing but incomplete** |
| **B-15** | Productivity §6.23 | Configurable escalation interfaces | None | Phase 13 | **Missing** |
| **B-16** | Productivity §6.24 | Task duplication (new ID, clean history) | None | Phase 4 | **Missing** |
| **B-17** | Productivity §6.25 | Offline draft protection & conflict indicators | None | Phase 13 | **Missing** |
| **B-18** | Productivity §6.26–6.27 | Confirmation dialogs & unsaved-change warnings | Delete/deactivate confirms exist; no unsaved-change guard | Phase 4 & 13 | **Existing but incomplete** |
| **B-19** | Productivity §6.28 | Excel (`.xlsx`) & PDF export | UTF-8 CSV + browser Print only | Phase 12 | **Existing but incomplete** |
| **B-20** | Intelligence §7 | Task risk, workflow rules, smart priority, bottleneck, acceptance, delay reason, blocked report, work evidence, reviewer response time, ownership history | `requiredEvidence` text label only | Phase 14 | **Missing** |
| **B-21** | Operations §8 | Daily work planner, announcements, policy acknowledgement, dept objectives, task SLA, holiday/working calendar, delegation authority, emergency task mode, mgmt review notes, employee activity timeline | `UserActivityView` exists; others missing | Phase 6, 9 & 14 | **Missing** |
| **B-22** | UX §9 | Keyboard shortcuts, recently viewed tasks, pinned tasks, personal dashboard settings, accessibility settings, display preferences, smart empty states, help centre | Help centre & smart empty states exist | Phase 15 | **Existing but incomplete** |
| **B-23** | AI UI §10 | Mock/API-ready AI task description, checklist suggestions, Ask TASKPAD, meeting-to-task, performance insights, report summaries, voice-to-task drafts | None (must be clearly labelled Mock/Unavailable) | Phase 14 | **Missing** |

---

## 5. PART E & G — Organisation, Permissions & Reliability (§17–§20)

| Req ID | Source | Feature | Existing | Required Enhancement | Phase | Status |
|---|---|---|---|---|---|---|
| **E-01** | Prompt §17 | Wire `permissionMatrix` to runtime UI gates | Matrix saved in LocalStorage only; not enforced across Task/Org/Report buttons | Enforce simulated matrix across UI actions; add scopes (Company, Dept, Sub-dept, Team, Employee, Task) & cross-dept policy toggle. | Phase 6 | **Existing but incomplete** |
| **E-02** | Prompt §17 | Unresolved Director employee-account permissions | Treated identically to Admin in `canManageOrganisation` | Flag pending clarification in UI & docs; preserve Director vs. Admin distinction. | Phase 6 | **Pending clarification** |
| **E-03** | Prompt §11, §13 | F11 Early Completion & `Not Checked` metrics | Has on-time/late/overdue/returned/rejected | Add Early completion count & `Not Checked` metric (completed without reviewer check). | Phase 12 | **Existing but incomplete** |
| **G-01** | Prompt §20 | Reliability & Security Readiness Interfaces | Manual JSON backup/restore & Data Status exist | Add clearly labelled frontend-only states for duplicate detection, failed-login monitor, concurrent-edit conflict detector, attachment access control notice, app health, automation monitor, error log, and data migration readiness. | Phase 15 | **Existing but incomplete** |
| **G-02** | Prompt §2.11 | Task Delete vs. History Preservation | `handleDeleteTask` permanently removes tasks | Await user decision (C-01) before altering existing Delete Task control. | Phase 4 | **Pending clarification** |
