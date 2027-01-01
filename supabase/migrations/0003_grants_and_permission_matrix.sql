-- =============================================================================
-- DUSAD TASKPAD — SQL Grants & Default Permission Matrix Seed (0003)
-- Fixes "permission denied for table employees" (42501) for signed-in users
-- while keeping strict fail-closed access for anonymous callers and zero
-- DELETE/TRUNCATE privileges on organisational/audit data.
-- =============================================================================

-- 1. Lock down anonymous access completely (fail closed)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON SCHEMA private FROM anon;

-- 2. Grant authenticated role schema & helper execution privileges
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;

-- 3. Grant authenticated role table privileges (NO DELETE / NO TRUNCATE)
--    Row Level Security policies in 0002 strictly enforce per-row access.
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
REVOKE DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM authenticated;

-- 4. Seed default role permission matrix (matches src/utils/admin.ts verbatim)
INSERT INTO public.permission_matrix (role, permission_key, allowed, updated_by)
VALUES
  -- Director
  ('director', 'view_company_dashboard', true, 'migration-0003'),
  ('director', 'create_tasks', true, 'migration-0003'),
  ('director', 'edit_any_task', true, 'migration-0003'),
  ('director', 'delete_tasks', true, 'migration-0003'),
  ('director', 'manage_recurring', true, 'migration-0003'),
  ('director', 'approve_tasks', true, 'migration-0003'),
  ('director', 'reject_incomplete', true, 'migration-0003'),
  ('director', 'manage_organisation', true, 'migration-0003'),
  ('director', 'export_reports', true, 'migration-0003'),
  ('director', 'view_user_activity', true, 'migration-0003'),
  ('director', 'view_audit_history', true, 'migration-0003'),
  ('director', 'manage_admin_settings', true, 'migration-0003'),
  -- Super Admin
  ('super_admin', 'view_company_dashboard', true, 'migration-0003'),
  ('super_admin', 'create_tasks', true, 'migration-0003'),
  ('super_admin', 'edit_any_task', true, 'migration-0003'),
  ('super_admin', 'delete_tasks', true, 'migration-0003'),
  ('super_admin', 'manage_recurring', true, 'migration-0003'),
  ('super_admin', 'approve_tasks', true, 'migration-0003'),
  ('super_admin', 'reject_incomplete', true, 'migration-0003'),
  ('super_admin', 'manage_organisation', true, 'migration-0003'),
  ('super_admin', 'export_reports', true, 'migration-0003'),
  ('super_admin', 'view_user_activity', true, 'migration-0003'),
  ('super_admin', 'view_audit_history', true, 'migration-0003'),
  ('super_admin', 'manage_admin_settings', true, 'migration-0003'),
  -- Department Manager
  ('department_manager', 'view_company_dashboard', false, 'migration-0003'),
  ('department_manager', 'create_tasks', true, 'migration-0003'),
  ('department_manager', 'edit_any_task', true, 'migration-0003'),
  ('department_manager', 'delete_tasks', false, 'migration-0003'),
  ('department_manager', 'manage_recurring', true, 'migration-0003'),
  ('department_manager', 'approve_tasks', true, 'migration-0003'),
  ('department_manager', 'reject_incomplete', true, 'migration-0003'),
  ('department_manager', 'manage_organisation', false, 'migration-0003'),
  ('department_manager', 'export_reports', true, 'migration-0003'),
  ('department_manager', 'view_user_activity', true, 'migration-0003'),
  ('department_manager', 'view_audit_history', false, 'migration-0003'),
  ('department_manager', 'manage_admin_settings', false, 'migration-0003'),
  -- Team Leader
  ('team_leader', 'view_company_dashboard', false, 'migration-0003'),
  ('team_leader', 'create_tasks', true, 'migration-0003'),
  ('team_leader', 'edit_any_task', false, 'migration-0003'),
  ('team_leader', 'delete_tasks', false, 'migration-0003'),
  ('team_leader', 'manage_recurring', true, 'migration-0003'),
  ('team_leader', 'approve_tasks', true, 'migration-0003'),
  ('team_leader', 'reject_incomplete', false, 'migration-0003'),
  ('team_leader', 'manage_organisation', false, 'migration-0003'),
  ('team_leader', 'export_reports', true, 'migration-0003'),
  ('team_leader', 'view_user_activity', false, 'migration-0003'),
  ('team_leader', 'view_audit_history', false, 'migration-0003'),
  ('team_leader', 'manage_admin_settings', false, 'migration-0003'),
  -- Employee
  ('employee', 'view_company_dashboard', false, 'migration-0003'),
  ('employee', 'create_tasks', true, 'migration-0003'),
  ('employee', 'edit_any_task', false, 'migration-0003'),
  ('employee', 'delete_tasks', false, 'migration-0003'),
  ('employee', 'manage_recurring', false, 'migration-0003'),
  ('employee', 'approve_tasks', false, 'migration-0003'),
  ('employee', 'reject_incomplete', false, 'migration-0003'),
  ('employee', 'manage_organisation', false, 'migration-0003'),
  ('employee', 'export_reports', false, 'migration-0003'),
  ('employee', 'view_user_activity', false, 'migration-0003'),
  ('employee', 'view_audit_history', false, 'migration-0003'),
  ('employee', 'manage_admin_settings', false, 'migration-0003'),
  -- Reviewer
  ('reviewer', 'view_company_dashboard', false, 'migration-0003'),
  ('reviewer', 'create_tasks', true, 'migration-0003'),
  ('reviewer', 'edit_any_task', false, 'migration-0003'),
  ('reviewer', 'delete_tasks', false, 'migration-0003'),
  ('reviewer', 'manage_recurring', false, 'migration-0003'),
  ('reviewer', 'approve_tasks', true, 'migration-0003'),
  ('reviewer', 'reject_incomplete', true, 'migration-0003'),
  ('reviewer', 'manage_organisation', false, 'migration-0003'),
  ('reviewer', 'export_reports', true, 'migration-0003'),
  ('reviewer', 'view_user_activity', false, 'migration-0003'),
  ('reviewer', 'view_audit_history', false, 'migration-0003'),
  ('reviewer', 'manage_admin_settings', false, 'migration-0003')
ON CONFLICT (role, permission_key) DO NOTHING;
