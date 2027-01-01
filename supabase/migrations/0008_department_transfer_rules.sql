-- =============================================================================
-- DUSAD TASKPAD — Migration 0008: Department Access & Employee Transfer Rules
-- =============================================================================
-- Strictly additive migration preserving all existing company records, history,
-- tasks, attachments, and permissions.
--
-- Guarantees enforced at the PostgreSQL layer:
--   1. Append-only audit table `public.employee_department_transfers` (zero
--      UPDATE/DELETE grants or policies).
--   2. BEFORE UPDATE trigger blocks transferring an employee into a restricted
--      (inactive) department while still allowing non-transfer profile edits
--      for employees already assigned to historical restricted departments.
--   3. AFTER UPDATE trigger automatically records every department or
--      sub-department transfer with preserved open/total task counts.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.employee_department_transfers (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  from_department_id TEXT REFERENCES public.departments(id) ON DELETE RESTRICT,
  from_department_name TEXT NOT NULL,
  from_sub_department TEXT,
  to_department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  to_department_name TEXT NOT NULL,
  to_sub_department TEXT,
  reason TEXT,
  transferred_by_id TEXT REFERENCES public.employees(id) ON DELETE SET NULL,
  transferred_by_name TEXT,
  preserved_open_tasks INTEGER NOT NULL DEFAULT 0 CHECK (preserved_open_tasks >= 0),
  preserved_total_tasks INTEGER NOT NULL DEFAULT 0 CHECK (preserved_total_tasks >= 0),
  transferred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emp_dept_transfers_employee
  ON public.employee_department_transfers (employee_id, transferred_at DESC);

CREATE INDEX IF NOT EXISTS idx_emp_dept_transfers_to_dept
  ON public.employee_department_transfers (to_department_id, transferred_at DESC);

ALTER TABLE public.employee_department_transfers ENABLE ROW LEVEL SECURITY;

-- Zero hard DELETE or UPDATE access for authenticated users (immutable audit log)
REVOKE UPDATE, DELETE, TRUNCATE ON public.employee_department_transfers FROM authenticated, anon;
GRANT SELECT, INSERT ON public.employee_department_transfers TO authenticated;

CREATE POLICY emp_dept_transfers_select ON public.employee_department_transfers
  FOR SELECT TO authenticated
  USING (
    private.is_admin_or_director()
    OR private.has_permission('manage_organisation')
    OR employee_id = private.current_employee_id()
  );

CREATE POLICY emp_dept_transfers_insert_admin ON public.employee_department_transfers
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_admin_or_director()
    OR private.has_permission('manage_organisation')
  );

-- Block moving an employee into a restricted (inactive) department.
-- Non-transfer profile updates for employees already in a historical restricted
-- department remain allowed to preserve company history.
CREATE OR REPLACE FUNCTION private.prevent_transfer_into_restricted_department()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_active BOOLEAN;
  v_target_sub_active BOOLEAN;
BEGIN
  IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
    SELECT d.active INTO v_target_active
    FROM public.departments d
    WHERE d.id = NEW.department_id;

    IF v_target_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Cannot transfer employee into a restricted department. Reactivate the department first.';
    END IF;
  END IF;

  IF (NEW.department_id IS DISTINCT FROM OLD.department_id
      OR NEW.sub_department IS DISTINCT FROM OLD.sub_department)
     AND NEW.sub_department IS NOT NULL
     AND btrim(NEW.sub_department) <> '' THEN
    SELECT sd.active INTO v_target_sub_active
    FROM public.sub_departments sd
    WHERE sd.department_id = NEW.department_id
      AND lower(btrim(sd.name)) = lower(btrim(NEW.sub_department))
    LIMIT 1;

    IF v_target_sub_active IS FALSE THEN
      RAISE EXCEPTION 'Cannot transfer employee into a restricted sub-department.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_transfer_into_restricted_department ON public.employees;
CREATE TRIGGER trg_prevent_transfer_into_restricted_department
BEFORE UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION private.prevent_transfer_into_restricted_department();

-- Automatically append an immutable audit record whenever department or
-- sub-department changes on an employee. Historical tasks stay untouched.
CREATE OR REPLACE FUNCTION private.log_employee_department_transfer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_from_name TEXT;
  v_to_name TEXT;
  v_actor_id TEXT;
  v_actor_name TEXT;
  v_total_tasks INTEGER := 0;
  v_open_tasks INTEGER := 0;
BEGIN
  IF NEW.department_id IS NOT DISTINCT FROM OLD.department_id
     AND NEW.sub_department IS NOT DISTINCT FROM OLD.sub_department THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(d.name, OLD.department_id) INTO v_from_name
  FROM public.departments d WHERE d.id = OLD.department_id;

  SELECT COALESCE(d.name, NEW.department_id) INTO v_to_name
  FROM public.departments d WHERE d.id = NEW.department_id;

  SELECT e.id, e.name INTO v_actor_id, v_actor_name
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
  LIMIT 1;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE t.status <> 'Completed')::INTEGER
  INTO v_total_tasks, v_open_tasks
  FROM public.tasks t
  WHERE t.assignee_id = NEW.id
     OR EXISTS (
       SELECT 1 FROM public.task_additional_assignees aa
       WHERE aa.task_id = t.id AND aa.employee_id = NEW.id
     );

  INSERT INTO public.employee_department_transfers (
    id,
    employee_id,
    from_department_id,
    from_department_name,
    from_sub_department,
    to_department_id,
    to_department_name,
    to_sub_department,
    transferred_by_id,
    transferred_by_name,
    preserved_open_tasks,
    preserved_total_tasks,
    transferred_at
  ) VALUES (
    'TRN-' || NEW.id || '-' || floor(extract(epoch from clock_timestamp()) * 1000)::TEXT,
    NEW.id,
    OLD.department_id,
    COALESCE(v_from_name, OLD.department_id),
    OLD.sub_department,
    NEW.department_id,
    COALESCE(v_to_name, NEW.department_id),
    NEW.sub_department,
    v_actor_id,
    COALESCE(v_actor_name, 'System'),
    v_open_tasks,
    v_total_tasks,
    now()
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_employee_department_transfer ON public.employees;
CREATE TRIGGER trg_log_employee_department_transfer
AFTER UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION private.log_employee_department_transfer();
