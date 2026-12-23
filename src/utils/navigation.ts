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
