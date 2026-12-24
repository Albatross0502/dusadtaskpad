import type { NavGroupConfig, NavSubItemConfig, UserRole } from '../types/domain';

export interface NavMatch {
  group: NavGroupConfig;
  item: NavSubItemConfig;
}

export function getVisibleNavGroups(
  groups: NavGroupConfig[],
  role: UserRole
): NavGroupConfig[] {
  return groups
    .filter((group) => !group.allowedRoles || group.allowedRoles.includes(role))
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.allowedRoles || item.allowedRoles.includes(role)
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function findNavItemById(
  groups: NavGroupConfig[],
  itemId: string
): NavMatch | null {
  for (const group of groups) {
    const found = group.items.find((item) => item.id === itemId);
    if (found) {
      return { group, item: found };
    }
  }
  return null;
}

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case 'director':
    case 'super_admin':
      return 'dashboard-company';
    case 'department_manager':
    case 'team_leader':
      return 'dashboard-department';
    case 'reviewer':
      return 'approvals-my-reviews';
    case 'employee':
    default:
      return 'dashboard-my';
  }
}

export function searchNavigation(
  groups: NavGroupConfig[],
  query: string,
  extraSearchText?: (group: NavGroupConfig, item: NavSubItemConfig) => string
): NavMatch[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const results: NavMatch[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      const extra = extraSearchText ? extraSearchText(group, item) : '';
      const haystack = `${group.label} ${item.label} ${item.description} ${extra}`.toLowerCase();
      if (haystack.includes(normalized)) {
        results.push({ group, item });
      }
    }
  }
  return results.slice(0, 12);
}

export function formatHeaderDate(date: Date, locale = 'en-IN'): string {
  return date.toLocaleDateString(locale, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export interface HistoryNavEntry {
  app: 'dusad-taskpad';
  routeId: string;
  taskId: string | null;
  foundation: boolean;
  index: number;
  modalGuard?: boolean;
}

export interface ParsedRouteHash {
  routeId: string | null;
  taskId: string | null;
  foundation: boolean;
}

const HISTORY_APP_TAG = 'dusad-taskpad';

export function formatRouteHash(
  routeId: string,
  options?: { taskId?: string | null; foundation?: boolean }
): string {
  if (options?.foundation) {
    return '#foundation';
  }
  const cleanRoute = routeId.trim() || 'dashboard-my';
  if (cleanRoute === 'tasks-details' && options?.taskId) {
    return `#${encodeURIComponent(cleanRoute)}?taskId=${encodeURIComponent(options.taskId)}`;
  }
  return `#${encodeURIComponent(cleanRoute)}`;
}

export function parseRouteHash(rawHash: string): ParsedRouteHash {
  const cleaned = rawHash.trim().replace(/^#\/?/, '');
  if (!cleaned) {
    return { routeId: null, taskId: null, foundation: false };
  }
  const [pathPart, queryPart = ''] = cleaned.split('?');
  let decodedPath = '';
  try {
    decodedPath = decodeURIComponent(pathPart).trim();
  } catch {
    return { routeId: null, taskId: null, foundation: false };
  }
  if (!decodedPath) {
    return { routeId: null, taskId: null, foundation: false };
  }
  if (decodedPath === 'foundation') {
    return { routeId: null, taskId: null, foundation: true };
  }
  let taskId: string | null = null;
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    const rawTaskId = params.get('taskId')?.trim();
    if (rawTaskId) {
      taskId = rawTaskId;
    }
  }
  return { routeId: decodedPath, taskId, foundation: false };
}

export function buildHistoryState(
  routeId: string,
  index: number,
  options?: { taskId?: string | null; foundation?: boolean; modalGuard?: boolean }
): HistoryNavEntry {
  return {
    app: HISTORY_APP_TAG,
    routeId,
    taskId: options?.taskId ?? null,
    foundation: Boolean(options?.foundation),
    index,
    ...(options?.modalGuard ? { modalGuard: true } : {}),
  };
}

export function parseHistoryState(raw: unknown): HistoryNavEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Partial<HistoryNavEntry>;
  if (candidate.app !== HISTORY_APP_TAG) {
    return null;
  }
  if (typeof candidate.routeId !== 'string' || !candidate.routeId.trim()) {
    return null;
  }
  if (typeof candidate.index !== 'number' || !Number.isFinite(candidate.index)) {
    return null;
  }
  return {
    app: HISTORY_APP_TAG,
    routeId: candidate.routeId,
    taskId: typeof candidate.taskId === 'string' && candidate.taskId.trim() ? candidate.taskId : null,
    foundation: Boolean(candidate.foundation),
    index: candidate.index,
    ...(candidate.modalGuard ? { modalGuard: true } : {}),
  };
}

export function shouldPushHistoryEntry(
  current: { routeId: string; taskId: string | null; foundation: boolean },
  next: { routeId: string; taskId: string | null; foundation: boolean }
): boolean {
  if (current.foundation !== next.foundation) {
    return true;
  }
  if (current.foundation && next.foundation) {
    return false;
  }
  if (current.routeId !== next.routeId) {
    return true;
  }
  if (current.routeId === 'tasks-details') {
    return current.taskId !== next.taskId;
  }
  return false;
}

export function isRouteAccessibleForRole(
  groups: NavGroupConfig[],
  routeId: string
): boolean {
  return findNavItemById(groups, routeId) !== null;
}

export type HistoryPopDecision =
  | { kind: 'close_modal' }
  | { kind: 'confirm_unsaved'; targetRouteId: string; targetTaskId: string | null; targetFoundation: boolean }
  | { kind: 'navigate'; routeId: string; taskId: string | null; foundation: boolean };

export function resolveHistoryPopAction(input: {
  hasOpenModal: boolean;
  currentRouteId: string;
  currentTaskId: string | null;
  currentFoundation: boolean;
  taskFormDirty: boolean;
  target: { routeId: string; taskId: string | null; foundation: boolean };
  visibleGroups: NavGroupConfig[];
  fallbackRouteId: string;
}): HistoryPopDecision {
  if (input.hasOpenModal) {
    return { kind: 'close_modal' };
  }

  const safeTargetRoute =
    input.target.foundation || isRouteAccessibleForRole(input.visibleGroups, input.target.routeId)
      ? input.target.routeId
      : input.fallbackRouteId;

  const isLeavingDirtyForm =
    !input.currentFoundation &&
    input.currentRouteId === 'tasks-create' &&
    input.taskFormDirty &&
    (input.target.foundation || safeTargetRoute !== 'tasks-create');

  if (isLeavingDirtyForm) {
    return {
      kind: 'confirm_unsaved',
      targetRouteId: safeTargetRoute,
      targetTaskId: input.target.taskId,
      targetFoundation: input.target.foundation,
    };
  }

  if (input.target.foundation) {
    return {
      kind: 'navigate',
      routeId: input.currentRouteId,
      taskId: input.currentTaskId,
      foundation: true,
    };
  }

  return {
    kind: 'navigate',
    routeId: safeTargetRoute,
    taskId: safeTargetRoute === 'tasks-details' ? input.target.taskId : null,
    foundation: false,
  };
}

interface ModalBackEntry {
  id: number;
  onClose: () => void;
}

let nextModalBackId = 1;
const modalBackStack: ModalBackEntry[] = [];

export function registerModalBackCloser(onClose: () => void): () => void {
  const id = nextModalBackId;
  nextModalBackId += 1;
  modalBackStack.push({ id, onClose });
  return () => {
    const idx = modalBackStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      modalBackStack.splice(idx, 1);
    }
  };
}

export function hasOpenModalBackClosers(): boolean {
  return modalBackStack.length > 0;
}

export function getOpenModalBackCloserCount(): number {
  return modalBackStack.length;
}

export function closeTopModalBackCloser(): boolean {
  const top = modalBackStack[modalBackStack.length - 1];
  if (!top) {
    return false;
  }
  top.onClose();
  return true;
}

export function resetModalBackStackForTests(): void {
  modalBackStack.length = 0;
}

