# DUSAD TASKPAD — FRONTEND MASTER SPECIFICATION (Phase 0)

**Date:** 2026-12-23  
**Company:** DUSAD AGROFOOD PVT. LTD.  
**Execution Boundary:** **Frontend Only** (browser-local `localStorage` + `IndexedDB`; API-ready TypeScript interfaces; clearly labelled demonstration/mock states for backend/external services).

---

## 1. Visual Identity & Design System Constraints

- Preserve the established **Pale Sage & Deep Pine** design system in `src/index.css`:
  - Canvas: `#EEF5F0` | Alt Surface: `#E2EFE6` | Card: `#FFFFFF` | Border: `#CFE0D4`
  - Sidebar / Deep Pine: `#0F291A`
  - Brand Green: `#008A2E` (Hover `#006B23`, Soft `#E4F5E9`, Lime `#7BC943`)
  - Warm Accents: Orange `#F58634` (Hover `#DC6E1E`, Soft `#FFF2E6`), Danger `#ED3237`
- Fonts: `Plus Jakarta Sans` (display), `DM Sans` (body), `JetBrains Mono` (IDs/tabular numbers), **plus** `Noto Sans Devanagari` (to be added in Phase 2 for crisp Hindi Unicode rendering).
- Keep all UI native to React/Tailwind — zero `window.alert`, `window.confirm`, `window.prompt`, or `window.open`.
- No unrelated modules (no payroll, attendance, leave, recruitment, salary, inventory, production-management, sales, or dispatch ERP modules).

---

## 2. Core Data Model Additions (Planned Across Phases 1–15)

1. **`TaskStatus` (§13):**
   - `'Assigned' | 'Not Started' | 'In Progress' | 'Under Review' | 'Changes Requested' | 'On Hold' | 'Completed' | 'Closed But Incomplete'` (exact label).
2. **`TaskClosureEvent` & Closing Identity (§15):**
   - `closedById: string | null` (`null` → display `Not Available` for legacy records)
   - `closedByName: string` (`'Not Available'` fallback)
   - `closedDate: string` (`YYYY-MM-DD`)
   - `closedTime: string` (`HH:mm`)
   - `closureStatus: 'Completed' | 'Closed But Incomplete'`
   - `closureReason?: string`
   - `closureHistory: TaskClosureEvent[]` (append-only; never overwritten on reopen).
3. **`TaskFieldChangeEvent` (§14):**
   - `editorId`, `editorName`, `changedAt` (date + time), `reason?`, `changes: { field, oldValue, newValue }[]`.
4. **`DepartmentRecord` & `SubDepartmentRecord` (§12):**
   - Preserve all **30 exact department names** (verbatim spelling including `ACCOUNTS`, `Admin`, `Administration`, `Dispatch`, `Dispatch Department`, `HR&Admin`, `Human Resources (HR)`, `Packaing`, `Saini Ware House`, etc.).
   - Sub-departments upgraded from `string[]` to structured entries `{ id, name, active, restrictedAt?, restrictedById? }` with backward-compatible migration in `normalizeDataset()`.
   - Zero delete APIs on departments or sub-departments (**Add & Restrict Only**).
5. **`CustomDateSelection` (§11):**
   - `{ ranges: { id: string; start: string; end: string }[]; dates: string[] }`
   - Supports single date, single range, multiple separate ranges, multiple individual dates, and combined ranges + individual dates, validated (`start <= end`), applied identically across tables, charts, exports, and printouts.
6. **Notification Channels (§16):**
   - Extend event types with `Task reassigned`, `Deadline approaching`, `Due today`, `Daily pending reminder`, `Deadline changed`, `Task cancelled`.
   - Separate channel preferences & delivery log entries for `in_app`, `gmail` (mock/preview), and `whatsapp` (mock/preview + template/consent/retry).
7. **Centralised i18n (§19):**
   - `src/i18n/en.json` and `src/i18n/hi.json` with English fallback; UI state preserved on instant toggle (`EN | हिंदी`); user-entered content untouched.
8. **Post-F16 Extensions (§6–§10):**
   - Subtasks/checklists, task dependencies, draft autosave, reusable non-recurring task templates, saved views, deadline extension requests, task handover, escalation rules, daily planner, announcements, policy acknowledgement, objectives, SLAs, holiday calendar, management review notes, keyboard shortcuts, pinned/recent tasks, accessibility prefs, and clearly labelled **Mock / Unavailable** AI assistant interfaces.

---

## 3. Exact 30-Department Master (Preserved Verbatim per §12)

1. `ACCOUNTS`
2. `Administration`
3. `Admin`
4. `Collection`
5. `Dispatch`
6. `Dispatch Department`
7. `Driver`
8. `Facility`
9. `Factory Administration`
10. `Finance`
11. `HR&Admin`
12. `Human Resources (HR)`
13. `IT / Information Technology`
14. `Kanta`
15. `Logistics`
16. `Machine Operator`
17. `Maintenance`
18. `Marketing`
19. `Office Administration`
20. `Office Boy`
21. `Operation`
22. `Packaing`
23. `Production`
24. `Purchases`
25. `Quality`
26. `Sales`
27. `Sales & Marketing`
28. `Saini Ware House`
29. `Store`
30. `Warehouse`

*Do not rename, correct spelling (`Packaing`), merge similar names (`Admin`/`Administration`, `Dispatch`/`Dispatch Department`, `HR&Admin`/`Human Resources (HR)`, `ACCOUNTS`/`Finance`), or delete any entry without explicit user approval.*
