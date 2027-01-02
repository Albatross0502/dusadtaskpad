import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDefaultPermissionMatrix, getDefaultPermissionPolicy } from './admin';
import {
  PRESERVED_SIX_ROLES,
  auditPermissionMatrix,
} from './permissionAudit';

describe('utils/permissionAudit (Phase 10)', () => {
  it('preserves all 6 exact company roles and covers all 13 required capability domains', () => {
    const report = auditPermissionMatrix(
      getDefaultPermissionMatrix(),
      getDefaultPermissionPolicy()
    );
    assert.equal(report.rolesPreserved, true);
    assert.equal(PRESERVED_SIX_ROLES.length, 6);
    assert.equal(report.domainsCovered, 13);
    assert.equal(report.violations.length, 0);

    const reopenRow = report.rows.find((r) => r.id === 'task_reopening');
    assert.ok(reopenRow);
    assert.equal(reopenRow.byRole.employee, 'Blocked by server');
    assert.equal(reopenRow.byRole.department_manager, 'Blocked by server');
    assert.equal(reopenRow.byRole.director, 'Allowed (audited)');
    assert.equal(reopenRow.byRole.super_admin, 'Allowed (audited)');
  });

  it('flags critical escalation violations if non-admins receive admin or org-management rights', () => {
    const tampered = getDefaultPermissionMatrix();
    tampered.employee.manage_admin_settings = true;
    tampered.employee.manage_organisation = true;
    tampered.director.manage_admin_settings = false;

    const report = auditPermissionMatrix(tampered, getDefaultPermissionPolicy());
    assert.ok(report.violations.length >= 3);
    assert.ok(report.violations.some((v) => v.role === 'employee' && v.severity === 'critical'));
    assert.ok(report.violations.some((v) => v.role === 'director' && v.severity === 'critical'));
  });
});
