import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BLUEPRINT_TASK_STATUS_MISMATCH,
  MAX_FIRESTORE_BATCH_SIZE,
  SUPABASE_TABLE_INVENTORY,
  chunkIntoFirestoreBatches,
  getBlueprintGapTables,
  reconcileMigrationCounts,
  transformSupabaseExportToFirestore,
  type SupabaseExportSnapshot,
} from './supabaseMigration';

test('inventory covers every table created across supabase/migrations/*.sql', () => {
  const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  const sqlTables = new Set<string>();
  for (const file of files) {
    const content = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const matches = content.matchAll(/CREATE TABLE IF NOT EXISTS\s+(?:public|private)\.(\w+)/g);
    for (const m of matches) {
      sqlTables.add(m[1]);
    }
  }

  const mappedTables = new Set(SUPABASE_TABLE_INVENTORY.map((t) => t.table));
  assert.equal(sqlTables.size, 39, 'Expected 39 SQL tables across migrations 0001–0008');
  for (const tbl of sqlTables) {
    assert.ok(mappedTables.has(tbl), `Missing migration mapping for SQL table: ${tbl}`);
  }
  assert.equal(mappedTables.size, sqlTables.size);
});

test('transforms Supabase snapshot into ordered batches preserving IDs, timestamps, PII isolation, and Closed But Incomplete', () => {
  const snapshot: SupabaseExportSnapshot = {
    departments: [{ id: 'dept-accounts', name: 'ACCOUNTS', active: true }],
    sub_departments: [{ id: 'sub-gst', department_id: 'dept-accounts', name: 'GST', active: true }],
    employees: [
      {
        id: 'emp-001',
        auth_user_id: 'uid-001',
        employee_code: 'DUSAD001',
        login_id: 'dusad001',
        name: 'Hardik Gautam',
        email: 'hardikgautam.2002@gmail.com',
        phone: '+91-9000000000',
        department_id: 'dept-accounts',
        designation: 'Director',
        role: 'director',
        active: true,
        archived: false,
        must_change_password: false,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-02T10:00:00Z',
      },
    ],
    company_auth_identities: [
      {
        login_id_normalized: 'DUSAD001',
        employee_id: 'emp-001',
        auth_user_id: 'uid-001',
        updated_at: '2026-12-02T10:00:00Z',
      },
    ],
    tasks: [
      {
        id: 'TSK-101',
        title: 'Closed incomplete verification',
        department_id: 'dept-accounts',
        creator_id: 'emp-001',
        assignee_id: 'emp-001',
        reviewer_id: 'emp-001',
        status: 'Closed But Incomplete',
        closed_incomplete: true,
        created_at: '2026-12-10T08:00:00Z',
        updated_at: '2026-12-11T09:30:00Z',
      },
    ],
    task_additional_assignees: [{ id: 'aa-1', task_id: 'TSK-101', employee_id: 'emp-001' }],
    task_dependencies: [{ id: 'td-1', task_id: 'TSK-101', depends_on_task_id: 'TSK-101' }],
    task_closure_history: [{ id: 'cl-1', task_id: 'TSK-101', closed_by_id: 'emp-001' }],
    task_attachments: [
      {
        id: 'att-1',
        task_id: 'TSK-101',
        file_name: 'report.pdf',
        mime_type: 'application/pdf',
        file_size_bytes: 12345,
        storage_provider: 'supabase',
        storage_path: 'TSK-101/report.pdf',
        uploaded_by_id: 'emp-001',
        uploaded_at: '2026-12-10T09:00:00Z',
      },
      {
        id: 'att-2',
        task_id: 'TSK-101',
        file_name: 'drive.pdf',
        mime_type: 'application/pdf',
        file_size_bytes: 54321,
        storage_provider: 'google_drive',
        drive_file_id: 'drv-xyz',
        uploaded_by_id: 'emp-001',
        uploaded_at: '2026-12-10T10:00:00Z',
      },
    ],
  };

  const result = transformSupabaseExportToFirestore(snapshot);
  assert.equal(result.validation.ok, true);
  assert.equal(result.validation.sourceClosedIncompleteCount, 1);
  assert.equal(result.validation.destinationClosedIncompleteCount, 1);
  assert.equal(result.validation.forbiddenPasswordViolations.length, 0);
  assert.equal(result.validation.orphanForeignKeys.length, 0);

  // Batch order: departments(1) before employees(2) before tasks(4) before attachments(5)
  const deptOrder = result.writes.find((w) => w.path === 'departments/dept-accounts')?.batchOrder;
  const empOrder = result.writes.find((w) => w.path === 'employees/emp-001')?.batchOrder;
  const taskOrder = result.writes.find((w) => w.path === 'tasks/TSK-101')?.batchOrder;
  const attOrder = result.writes.find((w) => w.path === 'tasks/TSK-101/attachments/att-1')?.batchOrder;
  assert.ok(deptOrder! < empOrder! && empOrder! < taskOrder! && taskOrder! < attOrder!);

  // PII isolated from public employee profile
  const empPublic = result.writes.find((w) => w.path === 'employees/emp-001')!.data;
  const empPrivate = result.writes.find((w) => w.path === 'employees/emp-001/private/contact')!.data;
  assert.equal('email' in empPublic, false);
  assert.equal('phone' in empPublic, false);
  assert.equal(empPrivate.email, 'hardikgautam.2002@gmail.com');
  assert.equal(empPrivate.phone, '+91-9000000000');

  // Task preserves exact Closed But Incomplete status + embedded arrays
  const taskDoc = result.writes.find((w) => w.path === 'tasks/TSK-101')!.data;
  assert.equal(taskDoc.status, 'Closed But Incomplete');
  assert.deepEqual(taskDoc.additionalAssigneeIds, ['emp-001']);
  assert.deepEqual(taskDoc.dependencyTaskIds, ['TSK-101']);

  // Attachment storage provider mapping
  const legacyAtt = result.writes.find((w) => w.path === 'tasks/TSK-101/attachments/att-1')!.data;
  const driveAtt = result.writes.find((w) => w.path === 'tasks/TSK-101/attachments/att-2')!.data;
  assert.equal(legacyAtt.storageProvider, 'supabase_legacy');
  assert.equal(driveAtt.storageProvider, 'google_drive');
  assert.equal(driveAtt.driveFileId, 'drv-xyz');

  // Count reconciliation passes
  const recon = reconcileMigrationCounts(result.sourceCounts, result.destinationCounts);
  assert.equal(recon.ok, true);
});

test('flags plaintext password violations and orphan foreign keys loudly', () => {
  const badSnapshot: SupabaseExportSnapshot = {
    departments: [],
    employees: [
      {
        id: 'emp-bad',
        department_id: 'dept-missing',
        employee_code: 'EMP1',
        name: 'Bad Row',
        plaintext_password: 'never-allowed-option-a',
      },
    ],
  };

  const result = transformSupabaseExportToFirestore(badSnapshot);
  assert.equal(result.validation.ok, false);
  assert.equal(result.validation.forbiddenPasswordViolations.length, 1);
  assert.equal(result.validation.forbiddenPasswordViolations[0].field, 'plaintext_password');
  assert.equal(result.validation.orphanForeignKeys.length, 1);
  assert.equal(result.validation.orphanForeignKeys[0].missingRefTable, 'departments');
});

test('chunks large migrations safely under Firestore 500-write batch limit', () => {
  const writes = Array.from({ length: 1005 }, (_, i) => ({
    batchOrder: 4,
    sourceTable: 'tasks',
    sourceId: `TSK-${i}`,
    path: `tasks/TSK-${i}`,
    data: { id: `TSK-${i}` },
  }));

  const batches = chunkIntoFirestoreBatches(writes);
  assert.equal(batches.length, 3);
  assert.ok(batches.every((b) => b.ops.length <= MAX_FIRESTORE_BATCH_SIZE));
  assert.equal(
    batches.reduce((sum, b) => sum + b.ops.length, 0),
    1005
  );
});

test('reconcileMigrationCounts detects any count drift and documents blueprint gaps', () => {
  const recon = reconcileMigrationCounts({ tasks: 20, departments: 32 }, { tasks: 19, departments: 32 });
  assert.equal(recon.ok, false);
  assert.deepEqual(recon.mismatches, [{ table: 'tasks', source: 20, destination: 19 }]);

  const gaps = getBlueprintGapTables();
  assert.ok(gaps.includes('tasks'));
  assert.ok(gaps.includes('calendar_config'));
  assert.ok(gaps.includes('saved_task_views'));
  assert.equal(BLUEPRINT_TASK_STATUS_MISMATCH.supabaseAndAppStatuses.length, 8);
});
