-- =============================================================================
-- DUSAD TASKPAD — Migration 0002: Row Level Security (RLS) & Storage Policies
-- =============================================================================
-- Safety  : Fail-closed by default. Every table enables RLS.
--           No hard DELETE policies exist for historical/audit tables.
--           Helper functions live in private schema so they are not exposed
--           as public RPC endpoints via PostgREST.
-- Status  : AWAITING LIVE SUPABASE PROJECT — review with HR permission matrix
--           before applying to production in Phase 7.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- -----------------------------------------------------------------------------
-- 1. Role & Scope Helper Functions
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
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_admin_or_director()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(private.current_user_role() IN ('director', 'super_admin'), FALSE);
$$;

CREATE OR REPLACE FUNCTION private.has_permission(p_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(
    (
      SELECT dp.allowed
      FROM public.department_permissions dp
      WHERE dp.department_id = private.current_department_id()
        AND dp.role = private.current_user_role()
        AND dp.permission_key = p_key
      LIMIT 1
    ),
    (
      SELECT pm.allowed
      FROM public.permission_matrix pm
      WHERE pm.role = private.current_user_role()
        AND pm.permission_key = p_key
      LIMIT 1
    ),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_task(p_task_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks t
    WHERE t.id = p_task_id
      AND (
        private.is_admin_or_director()
        OR t.creator_id = private.current_employee_id()
        OR t.assignee_id = private.current_employee_id()
        OR t.reviewer_id = private.current_employee_id()
        OR EXISTS (
          SELECT 1 FROM public.task_additional_assignees aa
          WHERE aa.task_id = t.id AND aa.employee_id = private.current_employee_id()
        )
        OR (
          private.current_user_role() IN ('department_manager', 'team_leader', 'reviewer')
          AND t.department_id = private.current_department_id()
        )
      )
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Enable RLS on Every Table (Fail-Closed)
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'import_batches', 'import_batch_records',
    'departments', 'sub_departments', 'employees', 'department_permissions',
    'recurring_templates', 'task_templates',
    'tasks', 'task_additional_assignees', 'task_dependencies',
    'task_checklist_items', 'task_checklist_history',
    'task_approval_stage_history', 'task_closure_history', 'task_field_change_history',
    'task_extension_requests', 'task_handover_history',
    'task_delay_reasons', 'task_work_evidence', 'task_management_notes',
    'task_attachments', 'linked_documents', 'task_comments',
    'notifications', 'activity_logs',
    'system_settings', 'permission_matrix', 'permission_policy',
    'calendar_config', 'notification_prefs', 'notification_channels',
    'escalation_rules', 'operations_state', 'saved_task_views', 'task_drafts'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Organisation Master Policies
-- -----------------------------------------------------------------------------

-- Departments & Sub-departments: readable by active signed-in staff, editable by Admin/Director only
CREATE POLICY departments_select_authenticated ON public.departments
  FOR SELECT TO authenticated
  USING (private.current_employee_id() IS NOT NULL);

CREATE POLICY departments_insert_admin ON public.departments
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

CREATE POLICY departments_update_admin ON public.departments
  FOR UPDATE TO authenticated
  USING (private.is_admin_or_director() AND private.has_permission('manage_organisation'))
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

CREATE POLICY sub_departments_select_authenticated ON public.sub_departments
  FOR SELECT TO authenticated
  USING (private.current_employee_id() IS NOT NULL);

CREATE POLICY sub_departments_write_admin ON public.sub_departments
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

CREATE POLICY sub_departments_update_admin ON public.sub_departments
  FOR UPDATE TO authenticated
  USING (private.is_admin_or_director() AND private.has_permission('manage_organisation'))
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

CREATE POLICY department_permissions_select_authenticated ON public.department_permissions
  FOR SELECT TO authenticated
  USING (private.current_employee_id() IS NOT NULL);

CREATE POLICY department_permissions_manage_admin ON public.department_permissions
  FOR ALL TO authenticated
  USING (private.is_admin_or_director() AND private.has_permission('manage_admin_settings'))
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_admin_settings'));

-- Employees: directory visible to active staff; create/edit/archive/restore by Director & Super Admin
CREATE POLICY employees_select_authenticated ON public.employees
  FOR SELECT TO authenticated
  USING (private.current_employee_id() IS NOT NULL);

CREATE POLICY employees_insert_admin ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

CREATE POLICY employees_update_admin ON public.employees
  FOR UPDATE TO authenticated
  USING (private.is_admin_or_director() AND private.has_permission('manage_organisation'))
  WITH CHECK (private.is_admin_or_director() AND private.has_permission('manage_organisation'));

-- -----------------------------------------------------------------------------
-- 4. Tasks, Checklists & Workflow Policies
-- -----------------------------------------------------------------------------

CREATE POLICY tasks_select_scoped ON public.tasks
  FOR SELECT TO authenticated
  USING (private.can_access_task(id));

CREATE POLICY tasks_insert_authorised ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    private.current_employee_id() IS NOT NULL
    AND private.has_permission('create_tasks')
    AND creator_id = private.current_employee_id()
  );

CREATE POLICY tasks_update_scoped ON public.tasks
  FOR UPDATE TO authenticated
  USING (private.can_access_task(id))
  WITH CHECK (private.can_access_task(id));

CREATE OR REPLACE FUNCTION private.enforce_task_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF (NEW.verified_approved IS DISTINCT FROM OLD.verified_approved
      OR NEW.current_approval_stage IS DISTINCT FROM OLD.current_approval_stage)
     AND NOT (private.is_admin_or_director() OR private.has_permission('approve_tasks')) THEN
    RAISE EXCEPTION 'Only authorised reviewers may change verification or approval stage fields.';
  END IF;

  IF NEW.allow_archived_assignee_override IS DISTINCT FROM OLD.allow_archived_assignee_override
     AND NOT private.is_admin_or_director() THEN
    RAISE EXCEPTION 'Only Director or Super Admin may override archived employee assignment rules.';
  END IF;

  IF (NEW.archived IS DISTINCT FROM OLD.archived OR NEW.closed_incomplete IS DISTINCT FROM OLD.closed_incomplete)
     AND NOT (private.is_admin_or_director() OR private.has_permission('delete_tasks') OR private.has_permission('reject_incomplete')) THEN
    RAISE EXCEPTION 'Only authorised roles may archive or close tasks as incomplete.';
  END IF;

  IF (NEW.creator_id IS DISTINCT FROM OLD.creator_id)
     AND NOT private.is_admin_or_director() THEN
    RAISE EXCEPTION 'Task creator_id is immutable for non-admin users.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_task_privileged_columns ON public.tasks;
CREATE TRIGGER trg_enforce_task_privileged_columns
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.enforce_task_privileged_columns();

CREATE POLICY task_additional_assignees_select ON public.task_additional_assignees
  FOR SELECT TO authenticated
  USING (private.can_access_task(task_id));

CREATE POLICY task_additional_assignees_write ON public.task_additional_assignees
  FOR INSERT TO authenticated
  WITH CHECK (private.can_access_task(task_id) AND (private.is_admin_or_director() OR private.has_permission('edit_any_task')));

CREATE POLICY task_dependencies_select ON public.task_dependencies
  FOR SELECT TO authenticated
  USING (private.can_access_task(task_id));

CREATE POLICY task_dependencies_write ON public.task_dependencies
  FOR INSERT TO authenticated
  WITH CHECK (private.can_access_task(task_id));

-- Checklists & immutable checklist history
CREATE POLICY checklist_items_select ON public.task_checklist_items
  FOR SELECT TO authenticated
  USING (private.can_access_task(task_id));

CREATE POLICY checklist_items_insert ON public.task_checklist_items
  FOR INSERT TO authenticated
  WITH CHECK (private.can_access_task(task_id));

CREATE POLICY checklist_items_update ON public.task_checklist_items
  FOR UPDATE TO authenticated
  USING (private.can_access_task(task_id))
  WITH CHECK (private.can_access_task(task_id));

CREATE POLICY checklist_history_select ON public.task_checklist_history
  FOR SELECT TO authenticated
  USING (private.can_access_task(task_id));

CREATE POLICY checklist_history_insert ON public.task_checklist_history
  FOR INSERT TO authenticated
  WITH CHECK (private.can_access_task(task_id));

-- Audit & workflow history (append-only for authorised users)
CREATE POLICY approval_history_select ON public.task_approval_stage_history
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY approval_history_insert ON public.task_approval_stage_history
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id) AND private.has_permission('approve_tasks'));

CREATE POLICY closure_history_select ON public.task_closure_history
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY closure_history_insert ON public.task_closure_history
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

CREATE POLICY field_change_history_select ON public.task_field_change_history
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY field_change_history_insert ON public.task_field_change_history
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

CREATE POLICY extension_requests_select ON public.task_extension_requests
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY extension_requests_insert ON public.task_extension_requests
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id) AND requested_by_id = private.current_employee_id());
CREATE POLICY extension_requests_update ON public.task_extension_requests
  FOR UPDATE TO authenticated USING (private.can_access_task(task_id)) WITH CHECK (private.can_access_task(task_id));

CREATE POLICY handover_history_select ON public.task_handover_history
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY handover_history_insert ON public.task_handover_history
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

CREATE POLICY delay_reasons_select ON public.task_delay_reasons
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY delay_reasons_insert ON public.task_delay_reasons
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

CREATE POLICY work_evidence_select ON public.task_work_evidence
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY work_evidence_insert ON public.task_work_evidence
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

CREATE POLICY management_notes_select ON public.task_management_notes
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY management_notes_insert ON public.task_management_notes
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id));

-- -----------------------------------------------------------------------------
-- 5. Templates, Comments, Attachments, Documents, Notifications & Logs
-- -----------------------------------------------------------------------------

CREATE POLICY recurring_templates_select ON public.recurring_templates
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY recurring_templates_write ON public.recurring_templates
  FOR ALL TO authenticated
  USING (private.has_permission('manage_recurring'))
  WITH CHECK (private.has_permission('manage_recurring'));

CREATE POLICY task_templates_select ON public.task_templates
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY task_templates_write ON public.task_templates
  FOR ALL TO authenticated
  USING (private.has_permission('create_tasks'))
  WITH CHECK (private.has_permission('create_tasks'));

CREATE POLICY task_attachments_select ON public.task_attachments
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY task_attachments_insert ON public.task_attachments
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id) AND uploaded_by_id = private.current_employee_id());

CREATE POLICY linked_documents_select ON public.linked_documents
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY linked_documents_insert ON public.linked_documents
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id) AND added_by_id = private.current_employee_id());

CREATE POLICY task_comments_select ON public.task_comments
  FOR SELECT TO authenticated USING (private.can_access_task(task_id));
CREATE POLICY task_comments_insert ON public.task_comments
  FOR INSERT TO authenticated WITH CHECK (private.can_access_task(task_id) AND author_id = private.current_employee_id());

CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated USING (user_id = private.current_employee_id());
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = private.current_employee_id())
  WITH CHECK (user_id = private.current_employee_id());

CREATE POLICY activity_logs_select_scoped ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    private.is_admin_or_director()
    OR private.has_permission('view_audit_history')
    OR (task_id IS NOT NULL AND private.can_access_task(task_id))
  );
CREATE POLICY activity_logs_insert_authenticated ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (private.current_employee_id() IS NOT NULL);

-- -----------------------------------------------------------------------------
-- 6. Import Batches & App Configuration Policies
-- -----------------------------------------------------------------------------

CREATE POLICY import_batches_admin_select ON public.import_batches
  FOR SELECT TO authenticated
  USING (private.is_admin_or_director() OR private.has_permission('manage_organisation'));
CREATE POLICY import_batches_admin_write ON public.import_batches
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin_or_director() OR private.has_permission('manage_organisation'));
CREATE POLICY import_batches_admin_update ON public.import_batches
  FOR UPDATE TO authenticated
  USING (private.is_admin_or_director() OR private.has_permission('manage_organisation'))
  WITH CHECK (private.is_admin_or_director() OR private.has_permission('manage_organisation'));

CREATE POLICY import_batch_records_admin_select ON public.import_batch_records
  FOR SELECT TO authenticated
  USING (private.is_admin_or_director() OR private.has_permission('manage_organisation'));
CREATE POLICY import_batch_records_admin_insert ON public.import_batch_records
  FOR INSERT TO authenticated
  WITH CHECK (private.is_admin_or_director() OR private.has_permission('manage_organisation'));

CREATE POLICY system_settings_select ON public.system_settings
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY system_settings_admin_update ON public.system_settings
  FOR UPDATE TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY permission_matrix_select ON public.permission_matrix
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY permission_matrix_admin_write ON public.permission_matrix
  FOR ALL TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY permission_policy_select ON public.permission_policy
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY permission_policy_admin_update ON public.permission_policy
  FOR UPDATE TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY calendar_config_select ON public.calendar_config
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY calendar_config_admin_update ON public.calendar_config
  FOR UPDATE TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY notification_prefs_own ON public.notification_prefs
  FOR ALL TO authenticated
  USING (employee_id = private.current_employee_id())
  WITH CHECK (employee_id = private.current_employee_id());

CREATE POLICY notification_channels_select ON public.notification_channels
  FOR SELECT TO authenticated USING (private.is_admin_or_director());
CREATE POLICY notification_channels_update ON public.notification_channels
  FOR UPDATE TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY escalation_rules_select ON public.escalation_rules
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY escalation_rules_write ON public.escalation_rules
  FOR ALL TO authenticated
  USING (private.has_permission('manage_admin_settings'))
  WITH CHECK (private.has_permission('manage_admin_settings'));

CREATE POLICY operations_state_select ON public.operations_state
  FOR SELECT TO authenticated USING (private.current_employee_id() IS NOT NULL);
CREATE POLICY operations_state_update ON public.operations_state
  FOR UPDATE TO authenticated
  USING (private.is_admin_or_director() OR private.has_permission('manage_admin_settings'))
  WITH CHECK (private.is_admin_or_director() OR private.has_permission('manage_admin_settings'));

CREATE POLICY saved_task_views_own ON public.saved_task_views
  FOR ALL TO authenticated
  USING (owner_employee_id = private.current_employee_id())
  WITH CHECK (owner_employee_id = private.current_employee_id());

CREATE POLICY task_drafts_own ON public.task_drafts
  FOR ALL TO authenticated
  USING (owner_employee_id = private.current_employee_id())
  WITH CHECK (owner_employee_id = private.current_employee_id());

-- -----------------------------------------------------------------------------
-- 7. Private Storage Bucket & Attachment Policies
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'task-attachments',
  'task-attachments',
  FALSE,
  26214400, -- 25 MiB
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/csv',
    'text/plain',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- Expected object path convention: <task_id>/<attachment_id>-<sanitized_filename>
CREATE POLICY storage_task_attachments_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND private.can_access_task((storage.foldername(name))[1])
  );

CREATE POLICY storage_task_attachments_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'task-attachments'
    AND private.can_access_task((storage.foldername(name))[1])
  );
