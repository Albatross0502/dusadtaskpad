import type { NavGroupConfig, UserRole } from '../types/domain';

export type MenuMode = 'simple' | 'full';

export const MENU_MODE_STORAGE_KEY = 'dusad-taskpad-menu-mode';

export function resolveInitialMenuMode(stored: string | null | undefined): MenuMode {
  return stored === 'full' ? 'full' : 'simple';
}

export function toggleMenuMode(current: MenuMode): MenuMode {
  return current === 'simple' ? 'full' : 'simple';
}

export function getPrimaryDashboardId(role: UserRole): string {
  if (role === 'director' || role === 'super_admin') return 'dashboard-company';
  if (role === 'department_manager' || role === 'team_leader') return 'dashboard-department';
  return 'dashboard-my';
}

export function getPrimaryTasksId(role: UserRole): string {
  if (role === 'employee' || role === 'reviewer') return 'tasks-my';
  return 'tasks-all';
}

export function getPrimaryApprovalsId(role: UserRole): string {
  if (role === 'director' || role === 'super_admin' || role === 'department_manager' || role === 'reviewer') {
    return 'approvals-pending';
  }
  return 'approvals-my-reviews';
}

const SIMPLE_ITEMS_BY_GROUP: Record<string, Set<string>> = {
  dashboard: new Set(['dashboard-my', 'dashboard-department', 'dashboard-company']),
  tasks: new Set(['tasks-my', 'tasks-all', 'tasks-create', 'tasks-overdue', 'tasks-returned']),
  approvals: new Set(['approvals-pending', 'approvals-my-reviews']),
  reports: new Set(['reports-tasks', 'reports-employees', 'reports-overdue']),
  performance: new Set(['perf-my', 'perf-department', 'perf-company']),
};

/**
 * Collapses the full 13-group / 51-screen navigation tree into a calm,
 * non-technical set of everyday essentials while always preserving the
 * currently active route so users are never stranded.
 */
export function getVisibleGroupsForMenuMode(
  groups: NavGroupConfig[],
  mode: MenuMode,
  role: UserRole,
  activeRouteId: string
): NavGroupConfig[] {
  if (mode === 'full') return groups;

  const primaryDashboard = getPrimaryDashboardId(role);
  const primaryPerf =
    role === 'director' || role === 'super_admin'
      ? 'perf-company'
      : role === 'department_manager' || role === 'team_leader'
        ? 'perf-department'
        : 'perf-my';

  const result: NavGroupConfig[] = [];

  for (const group of groups) {
    const allowedSet = SIMPLE_ITEMS_BY_GROUP[group.id];
    const hasActiveItem = group.items.some((item) => item.id === activeRouteId);

    if (!allowedSet && !hasActiveItem) continue;

    const filteredItems = group.items.filter((item) => {
      if (item.id === activeRouteId) return true;
      if (!allowedSet || !allowedSet.has(item.id)) return false;
      if (group.id === 'dashboard') return item.id === primaryDashboard;
      if (group.id === 'performance') return item.id === primaryPerf;
      return true;
    });

    if (filteredItems.length > 0) {
      result.push({ ...group, items: filteredItems });
    }
  }

  return result;
}
