import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSupabaseConfig } from '../lib/supabase/config';
import {
  fromPgTimestamptz,
  mapChecklistHistoryEventToRow,
  mapChecklistItemToRow,
  mapCommentToRow,
  mapDepartmentToRow,
  mapEmployeeToRow,
  mapRowToChecklistHistoryEvent,
  mapRowToChecklistItem,
  mapRowToComment,
  mapRowToDepartment,
  mapRowToEmployee,
  mapRowToTask,
  mapTaskToRow,
  toPgDate,
  toPgTimestamptz,
} from '../lib/supabase/mappers';
import {
  buildImportBatchPayload,
  hydrateDepartmentsWithOrgRows,
  mergeOrgSnapshotIntoDataset,
} from '../lib/supabase/service';
import {
  hydrateTasksWithChildRows,
  mergeTaskSnapshotIntoDataset,
} from '../lib/supabase/tasks';
import {
  mapLinkedDocumentToRow,
  mapOperationsStateToRow,
  mapPermissionMatrixToRows,
  mapPermissionPolicyToRow,
  mapRecurringTemplateToRow,
  mapRowToLinkedDocument,
  mapRowToOperationsState,
  mapRowToPermissionPolicy,
  mapRowToRecurringTemplate,
  mapRowToSystemSettings,
  mapRowToTaskTemplate,
  mapSystemSettingsToRow,
  mapTaskTemplateToRow,
  mergePermissionMatrixRows,
  mergeWorkspaceSnapshotIntoDataset,
} from '../lib/supabase/workspace';
import {
  getDefaultPermissionMatrix,
  getDefaultPermissionPolicy,
  getDefaultSystemSettings,
} from './admin';
import { getDefaultOperationsState } from './operations';
import { validateImportPayload } from '../../supabase/functions/import-master-data/index';
import { validateProvisionRequest } from '../../supabase/functions/admin-user-provisioning/index';

describe('Supabase Phase 1 architecture', () => {
  it('defaults cleanly to local_browser when no env vars are provided', () => {
    const result = evaluateSupabaseConfig({});
    assert.equal(result.config, null);
    assert.equal(result.status.mode, 'local_browser');
    assert.equal(result.status.configured, false);
    assert.ok(result.status.awaitingItems.length >= 4);
  });

  it('rejects incomplete, placeholder, non-HTTPS, and service_role keys', () => {
    assert.equal(
      evaluateSupabaseConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' }).status.mode,
      'invalid_config'
    );
    assert.equal(
      evaluateSupabaseConfig({
        VITE_SUPABASE_URL: 'https://your-project.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'abc',
      }).status.mode,
      'invalid_config'
    );
    assert.equal(
      evaluateSupabaseConfig({
        VITE_SUPABASE_URL: 'http://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'public-anon-token',
      }).status.mode,
      'invalid_config'
    );
    assert.equal(
      evaluateSupabaseConfig({
        VITE_SUPABASE_URL: 'https://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_secret_not_allowed_in_browser',
      }).status.mode,
      'invalid_config'
    );
  });

  it('accepts valid HTTPS public config and strips trailing path to origin', () => {
    const result = evaluateSupabaseConfig({
      VITE_SUPABASE_URL: 'https://dusad-demo.supabase.co/',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.public-demo-anon',
    });
    assert.equal(result.status.mode, 'supabase_ready');
    assert.equal(result.status.configured, true);
    assert.equal(result.config?.url, 'https://dusad-demo.supabase.co');
  });

  it('preserves exact department, employee, task, and checklist values losslessly', () => {
    const dept = {
      id: 'dept-raw-1',
      name: 'Accounts  &  GST ', // intentional spacing preserved verbatim
      subDepartments: ['Billing', 'TDS'],
      active: true,
      managerId: 'emp-1',
    };
    const deptRoundTrip = mapRowToDepartment(mapDepartmentToRow(dept, 'master.xlsx', 4), dept.subDepartments);
    assert.equal(deptRoundTrip.name, dept.name);
    assert.deepEqual(deptRoundTrip.subDepartments, ['Billing', 'TDS']);
    assert.equal(deptRoundTrip.sourceRef, 'master.xlsx');
    assert.equal(deptRoundTrip.sourceRowNumber, 4);

    const emp = {
      id: 'emp-1',
      employeeCode: 'DA-001',
      name: 'Rajesh  Sharma', // intentional spacing preserved verbatim
      email: 'rajesh@example.com',
      phone: '9999999999',
      departmentId: 'dept-raw-1',
      subDepartment: 'Billing',
      designation: 'Manager',
      role: 'department_manager' as const,
      managerId: null,
      teamLeaderId: null,
      active: true,
    };
    const empRow = mapEmployeeToRow(emp, {
      archived: true,
      archiveReason: 'Left organisation',
      sourceRef: 'employees.xlsx',
      sourceRowNumber: 12,
    });
    assert.equal(empRow.archived, true);
    assert.equal(empRow.archive_reason, 'Left organisation');
    assert.equal(empRow.source_ref, 'employees.xlsx');
    const empRoundTrip = mapRowToEmployee(empRow);
    assert.equal(empRoundTrip.name, emp.name);
    assert.equal(empRoundTrip.employeeCode, 'DA-001');
    assert.equal(empRoundTrip.sourceRef, 'employees.xlsx');
    assert.equal(empRoundTrip.sourceRowNumber, 12);

    const checklistItem = {
      id: 'chk-1',
      title: 'Verify GST invoice tally',
      description: 'Compare portal GSTR-2B vs register',
      completed: true,
      completedAt: '2027-01-01T10:30:00Z',
      completedById: 'emp-1',
      completedByName: 'Rajesh  Sharma',
    };
    const chkRoundTrip = mapRowToChecklistItem(mapChecklistItemToRow('TSK-1', checklistItem, 0));
    assert.deepEqual(chkRoundTrip, checklistItem);

    const task = {
      id: 'TSK-1',
      title: 'Prepare  monthly  return',
      instructions: 'Keep exact original sheet codes.',
      departmentId: 'dept-raw-1',
      subDepartment: 'GST',
      category: 'Monthly' as const,
      priority: 'High' as const,
      status: 'In Progress' as const,
      assignmentModel: 'single' as const,
      creatorId: 'emp-1',
      assigneeId: 'emp-1',
      additionalAssigneeIds: ['emp-2'],
      reviewerId: 'emp-1',
      startDate: '2027-01-01',
      dueDate: '2027-01-10',
      dueTime: '18:00',
      verifiedApproved: false,
      progressPercent: 50,
      sourceRef: 'tasks.xlsx#IMP-1',
      sourceRowNumber: 7,
      subtasks: [checklistItem],
    };
    const taskRoundTrip = mapRowToTask(mapTaskToRow(task), {
      additionalAssigneeIds: task.additionalAssigneeIds,
      subtasks: task.subtasks,
    });
    assert.equal(taskRoundTrip.title, task.title);
    assert.equal(taskRoundTrip.instructions, task.instructions);
    assert.deepEqual(taskRoundTrip.additionalAssigneeIds, ['emp-2']);
    assert.equal(taskRoundTrip.subtasks?.[0].completedByName, 'Rajesh  Sharma');
    assert.equal(taskRoundTrip.sourceRef, 'tasks.xlsx#IMP-1');
    assert.equal(taskRoundTrip.sourceRowNumber, 7);
  });

  it('validates Edge Function blueprint inputs strictly', () => {
    assert.equal(validateProvisionRequest(null).valid, false);
    assert.equal(validateProvisionRequest({ action: 'delete_user' }).valid, false);
    assert.equal(validateProvisionRequest({ action: 'archive_employee' }).valid, false);
    assert.equal(
      validateProvisionRequest({ action: 'archive_employee', employeeId: 'emp-1', reason: 'Resigned' }).valid,
      true
    );

    assert.equal(validateImportPayload({ step: 'preview', entityType: 'employees' }).valid, false);
    assert.equal(
      validateImportPayload({
        step: 'preview',
        entityType: 'employees',
        sourceFilename: 'staff.xlsx',
        rows: [{ name: 'Test' }],
      }).valid,
      true
    );
    assert.equal(
      validateImportPayload({
        step: 'commit',
        entityType: 'employees',
        sourceFilename: 'staff.xlsx',
      }).valid,
      false
    );
  });

  it('builds Supabase import batch payloads preserving verbatim cell values and dispositions', () => {
    const payload = buildImportBatchPayload({
      preview: {
        batchPreviewId: 'IMP-TEST-1',
        sourceFileName: 'departments_master.xlsx',
        sourceRef: 'departments_master.xlsx#IMP-TEST-1',
        entityType: 'departments',
        headers: ['Department Name'],
        totalRows: 3,
        readyCount: 1,
        warningCount: 1,
        duplicateCount: 0,
        errorCount: 1,
        issues: [
          {
            rowNumber: 3,
            field: 'Department Name',
            severity: 'error',
            originalValue: '',
            message: 'Department name is required.',
          },
        ],
        rows: [
          {
            rowNumber: 1,
            rawValues: { 'Department Name': '  Packaing  ' },
            issues: [],
            hasError: false,
            hasWarning: false,
            hasDuplicate: false,
            selectedByDefault: true,
          },
          {
            rowNumber: 2,
            rawValues: { 'Department Name': 'Dispatch' },
            issues: [],
            hasError: false,
            hasWarning: false,
            hasDuplicate: false,
            selectedByDefault: true,
          },
          {
            rowNumber: 3,
            rawValues: { 'Department Name': '' },
            issues: [
              {
                rowNumber: 3,
                field: 'Department Name',
                severity: 'error',
                originalValue: '',
                message: 'Department name is required.',
              },
            ],
            hasError: true,
            hasWarning: false,
            hasDuplicate: false,
            selectedByDefault: false,
          },
        ],
      },
      batch: {
        id: 'IMP-TEST-1',
        sourceFileName: 'departments_master.xlsx',
        entityType: 'departments',
        importedById: 'emp-director-001',
        importedByName: 'Hardik Gautam',
        importedAt: '2026-12-31 23:00',
        totalRows: 3,
        committedCount: 1,
        skippedCount: 2,
        warningCount: 1,
        duplicateCount: 0,
        notes: 'Initial live cutover batch',
        issues: [],
      },
      committedItems: [{ rowNumber: 1, targetId: 'dept-101' }],
      actorId: 'emp-director-001',
      isoTimestamp: '2026-12-31T23:00:00.000Z',
    });

    assert.equal(payload.batchRow.entity_type, 'departments');
    assert.equal(payload.batchRow.committed_rows, 1);
    assert.equal(payload.batchRow.uploaded_by_id, 'emp-director-001');
    assert.equal(payload.batchRow.notes, 'Initial live cutover batch');
    assert.equal(payload.recordRows.length, 3);
    assert.equal(payload.recordRows[0].disposition, 'approved');
    assert.equal(payload.recordRows[0].target_record_id, 'dept-101');
    assert.equal(payload.recordRows[0].raw_payload['Department Name'], '  Packaing  ');
    assert.equal(payload.recordRows[1].disposition, 'skipped_with_approval');
    assert.equal(payload.recordRows[1].target_record_id, null);
    assert.equal(payload.recordRows[2].disposition, 'error');
  });

  it('aligns employee restore mapping with restored_by_id and omits non-existent restored_by_name', () => {
    const empRow = mapEmployeeToRow(
      {
        id: 'emp-restore-1',
        employeeCode: 'DA-099',
        name: 'Asha  Verma',
        email: 'asha@example.com',
        phone: '',
        departmentId: 'dept-1',
        designation: 'Executive',
        role: 'employee',
        managerId: null,
        teamLeaderId: null,
        active: true,
        restoredAt: '2027-01-01T08:00:00Z',
        restoredByName: 'Hardik Gautam',
      },
      { restoredById: 'emp-director-001' }
    );
    assert.equal('restored_by_name' in empRow, false);
    assert.equal(empRow.restored_by_id, 'emp-director-001');

    const actorNames = new Map([['emp-director-001', 'Hardik Gautam']]);
    const hydrated = mapRowToEmployee(empRow, actorNames);
    assert.equal(hydrated.restoredByName, 'Hardik Gautam');
    assert.equal(hydrated.name, 'Asha  Verma');
  });

  it('hydrates departments with verbatim sub-departments and permission overrides', () => {
    const depts = hydrateDepartmentsWithOrgRows(
      [
        {
          id: 'dept-acc',
          name: 'ACCOUNTS ',
          active: true,
          manager_id: 'emp-1',
          is_legacy_demo: false,
          restricted_at: null,
          restricted_by_id: null,
          source_ref: 'master.xlsx',
          source_row_number: 2,
        },
      ],
      [
        {
          id: 'sub-gst',
          department_id: 'dept-acc',
          name: 'GST  & TDS',
          active: false,
          restricted_at: '2027-01-01T09:00:00Z',
          restricted_by_id: 'emp-director-001',
          source_ref: null,
          source_row_number: null,
        },
      ],
      [
        {
          department_id: 'dept-acc',
          role: 'department_manager',
          permission_key: 'edit_any_task',
          allowed: false,
          updated_by_id: 'emp-director-001',
        },
      ]
    );
    assert.equal(depts.length, 1);
    assert.equal(depts[0].name, 'ACCOUNTS ');
    assert.deepEqual(depts[0].subDepartments, ['GST  & TDS']);
    assert.equal(depts[0].subDepartmentRecords?.[0].active, false);
    assert.equal(depts[0].rolePermissionOverrides?.department_manager?.edit_any_task, false);
  });

  it('merges live Supabase org records non-destructively without dropping local historical rows', () => {
    const baseDataset = {
      departments: [
        { id: 'dept-local', name: 'Legacy Dept', subDepartments: [], active: true, managerId: '' },
        { id: 'dept-shared', name: 'Old Spelling', subDepartments: [], active: true, managerId: '' },
      ],
      employees: [
        {
          id: 'emp-local',
          employeeCode: 'DEMO-1',
          name: 'Demo Staff',
          email: 'demo@local',
          phone: '',
          departmentId: 'dept-local',
          designation: 'Staff',
          role: 'employee' as const,
          managerId: null,
          teamLeaderId: null,
          active: true,
        },
      ],
      tasks: [],
      comments: [],
      activities: [],
      notifications: [],
      recurringTemplates: [],
    };

    const merged = mergeOrgSnapshotIntoDataset(baseDataset, {
      departments: [
        {
          id: 'dept-shared',
          name: 'Live Spelling',
          subDepartments: ['Sub A'],
          subDepartmentRecords: [{ id: 'sub-a', name: 'Sub A', active: true }],
          active: true,
          managerId: 'emp-live',
        },
      ],
      employees: [
        {
          id: 'emp-live',
          employeeCode: 'DA-001',
          name: 'Hardik Gautam',
          email: 'hardik@example.com',
          phone: '',
          departmentId: 'dept-shared',
          designation: 'Director',
          role: 'director',
          managerId: null,
          teamLeaderId: null,
          active: true,
        },
      ],
    });

    assert.equal(merged.departments.length, 2);
    assert.equal(merged.departments.find((d) => d.id === 'dept-local')?.name, 'Legacy Dept');
    assert.equal(merged.departments.find((d) => d.id === 'dept-shared')?.name, 'Live Spelling');
    assert.deepEqual(merged.departments.find((d) => d.id === 'dept-shared')?.subDepartments, ['Sub A']);
    assert.equal(merged.employees.length, 2);
    assert.ok(merged.employees.some((e) => e.id === 'emp-local'));
    assert.ok(merged.employees.some((e) => e.id === 'emp-live'));
  });

  it('normalizes timestamps/dates safely and omits updated_at when absent on task insert', () => {
    assert.equal(toPgTimestamptz('2027-01-01 09:45'), '2027-01-01T09:45:00Z');
    assert.equal(fromPgTimestamptz('2027-01-01T09:45:00.000Z'), '2027-01-01 09:45');
    assert.equal(toPgDate('2027-01-01 09:45'), '2027-01-01');
    assert.equal(toPgTimestamptz(''), null);

    const row = mapTaskToRow({
      id: 'TSK-B1',
      title: 'Audit GST Ledger',
      instructions: 'Check Q4 bills.',
      departmentId: 'dept-1',
      category: 'Monthly',
      priority: 'High',
      status: 'Closed But Incomplete',
      assignmentModel: 'single',
      creatorId: 'emp-1',
      assigneeId: 'emp-2',
      additionalAssigneeIds: [],
      reviewerId: 'emp-1',
      startDate: '2027-01-01',
      dueDate: '2027-01-05',
      dueTime: '18:00',
      verifiedApproved: false,
      progressPercent: 40,
      closedIncomplete: true,
      closedById: 'emp-1',
      closedByName: 'Hardik Gautam',
      closedDate: '2027-01-04',
      closedTime: '17:20',
      closureStatus: 'Closed But Incomplete',
      closureReason: 'Vendor invoice pending',
      rejectedReason: 'Missing annexure',
      rejectedAt: '2027-01-04 17:20',
      rejectedById: 'emp-1',
      isEmergency: true,
      emergencyReason: 'Audit deadline',
      emergencyFlaggedByName: 'Hardik Gautam',
      emergencyFlaggedAt: '2027-01-03 11:00',
      recurringTemplateId: 'REC-1',
      sourceTemplateId: 'TPL-1',
      acceptance: {
        acceptedById: 'emp-2',
        acceptedByName: 'Riya Shah',
        acceptedAt: '2027-01-01 10:00',
        note: 'Started review',
      },
    });

    assert.equal('updated_at' in row, false);
    assert.equal(row.closure_status, 'Closed But Incomplete');
    assert.equal(row.closed_by_name, 'Hardik Gautam');
    assert.equal(row.is_emergency, true);
    assert.equal(row.recurring_template_id, 'REC-1');
    assert.equal(row.source_template_id, 'TPL-1');
    assert.equal(row.rejected_at, '2027-01-04T17:20:00Z');

    const restored = mapRowToTask(row);
    assert.equal(restored.closureReason, 'Vendor invoice pending');
    assert.equal(restored.acceptance?.acceptedByName, 'Riya Shah');
    assert.equal(restored.emergencyFlaggedAt, '2027-01-03 11:00');
  });

  it('maps checklist history updated <-> edited action and hydrates/merges live task snapshots safely', () => {
    const histRow = mapChecklistHistoryEventToRow('TSK-10', {
      id: 'CHKH-1',
      itemId: 'SUB-1',
      itemTitle: 'Match bank statement',
      action: 'updated',
      detail: 'Title refined',
      actorId: 'emp-1',
      actorName: 'Hardik Gautam',
      timestamp: '2027-01-01 12:30',
    });
    assert.equal(histRow.action, 'edited');
    const histRoundTrip = mapRowToChecklistHistoryEvent(histRow);
    assert.equal(histRoundTrip.action, 'updated');
    assert.equal(histRoundTrip.itemTitle, 'Match bank statement');
    assert.equal(histRoundTrip.id, 'CHKH-1');

    const commentRoundTrip = mapRowToComment(
      mapCommentToRow({
        id: 'CMT-1',
        taskId: 'TSK-10',
        authorId: 'emp-1',
        authorName: 'Hardik Gautam',
        body: 'Please attach signed challan',
        createdAt: '2027-01-01 13:00',
        mentionedEmployeeIds: ['emp-2'],
      })
    );
    assert.equal(commentRoundTrip.body, 'Please attach signed challan');
    assert.deepEqual(commentRoundTrip.mentionedEmployeeIds, ['emp-2']);

    const hydrated = hydrateTasksWithChildRows({
      taskRows: [
        mapTaskToRow({
          id: 'TSK-10',
          title: 'Monthly Closing',
          instructions: 'Verify all vouchers.',
          departmentId: 'dept-1',
          category: 'Monthly',
          priority: 'High',
          status: 'In Progress',
          assignmentModel: 'shared',
          creatorId: 'emp-1',
          assigneeId: 'emp-2',
          additionalAssigneeIds: [],
          reviewerId: 'emp-1',
          startDate: '2027-01-01',
          dueDate: '2027-01-10',
          dueTime: '18:00',
          verifiedApproved: false,
          progressPercent: 50,
        }),
      ],
      additionalAssignees: [{ task_id: 'TSK-10', employee_id: 'emp-3' }],
      dependencies: [{ task_id: 'TSK-10', depends_on_task_id: 'TSK-09' }],
      checklistItems: [
        mapChecklistItemToRow(
          'TSK-10',
          { id: 'SUB-2', title: 'Second step', completed: false },
          2,
          false
        ),
        mapChecklistItemToRow(
          'TSK-10',
          { id: 'SUB-ARCH', title: 'Archived step', completed: false },
          0,
          true
        ),
        mapChecklistItemToRow(
          'TSK-10',
          { id: 'SUB-1', title: 'First step', completed: true },
          1,
          false
        ),
      ],
      checklistHistory: [histRow],
      attachments: [
        {
          id: 'ATT-1',
          task_id: 'TSK-10',
          name: 'challan.pdf',
          size_bytes: 2048,
          mime_type: 'application/pdf',
          storage_bucket: 'task-attachments',
          storage_path: 'TSK-10/ATT-1-challan.pdf',
          uploaded_by_id: 'emp-2',
          uploaded_by_name: 'Riya Shah',
          uploaded_at: '2027-01-01T10:00:00Z',
        },
      ],
    });

    assert.equal(hydrated.length, 1);
    assert.deepEqual(hydrated[0].additionalAssigneeIds, ['emp-3']);
    assert.deepEqual(hydrated[0].dependsOnTaskIds, ['TSK-09']);
    assert.deepEqual(
      hydrated[0].subtasks?.map((s) => s.id),
      ['SUB-1', 'SUB-2']
    );
    assert.equal(hydrated[0].attachments?.[0].storageKind, 'supabase');

    const merged = mergeTaskSnapshotIntoDataset(
      {
        departments: [],
        employees: [],
        recurringTemplates: [],
        tasks: [
          {
            id: 'TSK-LOCAL-OLD',
            title: 'Legacy Task',
            instructions: '',
            departmentId: 'dept-1',
            category: 'Other',
            priority: 'Low',
            status: 'Completed',
            assignmentModel: 'single',
            creatorId: 'emp-1',
            assigneeId: 'emp-1',
            additionalAssigneeIds: [],
            reviewerId: 'emp-1',
            startDate: '2026-12-01',
            dueDate: '2026-12-02',
            dueTime: '18:00',
            verifiedApproved: true,
            progressPercent: 100,
          },
          {
            id: 'TSK-10',
            title: 'Stale Local Title',
            instructions: '',
            departmentId: 'dept-1',
            category: 'Monthly',
            priority: 'Low',
            status: 'Assigned',
            assignmentModel: 'single',
            creatorId: 'emp-1',
            assigneeId: 'emp-2',
            additionalAssigneeIds: [],
            reviewerId: 'emp-1',
            startDate: '2027-01-01',
            dueDate: '2027-01-10',
            dueTime: '18:00',
            verifiedApproved: false,
            progressPercent: 0,
            attachments: [
              {
                id: 'ATT-LOCAL-ONLY',
                name: 'local_note.png',
                sizeBytes: 100,
                mimeType: 'image/png',
                uploadedById: 'emp-1',
                uploadedByName: 'Hardik Gautam',
                uploadedAt: '2027-01-01 08:00',
                storageKind: 'localstorage',
              },
            ],
          },
        ],
        comments: [],
        activities: [],
        notifications: [],
      },
      {
        tasks: hydrated,
        comments: [commentRoundTrip],
        activities: [
          {
            id: 'ACT-1',
            taskId: 'TSK-10',
            actorId: 'emp-1',
            actorName: 'Hardik Gautam',
            action: 'Task Updated',
            detail: 'Synced from Supabase',
            timestamp: '2027-01-01 13:05',
          },
        ],
      }
    );

    assert.equal(merged.tasks.length, 2);
    assert.ok(merged.tasks.some((t) => t.id === 'TSK-LOCAL-OLD'));
    const liveTask = merged.tasks.find((t) => t.id === 'TSK-10');
    assert.equal(liveTask?.title, 'Monthly Closing');
    assert.deepEqual(
      liveTask?.attachments?.map((a) => a.id),
      ['ATT-1', 'ATT-LOCAL-ONLY']
    );
    assert.equal(merged.comments.length, 1);
    assert.equal(merged.activities.length, 1);
  });

  it('round-trips recurring templates, task templates (omitting empty updated_at), and linked documents', () => {
    const recurring = {
      id: 'REC-C1',
      title: 'Daily  Cash  Tally',
      description: 'Preserve exact spacing',
      departmentId: 'dept-1',
      subDepartment: 'Accounts',
      assigneeId: 'emp-2',
      category: 'Daily' as const,
      frequency: 'Daily' as const,
      nextOccurrence: '2027-01-02',
      dueTime: '18:30',
      active: true,
    };
    const recRow = mapRecurringTemplateToRow(recurring);
    assert.equal(recRow.next_occurrence, '2027-01-02');
    assert.deepEqual(mapRowToRecurringTemplate(recRow), recurring);

    const taskTemplate = {
      id: 'TPL-C1',
      title: 'GST  Filing Checklist',
      instructions: 'Cross-check GSTR-2B before filing.',
      departmentId: 'dept-1',
      subDepartment: 'GST',
      category: 'Monthly' as const,
      taskType: 'Compliance',
      priority: 'High' as const,
      defaultAssigneeId: 'emp-2',
      defaultReviewerId: 'emp-1',
      defaultDueTime: '17:00',
      defaultOffsetDays: 5,
      approvalChain: ['dept_manager', 'director'],
      requiredEvidence: 'Filed ARN PDF',
      checklistNote: 'Verify ITC claim',
      active: true,
      usageCount: 3,
      createdById: 'emp-1',
      updatedAt: '',
    };
    const tplRow = mapTaskTemplateToRow(taskTemplate);
    assert.equal('updated_at' in tplRow, false);
    assert.deepEqual(mapRowToTaskTemplate(tplRow), taskTemplate);

    const linkedDoc = {
      id: 'DOC-C1',
      taskId: 'TSK-10',
      title: 'Signed Challan Folder',
      url: 'https://drive.google.com/drive/folders/example',
      category: 'GST / Accounts' as const,
      note: 'Q4 statutory copies',
      addedById: 'emp-1',
      addedByName: 'Hardik Gautam',
      createdAt: '2027-01-01 09:15',
    };
    const docRow = mapLinkedDocumentToRow(linkedDoc);
    assert.equal(docRow.url, linkedDoc.url);
    assert.equal(docRow.created_at, '2027-01-01T09:15:00Z');
    assert.deepEqual(mapRowToLinkedDocument(docRow), linkedDoc);
  });

  it('round-trips singleton config rows, merges permission matrix, and preserves local workspace rows', () => {
    const baseSettings = getDefaultSystemSettings();
    const customSettings = {
      ...baseSettings,
      companyName: 'DUSAD  GROUP',
      dueSoonWarningDays: 3,
      requireReturnReason: true,
      updatedBy: 'emp-director-001',
    };
    const settingsRow = mapSystemSettingsToRow(customSettings);
    assert.equal(settingsRow.id, 'global');
    const restoredSettings = mapRowToSystemSettings(
      { ...settingsRow, updated_at: '2027-01-01T10:00:00Z' },
      baseSettings
    );
    assert.equal(restoredSettings.companyName, 'DUSAD  GROUP');
    assert.equal(restoredSettings.dueSoonWarningDays, 3);
    assert.equal(restoredSettings.updatedBy, 'emp-director-001');
    assert.equal(restoredSettings.updatedAt, '2027-01-01 10:00');

    const basePolicy = getDefaultPermissionPolicy();
    const customPolicy = {
      ...basePolicy,
      allowCrossDepartmentAssignment: false,
      delegationNote: 'Director approval required',
      updatedBy: 'emp-director-001',
    };
    const policyRow = mapPermissionPolicyToRow(customPolicy);
    assert.equal(policyRow.id, 'global');
    const restoredPolicy = mapRowToPermissionPolicy(policyRow, basePolicy);
    assert.equal(restoredPolicy.allowCrossDepartmentAssignment, false);
    assert.equal(restoredPolicy.delegationNote, 'Director approval required');

    const baseOps = getDefaultOperationsState();
    const opsRow = mapOperationsStateToRow(baseOps);
    assert.equal(opsRow.id, 'global');
    const restoredOps = mapRowToOperationsState(opsRow, baseOps);
    assert.deepEqual(restoredOps.slaConfig, baseOps.slaConfig);

    const baseMatrix = getDefaultPermissionMatrix();
    const rows = mapPermissionMatrixToRows(baseMatrix, 'emp-director-001');
    assert.ok(rows.length > 0);
    const mergedMatrix = mergePermissionMatrixRows(baseMatrix, [
      {
        role: 'team_leader',
        permission_key: 'export_reports',
        allowed: !baseMatrix.team_leader.export_reports,
      },
      {
        role: 'employee',
        permission_key: 'unknown_future_permission',
        allowed: true,
      },
    ]);
    assert.equal(mergedMatrix.team_leader.export_reports, !baseMatrix.team_leader.export_reports);
    assert.equal('unknown_future_permission' in mergedMatrix.employee, false);

    const mergedWorkspace = mergeWorkspaceSnapshotIntoDataset(
      {
        departments: [],
        employees: [],
        tasks: [],
        comments: [],
        activities: [],
        recurringTemplates: [
          {
            id: 'REC-LOCAL',
            title: 'Local Rule',
            departmentId: 'dept-1',
            assigneeId: 'emp-1',
            category: 'Daily',
            frequency: 'Daily',
            nextOccurrence: '2027-01-01',
            dueTime: '18:00',
            active: true,
          },
        ],
        taskTemplates: [],
        linkedDocuments: [],
        notifications: [
          {
            id: 'NOTIF-LOCAL',
            userId: 'emp-1',
            category: 'Alert',
            message: 'Local historical alert',
            read: false,
            createdAt: '2026-12-31 10:00',
          },
        ],
      },
      {
        recurringTemplates: [
          {
            id: 'REC-LIVE',
            title: 'Live Rule',
            departmentId: 'dept-1',
            assigneeId: 'emp-1',
            category: 'Weekly',
            frequency: 'Weekly',
            nextOccurrence: '2027-01-05',
            dueTime: '17:00',
            active: true,
          },
        ],
        notifications: [
          {
            id: 'NOTIF-LIVE',
            userId: 'emp-1',
            category: 'Task',
            message: 'Live alert',
            read: false,
            createdAt: '2027-01-01 09:00',
          },
        ],
      }
    );
    assert.equal(mergedWorkspace.recurringTemplates.length, 2);
    assert.ok(mergedWorkspace.recurringTemplates.some((r) => r.id === 'REC-LOCAL'));
    assert.ok(mergedWorkspace.recurringTemplates.some((r) => r.id === 'REC-LIVE'));
    assert.equal(mergedWorkspace.notifications.length, 2);
    assert.ok(mergedWorkspace.notifications.some((n) => n.id === 'NOTIF-LOCAL'));
    assert.ok(mergedWorkspace.notifications.some((n) => n.id === 'NOTIF-LIVE'));
  });
});
