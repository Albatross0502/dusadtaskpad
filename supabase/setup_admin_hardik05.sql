-- =============================================================================
-- DUSAD TASKPAD — Primary Admin Account Bootstrap (Login ID: HARDIK05)
-- =============================================================================
-- Purpose : Creates or updates the primary administrator login using Company
--           Login ID `HARDIK05` without requiring a Gmail address and without
--           storing any hardcoded password in source control.
--
-- HOW TO RUN:
--   1. Apply migrations 0005_company_id_auth.sql and
--      0006_admin_session_revocation.sql first.
--   2. Open Supabase Dashboard -> SQL Editor -> New query.
--   3. Paste this entire file.
--   4. Replace 'CHANGE_ME_STRONG_ADMIN_PASSWORD' below with your own strong
--      password (at least 8 characters). NEVER commit your real password.
--   5. Click Run.
--   6. Sign in at the app using Company Login ID `HARDIK05` and the password
--      you configured. You can change it immediately after signing in.
-- =============================================================================

-- Ensure the Admin department exists (non-destructive)
INSERT INTO public.departments (id, name, active, is_legacy_demo)
VALUES ('dept-admin', 'Admin', TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  -- REPLACE THIS before running in Supabase SQL Editor (minimum 8 characters):
  v_admin_password TEXT := 'CHANGE_ME_STRONG_ADMIN_PASSWORD';

  v_login_id CONSTANT TEXT := 'HARDIK05';
  v_internal_email CONSTANT TEXT := 'hardik05@auth.dusad-taskpad.internal';
  v_employee_id CONSTANT TEXT := 'emp-admin-hardik05';
  v_employee_code CONSTANT TEXT := 'HARDIK05';
  v_display_name CONSTANT TEXT := 'Hardik (Primary Admin)';
  v_uid UUID;
BEGIN
  IF v_admin_password = 'CHANGE_ME_STRONG_ADMIN_PASSWORD'
     OR length(trim(v_admin_password)) = 0
     OR length(v_admin_password) < 8 THEN
    RAISE EXCEPTION 'Replace CHANGE_ME_STRONG_ADMIN_PASSWORD with a strong password of at least 8 characters before running this script.';
  END IF;

  PERFORM set_config('search_path', 'public, extensions, auth, private', true);

  -- Look up existing auth identity by internal email or employee link
  SELECT id INTO v_uid
  FROM auth.users
  WHERE lower(email) = lower(v_internal_email)
  LIMIT 1;

  IF v_uid IS NULL THEN
    SELECT auth_user_id INTO v_uid
    FROM public.employees
    WHERE id = v_employee_id AND auth_user_id IS NOT NULL
    LIMIT 1;
  END IF;

  IF v_uid IS NULL THEN
    v_uid := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    )
    VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_uid,
      'authenticated',
      'authenticated',
      v_internal_email,
      crypt(v_admin_password, gen_salt('bf')),
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_display_name, 'login_id', v_login_id),
      NOW(),
      NOW(),
      '',
      '',
      '',
      ''
    );

    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    VALUES (
      gen_random_uuid(),
      v_uid,
      v_uid::text,
      jsonb_build_object(
        'sub', v_uid::text,
        'email', v_internal_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      NOW(),
      NOW(),
      NOW()
    );
  ELSE
    UPDATE auth.users
    SET email = v_internal_email,
        encrypted_password = crypt(v_admin_password, gen_salt('bf')),
        email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
        updated_at = NOW()
    WHERE id = v_uid;
  END IF;

  -- Ensure linked employee profile exists (Gmail/email NOT required)
  INSERT INTO public.employees (
    id,
    auth_user_id,
    employee_code,
    login_id,
    name,
    email,
    phone,
    department_id,
    designation,
    role,
    manager_id,
    team_leader_id,
    active,
    archived,
    is_locked,
    locked_at,
    locked_reason,
    locked_until,
    failed_login_count,
    must_change_password,
    password_changed_at
  )
  VALUES (
    v_employee_id,
    v_uid,
    v_employee_code,
    v_login_id,
    v_display_name,
    '',
    '',
    'dept-admin',
    'Primary Administrator',
    'super_admin'::public.user_role,
    NULL,
    NULL,
    TRUE,
    FALSE,
    FALSE,
    NULL,
    NULL,
    NULL,
    0,
    TRUE,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    auth_user_id         = EXCLUDED.auth_user_id,
    login_id             = EXCLUDED.login_id,
    role                 = 'super_admin'::public.user_role,
    active               = TRUE,
    archived             = FALSE,
    is_locked            = FALSE,
    locked_at            = NULL,
    locked_reason        = NULL,
    locked_until         = NULL,
    failed_login_count   = 0,
    must_change_password = TRUE,
    password_changed_at  = NOW(),
    updated_at           = NOW();

  -- Maintain server-only Login ID -> Supabase Auth mapping
  INSERT INTO private.company_auth_identities (
    login_id_normalized,
    employee_id,
    auth_user_id,
    internal_auth_email
  )
  VALUES (
    v_login_id,
    v_employee_id,
    v_uid,
    v_internal_email
  )
  ON CONFLICT (login_id_normalized) DO UPDATE SET
    employee_id         = EXCLUDED.employee_id,
    auth_user_id        = EXCLUDED.auth_user_id,
    internal_auth_email = EXCLUDED.internal_auth_email,
    updated_at          = NOW();
END $$;

-- Verify setup without exposing any password hash or internal auth email
SELECT
  id,
  login_id,
  name,
  role,
  department_id,
  active,
  is_locked,
  must_change_password,
  (auth_user_id IS NOT NULL) AS auth_linked
FROM public.employees
WHERE upper(login_id) = 'HARDIK05';
