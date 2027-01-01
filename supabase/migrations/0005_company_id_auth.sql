-- =============================================================================
-- DUSAD TASKPAD — Migration 0005: Company Unique ID & Password Authentication
-- =============================================================================
-- Purpose : Adds company-controlled Login ID authentication, account lockout,
--           first-login password change enforcement, optional contact email
--           separation, server-only internal auth identity mapping, and login /
--           account-management audit logs.
-- Safety  : Strictly additive, idempotent, non-destructive. Zero plaintext
--           passwords are ever stored in any table. Underlying authentication
--           emails are isolated inside private.company_auth_identities and are
--           never readable by anon or authenticated employee roles.
-- Status  : Run once in Supabase SQL Editor on project wfhfybleqtvfzohswosa.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Optional Contact Email Separation & Company Auth Columns on public.employees
-- -----------------------------------------------------------------------------

ALTER TABLE public.employees
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN email SET DEFAULT '';

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS login_id TEXT,
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_reason TEXT,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT chk_employees_failed_login_count_nonneg
    CHECK (failed_login_count >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.employees
    ADD CONSTRAINT chk_employees_login_id_format
    CHECK (login_id IS NULL OR login_id ~ '^[A-Z0-9_-]{3,32}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_login_id_upper
  ON public.employees (upper(login_id))
  WHERE login_id IS NOT NULL;

-- Safely backfill login_id from employee_code only for rows where login_id is
-- still NULL, the normalized value matches the allowed format, and no collision
-- exists with an already-assigned login_id or duplicate normalized code.
WITH candidates AS (
  SELECT
    e.id,
    upper(regexp_replace(trim(e.employee_code), '[^A-Za-z0-9_-]', '', 'g')) AS normalized_code,
    COUNT(*) OVER (
      PARTITION BY upper(regexp_replace(trim(e.employee_code), '[^A-Za-z0-9_-]', '', 'g'))
    ) AS code_count
  FROM public.employees e
  WHERE e.login_id IS NULL
    AND e.employee_code IS NOT NULL
)
UPDATE public.employees e
SET login_id = c.normalized_code
FROM candidates c
WHERE e.id = c.id
  AND c.code_count = 1
  AND c.normalized_code ~ '^[A-Z0-9_-]{3,32}$'
  AND NOT EXISTS (
    SELECT 1
    FROM public.employees existing
    WHERE existing.login_id IS NOT NULL
      AND upper(existing.login_id) = c.normalized_code
  );

-- -----------------------------------------------------------------------------
-- 2. Auth Policy Controls on public.system_settings
-- -----------------------------------------------------------------------------

ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS forgot_password_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS employee_password_change_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS max_failed_login_attempts INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS lockout_minutes INTEGER NOT NULL DEFAULT 15;

DO $$ BEGIN
  ALTER TABLE public.system_settings
    ADD CONSTRAINT chk_system_settings_max_failed_attempts
    CHECK (max_failed_login_attempts BETWEEN 3 AND 20);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.system_settings
    ADD CONSTRAINT chk_system_settings_lockout_minutes
    CHECK (lockout_minutes BETWEEN 1 AND 1440);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 3. Harden RLS Identity Helpers to Block Locked Accounts Immediately
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.current_employee_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT e.id
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.active = TRUE
    AND e.archived = FALSE
    AND e.is_locked = FALSE
    AND (e.locked_until IS NULL OR e.locked_until <= NOW())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT e.role
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.active = TRUE
    AND e.archived = FALSE
    AND e.is_locked = FALSE
    AND (e.locked_until IS NULL OR e.locked_until <= NOW())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_department_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT e.department_id
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.active = TRUE
    AND e.archived = FALSE
    AND e.is_locked = FALSE
    AND (e.locked_until IS NULL OR e.locked_until <= NOW())
  LIMIT 1;
$$;

-- -----------------------------------------------------------------------------
-- 4. Server-Only Auth Identity Mapping Table (Zero Exposure to Employees)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS private.company_auth_identities (
  login_id_normalized TEXT PRIMARY KEY CHECK (login_id_normalized ~ '^[A-Z0-9_-]{3,32}$'),
  employee_id TEXT NOT NULL UNIQUE REFERENCES public.employees(id) ON DELETE RESTRICT,
  auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  internal_auth_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE private.company_auth_identities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.company_auth_identities FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE private.company_auth_identities TO service_role;

DROP TRIGGER IF EXISTS trg_company_auth_identities_updated_at ON private.company_auth_identities;
CREATE TRIGGER trg_company_auth_identities_updated_at
  BEFORE UPDATE ON private.company_auth_identities
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Backfill mapping rows for any already-linked auth users (e.g. Director account)
INSERT INTO private.company_auth_identities (
  login_id_normalized,
  employee_id,
  auth_user_id,
  internal_auth_email
)
SELECT
  upper(e.login_id),
  e.id,
  e.auth_user_id,
  u.email
FROM public.employees e
JOIN auth.users u ON u.id = e.auth_user_id
WHERE e.login_id IS NOT NULL
  AND e.auth_user_id IS NOT NULL
  AND u.email IS NOT NULL
ON CONFLICT DO NOTHING;

-- Server-only RPC wrappers so Express can query/link private.company_auth_identities
-- without exposing the `private` schema through Supabase PostgREST.
CREATE OR REPLACE FUNCTION public.company_auth_lookup_identity(p_login_id TEXT)
RETURNS TABLE (
  login_id_normalized TEXT,
  employee_id TEXT,
  auth_user_id UUID,
  internal_auth_email TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT i.login_id_normalized, i.employee_id, i.auth_user_id, i.internal_auth_email
  FROM private.company_auth_identities i
  WHERE i.login_id_normalized = upper(trim(p_login_id))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.company_auth_lookup_identity(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_auth_lookup_identity(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.company_auth_lookup_identity_by_employee(p_employee_id TEXT)
RETURNS TABLE (
  login_id_normalized TEXT,
  employee_id TEXT,
  auth_user_id UUID,
  internal_auth_email TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT i.login_id_normalized, i.employee_id, i.auth_user_id, i.internal_auth_email
  FROM private.company_auth_identities i
  WHERE i.employee_id = p_employee_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.company_auth_lookup_identity_by_employee(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_auth_lookup_identity_by_employee(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.company_auth_insert_identity(
  p_login_id TEXT,
  p_employee_id TEXT,
  p_auth_user_id UUID,
  p_internal_auth_email TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
BEGIN
  INSERT INTO private.company_auth_identities (
    login_id_normalized,
    employee_id,
    auth_user_id,
    internal_auth_email
  )
  VALUES (
    upper(trim(p_login_id)),
    p_employee_id,
    p_auth_user_id,
    p_internal_auth_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.company_auth_insert_identity(TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_auth_insert_identity(TEXT, TEXT, UUID, TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. Login & Account-Management Audit Logs (Append-Only via Server Role)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.auth_login_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id TEXT,
  employee_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'login_success',
    'login_failed',
    'login_blocked',
    'account_created',
    'account_activated',
    'account_deactivated',
    'account_locked',
    'account_unlocked',
    'password_changed',
    'password_reset_by_admin',
    'forgot_password_requested',
    'role_or_dept_updated'
  )),
  success BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT,
  actor_employee_id TEXT REFERENCES public.employees(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_login_audit_logs_created_at
  ON public.auth_login_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_login_audit_logs_employee_id
  ON public.auth_login_audit_logs (employee_id);

ALTER TABLE public.auth_login_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.auth_login_audit_logs FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.auth_login_audit_logs FROM authenticated;
GRANT SELECT ON TABLE public.auth_login_audit_logs TO authenticated;
GRANT SELECT, INSERT ON TABLE public.auth_login_audit_logs TO service_role;

DROP POLICY IF EXISTS auth_login_audit_logs_select_admin ON public.auth_login_audit_logs;
CREATE POLICY auth_login_audit_logs_select_admin ON public.auth_login_audit_logs
  FOR SELECT TO authenticated
  USING (
    private.is_admin_or_director()
    AND private.has_permission('view_audit_history')
  );

-- -----------------------------------------------------------------------------
-- 6. Defense-in-Depth Trigger Protecting Privileged Employee Auth Columns
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.protect_employee_auth_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  -- Server service_role / SQL editor contexts have auth.uid() IS NULL.
  IF auth.uid() IS NOT NULL AND NOT private.is_admin_or_director() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.login_id IS DISTINCT FROM OLD.login_id
      OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
      OR NEW.role IS DISTINCT FROM OLD.role
      OR NEW.active IS DISTINCT FROM OLD.active
      OR NEW.archived IS DISTINCT FROM OLD.archived
      OR NEW.is_locked IS DISTINCT FROM OLD.is_locked
      OR NEW.locked_at IS DISTINCT FROM OLD.locked_at
      OR NEW.locked_reason IS DISTINCT FROM OLD.locked_reason
      OR NEW.locked_until IS DISTINCT FROM OLD.locked_until
      OR NEW.failed_login_count IS DISTINCT FROM OLD.failed_login_count
      OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
    THEN
      RAISE EXCEPTION 'Only authorized administrators or directors may modify employee login IDs, roles, or account security status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.login_id IS NOT NULL THEN
    NEW.login_id := upper(trim(NEW.login_id));
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_protect_auth_columns ON public.employees;
CREATE TRIGGER trg_employees_protect_auth_columns
  BEFORE UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_employee_auth_columns();

DROP TRIGGER IF EXISTS trg_employees_normalize_login_id_insert ON public.employees;
CREATE OR REPLACE FUNCTION private.normalize_employee_login_id_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.login_id IS NOT NULL THEN
    NEW.login_id := upper(trim(NEW.login_id));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_employees_normalize_login_id_insert
  BEFORE INSERT ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION private.normalize_employee_login_id_on_insert();
