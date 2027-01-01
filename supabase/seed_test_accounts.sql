-- =============================================================================
-- DUSAD TASKPAD — 24 Test Accounts Seed (4 Dummy IDs per Role Category)
-- =============================================================================
-- Creates 4 real Supabase Auth logins + linked public.employees profiles for
-- EACH of the 6 role categories (24 total):
--   1. director            (director1..4@dusad-test.com)
--   2. super_admin         (admin1..4@dusad-test.com)
--   3. department_manager  (manager1..4@dusad-test.com)
--   4. team_leader         (leader1..4@dusad-test.com)
--   5. employee            (employee1..4@dusad-test.com)
--   6. reviewer            (reviewer1..4@dusad-test.com)
--
-- HOW TO RUN:
--   1. Open Supabase Dashboard -> SQL Editor -> New query (blank tab).
--   2. Paste this entire file.
--   3. Replace 'CHANGE_ME_STRONG_TEST_PASSWORD' below with a strong password
--      you choose (at least 8 characters).
--   4. Click Run.
--   5. Your real Director account (emp-director-001) is untouched.
--
-- NOTE: Remove / archive these test accounts before real company launch.
-- =============================================================================

-- 1. Ensure required departments exist (non-destructive)
INSERT INTO public.departments (id, name, active, is_legacy_demo)
VALUES
  ('dept-director',   'Director / Company Management', TRUE, TRUE),
  ('dept-admin',      'Admin',                         TRUE, FALSE),
  ('dept-accounts',   'ACCOUNTS',                      TRUE, FALSE),
  ('dept-production', 'Production',                    TRUE, FALSE),
  ('dept-quality',    'Quality',                       TRUE, FALSE),
  ('dept-management', 'Management',                    TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2. Create 24 Auth users + linked public.employees rows (idempotent)
DO $$
DECLARE
  -- REPLACE THIS with your own temporary test password (8+ chars) before running:
  v_test_password TEXT := 'CHANGE_ME_STRONG_TEST_PASSWORD';

  v_uid UUID;
  v_rec RECORD;
BEGIN
  IF v_test_password = 'CHANGE_ME_STRONG_TEST_PASSWORD' OR length(v_test_password) < 8 THEN
    RAISE EXCEPTION 'Please replace CHANGE_ME_STRONG_TEST_PASSWORD with a password of at least 8 characters before running this script.';
  END IF;

  -- Make sure pgcrypto functions resolve in Supabase (public or extensions schema)
  PERFORM set_config('search_path', 'public, extensions, auth', true);

  FOR v_rec IN
    SELECT * FROM (
      VALUES
        -- 4 Directors
        ('emp-test-dir-1', 'TST-DIR-01', 'Aarav Mehta (Test)',     'director1@dusad-test.com', 'dept-director',   'Managing Director',          'director'::public.user_role,           NULL::text,       NULL::text),
        ('emp-test-dir-2', 'TST-DIR-02', 'Meera Kapoor (Test)',    'director2@dusad-test.com', 'dept-director',   'Joint Director',             'director'::public.user_role,           NULL::text,       NULL::text),
        ('emp-test-dir-3', 'TST-DIR-03', 'Vikramaditya Rao (Test)','director3@dusad-test.com', 'dept-director',   'Executive Director',         'director'::public.user_role,           NULL::text,       NULL::text),
        ('emp-test-dir-4', 'TST-DIR-04', 'Sunita Bansal (Test)',   'director4@dusad-test.com', 'dept-director',   'Operations Director',        'director'::public.user_role,           NULL::text,       NULL::text),

        -- 4 Super Administrators
        ('emp-test-adm-1', 'TST-ADM-01', 'Rohan Verma (Test)',     'admin1@dusad-test.com',    'dept-admin',      'Super Administrator',        'super_admin'::public.user_role,        'emp-test-dir-1', NULL::text),
        ('emp-test-adm-2', 'TST-ADM-02', 'Nandini Joshi (Test)',   'admin2@dusad-test.com',    'dept-admin',      'System Administrator',       'super_admin'::public.user_role,        'emp-test-dir-1', NULL::text),
        ('emp-test-adm-3', 'TST-ADM-03', 'Karan Malhotra (Test)',  'admin3@dusad-test.com',    'dept-admin',      'IT & Security Admin',        'super_admin'::public.user_role,        'emp-test-dir-2', NULL::text),
        ('emp-test-adm-4', 'TST-ADM-04', 'Pooja Deshmukh (Test)',  'admin4@dusad-test.com',    'dept-admin',      'HR & Systems Admin',         'super_admin'::public.user_role,        'emp-test-dir-2', NULL::text),

        -- 4 Department Managers
        ('emp-test-mgr-1', 'TST-MGR-01', 'Amit Kulkarni (Test)',   'manager1@dusad-test.com',  'dept-accounts',   'Accounts Manager',           'department_manager'::public.user_role, 'emp-test-dir-1', NULL::text),
        ('emp-test-mgr-2', 'TST-MGR-02', 'Ritu Sharma (Test)',     'manager2@dusad-test.com',  'dept-production', 'Production Manager',         'department_manager'::public.user_role, 'emp-test-dir-2', NULL::text),
        ('emp-test-mgr-3', 'TST-MGR-03', 'Siddharth Iyer (Test)',  'manager3@dusad-test.com',  'dept-quality',    'Quality Assurance Manager',  'department_manager'::public.user_role, 'emp-test-dir-3', NULL::text),
        ('emp-test-mgr-4', 'TST-MGR-04', 'Deepika Agarwal (Test)', 'manager4@dusad-test.com',  'dept-management', 'Operations Manager',         'department_manager'::public.user_role, 'emp-test-dir-4', NULL::text),

        -- 4 Team Leaders
        ('emp-test-tl-1',  'TST-TL-01',  'Priya Nair (Test)',      'leader1@dusad-test.com',   'dept-production', 'Shift Team Leader',          'team_leader'::public.user_role,        'emp-test-mgr-2', NULL::text),
        ('emp-test-tl-2',  'TST-TL-02',  'Harshvardhan Gill (Test)','leader2@dusad-test.com',  'dept-accounts',   'Billing Team Leader',        'team_leader'::public.user_role,        'emp-test-mgr-1', NULL::text),
        ('emp-test-tl-3',  'TST-TL-03',  'Anjali Tiwari (Test)',   'leader3@dusad-test.com',   'dept-quality',    'Lab Team Leader',            'team_leader'::public.user_role,        'emp-test-mgr-3', NULL::text),
        ('emp-test-tl-4',  'TST-TL-04',  'Manish Choudhary (Test)','leader4@dusad-test.com',   'dept-management', 'Dispatch Team Leader',       'team_leader'::public.user_role,        'emp-test-mgr-4', NULL::text),

        -- 4 Employees
        ('emp-test-emp-1', 'TST-EMP-01', 'Suresh Yadav (Test)',    'employee1@dusad-test.com', 'dept-quality',    'Quality Executive',          'employee'::public.user_role,           'emp-test-mgr-3', 'emp-test-tl-3'),
        ('emp-test-emp-2', 'TST-EMP-02', 'Vikas Gupta (Test)',     'employee2@dusad-test.com', 'dept-accounts',   'GST & Billing Executive',    'employee'::public.user_role,           'emp-test-mgr-1', 'emp-test-tl-2'),
        ('emp-test-emp-3', 'TST-EMP-03', 'Neha Patel (Test)',      'employee3@dusad-test.com', 'dept-production', 'Production Associate',       'employee'::public.user_role,           'emp-test-mgr-2', 'emp-test-tl-1'),
        ('emp-test-emp-4', 'TST-EMP-04', 'Arjun Rathore (Test)',   'employee4@dusad-test.com', 'dept-management', 'Operations Executive',       'employee'::public.user_role,           'emp-test-mgr-4', 'emp-test-tl-4'),

        -- 4 Authorised Reviewers
        ('emp-test-rev-1', 'TST-REV-01', 'Kavita Joshi (Test)',    'reviewer1@dusad-test.com', 'dept-management', 'Compliance Reviewer',        'reviewer'::public.user_role,           'emp-test-dir-1', NULL::text),
        ('emp-test-rev-2', 'TST-REV-02', 'Rajeev Saxena (Test)',   'reviewer2@dusad-test.com', 'dept-accounts',   'Internal Audit Reviewer',    'reviewer'::public.user_role,           'emp-test-dir-2', NULL::text),
        ('emp-test-rev-3', 'TST-REV-03', 'Shalini Menon (Test)',   'reviewer3@dusad-test.com', 'dept-quality',    'QA Sign-Off Reviewer',       'reviewer'::public.user_role,           'emp-test-dir-3', NULL::text),
        ('emp-test-rev-4', 'TST-REV-04', 'Dinesh Thakur (Test)',   'reviewer4@dusad-test.com', 'dept-production', 'Safety & Process Reviewer',  'reviewer'::public.user_role,           'emp-test-dir-4', NULL::text)
    ) AS t(emp_id, emp_code, emp_name, email, dept_id, designation, emp_role, mgr_id, tl_id)
  LOOP
    -- Reuse existing auth user if already created; otherwise insert a fresh confirmed user
    SELECT id INTO v_uid
    FROM auth.users
    WHERE lower(email) = lower(v_rec.email)
    LIMIT 1;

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
        v_rec.email,
        crypt(v_test_password, gen_salt('bf')),
        NOW(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', v_rec.emp_name),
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
          'email', v_rec.email,
          'email_verified', true,
          'phone_verified', false
        ),
        'email',
        NOW(),
        NOW(),
        NOW()
      );
    ELSE
      -- Keep password synced if re-running the script intentionally
      UPDATE auth.users
      SET encrypted_password = crypt(v_test_password, gen_salt('bf')),
          email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
          updated_at = NOW()
      WHERE id = v_uid;
    END IF;

    -- Insert or update the linked public.employees profile
    INSERT INTO public.employees (
      id,
      auth_user_id,
      employee_code,
      name,
      email,
      phone,
      department_id,
      designation,
      role,
      manager_id,
      team_leader_id,
      active,
      archived
    )
    VALUES (
      v_rec.emp_id,
      v_uid,
      v_rec.emp_code,
      v_rec.emp_name,
      v_rec.email,
      '',
      v_rec.dept_id,
      v_rec.designation,
      v_rec.emp_role,
      v_rec.mgr_id,
      v_rec.tl_id,
      TRUE,
      FALSE
    )
    ON CONFLICT (id) DO UPDATE SET
      auth_user_id   = EXCLUDED.auth_user_id,
      employee_code  = EXCLUDED.employee_code,
      name           = EXCLUDED.name,
      email          = EXCLUDED.email,
      department_id  = EXCLUDED.department_id,
      designation    = EXCLUDED.designation,
      role           = EXCLUDED.role,
      manager_id     = EXCLUDED.manager_id,
      team_leader_id = EXCLUDED.team_leader_id,
      active         = TRUE,
      archived       = FALSE,
      updated_at     = NOW();
  END LOOP;
END $$;

-- 3. Verify all 24 created test IDs
SELECT
  role,
  employee_code,
  name,
  email,
  department_id,
  (auth_user_id IS NOT NULL) AS auth_linked
FROM public.employees
WHERE id LIKE 'emp-test-%'
ORDER BY role, employee_code;

-- =============================================================================
-- OPTIONAL CLEANUP (when finished testing — archives & disables test logins):
-- =============================================================================
-- UPDATE public.employees
-- SET active = FALSE, archived = TRUE, archived_at = NOW(),
--     archive_reason = 'Test accounts disabled after role preview'
-- WHERE id LIKE 'emp-test-%';
