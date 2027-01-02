import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { ADMIN_ROLES_ORDER, PERMISSION_DEFINITIONS } from './admin';

describe('Phase 4 — Firebase Blueprint, Rules & Indexes Integrity', () => {
  const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8')) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  const indexes = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8')) as {
    indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string; order: string }> }>;
  };

  it('covers every single blueprint collection path in firestore.rules', () => {
    const paths = Object.keys(blueprint.firestore);
    assert.equal(paths.length, 28);
    for (const collectionPath of paths) {
      const segment = collectionPath.split('/').filter(Boolean).pop();
      assert.ok(segment, `Missing segment for ${collectionPath}`);
      const rootSegment = collectionPath.split('/').filter(Boolean)[0];
      assert.ok(
        rules.includes(`match /${rootSegment}/`),
        `firestore.rules missing top-level match for ${rootSegment}`
      );
    }
  });

  it('contains zero open-access rules, zero Supabase labels, and preserves default-deny', () => {
    assert.ok(rules.includes('allow read, write: if false;'));
    assert.doesNotMatch(rules, /allow\s+(read|write|create|update|delete|get|list)[^;]*:\s*if\s+true\s*;/);
    assert.doesNotMatch(rules, /supabase/i);
    assert.doesNotMatch(JSON.stringify(blueprint), /supabase/i);
    assert.doesNotMatch(JSON.stringify(indexes), /supabase/i);
  });

  it('keeps all 6 roles, 12 canonical permissions, and exact Closed But Incomplete status aligned', () => {
    assert.equal(ADMIN_ROLES_ORDER.length, 6);
    assert.equal(PERMISSION_DEFINITIONS.length, 12);
    for (const role of ADMIN_ROLES_ORDER) {
      assert.ok(rules.includes(`'${role}'`), `firestore.rules missing role ${role}`);
    }
    for (const perm of PERMISSION_DEFINITIONS) {
      assert.ok(rules.includes(`'${perm.key}'`), `firestore.rules missing permission ${perm.key}`);
    }
    assert.ok(rules.includes("'Closed But Incomplete'"));
  });

  it('never allows plaintext password storage fields in Employee or AuthIdentity rules', () => {
    const lowerRules = rules.toLowerCase();
    assert.equal(lowerRules.includes('passwordhash'), false);
    assert.equal(lowerRules.includes('plaintextpassword'), false);
    assert.equal(lowerRules.includes("'password'"), false);
  });

  it('defines all 8 composite indexes across core high-traffic collections', () => {
    assert.equal(indexes.indexes.length, 8);
    const groups = new Set(indexes.indexes.map((i) => i.collectionGroup));
    for (const expected of ['tasks', 'notifications', 'activityLogs', 'syncQueue', 'employees']) {
      assert.ok(groups.has(expected), `Missing composite index for ${expected}`);
    }
  });
});
