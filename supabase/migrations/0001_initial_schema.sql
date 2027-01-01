-- =============================================================================
-- DUSAD TASKPAD — Migration 0001: Initial Production Schema (Phase 1 Blueprint)
-- =============================================================================
-- Purpose : Relational PostgreSQL schema mirroring the existing frontend domain
--           contract (src/types/domain.ts) plus Phase 3 (employee archiving),
--           Phase 4 (task checklists & history), and Phase 5 (master data
--           import preservation & audit history).
-- Safety  : Additive, non-destructive. Historical records are protected from
--           hard deletion via ON DELETE RESTRICT and trigger guards.
-- Status  : AWAITING LIVE SUPABASE PROJECT — not yet applied to any database.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Domain Enum Types
-- -----------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM (
    'director',
    'super_admin',
    'department_manager',
    'team_leader',
    'employee',
    'reviewer'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_category AS ENUM ('Daily', 'Weekly', 'Monthly', 'Other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM ('High', 'Medium', 'Low');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM (
    'Assigned',
    'Not Started',
    'In Progress',
    'Under Review',
    'Changes Requested',
    'On Hold',
    'Closed But Incomplete',
    'Completed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.recurrence_frequency AS ENUM ('Daily', 'Weekly', 'Monthly', 'Yearly');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.assignment_model AS ENUM ('single', 'shared', 'individual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_closure_status AS ENUM ('Completed', 'Closed But Incomplete');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.extension_request_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.linked_document_category AS ENUM (
    'SOP / Guideline',
    'GST / Accounts',
    'Compliance',
    'Quality Report',
    'External Sheet',
    'Other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delay_reason_category AS ENUM (
    'Dependency',
    'Resource',
    'Approval Pending',
    'External Vendor',
    'Scope Change',
    'Technical Issue',
    'Other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_channel AS ENUM ('in_app', 'gmail', 'whatsapp');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 2. Shared Utility Trigger Functions
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Import Audit & Source Provenance (Phase 5 Foundation)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('departments', 'employees', 'tasks', 'mixed')),
  source_filename TEXT NOT NULL,
  source_sheet_name TEXT,
  source_checksum_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'approved', 'committed', 'rejected')),
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  committed_rows INTEGER NOT NULL DEFAULT 0 CHECK (committed_rows >= 0),
  inconsistency_count INTEGER NOT NULL DEFAULT 0 CHECK (inconsistency_count >= 0),
  inconsistency_report JSONB NOT NULL DEFAULT '[]'::jsonb,
  uploaded_by_id TEXT,
  approved_by_id TEXT,
  approved_at TIMESTAMPTZ,
  committed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.import_batch_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  row_number INTEGER NOT NULL CHECK (row_number > 0),
  target_table TEXT NOT NULL,
  target_record_id TEXT,
  raw_payload JSONB NOT NULL, -- Preserves exact original workbook values unchanged
  inconsistencies JSONB NOT NULL DEFAULT '[]'::jsonb,
  disposition TEXT NOT NULL DEFAULT 'pending' CHECK (disposition IN ('pending', 'approved', 'skipped_with_approval', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, row_number)
);

-- -----------------------------------------------------------------------------
-- 4. Organisation Master Tables (Zero Hard Deletes on Historical References)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL, -- Preserved verbatim from authoritative company master data
  active BOOLEAN NOT NULL DEFAULT TRUE,
  manager_id TEXT, -- FK added after employees table creation
  is_legacy_demo BOOLEAN NOT NULL DEFAULT FALSE,
  restricted_at TIMESTAMPTZ,
  restricted_by_id TEXT,
  source_batch_id UUID REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  source_ref TEXT,
  source_row_number INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sub_departments (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  name TEXT NOT NULL, -- Preserved verbatim
  active BOOLEAN NOT NULL DEFAULT TRUE,
  restricted_at TIMESTAMPTZ,
  restricted_by_id TEXT,
  source_batch_id UUID REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  source_ref TEXT,
  source_row_number INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (department_id, name)
);

CREATE TABLE IF NOT EXISTS public.employees (
  id TEXT PRIMARY KEY,
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, -- Preserved verbatim
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  sub_department_id TEXT REFERENCES public.sub_departments(id) ON DELETE RESTRICT,
  sub_department TEXT, -- Preserved text mirror for backward compatibility
  designation TEXT NOT NULL DEFAULT '',
  role public.user_role NOT NULL DEFAULT 'employee',
  manager_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  team_leader_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  -- Phase 3 safe archiving columns (distinct from simple active/inactive toggle)
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  archived_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  archive_reason TEXT,
  restored_at TIMESTAMPTZ,
  restored_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  source_batch_id UUID REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  source_ref TEXT,
  source_row_number INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE public.departments
    ADD CONSTRAINT fk_departments_manager
    FOREIGN KEY (manager_id) REFERENCES public.employees(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Department-level permission overrides (Phase 2 foundation)
CREATE TABLE IF NOT EXISTS public.department_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  role public.user_role NOT NULL,
  permission_key TEXT NOT NULL,
  allowed BOOLEAN NOT NULL,
  updated_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (department_id, role, permission_key)
);

-- -----------------------------------------------------------------------------
-- 5. Templates (Recurring & Task Templates)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.recurring_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  sub_department TEXT,
  assignee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  category public.task_category NOT NULL,
  frequency public.recurrence_frequency NOT NULL,
  next_occurrence DATE NOT NULL,
  due_time TEXT NOT NULL DEFAULT '18:00',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  sub_department TEXT,
  category public.task_category NOT NULL,
  task_type TEXT NOT NULL DEFAULT '',
  priority public.task_priority NOT NULL DEFAULT 'Medium',
  default_assignee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  default_reviewer_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  default_due_time TEXT NOT NULL DEFAULT '18:00',
  default_offset_days INTEGER NOT NULL DEFAULT 0 CHECK (default_offset_days >= 0),
  approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_evidence TEXT NOT NULL DEFAULT '',
  checklist_note TEXT,
  default_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  created_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. Tasks & Workflow History Tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  sub_department_id TEXT REFERENCES public.sub_departments(id) ON DELETE RESTRICT,
  sub_department TEXT,
  category public.task_category NOT NULL,
  task_type TEXT,
  priority public.task_priority NOT NULL DEFAULT 'Medium',
  status public.task_status NOT NULL DEFAULT 'Assigned',
  assignment_model public.assignment_model NOT NULL DEFAULT 'single',
  creator_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  assignee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  reviewer_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  approval_chain JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_approval_stage INTEGER NOT NULL DEFAULT 0 CHECK (current_approval_stage >= 0),
  recurrence_frequency TEXT NOT NULL DEFAULT 'None' CHECK (recurrence_frequency IN ('None', 'Daily', 'Weekly', 'Monthly', 'Yearly')),
  required_evidence TEXT,
  notes TEXT,
  start_date DATE NOT NULL,
  due_date DATE NOT NULL,
  due_time TEXT NOT NULL DEFAULT '18:00',
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  verified_approved BOOLEAN NOT NULL DEFAULT FALSE,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  return_reason TEXT,
  closed_incomplete BOOLEAN NOT NULL DEFAULT FALSE,
  rejected_reason TEXT,
  rejected_at TIMESTAMPTZ,
  rejected_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  closed_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  closed_by_name TEXT,
  closed_date DATE,
  closed_time TEXT,
  closure_status public.task_closure_status,
  closure_reason TEXT,
  recurring_template_id TEXT REFERENCES public.recurring_templates(id) ON DELETE RESTRICT,
  source_template_id TEXT REFERENCES public.task_templates(id) ON DELETE RESTRICT,
  acceptance JSONB,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_reason TEXT,
  emergency_flagged_by_name TEXT,
  emergency_flagged_at TIMESTAMPTZ,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  archived_by_name TEXT,
  archive_reason TEXT,
  allow_archived_assignee_override BOOLEAN NOT NULL DEFAULT FALSE,
  source_batch_id UUID REFERENCES public.import_batches(id) ON DELETE RESTRICT,
  source_ref TEXT,
  source_row_number INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_additional_assignees (
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (task_id, employee_id)
);

CREATE TABLE IF NOT EXISTS public.task_dependencies (
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  depends_on_task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (task_id <> depends_on_task_id),
  PRIMARY KEY (task_id, depends_on_task_id)
);

-- Phase 4 — Task Checklist Items & Immutable Checklist Audit History
CREATE TABLE IF NOT EXISTS public.task_checklist_items (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  completed_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  completed_by_name TEXT,
  created_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_checklist_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  checklist_item_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'edited', 'completed', 'reopened', 'removed', 'reordered')),
  actor_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_approval_stage_history (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  stage_index INTEGER NOT NULL CHECK (stage_index >= 0),
  stage_label TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'returned', 'closed_incomplete', 'reopened')),
  actor_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  note TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_closure_history (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  closed_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  closed_by_name TEXT NOT NULL,
  closed_date DATE NOT NULL,
  closed_time TEXT NOT NULL,
  closure_status public.task_closure_status NOT NULL,
  closure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_field_change_history (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  editor_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  editor_name TEXT NOT NULL,
  reason TEXT,
  changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_extension_requests (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  requested_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  requested_by_name TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_due_date DATE NOT NULL,
  requested_due_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status public.extension_request_status NOT NULL DEFAULT 'pending',
  decided_by_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  decided_by_name TEXT,
  decided_at TIMESTAMPTZ,
  decision_note TEXT
);

CREATE TABLE IF NOT EXISTS public.task_handover_history (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  from_employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  from_employee_name TEXT NOT NULL,
  to_employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  to_employee_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  handed_over_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  handed_over_by_name TEXT NOT NULL,
  handed_over_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_delay_reasons (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  category public.delay_reason_category NOT NULL,
  detail TEXT NOT NULL,
  recorded_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  recorded_by_name TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_work_evidence (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  label TEXT NOT NULL,
  reference TEXT NOT NULL,
  submitted_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  submitted_by_name TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_management_notes (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  body TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  author_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. Collaboration, Documents, Attachments, Notifications & Audit Logs
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.task_attachments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  mime_type TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'task-attachments',
  storage_path TEXT NOT NULL UNIQUE,
  uploaded_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  uploaded_by_name TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.linked_documents (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  url TEXT NOT NULL CHECK (url ~* '^https?://'),
  category public.linked_document_category NOT NULL DEFAULT 'Other',
  note TEXT,
  added_by_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  added_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  parent_comment_id TEXT REFERENCES public.task_comments(id) ON DELETE RESTRICT,
  mentioned_employee_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachment_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  task_id TEXT REFERENCES public.tasks(id) ON DELETE RESTRICT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES public.tasks(id) ON DELETE RESTRICT,
  actor_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  department_id TEXT REFERENCES public.departments(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. Settings, Permissions, Planning & Operations Configuration Tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.system_settings (
  id TEXT PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  company_name TEXT NOT NULL,
  app_title TEXT NOT NULL,
  default_task_category public.task_category NOT NULL DEFAULT 'Daily',
  default_task_priority public.task_priority NOT NULL DEFAULT 'Medium',
  default_task_due_time TEXT NOT NULL DEFAULT '18:00',
  due_soon_warning_days INTEGER NOT NULL DEFAULT 2 CHECK (due_soon_warning_days >= 0),
  require_return_reason BOOLEAN NOT NULL DEFAULT TRUE,
  allow_multi_level_approval BOOLEAN NOT NULL DEFAULT TRUE,
  performance_scoring JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permission_matrix (
  role public.user_role NOT NULL,
  permission_key TEXT NOT NULL,
  allowed BOOLEAN NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role, permission_key)
);

CREATE TABLE IF NOT EXISTS public.permission_policy (
  id TEXT PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  role_scopes JSONB NOT NULL DEFAULT '{}'::jsonb,
  allow_cross_department_assignment BOOLEAN NOT NULL DEFAULT FALSE,
  receiving_manager_monitors_cross_dept BOOLEAN NOT NULL DEFAULT TRUE,
  delegation_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  delegation_note TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.calendar_config (
  id TEXT PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_prefs (
  employee_id TEXT PRIMARY KEY REFERENCES public.employees(id) ON DELETE RESTRICT,
  prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_channels (
  id TEXT PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.escalation_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('overdue_days', 'review_pending', 'blocked_dependency')),
  threshold_days INTEGER NOT NULL CHECK (threshold_days >= 0),
  notify_role public.user_role NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_bump_priority BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.operations_state (
  id TEXT PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  workflow_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  announcements JSONB NOT NULL DEFAULT '[]'::jsonb,
  policies JSONB NOT NULL DEFAULT '[]'::jsonb,
  objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  sla_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.saved_task_views (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_drafts (
  id TEXT PRIMARY KEY,
  owner_employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  mode TEXT NOT NULL CHECK (mode IN ('create', 'edit')),
  editing_task_id TEXT REFERENCES public.tasks(id) ON DELETE RESTRICT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  base_task_updated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 9. Integrity & Audit Protection Triggers
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_department_hard_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.employees WHERE department_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.tasks WHERE department_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.activity_logs WHERE department_id = OLD.id) THEN
    RAISE EXCEPTION 'Department % cannot be permanently deleted because historical records reference it. Deactivate it instead.', OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_department_hard_delete ON public.departments;
CREATE TRIGGER trg_prevent_department_hard_delete
BEFORE DELETE ON public.departments
FOR EACH ROW EXECUTE FUNCTION public.prevent_department_hard_delete();

CREATE OR REPLACE FUNCTION public.prevent_archived_employee_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_archived BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) THEN
    SELECT archived INTO v_archived FROM public.employees WHERE id = NEW.assignee_id;
    IF COALESCE(v_archived, FALSE) AND NOT COALESCE(NEW.allow_archived_assignee_override, FALSE) THEN
      RAISE EXCEPTION 'Employee % is archived and cannot receive new task assignments without being restored or granted an authorised exception.', NEW.assignee_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_archived_employee_assignment ON public.tasks;
CREATE TRIGGER trg_prevent_archived_employee_assignment
BEFORE INSERT OR UPDATE OF assignee_id ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.prevent_archived_employee_assignment();

-- Keep updated_at current on mutable master records
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'import_batches', 'departments', 'sub_departments', 'employees',
    'recurring_templates', 'task_templates', 'tasks', 'task_checklist_items',
    'system_settings', 'permission_policy', 'calendar_config',
    'notification_prefs', 'notification_channels', 'operations_state', 'task_drafts'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 10. Query Performance Indexes
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_sub_departments_dept ON public.sub_departments(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_dept ON public.employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_manager ON public.employees(manager_id);
CREATE INDEX IF NOT EXISTS idx_employees_archived ON public.employees(archived);
CREATE INDEX IF NOT EXISTS idx_tasks_dept ON public.tasks(department_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON public.tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_reviewer ON public.tasks(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON public.tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_archived ON public.tasks(archived);
CREATE INDEX IF NOT EXISTS idx_checklist_task ON public.task_checklist_items(task_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_checklist_history_task ON public.task_checklist_history(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_task ON public.task_comments(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_task ON public.activity_logs(task_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_dept ON public.activity_logs(department_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_import_batch_records_batch ON public.import_batch_records(batch_id, row_number);
