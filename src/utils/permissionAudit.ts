/**
 * Phase 10 — Six-Role Permission Matrix Audit & Backend Enforcement Parity.
 * Preserves all 6 existing roles verbatim (never renamed, removed, or merged):
 *   director | super_admin | department_manager | team_leader | employee | reviewer
 *
 * Maps every one of the 13 required capability domains to both:
 *  - Frontend role scope / toggle
 *  - Independent backend rule enforcement in `firestore.rules`
 */

import type { PermissionPolicyConfig, UserRole } from '../types/domain';
import { ADMIN_ROLES_ORDER, type PermissionMatrix } from './admin';

export const PRESERVED_SIX_ROLES = [
  'director',
  'super_admin',
  'department_manager',
  'team_leader',
  'employee',
  'reviewer',
] as const satisfies readonly UserRole[];

export type AuditDomainId =
  | 'screen_access'
  | 'department_access'
  | 'employee_access'
  | 'task_creation'
  | 'task_assignment'
  | 'task_editing'
  | 'task_closure'
  | 'task_reopening'
  | 'approval_rejection'
  | 'file_access'
  | 'report_access'
  | 'export_permissions'
  | 'administrative_actions';

export interface PermissionAuditRow {
  id: AuditDomainId;
  label: string;
  backendEnforcement: string;
  byRole: Record<UserRole, string>;
}

export interface PermissionAuditViolation {
  severity: 'critical' | 'warning';
  role: UserRole;
  message: string;
}

export interface PermissionAuditReport {
  rolesPreserved: boolean;
  domainsCovered: number;
  violations: PermissionAuditViolation[];
  rows: PermissionAuditRow[];
}

function scopeLabel(policy: PermissionPolicyConfig, role: UserRole, fallback: string): string {
  const scope = policy.roleScopes?.[role];
  if (scope === 'company') return 'Company-wide';
  if (scope === 'department') return 'Own department';
  if (scope === 'sub_department') return 'Sub-department';
  if (scope === 'team') return 'Own team';
  if (scope === 'employee') return 'Assigned / Own';
  if (scope === 'assigned_task') return 'Assigned tasks';
  return fallback;
}

export function buildSixRoleAuditRows(
  matrix: PermissionMatrix,
  policy: PermissionPolicyConfig
): PermissionAuditRow[] {
  const boolText = (allowed: boolean, yesLabel = 'Allowed', noLabel = 'Blocked') =>
    allowed ? yesLabel : noLabel;

  return [
    {
      id: 'screen_access',
      label: '1. Screen Access',
      backendEnforcement: 'Server checks role & auth on every protected collection read',
      byRole: {
        director: 'All 51 screens',
        super_admin: 'All 51 screens',
        department_manager: 'Dept & manager screens',
        team_leader: 'Team & task screens',
        employee: 'Personal task screens',
        reviewer: 'Review & assigned screens',
      },
    },
    {
      id: 'department_access',
      label: '2. Department Access',
      backendEnforcement: 'Org/department writes restricted to Admin/Director; history preserved',
      byRole: {
        director: scopeLabel(policy, 'director', 'Company-wide'),
        super_admin: scopeLabel(policy, 'super_admin', 'Company-wide'),
        department_manager: scopeLabel(policy, 'department_manager', 'Own department'),
        team_leader: scopeLabel(policy, 'team_leader', 'Own team'),
        employee: scopeLabel(policy, 'employee', 'Assigned / Own'),
        reviewer: scopeLabel(policy, 'reviewer', 'Own department'),
      },
    },
    {
      id: 'employee_access',
      label: '3. Employee Access',
      backendEnforcement: 'Private contact PII isolated to owner or Admin only',
      byRole: {
        director: boolText(matrix.director.manage_organisation, 'Full (all staff)', 'Read-only'),
        super_admin: boolText(matrix.super_admin.manage_organisation, 'Full (all staff)', 'Read-only'),
        department_manager: boolText(matrix.department_manager.manage_organisation, 'Manage dept', 'View dept'),
        team_leader: boolText(matrix.team_leader.manage_organisation, 'Manage team', 'View team'),
        employee: 'Own profile only',
        reviewer: 'View reviewees',
      },
    },
    {
      id: 'task_creation',
      label: '4. Task Creation',
      backendEnforcement: 'creatorUid must match signed-in auth.uid (no spoofing)',
      byRole: {
        director: boolText(matrix.director.create_tasks),
        super_admin: boolText(matrix.super_admin.create_tasks),
        department_manager: boolText(matrix.department_manager.create_tasks),
        team_leader: boolText(matrix.team_leader.create_tasks),
        employee: boolText(matrix.employee.create_tasks),
        reviewer: boolText(matrix.reviewer.create_tasks),
      },
    },
    {
      id: 'task_assignment',
      label: '5. Task Assignment',
      backendEnforcement: 'Assignee updates validated against schema & allowed keys',
      byRole: {
        director: boolText(matrix.director.create_tasks, 'Any employee'),
        super_admin: boolText(matrix.super_admin.create_tasks, 'Any employee'),
        department_manager: boolText(matrix.department_manager.create_tasks, 'Dept staff'),
        team_leader: boolText(matrix.team_leader.create_tasks, 'Team members'),
        employee: boolText(matrix.employee.create_tasks, 'Self / permitted', 'Blocked'),
        reviewer: boolText(matrix.reviewer.create_tasks, 'Dept / permitted', 'Blocked'),
      },
    },
    {
      id: 'task_editing',
      label: '6. Task Editing',
      backendEnforcement: 'Non-admins limited to allowed fields; immutable creator/id',
      byRole: {
        director: boolText(matrix.director.edit_any_task, 'Any task'),
        super_admin: boolText(matrix.super_admin.edit_any_task, 'Any task'),
        department_manager: boolText(matrix.department_manager.edit_any_task, 'Dept tasks', 'Own created'),
        team_leader: boolText(matrix.team_leader.edit_any_task, 'Team tasks', 'Own created'),
        employee: boolText(matrix.employee.edit_any_task, 'Custom grant', 'Status/notes only'),
        reviewer: boolText(matrix.reviewer.edit_any_task, 'Custom grant', 'Review notes only'),
      },
    },
    {
      id: 'task_closure',
      label: '7. Task Closure',
      backendEnforcement: 'Closed But Incomplete label preserved; reason required',
      byRole: {
        director: boolText(matrix.director.reject_incomplete, 'Full (incl. CBI)'),
        super_admin: boolText(matrix.super_admin.reject_incomplete, 'Full (incl. CBI)'),
        department_manager: boolText(matrix.department_manager.reject_incomplete, 'Dept (incl. CBI)', 'Submit only'),
        team_leader: boolText(matrix.team_leader.reject_incomplete, 'Team (incl. CBI)', 'Submit only'),
        employee: boolText(matrix.employee.reject_incomplete, 'Custom grant', 'Submit only'),
        reviewer: boolText(matrix.reviewer.reject_incomplete, 'Review (incl. CBI)', 'Submit only'),
      },
    },
    {
      id: 'task_reopening',
      label: '8. Task Reopening',
      backendEnforcement: 'Terminal state lock: Completed / CBI locked for non-admins',
      byRole: {
        director: 'Allowed (audited)',
        super_admin: 'Allowed (audited)',
        department_manager: 'Blocked by server',
        team_leader: 'Blocked by server',
        employee: 'Blocked by server',
        reviewer: 'Blocked by server',
      },
    },
    {
      id: 'approval_rejection',
      label: '9. Approval & Rejection',
      backendEnforcement: 'Participant reviewerUid or Admin verified server-side',
      byRole: {
        director: boolText(matrix.director.approve_tasks),
        super_admin: boolText(matrix.super_admin.approve_tasks),
        department_manager: boolText(matrix.department_manager.approve_tasks),
        team_leader: boolText(matrix.team_leader.approve_tasks),
        employee: boolText(matrix.employee.approve_tasks),
        reviewer: boolText(matrix.reviewer.approve_tasks),
      },
    },
    {
      id: 'file_access',
      label: '10. File Access',
      backendEnforcement: 'Parent task gate + drive.file least privilege + soft-delete Trash',
      byRole: {
        director: 'All task files',
        super_admin: 'All task files',
        department_manager: 'Dept task files',
        team_leader: 'Team task files',
        employee: 'Own task files',
        reviewer: 'Reviewed task files',
      },
    },
    {
      id: 'report_access',
      label: '11. Report Access',
      backendEnforcement: 'Company dashboard & audit collections enforce role checks',
      byRole: {
        director: boolText(matrix.director.view_company_dashboard, 'Company-wide'),
        super_admin: boolText(matrix.super_admin.view_company_dashboard, 'Company-wide'),
        department_manager: boolText(matrix.department_manager.view_company_dashboard, 'Company + dept', 'Dept only'),
        team_leader: boolText(matrix.team_leader.view_company_dashboard, 'Company + team', 'Team only'),
        employee: boolText(matrix.employee.view_company_dashboard, 'Custom grant', 'Personal only'),
        reviewer: boolText(matrix.reviewer.view_company_dashboard, 'Custom grant', 'Review summary'),
      },
    },
    {
      id: 'export_permissions',
      label: '12. Export Permissions',
      backendEnforcement: 'Sensitive exports restricted to authorised staff; logged',
      byRole: {
        director: boolText(matrix.director.export_reports),
        super_admin: boolText(matrix.super_admin.export_reports),
        department_manager: boolText(matrix.department_manager.export_reports),
        team_leader: boolText(matrix.team_leader.export_reports),
        employee: boolText(matrix.employee.export_reports),
        reviewer: boolText(matrix.reviewer.export_reports),
      },
    },
    {
      id: 'administrative_actions',
      label: '13. Administrative Actions',
      backendEnforcement: 'Admin email_verified == true or /admins/{uid} required',
      byRole: {
        director: boolText(matrix.director.manage_admin_settings, 'Full Admin'),
        super_admin: boolText(matrix.super_admin.manage_admin_settings, 'Full Admin'),
        department_manager: boolText(matrix.department_manager.manage_admin_settings, 'Elevated!', 'Blocked'),
        team_leader: boolText(matrix.team_leader.manage_admin_settings, 'Elevated!', 'Blocked'),
        employee: boolText(matrix.employee.manage_admin_settings, 'Elevated!', 'Blocked'),
        reviewer: boolText(matrix.reviewer.manage_admin_settings, 'Elevated!', 'Blocked'),
      },
    },
  ];
}

export function auditPermissionMatrix(
  matrix: PermissionMatrix,
  policy: PermissionPolicyConfig
): PermissionAuditReport {
  const rolesPreserved =
    PRESERVED_SIX_ROLES.length === ADMIN_ROLES_ORDER.length &&
    PRESERVED_SIX_ROLES.every((r) => ADMIN_ROLES_ORDER.includes(r));

  const violations: PermissionAuditViolation[] = [];

  for (const adminRole of ['director', 'super_admin'] as const) {
    if (!matrix[adminRole]?.manage_admin_settings) {
      violations.push({
        severity: 'critical',
        role: adminRole,
        message: `${adminRole} must retain Manage Administration permission.`,
      });
    }
    if (!matrix[adminRole]?.manage_organisation) {
      violations.push({
        severity: 'warning',
        role: adminRole,
        message: `${adminRole} does not currently have Manage Employees & Departments enabled.`,
      });
    }
  }

  for (const nonAdminRole of ['department_manager', 'team_leader', 'employee', 'reviewer'] as const) {
    if (matrix[nonAdminRole]?.manage_admin_settings) {
      violations.push({
        severity: 'critical',
        role: nonAdminRole,
        message: `Non-admin role "${nonAdminRole}" has Manage Administration enabled. Server rules still block admin writes.`,
      });
    }
  }

  if (matrix.employee?.manage_organisation) {
    violations.push({
      severity: 'critical',
      role: 'employee',
      message: 'Ordinary "employee" role must not manage company employees or departments.',
    });
  }

  const rows = buildSixRoleAuditRows(matrix, policy);
  return {
    rolesPreserved,
    domainsCovered: rows.length,
    violations,
    rows,
  };
}
