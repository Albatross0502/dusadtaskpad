-- =============================================================================
-- DUSAD TASKPAD — Migration 0004: Safe Singleton Config Seeds (Cutover Phase C)
-- =============================================================================
-- Purpose : Ensures the three global singleton rows exist so authenticated
--           UPDATE-only RLS policies for system_settings, permission_policy,
--           and operations_state persist changes immediately without adding
--           broad INSERT policies.
-- Safety  : Idempotent (ON CONFLICT (id) DO NOTHING). Preserves any existing
--           production values verbatim.
-- =============================================================================

INSERT INTO public.system_settings (
  id,
  company_name,
  app_title,
  default_task_category,
  default_task_priority,
  default_task_due_time,
  due_soon_warning_days,
  require_return_reason,
  allow_multi_level_approval,
  performance_scoring,
  updated_by
)
VALUES (
  'global',
  'DUSAD AGROFOOD PVT. LTD.',
  'DUSAD TASKPAD',
  'Daily',
  'Medium',
  '18:00',
  2,
  true,
  true,
  '{"enabled":true,"completionWeight":40,"onTimeWeight":25,"verificationWeight":20,"earlyWeight":15,"overduePenalty":5,"reworkPenalty":5}'::jsonb,
  'migration-0004'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.permission_policy (
  id,
  role_scopes,
  allow_cross_department_assignment,
  receiving_manager_monitors_cross_dept,
  delegation_enabled,
  delegation_note,
  updated_by
)
VALUES (
  'global',
  '{"director":"company","super_admin":"company","department_manager":"department","team_leader":"team","employee":"assigned_task","reviewer":"department"}'::jsonb,
  false,
  true,
  false,
  '',
  'migration-0004'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.operations_state (
  id,
  workflow_rules,
  announcements,
  policies,
  objectives,
  sla_config
)
VALUES (
  'global',
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;
