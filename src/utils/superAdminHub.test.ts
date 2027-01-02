import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSuperAdminModules,
  computeSuperAdminMetrics,
  filterSuperAdminModules,
} from './superAdminHub';
import type { DemoDataset } from '../types/domain';

const SAMPLE_DATASET = {
  employees: [
    { id: 'e1', active: true, archived: false },
    { id: 'e2', active: false, archived: true },
  ],
  departments: [
    { id: 'd1', name: 'Accounts', subDepartments: ['GST', 'Billing'] },
    { id: 'd2', name: 'HR', subDepartments: ['Hiring'] },
  ],
  tasks: [
    { id: 't1', status: 'In Progress', attachments: [{ id: 'a1' }, { id: 'a2' }] },
    { id: 't2', status: 'Completed', attachments: [] },
  ],
  recurringTemplates: [{ id: 'r1' }],
  taskTemplates: [{ id: 'tt1' }, { id: 'tt2' }],
  notifications: [{ id: 'n1' }],
  activities: [{ id: 'ac1' }, { id: 'ac2' }, { id: 'ac3' }],
} as unknown as DemoDataset;

describe('utils/superAdminHub (Phase 9)', () => {
  it('computes accurate business metrics and exposes all 20 required modules', () => {
    const metrics = computeSuperAdminMetrics(SAMPLE_DATASET, { pending: 2, failed: 1 });
    assert.equal(metrics.totalEmployees, 2);
    assert.equal(metrics.activeEmployees, 1);
    assert.equal(metrics.departments, 2);
    assert.equal(metrics.subDepartments, 3);
    assert.equal(metrics.totalTasks, 2);
    assert.equal(metrics.openTasks, 1);
    assert.equal(metrics.attachments, 2);

    const modules = buildSuperAdminModules(metrics);
    assert.equal(modules.length, 20);
    assert.deepEqual(
      modules.map((m) => m.number),
      Array.from({ length: 20 }, (_, i) => i + 1)
    );

    const syncCard = modules.find((m) => m.id === 'sync');
    assert.equal(syncCard?.attention, true);
    assert.equal(syncCard?.metricValue, '1');
  });

  it('filters modules cleanly by group and plain-language keyword', () => {
    const metrics = computeSuperAdminMetrics(SAMPLE_DATASET, { pending: 0, failed: 0 });
    const modules = buildSuperAdminModules(metrics);

    const byGroup = filterSuperAdminModules(modules, '', 'People & Access');
    assert.equal(byGroup.length, 6);

    const byKeyword = filterSuperAdminModules(modules, 'password', 'All');
    assert.ok(byKeyword.some((m) => m.id === 'accounts'));
    assert.ok(byKeyword.some((m) => m.id === 'security'));

    const none = filterSuperAdminModules(modules, 'nonexistent-xyz', 'All');
    assert.equal(none.length, 0);
  });

  it('keeps ordinary admin copy free of raw SQL/Firebase technical jargon', () => {
    const metrics = computeSuperAdminMetrics(SAMPLE_DATASET, { pending: 0, failed: 0 });
    const modules = buildSuperAdminModules(metrics);
    for (const mod of modules) {
      assert.doesNotMatch(mod.description, /\b(SQL|Firestore|Supabase|RLS|OAuth|API)\b/i);
    }
  });
});
