import type {
  CustomDateRange,
  CustomDateSelection,
  SubDepartmentRecord,
  TaskClosureStatus,
  TaskFieldChange,
  TaskRecord,
} from '../types/domain';
import { isValidIsoDate } from './dashboard';

export const NOT_AVAILABLE_LABEL = 'Not Available';

export function createEmptyCustomDateSelection(): CustomDateSelection {
  return {
    ranges: [],
    dates: [],
  };
}

/**
 * Validates that a custom date range has valid calendar dates and start <= end.
 */
export function isValidCustomDateRange(range: Pick<CustomDateRange, 'start' | 'end'>): boolean {
  if (!isValidIsoDate(range.start) || !isValidIsoDate(range.end)) {
    return false;
  }
  return range.start <= range.end;
}

/**
 * Generates a stable, URL-safe ID slug for a sub-department inside a department.
 */
export function toSubDepartmentId(departmentId: string, name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${departmentId}::sub::${slug || 'entry'}`;
}

/**
 * Non-destructively merges legacy string[] sub-departments with structured
 * SubDepartmentRecord entries so existing datasets never lose names or status.
 */
export function normalizeSubDepartmentEntries(
  departmentId: string,
  legacyNames: string[],
  existingRecords?: SubDepartmentRecord[]
): SubDepartmentRecord[] {
  const byName = new Map<string, SubDepartmentRecord>();
  const result: SubDepartmentRecord[] = [];

  for (const record of existingRecords ?? []) {
    const cleanName = record.name.trim();
    if (!cleanName) {
      continue;
    }
    const key = cleanName.toLowerCase();
    if (!byName.has(key)) {
      const normalized: SubDepartmentRecord = {
        ...record,
        id: record.id || toSubDepartmentId(departmentId, cleanName),
        name: cleanName,
        active: typeof record.active === 'boolean' ? record.active : true,
      };
      byName.set(key, normalized);
      result.push(normalized);
    }
  }

  for (const raw of legacyNames) {
    const cleanName = raw.trim();
    if (!cleanName) {
      continue;
    }
    const key = cleanName.toLowerCase();
    if (!byName.has(key)) {
      const created: SubDepartmentRecord = {
        id: toSubDepartmentId(departmentId, cleanName),
        name: cleanName,
        active: true,
      };
      byName.set(key, created);
      result.push(created);
    }
  }

  return result;
}

export function isClosedIncompleteTask(
  task: Pick<TaskRecord, 'status' | 'closedIncomplete' | 'closureStatus'>
): boolean {
  return (
    task.status === 'Closed But Incomplete' ||
    Boolean(task.closedIncomplete) ||
    (task.status !== 'Completed' && task.closureStatus === 'Closed But Incomplete')
  );
}

/**
 * Extracts HH:mm from a "YYYY-MM-DD HH:mm" timestamp or returns Not Available.
 */
export function extractTimeFromTimestamp(timestamp?: string): string {
  const match = /\b(\d{2}:\d{2})\b/.exec(timestamp ?? '');
  return match ? match[1] : NOT_AVAILABLE_LABEL;
}

/**
 * Creates an append-only closure history entry capturing the actual closing actor.
 */
export function createClosureEvent(params: {
  id: string;
  closedById: string | null;
  closedByName: string;
  closedDate: string;
  closedTime: string;
  closureStatus: TaskClosureStatus;
  closureReason?: string;
}) {
  const cleanName = params.closedByName.trim();
  const cleanReason = (params.closureReason ?? '').trim();
  return {
    id: params.id,
    closedById: cleanName ? params.closedById : null,
    closedByName: cleanName || NOT_AVAILABLE_LABEL,
    closedDate: params.closedDate || NOT_AVAILABLE_LABEL,
    closedTime: params.closedTime || NOT_AVAILABLE_LABEL,
    closureStatus: params.closureStatus,
    ...(cleanReason ? { closureReason: cleanReason } : {}),
  };
}

/**
 * Migrates legacy tasks that used status='On Hold' + closedIncomplete=true
 * to the exact TaskStatus 'Closed But Incomplete' while keeping historical
 * closing identity honest (never guessing missing actors).
 */
export function migrateLegacyTaskClosure(task: TaskRecord): TaskRecord {
  if (task.closedIncomplete && task.status !== 'Closed But Incomplete') {
    return {
      ...task,
      status: 'Closed But Incomplete',
      closedIncomplete: true,
      closureStatus: 'Closed But Incomplete',
      closedDate: task.closedDate ?? task.rejectedAt,
      closureReason: task.closureReason ?? task.rejectedReason,
    };
  }
  if (task.status === 'Closed But Incomplete' && !task.closedIncomplete) {
    return {
      ...task,
      closedIncomplete: true,
      closureStatus: 'Closed But Incomplete',
    };
  }
  return task;
}

export interface ResolvedClosureDisplay {
  status: TaskClosureStatus;
  closedByName: string;
  closedById: string | null;
  closedDate: string;
  closedTime: string;
  closureReason: string;
  isHistoricalUnknown: boolean;
}

/**
 * Resolves closing identity metadata honestly for any closed task.
 * Historical tasks without reliable actor identity return "Not Available"
 * rather than guessing the creator, assignee, or reviewer.
 */
export function resolveClosureDisplay(task: TaskRecord): ResolvedClosureDisplay | null {
  const isClosedIncomplete = isClosedIncompleteTask(task);
  const isCompleted = task.status === 'Completed' || task.closureStatus === 'Completed';

  if (!isClosedIncomplete && !isCompleted) {
    return null;
  }

  const status: TaskClosureStatus = isClosedIncomplete ? 'Closed But Incomplete' : 'Completed';
  const rawName = (task.closedByName ?? '').trim();
  const hasActor = Boolean(rawName) && rawName !== NOT_AVAILABLE_LABEL;

  return {
    status,
    closedByName: hasActor ? rawName : NOT_AVAILABLE_LABEL,
    closedById: hasActor ? (task.closedById ?? null) : null,
    closedDate: task.closedDate ?? (isClosedIncomplete ? task.rejectedAt : task.completedAt) ?? NOT_AVAILABLE_LABEL,
    closedTime: task.closedTime ?? NOT_AVAILABLE_LABEL,
    closureReason: (task.closureReason ?? task.rejectedReason ?? '').trim(),
    isHistoricalUnknown: !hasActor,
  };
}

export interface TrackedFieldDef<T extends Record<string, unknown>> {
  field: keyof T & string;
  label: string;
  format?: (value: unknown) => string;
}

function defaultFormatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map(String).join(', ') : '—';
  }
  return String(value);
}

/**
 * Builds structured old -> new field diffs for audited task editing (Phase 4).
 */
export function buildFieldChanges<T extends Record<string, unknown>>(
  before: T,
  after: T,
  trackedFields: TrackedFieldDef<T>[]
): TaskFieldChange[] {
  const diffs: TaskFieldChange[] = [];
  for (const item of trackedFields) {
    const formatter = item.format ?? defaultFormatValue;
    const oldValue = formatter(before[item.field]);
    const newValue = formatter(after[item.field]);
    if (oldValue !== newValue) {
      diffs.push({
        field: item.field,
        label: item.label,
        oldValue,
        newValue,
      });
    }
  }
  return diffs;
}

/**
 * Lightweight dirty-state check for form unsaved-change warnings.
 */
export function hasUnsavedChanges<T>(initialValue: T, currentValue: T): boolean {
  try {
    return JSON.stringify(initialValue) !== JSON.stringify(currentValue);
  } catch {
    return initialValue !== currentValue;
  }
}
