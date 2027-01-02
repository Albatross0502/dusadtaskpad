/**
 * Phase 28 — Employee Exit Management pure helpers.
 *
 * Rules:
 *  - Only Director and Super Administrator can deactivate/exit or reactivate employees.
 *  - Deactivated/exited employees cannot log in.
 *  - Permanent deletion is always blocked — company tasks, approvals, reports,
 *    department assignments, and reporting history are 100% preserved.
 *  - Pending tasks assigned to an exiting employee can be reassigned atomically.
 *  - Exit date, deactivation reason, and actor are permanently recorded.
 */

import type { DemoDataset, EmployeeRecord, TaskRecord, UserRole } from '../types/domain';

export function isExitManagerRole(role: UserRole): boolean {
  return role === 'director' || role === 'super_admin';
}

export function canPermanentlyDeleteEmployee(): { allowed: false; reason: string } {
  return {
    allowed: false,
    reason:
      'Permanent employee deletion is disabled to protect company records. Use Employee Exit / Deactivation to preserve tasks, reports, and audit history.',
  };
}

export function isEmployeeLoginAllowed(employee: EmployeeRecord | undefined | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!employee) return { allowed: true };
  if (employee.archived || !employee.active) {
    return {
      allowed: false,
      reason: employee.exitDate
        ? `This account was deactivated on ${employee.exitDate}. Contact an administrator for authorised reactivation.`
        : 'This account has been deactivated. Contact an administrator for authorised reactivation.',
    };
  }
  return { allowed: true };
}

export function isPendingTaskStatus(status: TaskRecord['status']): boolean {
  return status !== 'Completed' && status !== 'Closed But Incomplete';
}

export function getPendingTasksForEmployee(
  tasks: TaskRecord[],
  employeeId: string
): TaskRecord[] {
  return tasks.filter(
    (task) =>
      isPendingTaskStatus(task.status) &&
      (task.assigneeId === employeeId || task.additionalAssigneeIds.includes(employeeId))
  );
}

export interface ProcessEmployeeExitInput {
  employeeId: string;
  exitDate: string; // YYYY-MM-DD
  reason: string;
  reassignToEmployeeId?: string | null;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  timestamp: string;
}

export interface ProcessEmployeeExitResult {
  ok: boolean;
  error?: string;
  dataset: DemoDataset;
  reassignedCount: number;
}

export function applyEmployeeExitWorkflow(
  dataset: DemoDataset,
  input: ProcessEmployeeExitInput
): ProcessEmployeeExitResult {
  if (!isExitManagerRole(input.actorRole)) {
    return {
      ok: false,
      error: 'Only Director or Super Administrator can process employee exits.',
      dataset,
      reassignedCount: 0,
    };
  }
  const target = dataset.employees.find((e) => e.id === input.employeeId);
  if (!target) {
    return { ok: false, error: 'Employee record not found.', dataset, reassignedCount: 0 };
  }
  if (target.id === input.actorId) {
    return {
      ok: false,
      error: 'You cannot deactivate your own active administrator account.',
      dataset,
      reassignedCount: 0,
    };
  }
  if (target.archived && !target.active) {
    return {
      ok: false,
      error: 'This employee is already deactivated/exited.',
      dataset,
      reassignedCount: 0,
    };
  }
  const cleanDate = input.exitDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      ok: false,
      error: 'Enter a valid exit date (YYYY-MM-DD).',
      dataset,
      reassignedCount: 0,
    };
  }
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 3) {
    return {
      ok: false,
      error: 'Enter a deactivation / exit reason (at least 3 characters).',
      dataset,
      reassignedCount: 0,
    };
  }

  const reassignId = input.reassignToEmployeeId?.trim() || null;
  let reassignTarget: EmployeeRecord | undefined;
  if (reassignId) {
    if (reassignId === target.id) {
      return {
        ok: false,
        error: 'Pending tasks cannot be reassigned to the exiting employee.',
        dataset,
        reassignedCount: 0,
      };
    }
    reassignTarget = dataset.employees.find((e) => e.id === reassignId);
    if (!reassignTarget || !reassignTarget.active || reassignTarget.archived) {
      return {
        ok: false,
        error: 'Select an active employee to receive reassigned pending tasks.',
        dataset,
        reassignedCount: 0,
      };
    }
  }

  let reassignedCount = 0;
  const nextTasks = dataset.tasks.map((task) => {
    const isAssigned =
      isPendingTaskStatus(task.status) &&
      (task.assigneeId === target.id || task.additionalAssigneeIds.includes(target.id));
    if (!isAssigned || !reassignTarget) {
      return task;
    }
    reassignedCount += 1;
    const nextAssigneeId = task.assigneeId === target.id ? reassignTarget.id : task.assigneeId;
    const nextAdditional = Array.from(
      new Set(
        task.additionalAssigneeIds
          .map((id) => (id === target.id ? reassignTarget!.id : id))
          .filter((id) => id !== nextAssigneeId)
      )
    );
    return {
      ...task,
      assigneeId: nextAssigneeId,
      additionalAssigneeIds: nextAdditional,
    };
  });

  const reportingEntry = {
    managerId: target.managerId,
    teamLeaderId: target.teamLeaderId,
    departmentId: target.departmentId,
    recordedAt: input.timestamp,
    note: `Exit snapshot (${cleanDate}): ${cleanReason}`,
  };

  const nextEmployees = dataset.employees.map((e) =>
    e.id === target.id
      ? {
          ...e,
          active: false,
          archived: true,
          exitDate: cleanDate,
          exitReason: cleanReason,
          deactivatedAt: input.timestamp,
          deactivatedByName: input.actorName,
          archivedAt: input.timestamp,
          archivedById: input.actorId,
          archivedByName: input.actorName,
          archiveReason: cleanReason,
          restoredAt: undefined,
          restoredByName: undefined,
          reportingHistory: [...(e.reportingHistory ?? []), reportingEntry],
        }
      : e
  );

  const reassignmentDetail = reassignTarget
    ? ` Reassigned ${reassignedCount} pending task(s) to ${reassignTarget.name} (${reassignTarget.employeeCode}).`
    : ' Pending tasks left intact for later reassignment.';

  return {
    ok: true,
    reassignedCount,
    dataset: {
      ...dataset,
      employees: nextEmployees,
      tasks: nextTasks,
      activities: [
        {
          id: `ACT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorId: input.actorId,
          actorName: input.actorName,
          departmentId: target.departmentId,
          action: 'Employee Exited & Deactivated',
          detail: `${target.name} (${target.employeeCode}) deactivated with exit date ${cleanDate}. Reason: ${cleanReason}.${reassignmentDetail} All tasks, reports, department, and reporting history preserved.`,
          timestamp: input.timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export interface ReactivateEmployeeInput {
  employeeId: string;
  note?: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  timestamp: string;
}

export function applyEmployeeReactivation(
  dataset: DemoDataset,
  input: ReactivateEmployeeInput
): { ok: boolean; error?: string; dataset: DemoDataset } {
  if (!isExitManagerRole(input.actorRole)) {
    return {
      ok: false,
      error: 'Only Director or Super Administrator can reactivate former employees.',
      dataset,
    };
  }
  const target = dataset.employees.find((e) => e.id === input.employeeId);
  if (!target) {
    return { ok: false, error: 'Employee record not found.', dataset };
  }
  if (target.active && !target.archived) {
    return { ok: false, error: 'Employee account is already active.', dataset };
  }
  const cleanNote = input.note?.trim();
  return {
    ok: true,
    dataset: {
      ...dataset,
      employees: dataset.employees.map((e) =>
        e.id === target.id
          ? {
              ...e,
              active: true,
              archived: false,
              restoredAt: input.timestamp,
              restoredByName: input.actorName,
              reportingHistory: [
                ...(e.reportingHistory ?? []),
                {
                  managerId: e.managerId,
                  teamLeaderId: e.teamLeaderId,
                  departmentId: e.departmentId,
                  recordedAt: input.timestamp,
                  note: cleanNote ? `Reactivated: ${cleanNote}` : 'Authorised reactivation.',
                },
              ],
            }
          : e
      ),
      activities: [
        {
          id: `ACT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          actorId: input.actorId,
          actorName: input.actorName,
          departmentId: target.departmentId,
          action: 'Employee Reactivated',
          detail: `${target.name} (${target.employeeCode}) reactivated by ${input.actorName}. Historical exit record (${target.exitDate ?? 'n/a'}) preserved.${
            cleanNote ? ` Note: ${cleanNote}` : ''
          }`,
          timestamp: input.timestamp,
        },
        ...dataset.activities,
      ],
    },
  };
}

export interface FormerEmployeeReportRow {
  employeeId: string;
  employeeCode: string;
  name: string;
  departmentName: string;
  managerName: string;
  exitDate: string;
  exitReason: string;
  completedTasks: number;
  pendingTasks: number;
  totalTasks: number;
  activityCount: number;
}

export function buildFormerEmployeeReportRows(
  dataset: DemoDataset
): FormerEmployeeReportRow[] {
  const deptById = new Map(dataset.departments.map((d) => [d.id, d.name]));
  const empById = new Map(dataset.employees.map((e) => [e.id, e.name]));

  return dataset.employees
    .filter((e) => e.archived || !e.active)
    .map((emp) => {
      const empTasks = dataset.tasks.filter(
        (t) => t.assigneeId === emp.id || t.additionalAssigneeIds.includes(emp.id)
      );
      const completedTasks = empTasks.filter((t) => t.status === 'Completed').length;
      const pendingTasks = empTasks.filter((t) => isPendingTaskStatus(t.status)).length;
      const activityCount = dataset.activities.filter((a) => a.actorId === emp.id).length;
      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        departmentName: deptById.get(emp.departmentId) ?? 'Unassigned',
        managerName: emp.managerId ? (empById.get(emp.managerId) ?? 'Former/Unknown') : '—',
        exitDate: emp.exitDate ?? emp.archivedAt?.slice(0, 10) ?? 'Not recorded',
        exitReason: emp.exitReason ?? emp.archiveReason ?? 'Deactivated',
        completedTasks,
        pendingTasks,
        totalTasks: empTasks.length,
        activityCount,
      };
    });
}
