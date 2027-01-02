import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  FIELD_LIMITS,
  PERMISSION_KEYS,
  TASK_STATUSES,
  TERMINAL_TASK_STATUSES,
  USER_ROLES,
  isTerminalTaskStatus,
  isValidFirestoreId,
  validateTaskCreatePayload,
} from '../lib/firebase/validation';

const ROOT = process.cwd();

test('firebase-blueprint.json parses and matches validation constants', () => {
  const blueprint = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, { properties: Record<string, { maxLength?: number; enum?: string[] }> }>;
    firestore: Record<string, { schema: { $ref: string }; description: string }>;
  };

  assert.ok(Object.keys(blueprint.entities).length >= 25);
  assert.ok(Object.keys(blueprint.firestore).length >= 25);

  // Sync checks against blueprint verbatim
  assert.equal(blueprint.entities.Task.properties.title.maxLength, FIELD_LIMITS.taskTitle);
  assert.equal(blueprint.entities.Task.properties.description.maxLength, FIELD_LIMITS.taskDescription);
  assert.deepEqual(blueprint.entities.Task.properties.status.enum, [...TASK_STATUSES]);
  assert.deepEqual(blueprint.entities.Employee.properties.role.enum, [...USER_ROLES]);
  assert.deepEqual(
    blueprint.entities.PermissionEntry.properties.permissionKey.enum,
    [...PERMISSION_KEYS]
  );

  // Exact status label preservation
  assert.ok(TASK_STATUSES.includes('Closed But Incomplete'));
  assert.ok(TERMINAL_TASK_STATUSES.includes('Closed But Incomplete'));

  // Every firestore path references an existing entity
  for (const [colPath, def] of Object.entries(blueprint.firestore)) {
    const entityName = def.schema.$ref.replace('#/entities/', '');
    assert.ok(
      blueprint.entities[entityName],
      `Firestore path ${colPath} references missing entity ${entityName}`
    );
  }
});

test('ID poisoning & payload validation block Dirty Dozen inputs', () => {
  assert.equal(isValidFirestoreId('TSK-1001'), true);
  assert.equal(isValidFirestoreId('dept_acc-01'), true);
  assert.equal(isValidFirestoreId(''), false);
  assert.equal(isValidFirestoreId('a'.repeat(129)), false);
  assert.equal(isValidFirestoreId('bad/id with spaces'), false);

  assert.equal(isTerminalTaskStatus('Completed'), true);
  assert.equal(isTerminalTaskStatus('Closed But Incomplete'), true);
  assert.equal(isTerminalTaskStatus('In Progress'), false);

  assert.equal(
    validateTaskCreatePayload({
      id: 'TSK-2027-01',
      title: 'Monthly GST Filing',
      departmentId: 'dept-acc',
      progressPercent: 0,
      status: 'Not Started',
    }).valid,
    true
  );

  // Rejects oversized title, invalid progress, and bad status
  const invalid = validateTaskCreatePayload({
    id: 'bad/id',
    title: 'x'.repeat(241),
    departmentId: '',
    progressPercent: 150,
    status: 'Invented Status',
    description: 'd'.repeat(4001),
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 4);
});
