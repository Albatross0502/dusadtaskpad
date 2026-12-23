# DUSAD TASKPAD — EXISTING FEATURE INVENTORY (Phase 0)

**Date:** 2026-12-23  
**Scope:** Exact verified inventory of all **13 navigation groups / 51 screens**, **6 demo roles**, core components, utilities, and tests currently in `/src/`.

**Status Key:** `Existing and verified` | `Existing but incomplete` | `Needs correction`

---

## 1. Existing Navigation Groups & Screens (13 Groups / 51 Screens)

| # | Group | Screen / Route ID | Primary Component(s) | Current Status | Notes / Known Gaps vs. Super Master Prompt |
|---|---|---|---|---|---|
| 1 | Dashboard | My Dashboard (`dashboard-my`) | `EmployeeDashboard.tsx` | Existing but incomplete | No Custom Dates filter; no EN/HI i18n; no pinned/recent tasks; no Closed But Incomplete KPI card. |
| 1 | Dashboard | Department Dashboard (`dashboard-department`) | `DepartmentManagerDashboard.tsx` / `TeamLeaderDashboard.tsx` | Existing but incomplete | No Custom Dates filter; no EN/HI i18n; no Closed But Incomplete KPI breakdown. |
| 1 | Dashboard | Company Dashboard (`dashboard-company`) | `DirectorDashboard.tsx` / `AdminDashboard.tsx` | Existing but incomplete | Only preset date dropdown (`all/today/next_7_days/overdue/this_month`); no Custom Dates; no EN/HI i18n. |
| 2 | Tasks | My Tasks (`tasks-my`) | `TaskListView.tsx` | Existing but incomplete | No bulk actions, no Custom Dates, no saved views, no `Closed But Incomplete` filter option. |
| 2 | Tasks | All Authorised Tasks (`tasks-all`) | `TaskListView.tsx` | Existing but incomplete | Same as above; has Delete Task button (flagged in C-01). |
| 2 | Tasks | Create Task (`tasks-create`) | `TaskForm.tsx` | Existing but incomplete | 18-field validated form works; missing draft autosave, unsaved-change warning, subtasks/checklists, dependencies, task duplication, AI mock assist, and edit diff/reason capture. |
| 2 | Tasks | Task Details (`tasks-details`) | `TaskWorkspace.tsx` | Existing but incomplete | Dedicated workspace works; missing closing user name/time/history (`closureHistory[]`), `Closed But Incomplete` status label, field-edit audit diff, @mentions, threaded replies, subtasks, dependencies, work evidence, ownership timeline. |
| 2 | Tasks | Assigned by Me (`tasks-assigned-by-me`) | `TaskListView.tsx` | Existing but incomplete | Missing Custom Dates, bulk actions, saved views. |
| 2 | Tasks | Submitted Tasks (`tasks-submitted`) | `TaskListView.tsx` | Existing but incomplete | Excludes `closedIncomplete`; missing Custom Dates. |
| 2 | Tasks | Returned Tasks (`tasks-returned`) | `TaskListView.tsx` | Existing but incomplete | Excludes `closedIncomplete`; missing Custom Dates. |
| 2 | Tasks | Completed Tasks (`tasks-completed`) | `TaskListView.tsx` | Existing but incomplete | Distinguishes verified vs unverified in dashboards; missing closing user/time columns & Custom Dates. |
| 2 | Tasks | Overdue Tasks (`tasks-overdue`) | `TaskListView.tsx` | Existing but incomplete | Works; missing Custom Dates & escalation controls. |
| 3 | Task Management | Daily (`cat-daily`) | `TaskListView.tsx` | Existing and verified | Kept separate from recurrence; needs Custom Dates & Closed But Incomplete status consistency. |
| 3 | Task Management | Weekly (`cat-weekly`) | `TaskListView.tsx` | Existing and verified | Same as above. |
| 3 | Task Management | Monthly (`cat-monthly`) | `TaskListView.tsx` | Existing and verified | Same as above. |
| 3 | Task Management | Other (`cat-other`) | `TaskListView.tsx` | Existing and verified | Does not imply yearly recurrence; needs Custom Dates. |
| 4 | Work Planning | Recurring Tasks (`planning-recurring`) | `RecurringTasksView.tsx` | Existing but incomplete | Daily/Weekly/Monthly/Yearly templates + duplicate-safe generation work; separate Task Template Library (non-recurring reusable templates) is missing. |
| 4 | Work Planning | Calendar (`planning-calendar`) | `CalendarScheduleView.tsx` | Existing but incomplete | Monthly/weekly/daily schedule; missing Custom Dates filter and holiday/working calendar. |
| 4 | Work Planning | Status Board (`planning-board`) | `StatusBoardView.tsx` | Existing but incomplete | 7-column workflow board (`Assigned`–`Completed`); missing `Closed But Incomplete` column & Custom Dates. |
| 5 | Approvals | My Reviews (`approvals-my-reviews`) | `ApprovalsQueueView.tsx` | Existing but incomplete | Works; missing Custom Dates, SLA/response time metrics. |
| 5 | Approvals | Pending Approvals (`approvals-pending`) | `ApprovalsQueueView.tsx` | Existing but incomplete | Works; missing multi-stage progression tracking & Custom Dates. |
| 5 | Approvals | Returned Tasks (`approvals-returned`) | `ApprovalsQueueView.tsx` | Existing and verified | Mandatory return reason enforced; needs Custom Dates. |
| 5 | Approvals | Approved Tasks (`approvals-approved`) | `ApprovalsQueueView.tsx` | Existing and verified | Needs closing user/time display & Custom Dates. |
| 5 | Approvals | Rejected / Incomplete Tasks (`approvals-rejected`) | `ApprovalsQueueView.tsx` | Needs correction | Uses `status: 'On Hold'` + `closedIncomplete: true` flag instead of exact status **`Closed But Incomplete`**. Reopening erases prior closure metadata. |
| 5 | Approvals | Approval History (`approvals-history`) | `ApprovalHistoryView.tsx` | Existing but incomplete | Chronological local log; missing Custom Dates & closing-event history. |
| 6 | Performance | My Performance (`perf-my`) | `PerformanceView.tsx` | Existing but incomplete | Only `all / this_month / last_30_days`; missing Early completion & `Not Checked` metrics and Custom Dates. |
| 6 | Performance | Employee Performance (`perf-employee`) | `PerformanceView.tsx` | Existing but incomplete | CSV export works; missing Custom Dates & `Closed But Incomplete` column parity across all views. |
| 6 | Performance | Department Performance (`perf-department`) | `PerformanceView.tsx` | Existing but incomplete | Missing Custom Dates. |
| 6 | Performance | Company Performance (`perf-company`) | `PerformanceView.tsx` | Existing but incomplete | Missing Custom Dates & status distribution item for `Closed But Incomplete`. |
| 7 | Organisation | Employees (`org-employees`) | `EmployeesDirectoryView.tsx` | Existing but incomplete | Directory/profile/add/edit/toggle-active work; missing task/performance history drawer per employee & real 30-dept support. |
| 7 | Organisation | Departments (`org-departments`) | `DepartmentsView.tsx` | **Needs correction** | Only 7 seed departments (missing 30-dept master). **Contains `Trash2` sub-department deletion** (`removeSubDepartment`), violating Add & Restrict Only. No independent sub-department Restrict/Active status. |
| 7 | Organisation | Reporting Hierarchy (`org-hierarchy`) | `ReportingHierarchyView.tsx` | Existing but incomplete | Visual tree + cycle guard work; missing delegation authority management UI. |
| 8 | Communication | Task Discussion (`comm-discussion`) | `TaskDiscussionView.tsx` | Existing but incomplete | Bilingual EN/HI comments + Web Speech voice typing work; missing threaded replies, @mentions, and inline comment attachments. |
| 8 | Communication | Notifications (`comm-notifications`) | `NotificationsView.tsx` | Existing but incomplete | 11 in-app event types + prefs + scan work; **missing Gmail & WhatsApp Business interfaces**, templates, delivery history, retry UI, and 6 new event types. |
| 9 | Documents | Task Attachments (`docs-attachments`) | `TaskAttachmentsLibraryView.tsx` | Existing and verified | LocalStorage (`≤350 KB`) & IndexedDB (`≤5 MB`) previews/downloads/filters verified. |
| 9 | Documents | Linked Documents (`docs-linked`) | `LinkedDocumentsView.tsx` | Existing and verified | Safe `http`/`https` validation, CRUD, filtering verified. |
| 10 | Reports | Task Reports (`reports-tasks`) | `ReportsView.tsx` | Existing but incomplete | Single `dateFrom`/`dateTo` only; missing Custom Dates, closing-user columns, Excel `.xlsx` export, `Closed But Incomplete` filter. |
| 10 | Reports | Employee Reports (`reports-employees`) | `ReportsView.tsx` | Existing but incomplete | Missing Custom Dates & closing-user summary. |
| 10 | Reports | Department Reports (`reports-departments`) | `ReportsView.tsx` | Existing but incomplete | Missing Custom Dates & historical restricted-department labeling. |
| 10 | Reports | Overdue Reports (`reports-overdue`) | `ReportsView.tsx` | Existing but incomplete | Missing Custom Dates. |
| 10 | Reports | Approval Reports (`reports-approvals`) | `ReportsView.tsx` | Existing but incomplete | Missing Custom Dates & closure identity fields. |
| 11 | Activity | Task History (`activity-task`) | `TaskHistoryView.tsx` | Existing but incomplete | Missing Custom Dates & field-level edit diffs (old → new values). |
| 11 | Activity | User Activity (`activity-user`) | `UserActivityView.tsx` | Existing but incomplete | Single `dateFrom`/`dateTo` only; missing Custom Dates. |
| 11 | Activity | Audit History (`activity-audit`) | `AuditHistoryView.tsx` | Existing but incomplete | Single `dateFrom`/`dateTo` only; missing Custom Dates. |
| 12 | Administration | Users (`admin-users`) | `AdminUsersView.tsx` | Existing and verified | Demo user account summary & role switching verified. |
| 12 | Administration | Roles (`admin-roles`) | `AdminRolesView.tsx` | Existing and verified | 6 roles summary; note permission matrix is simulated. |
| 12 | Administration | Permissions (`admin-permissions`) | `AdminPermissionsView.tsx` | Existing but incomplete | Editable 12×6 matrix saved to LocalStorage, **but not wired into runtime UI gates outside Admin/System**. Missing sub-department/team/override scopes. |
| 12 | Administration | System Settings (`admin-settings`) | `AdminSettingsView.tsx` | Existing but incomplete | Company/task defaults saved; missing language/accessibility/display preferences, SLA settings, working calendar/holidays. |
| 13 | System | Data Status (`system-data`) | `SystemDataStatusView.tsx` | Existing and verified | Inspects 6 LocalStorage keys + IndexedDB + reset confirmation. |
| 13 | System | Backup Status (`system-backup`) | `SystemBackupStatusView.tsx` | Existing and verified | Manual JSON export/validate/restore; honestly notes no server backups. |
| 13 | System | Help and Instructions (`system-help`) | `SystemHelpView.tsx` | Existing and verified | Guide sections, FAQ, honest frontend-only notices, access to Foundation Archive. |

*Plus preserved non-sidebar view:* `FoundationArchive.tsx` (Project Audit, Design System, Architecture, 16-Phase Plan).

---

## 2. Existing Demonstration Accounts (`src/constants/demoUsers.ts`)

| ID | Name | Role | Email | Password | Dept |
|---|---|---|---|---|---|
| `demo-director` | Rajesh Sharma (Demo) | `director` | `director@dusad-demo.local` | `demo123` | Director / Company Management |
| `demo-admin` | Neha Verma (Demo) | `super_admin` | `admin@dusad-demo.local` | `demo123` | Admin |
| `demo-manager` | Amit Kulkarni (Demo) | `department_manager` | `manager@dusad-demo.local` | `demo123` | Accounts |
| `demo-tl` | Priya Nair (Demo) | `team_leader` | `tl@dusad-demo.local` | `demo123` | Production |
| `demo-employee` | Suresh Yadav (Demo) | `employee` | `employee@dusad-demo.local` | `demo123` | Quality |
| `demo-reviewer` | Kavita Joshi (Demo) | `reviewer` | `reviewer@dusad-demo.local` | `demo123` | Management |

---

## 3. Existing Shared UI Primitives (`src/components/ui/`)

`Badge.tsx`, `Button.tsx`, `CompanyLogo.tsx`, `DataTable.tsx`, `ErrorBoundary.tsx`, `FormField.tsx`, `Modal.tsx` (`useEscapeKey`), `NotificationBanner.tsx`, `StateDisplay.tsx` (`Surface`), `Tabs.tsx`, `Tooltip.tsx`, `index.ts`.

---

## 4. Existing Pure Logic Utilities & Test Suites (`src/utils/`)

All 16 test files pass **84 / 84 tests** (`tsx --test src/utils/*.test.ts`):
`activity`, `admin`, `approvals`, `auth`, `communication`, `dashboard`, `dashboardFilters`, `documents`, `foundation`, `organisation`, `performance`, `planning`, `reports`, `system`, `tasks`, `taskWorkspace` (+ `navigation.ts` and `fileStore.ts`).
