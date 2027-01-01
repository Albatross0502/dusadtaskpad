import { CheckSquare, ClipboardCheck, Home, Menu, Plus } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { UserRole } from '../../types/domain';
import {
  getPrimaryApprovalsId,
  getPrimaryDashboardId,
  getPrimaryTasksId,
} from '../../utils/menuMode';

interface MobileBottomNavProps {
  role: UserRole;
  activeRouteId: string;
  approvalBadgeCount: number;
  canCreateTask?: boolean;
  onNavigate: (routeId: string) => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  role,
  activeRouteId,
  approvalBadgeCount,
  canCreateTask = true,
  onNavigate,
  onOpenMenu,
}: MobileBottomNavProps) {
  const { t } = useLanguage();

  const homeId = getPrimaryDashboardId(role);
  const tasksId = getPrimaryTasksId(role);
  const approvalsId = getPrimaryApprovalsId(role);

  const isHomeActive = activeRouteId.startsWith('dashboard-');
  const isTasksActive =
    activeRouteId.startsWith('tasks-') && activeRouteId !== 'tasks-create';
  const isCreateActive = activeRouteId === 'tasks-create';
  const isApprovalsActive = activeRouteId.startsWith('approvals-');

  const tabClass = (active: boolean) =>
    `relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors ${
      active
        ? 'bg-dusad-green-100/90 text-brand-green'
        : 'text-sage-700 active:bg-sage-100'
    }`;

  return (
    <nav
      aria-label={t('mobileNav.ariaLabel')}
      data-testid="mobile-bottom-nav"
      className="no-print fixed bottom-0 left-0 right-0 z-20 border-t border-sage-400 bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),0.375rem)] pt-1.5 shadow-[0_-4px_20px_rgba(15,41,26,0.08)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onNavigate(homeId)}
          aria-current={isHomeActive ? 'page' : undefined}
          className={tabClass(isHomeActive)}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span className="truncate">{t('mobileNav.home')}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(tasksId)}
          aria-current={isTasksActive ? 'page' : undefined}
          className={tabClass(isTasksActive)}
        >
          <CheckSquare className="h-5 w-5" aria-hidden="true" />
          <span className="truncate">{t('mobileNav.tasks')}</span>
        </button>

        {canCreateTask && (
          <button
            type="button"
            onClick={() => onNavigate('tasks-create')}
            aria-current={isCreateActive ? 'page' : undefined}
            aria-label={t('mobileNav.newTask')}
            data-testid="mobile-nav-create"
            className="flex min-h-[52px] min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-2xl bg-brand-green px-3 py-1.5 text-[10px] font-bold text-white shadow-md transition-transform active:scale-95"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span className="truncate">{t('mobileNav.new')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate(approvalsId)}
          aria-current={isApprovalsActive ? 'page' : undefined}
          className={tabClass(isApprovalsActive)}
        >
          <span className="relative inline-flex">
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            {approvalBadgeCount > 0 && (
              <span className="absolute -right-2 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-brand-orange px-1 text-[9px] font-bold leading-4 text-white">
                {approvalBadgeCount > 9 ? '9+' : approvalBadgeCount}
              </span>
            )}
          </span>
          <span className="truncate">{t('mobileNav.approvals')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          data-testid="mobile-nav-more"
          className={tabClass(false)}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="truncate">{t('mobileNav.more')}</span>
        </button>
      </div>
    </nav>
  );
}
