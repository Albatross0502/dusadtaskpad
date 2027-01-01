/**
 * DUSAD TASKPAD — Supabase Edge Function Blueprint: admin-user-provisioning
 *
 * Status: AWAITING LIVE SUPABASE CREDENTIALS (Phase 7 deployment).
 * Purpose: Securely provision, deactivate, archive, or restore company user
 *          accounts using server-side credentials (SUPABASE_SERVICE_ROLE_KEY
 *          stored exclusively in Supabase Edge Function Secrets — NEVER in the
 *          frontend bundle).
 *
 * Security design:
 *  - Verifies caller JWT via Authorization: Bearer header.
 *  - Confirms caller is an active Director or Super Admin with
 *    `manage_organisation` permission in `public.employees`.
 *  - Restricts CORS to the configured ALLOWED_ORIGIN (no wildcard `*` on
 *    authenticated endpoints).
 *  - Never deletes employee records; supports archive / restore only.
 *  - Records every mutation in `public.activity_logs`.
 */

export const EDGE_FUNCTION_CONTRACT = {
  name: 'admin-user-provisioning',
  status: 'awaiting_supabase_credentials' as const,
  requiredServerSecrets: [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'ALLOWED_ORIGIN',
  ],
  allowedActions: ['create_user', 'update_role', 'archive_employee', 'restore_employee'] as const,
  requiredCallerRoles: ['director', 'super_admin'] as const,
};

export interface ProvisionUserRequest {
  action: (typeof EDGE_FUNCTION_CONTRACT.allowedActions)[number];
  employeeId?: string;
  email?: string;
  name?: string;
  departmentId?: string;
  role?: string;
  reason?: string;
}

export function validateProvisionRequest(input: unknown): {
  valid: boolean;
  error?: string;
  data?: ProvisionUserRequest;
} {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }
  const body = input as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action : '';
  if (!EDGE_FUNCTION_CONTRACT.allowedActions.includes(action as ProvisionUserRequest['action'])) {
    return { valid: false, error: 'Unsupported provisioning action.' };
  }
  if ((action === 'archive_employee' || action === 'restore_employee' || action === 'update_role') && !body.employeeId) {
    return { valid: false, error: 'employeeId is required for this action.' };
  }
  if (action === 'create_user' && (!body.email || !body.name || !body.departmentId)) {
    return { valid: false, error: 'email, name, and departmentId are required to create a user.' };
  }
  return {
    valid: true,
    data: {
      action: action as ProvisionUserRequest['action'],
      employeeId: typeof body.employeeId === 'string' ? body.employeeId : undefined,
      email: typeof body.email === 'string' ? body.email : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      departmentId: typeof body.departmentId === 'string' ? body.departmentId : undefined,
      role: typeof body.role === 'string' ? body.role : undefined,
      reason: typeof body.reason === 'string' ? body.reason : undefined,
    },
  };
}
