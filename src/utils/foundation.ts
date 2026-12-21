import type { PhaseDefinition, PhaseStatus, ProjectFileAuditItem } from '../types/domain';

export interface AuditSummary {
  total: number;
  present: number;
  missing: number;
}

export interface PhaseSummary {
  total: number;
  complete: number;
  queued: number;
  percentComplete: number;
}

export function summarizeFileAudit(items: ProjectFileAuditItem[]): AuditSummary {
  const present = items.filter((item) => item.status === 'Present').length;
  const missing = items.filter((item) => item.status === 'Missing').length;
  return {
    total: items.length,
    present,
    missing,
  };
}

export function summarizePhases(phases: PhaseDefinition[]): PhaseSummary {
  const total = phases.length;
  const complete = phases.filter((p) => p.status === 'complete').length;
  const queued = total - complete;
  return {
    total,
    complete,
    queued,
    percentComplete: total === 0 ? 0 : Math.round((complete / total) * 100),
  };
}

export function filterPhases(
  phases: PhaseDefinition[],
  filter: 'all' | PhaseStatus
): PhaseDefinition[] {
  if (filter === 'all') {
    return phases;
  }
  return phases.filter((phase) => phase.status === filter);
}

export function validateSampleTaskTitle(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) {
    return 'Task title is required.';
  }
  if (trimmed.length < 5) {
    return 'Task title must be at least 5 characters.';
  }
  if (trimmed.length > 120) {
    return 'Task title must not exceed 120 characters.';
  }
  return null;
}

export function countTotalSubModules(groups: { subItems: string[] }[]): number {
  return groups.reduce((acc, group) => acc + group.subItems.length, 0);
}
