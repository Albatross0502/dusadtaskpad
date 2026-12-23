# DUSAD TASKPAD — PERMISSION MATRIX (Phase 0)

**Date:** 2026-12-23  
**Important Security Notice:** All permissions below are **simulated frontend UI controls** stored in `localStorage` (`dusad_taskpad_permissions_v1`). Real security enforcement **must** be implemented on the backend in a future backend phase.

---

## 1. Existing Simulated Roles (6 Roles)

| Role Key | Display Label | Default Dashboard | Authority Scope |
|---|---|---|---|
| `director` | Director | `dashboard-company` | Business oversight across entire company (all departments, tasks, reports, approvals). |
| `super_admin` | Super Administrator | `dashboard-company` | System administration across users, roles, simulated permissions, settings, backups. |
| `department_manager` | Department Manager | `dashboard-department` | Own department + assigned/created tasks (cross-department receipt monitoring pending policy confirmation). |
| `team_leader` | Team Leader | `dashboard-department` | Own department/team tasks + assigned/created/review tasks. |
| `employee` | Employee | `dashboard-my` | Assigned, shared-assigned, and self-created tasks only. |
| `reviewer` | Authorised Reviewer | `dashboard-department` | Review/approval oversight across authorised review scope. |

---

## 2. Existing 12×6 Default Permission Matrix (`src/utils/admin.ts`)

| Permission Key | Director | Super Admin | Dept. Manager | Team Leader | Employee | Reviewer | Wired at Runtime? |
|---|---|---|---|---|---|---|---|
| `view_company_dashboard` | ✓ | ✓ | — | — | — | — | Route-gated in `navigation.ts` |
| `create_tasks` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | Always visible currently |
| `edit_any_task` | ✓ | ✓ | ✓ | — | — | — | **Not wired** in `TaskListView`/`TaskWorkspace` |
| `delete_tasks` | ✓ | ✓ | — | — | — | — | **Not wired** (pending C-01 decision) |
| `manage_recurring` | ✓ | ✓ | ✓ | ✓ | — | — | **Not wired** in `RecurringTasksView` |
| `approve_tasks` | ✓ | ✓ | ✓ | ✓ | — | ✓ | Hardcoded `REVIEWER_ROLES` in `taskWorkspace.ts` |
| `reject_incomplete` | ✓ | ✓ | ✓ | — | — | ✓ | Hardcoded `REVIEWER_ROLES` in `approvals.ts` |
| `manage_organisation` | ✓ | ✓ | — | — | — | — | Hardcoded `canManageOrganisation()` |
| `export_reports` | ✓ | ✓ | ✓ | ✓ | — | ✓ | Route-gated in `navigation.ts` |
| `view_user_activity` | ✓ | ✓ | ✓ | — | — | — | Route-gated in `navigation.ts` |
| `view_audit_history` | ✓ | ✓ | — | — | — | — | Route-gated in `navigation.ts` |
| `manage_admin_settings` | ✓ (Locked) | ✓ (Locked) | — | — | — | — | Route-gated in `navigation.ts` |

---

## 3. Required Permission Enhancements (Master Prompt §12, §14, §15, §17)

| Capability | Director | Super Admin | Dept. Manager | Team Leader | Employee | Reviewer | Policy Note |
|---|---|---|---|---|---|---|---|
| Add Department | ✓ | ✓ | — | — | — | — | Mandated by §12 |
| Add Sub-Department | ✓ | ✓ | — | — | — | — | Mandated by §12 |
| Restrict / Reactivate Department | ✓ | ✓ | — | — | — | — | Mandated by §12 — **no permanent delete** |
| Restrict / Reactivate Sub-Department | ✓ | ✓ | — | — | — | — | Mandated by §12 — **no permanent delete** |
| Delete Department / Sub-Department | **✗ Prohibited** | **✗ Prohibited** | **✗ Prohibited** | **✗ Prohibited** | **✗ Prohibited** | **✗ Prohibited** | Prohibited for ALL roles (§12) |
| Edit Existing Task | ✓ | ✓ | Dept scope | Own/Config | Own/Config | Config | Mandated by §14 (history diff required) |
| Close Task as `Closed But Incomplete` | ✓ | ✓ | Dept scope | Config | — | Assigned | Mandated by §13 & §15 (auto-records closer) |
| Cross-Department Assignment | Unrestricted | Policy | Admin policy | Admin policy | — | — | Configurable toggle per §17 |
| Employee Account Lifecycle (reset/deactivate) | **Pending Clarification (C-04)** | ✓ | — | — | — | — | Flagged — do not guess Director vs Admin split |
| Gmail / WhatsApp Provider Config | View / Config | ✓ | — | — | — | — | Demo/mock states only in frontend |

---

## 4. Target Scope Hierarchy (§17)

Frontend permission config model will be extended in Phase 6 to represent:
1. **Company**
2. **Department**
3. **Sub-department**
4. **Team**
5. **Employee**
6. **Assigned Task**

Plus configurable per-user overrides for: **Visibility**, **Assignment Authority**, **Review Authority**, and **Approval Authority**.
