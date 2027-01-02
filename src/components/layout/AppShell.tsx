import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarRange,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  HardDrive,
  History,
  KeyRound,
  Keyboard,
  Layers,
  LayoutDashboard,
  ListFilter,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  WifiOff,
  X,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { useLanguage } from '../../contexts/LanguageContext';
import { isSupabaseClientEnabled } from '../../lib/supabase/client';
import type {
  DemoUser,
  DepartmentRecord,
  EmployeeRecord,
  NavGroupConfig,
  NavSubItemConfig,
  NotificationRecord,
  TaskRecord,
} from '../../types/domain';
import {
  MENU_MODE_STORAGE_KEY,
  getVisibleGroupsForMenuMode,
  resolveInitialMenuMode,
  toggleMenuMode,
  type MenuMode,
} from '../../utils/menuMode';
import { getNavGroupLabel, getNavItemLabel, getRoleLabel } from '../../utils/i18n';
import { formatHeaderDate, registerModalBackCloser } from '../../utils/navigation';
import { searchGlobalEntities } from '../../utils/productivity';
import { MobileBottomNav } from './MobileBottomNav';
import { CompanyLogo } from '../ui/CompanyLogo';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { OfflineIndicator } from '../ui/OfflineIndicator';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Tooltip } from '../ui/Tooltip';

const ICON_MAP: Record<NavGroupConfig['iconName'], typeof LayoutDashboard> = {
  LayoutDashboard,
  CheckSquare,
  ListFilter,
  CalendarRange,
  ClipboardCheck,
  BarChart3,
  Building2,
  MessageSquare,
  Paperclip,
  FileSpreadsheet,
  History,
  ShieldCheck,
  HardDrive,
};

interface AppShellProps {
  currentUser: DemoUser;
  visibleGroups: NavGroupConfig[];
  activeGroup: NavGroupConfig;
  activeItem: NavSubItemConfig;
  activeTitleOverride?: string;
  notifications: NotificationRecord[];
  unreadNotificationCount: number;
  pendingApprovalCount?: number;
  myReviewCount?: number;
  searchableTasks?: TaskRecord[];
  searchableEmployees?: EmployeeRecord[];
  searchableDepartments?: DepartmentRecord[];
  canQuickCreate?: boolean;
  savedDraftCount?: number;
  onQuickCreate?: () => void;
  onOpenOperationsHub?: () => void;
  onOpenPreferences?: () => void;
  onOpenShortcuts?: () => void;
  onOpenChangePassword?: () => void;
  defaultSidebarCollapsed?: boolean;
  onOpenSearchTask?: (task: TaskRecord) => void;
  onOpenSearchEmployee?: (employee: EmployeeRecord) => void;
  onOpenSearchDepartment?: (department: DepartmentRecord) => void;
  onNavigate: (routeId: string) => void;
  onOpenNotificationTask: (notification: NotificationRecord) => void;
  onMarkNotificationRead: (notificationId: string, read: boolean) => void;
  onMarkAllNotificationsRead: () => void;
  onSignOut: () => void;
  onSimulateSessionExpiry: () => void;
  onOpenFoundation: () => void;
  children: ReactNode;
}

export function AppShell({
  currentUser,
  visibleGroups,
  activeGroup,
  activeItem,
  activeTitleOverride,
  notifications,
  unreadNotificationCount,
  pendingApprovalCount = 0,
  myReviewCount = 0,
  searchableTasks = [],
  searchableEmployees = [],
  searchableDepartments = [],
  canQuickCreate = false,
  savedDraftCount = 0,
  onQuickCreate,
  onOpenOperationsHub,
  onOpenPreferences,
  onOpenShortcuts,
  onOpenChangePassword,
  defaultSidebarCollapsed = false,
  onOpenSearchTask,
  onOpenSearchEmployee,
  onOpenSearchDepartment,
  onNavigate,
  onOpenNotificationTask,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onSignOut,
  onSimulateSessionExpiry,
  onOpenFoundation,
  children,
}: AppShellProps) {
  const supabaseEnabled = isSupabaseClientEnabled();
  const { language, t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(defaultSidebarCollapsed);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(activeGroup.id);

  useEffect(() => {
    setSidebarCollapsed(defaultSidebarCollapsed);
  }, [defaultSidebarCollapsed]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [menuMode, setMenuMode] = useState<MenuMode>(() => {
    try {
      return resolveInitialMenuMode(window.localStorage.getItem(MENU_MODE_STORAGE_KEY));
    } catch {
      return 'simple';
    }
  });
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(MENU_MODE_STORAGE_KEY, menuMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [menuMode]);

  const displayedGroups = getVisibleGroupsForMenuMode(
    visibleGroups,
    menuMode,
    currentUser.role,
    activeItem.id
  );
  const approvalNavBadge =
    pendingApprovalCount > 0 ? pendingApprovalCount : myReviewCount;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const globalResults = searchGlobalEntities(searchQuery, {
    navGroups: visibleGroups,
    tasks: searchableTasks,
    employees: searchableEmployees,
    departments: searchableDepartments,
    getNavExtraText: (group, item) =>
      `${getNavGroupLabel('hi', group)} ${getNavItemLabel('hi', item)}`,
  });
  const searchResults = globalResults.screens;
  const totalSearchHits =
    globalResults.screens.length +
    globalResults.tasks.length +
    globalResults.employees.length +
    globalResults.departments.length;
  const formattedDate = formatHeaderDate(new Date(), language === 'hi' ? 'hi-IN' : 'en-IN');
  const activeGroupLabel = getNavGroupLabel(language, activeGroup);
  const activeItemLabel = getNavItemLabel(language, activeItem);
  const headerTitleLabel = activeTitleOverride ?? activeItemLabel;
  const currentRoleLabel = getRoleLabel(language, currentUser.role, currentUser.roleLabel);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileMenuOpen(false);
        setSearchFocused(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    return registerModalBackCloser(() => setMobileMenuOpen(false));
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!notificationsOpen) {
      return;
    }
    return registerModalBackCloser(() => setNotificationsOpen(false));
  }, [notificationsOpen]);

  useEffect(() => {
    if (!profileMenuOpen) {
      return;
    }
    return registerModalBackCloser(() => setProfileMenuOpen(false));
  }, [profileMenuOpen]);

  useEffect(() => {
    setExpandedGroupId(activeGroup.id);
  }, [activeGroup.id]);

  useEffect(() => {
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    setSearchFocused(false);
    setSearchQuery('');
    setMobileMenuOpen(false);
    setExpandedGroupId(activeGroup.id);
  }, [currentUser.id, activeGroup.id]);

  function toggleGroup(groupId: string) {
    setExpandedGroupId((prev) => (prev === groupId ? null : groupId));
  }

  function handleSelectRoute(routeId: string, groupId: string) {
    onNavigate(routeId);
    setMobileMenuOpen(false);
    setSearchQuery('');
    setSearchFocused(false);
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    setExpandedGroupId(groupId);
  }

  function closePopovers() {
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    setSearchFocused(false);
  }

  const hasOpenPopover =
    notificationsOpen || profileMenuOpen || (searchFocused && searchQuery.trim().length > 0);

  return (
    <div className="flex min-h-screen bg-[#EEF5F0] text-sage-900 print:bg-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-dusad-green-900 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        {t('shell.skipToContent')}
      </a>

      {/* Click-outside backdrop for header popovers */}
      {hasOpenPopover && (
        <button
          type="button"
          aria-label={t('shell.closeOpenMenu')}
          onClick={closePopovers}
          className="fixed inset-0 z-20 cursor-default bg-transparent"
        />
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label={t('shell.closeNavMenu')}
          onClick={() => setMobileMenuOpen(false)}
          className="anim-backdrop-enter fixed inset-0 z-30 bg-dusad-green-900/55 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Persistent Left Sidebar (Deep Pine Green #0F291A + Soft Mint White #DCECE1) */}
      <aside
        aria-label={t('shell.mainNavAria')}
        className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col bg-dusad-green-900 text-[#DCECE1] transition-[transform,width,visibility] duration-200 ease-out lg:visible lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarCollapsed ? 'w-72 lg:w-[74px]' : 'w-72 lg:w-64'
        } ${mobileMenuOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}
      >
        {/* Subtle fresh leaf top accent bar */}
        <div className="bg-grad-leaf h-[3px] w-full shrink-0" aria-hidden="true" />

        {/* Brand Area */}
        <div
          className={`flex items-center border-b border-white/10 py-3.5 ${
            sidebarCollapsed ? 'justify-between px-4 lg:justify-center lg:px-2' : 'justify-between gap-2 px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelectRoute(visibleGroups[0].items[0].id, visibleGroups[0].id)}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <CompanyLogo size="sm" />
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <p className="truncate font-display text-sm font-semibold tracking-wide text-white">
                {APP_NAME}
              </p>
              <p className="truncate text-[11px] text-[#9FC0AA]">{t('shell.demoWorkspace')}</p>
            </div>
          </button>

          <button
            type="button"
            aria-label={t('shell.closeNavDrawer')}
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#DCECE1] transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              aria-label={t('shell.collapseSidebar')}
              title={t('shell.collapseSidebar')}
              onClick={() => setSidebarCollapsed(true)}
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9FC0AA] transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Expand toggle when collapsed on desktop */}
        {sidebarCollapsed && (
          <div className="hidden justify-center border-b border-white/10 py-2 lg:flex">
            <Tooltip label={t('shell.expandSidebar')} position="right">
              <button
                type="button"
                aria-label={t('shell.expandSidebar')}
                onClick={() => setSidebarCollapsed(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9FC0AA] transition-colors hover:bg-white/10 hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
        )}

        {/* Scrollable 13-Group Navigation */}
        <nav className={`flex-1 overflow-y-auto py-3 ${sidebarCollapsed ? 'px-3 lg:px-2' : 'px-3'}`}>
          <div className="flex flex-col gap-0.5">
            {displayedGroups.map((group) => {
              const Icon = ICON_MAP[group.iconName];
              const isExpanded = expandedGroupId === group.id;
              const isGroupActive = group.id === activeGroup.id;
              const submenuId = `nav-group-${group.id}`;
              const groupLabel = getNavGroupLabel(language, group);
              const approvalGroupBadge =
                group.id === 'approvals'
                  ? pendingApprovalCount > 0
                    ? pendingApprovalCount
                    : myReviewCount
                  : 0;
              const approvalGroupAria =
                group.id === 'approvals'
                  ? pendingApprovalCount > 0
                    ? t('approvals.sidebarPendingAria', { count: pendingApprovalCount })
                    : myReviewCount > 0
                      ? t('approvals.sidebarMyReviewsAria', { count: myReviewCount })
                      : undefined
                  : undefined;

              return (
                <div key={group.id} className="flex flex-col">
                  {/* Group toggle button (mobile always, desktop when not collapsed) */}
                  <button
                    type="button"
                    aria-expanded={sidebarCollapsed ? undefined : isExpanded}
                    aria-controls={sidebarCollapsed ? undefined : submenuId}
                    onClick={() => {
                      if (sidebarCollapsed && window.innerWidth >= 1024) {
                        handleSelectRoute(group.items[0].id, group.id);
                      } else {
                        toggleGroup(group.id);
                      }
                    }}
                    title={
                      sidebarCollapsed
                        ? approvalGroupAria
                          ? `${groupLabel} — ${approvalGroupAria}`
                          : groupLabel
                        : isGroupActive && !isExpanded
                          ? `${groupLabel} — ${activeItemLabel}`
                          : undefined
                    }
                    className={`relative flex min-h-9 items-center rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors ${
                      sidebarCollapsed ? 'justify-between lg:justify-center' : 'justify-between gap-2'
                    } ${
                      isGroupActive && !isExpanded
                        ? 'bg-white/10 text-white ring-1 ring-brand-lime/35'
                        : isGroupActive
                          ? 'bg-white/8 text-white'
                          : 'text-[#DCECE1]/90 hover:bg-white/7 hover:text-white'
                    }`}
                  >
                    <span className={`relative flex min-w-0 items-center ${sidebarCollapsed ? 'gap-2.5 lg:gap-0' : 'gap-2.5'}`}>
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isGroupActive ? 'text-brand-lime' : 'text-[#9FC0AA]'
                        }`}
                        aria-hidden="true"
                      />
                      {sidebarCollapsed && approvalGroupBadge > 0 && (
                        <span
                          aria-label={approvalGroupAria}
                          className="absolute -right-1.5 -top-1 hidden h-2 w-2 rounded-full bg-dusad-warm-500 ring-2 ring-dusad-green-900 lg:inline-block"
                        />
                      )}
                      <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                        {groupLabel}
                      </span>
                    </span>
                    <span className={`flex items-center gap-1.5 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                      {approvalGroupBadge > 0 && (
                        <span
                          aria-label={approvalGroupAria}
                          data-testid="sidebar-approvals-badge"
                          className="inline-flex min-w-[20px] items-center justify-center rounded-md bg-dusad-warm-500 px-1.5 font-mono text-[10px] font-semibold leading-4 tabular-nums text-white"
                        >
                          {approvalGroupBadge > 99 ? '99+' : approvalGroupBadge}
                        </span>
                      )}
                      {isGroupActive && !isExpanded && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-lime"
                          aria-label={t('shell.activeScreenAria', { label: activeItemLabel })}
                        />
                      )}
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 text-[#9FC0AA] transition-transform duration-150 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {isExpanded && (
                    <div
                      id={submenuId}
                      className={`anim-collapse-enter ml-5 mt-0.5 flex flex-col gap-0.5 border-l border-[#7BC943]/25 pb-1.5 pl-2.5 ${
                        sidebarCollapsed ? 'lg:hidden' : ''
                      }`}
                    >
                      {group.items.map((item) => {
                        const isActive = item.id === activeItem.id;
                        const itemLabel = getNavItemLabel(language, item);
                        const itemBadgeCount =
                          item.id === 'approvals-pending'
                            ? pendingApprovalCount
                            : item.id === 'approvals-my-reviews'
                              ? myReviewCount
                              : 0;
                        const itemBadgeAria =
                          item.id === 'approvals-pending'
                            ? t('approvals.sidebarPendingAria', { count: pendingApprovalCount })
                            : item.id === 'approvals-my-reviews'
                              ? t('approvals.sidebarMyReviewsAria', { count: myReviewCount })
                              : undefined;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => handleSelectRoute(item.id, group.id)}
                            className={`flex min-h-8 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isActive
                                ? 'bg-brand-green/35 font-semibold text-white ring-1 ring-brand-lime/45'
                                : 'text-[#DCECE1]/85 hover:bg-white/7 hover:text-white'
                            }`}
                          >
                            <span className="truncate">{itemLabel}</span>
                            {itemBadgeCount > 0 && (
                              <span
                                aria-label={itemBadgeAria}
                                className={`inline-flex min-w-[18px] shrink-0 items-center justify-center rounded px-1 font-mono text-[10px] font-semibold leading-4 tabular-nums ${
                                  isActive
                                    ? 'bg-brand-lime/25 text-white'
                                    : 'bg-white/12 text-[#DCECE1]'
                                }`}
                              >
                                {itemBadgeCount > 99 ? '99+' : itemBadgeCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-white/10 px-3 py-3">
          <button
            type="button"
            data-testid="menu-mode-toggle"
            onClick={() => setMenuMode((prev) => toggleMenuMode(prev))}
            title={
              menuMode === 'simple' ? t('menuMode.switchToFull') : t('menuMode.switchToSimple')
            }
            className={`mb-1.5 flex min-h-9 w-full items-center rounded-lg border border-white/15 bg-white/6 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/12 ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <SlidersHorizontal
                className="h-3.5 w-3.5 shrink-0 text-brand-lime"
                aria-hidden="true"
              />
              <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                {menuMode === 'simple' ? t('menuMode.showFull') : t('menuMode.showSimple')}
              </span>
            </span>
            {!sidebarCollapsed && (
              <span className="shrink-0 rounded bg-brand-lime/20 px-1.5 py-0.5 text-[10px] font-bold text-brand-lime">
                {menuMode === 'simple' ? t('menuMode.simpleTag') : t('menuMode.fullTag')}
              </span>
            )}
          </button>
          {(menuMode === 'full' ||
            currentUser.role === 'super_admin' ||
            currentUser.role === 'director') && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenFoundation();
              }}
              title={sidebarCollapsed ? t('shell.foundationArchive') : undefined}
              className={`flex min-h-9 w-full items-center rounded-lg px-2 py-1.5 text-xs font-medium text-[#DCECE1]/90 transition-colors hover:bg-white/8 hover:text-white ${
                sidebarCollapsed ? 'gap-2 lg:justify-center' : 'gap-2'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-brand-lime" aria-hidden="true" />
              <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                {t('shell.foundationArchive')}
              </span>
            </button>
          )}
          <p
            className={`mt-2 truncate px-2 text-[11px] text-[#9FC0AA] ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            {COMPANY_NAME}
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-sage-500 bg-white px-2.5 shadow-[0_2px_12px_rgba(15,41,26,0.04)] sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label={t('shell.openNavMenu')}
              onClick={() => {
                closePopovers();
                setMobileMenuOpen(true);
              }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sage-500 bg-white text-sage-800 transition-colors hover:bg-sage-100 sm:h-10 sm:w-10 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <nav
                aria-label={t('shell.breadcrumbAria')}
                className="hidden items-center gap-1.5 text-[11px] text-sage-700 sm:flex"
              >
                <button
                  type="button"
                  onClick={() => handleSelectRoute(activeGroup.items[0].id, activeGroup.id)}
                  className="transition-colors hover:text-brand-green"
                >
                  {activeGroupLabel}
                </button>
                <span aria-hidden="true">/</span>
                <span aria-current="page" className="truncate font-medium text-sage-900">
                  {headerTitleLabel}
                </span>
              </nav>
              <h1 className="truncate font-display text-[13px] font-semibold leading-tight text-sage-900 sm:text-lg">
                {headerTitleLabel}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 xl:gap-2.5">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <label htmlFor="global-nav-search" className="sr-only">
                {t('shell.searchLabel')}
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                id="global-nav-search"
                type="search"
                value={searchQuery}
                onFocus={() => {
                  setSearchFocused(true);
                  setNotificationsOpen(false);
                  setProfileMenuOpen(false);
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('shell.searchPlaceholder')}
                className="h-9 w-36 rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/80 transition-colors focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none lg:w-44 xl:w-60 2xl:w-64"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div
                  role="region"
                  aria-label={t('shell.searchResultsAria')}
                  className="anim-dropdown-enter absolute right-0 top-11 z-30 w-96 overflow-hidden rounded-xl border border-sage-500 bg-white shadow-[var(--shadow-popover)]"
                >
                  {totalSearchHits === 0 ? (
                    <p className="px-4 py-3 text-xs text-sage-700">
                      {t('shell.searchEmpty', { query: searchQuery.trim() })}
                    </p>
                  ) : (
                    <div className="max-h-96 divide-y divide-sage-300 overflow-y-auto">
                      {globalResults.tasks.length > 0 && (
                        <div>
                          <p className="bg-sage-100/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                            {t('p13.search.tasks')}
                          </p>
                          <ul className="divide-y divide-sage-200">
                            {globalResults.tasks.map((tk) => (
                              <li key={tk.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenSearchTask?.(tk);
                                    setSearchQuery('');
                                    setSearchFocused(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-sage-100"
                                >
                                  <span className="min-w-0 truncate text-xs font-medium text-sage-900">
                                    <span className="mr-1.5 font-mono font-semibold text-dusad-green-700">
                                      {tk.id}
                                    </span>
                                    {tk.title}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-sage-600">
                                    {tk.status}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {globalResults.employees.length > 0 && (
                        <div>
                          <p className="bg-sage-100/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                            {t('p13.search.employees')}
                          </p>
                          <ul className="divide-y divide-sage-200">
                            {globalResults.employees.map((emp) => (
                              <li key={emp.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onOpenSearchEmployee) onOpenSearchEmployee(emp);
                                    else handleSelectRoute('org-employees', 'organisation');
                                    setSearchQuery('');
                                    setSearchFocused(false);
                                  }}
                                  className="flex w-full flex-col items-start px-3 py-2 text-left transition-colors hover:bg-sage-100"
                                >
                                  <span className="text-xs font-medium text-sage-900">
                                    {emp.name}{' '}
                                    <span className="font-mono text-[10px] text-sage-600">
                                      ({emp.employeeCode})
                                    </span>
                                  </span>
                                  <span className="text-[10px] text-sage-600">
                                    {emp.designation}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {globalResults.departments.length > 0 && (
                        <div>
                          <p className="bg-sage-100/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                            {t('p13.search.departments')}
                          </p>
                          <ul className="divide-y divide-sage-200">
                            {globalResults.departments.map((dept) => (
                              <li key={dept.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onOpenSearchDepartment) onOpenSearchDepartment(dept);
                                    else handleSelectRoute('org-departments', 'organisation');
                                    setSearchQuery('');
                                    setSearchFocused(false);
                                  }}
                                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-sage-900 transition-colors hover:bg-sage-100"
                                >
                                  <span>{dept.name}</span>
                                  <span className="text-[10px] text-sage-600">
                                    {dept.active ? t('shell.deptActive') : t('shell.deptRestricted')}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {searchResults.length > 0 && (
                        <div>
                          <p className="bg-sage-100/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                            {t('p13.search.screens')}
                          </p>
                          <ul className="divide-y divide-sage-200">
                            {searchResults.map(({ group, item }) => (
                              <li key={item.id}>
                                <button
                                  type="button"
                                  onClick={() => handleSelectRoute(item.id, group.id)}
                                  className="flex w-full flex-col items-start px-3 py-2 text-left transition-colors hover:bg-sage-100"
                                >
                                  <span className="text-xs font-semibold text-sage-900">
                                    {getNavItemLabel(language, item)}
                                  </span>
                                  <span className="mt-0.5 text-[10px] text-sage-700">
                                    {getNavGroupLabel(language, group)}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Offline / Draft Indicator (B-17) */}
            {!isOnline && (
              <span
                role="status"
                className="hidden items-center gap-1 rounded-lg border border-dusad-warm-500/40 bg-brand-orange-soft px-2 py-1 text-[11px] font-semibold text-brand-orange-text sm:inline-flex"
              >
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                {t('p13.offline.badge')}
              </span>
            )}
            {isOnline && savedDraftCount > 0 && (
              <span className="hidden items-center rounded-lg border border-sage-400 bg-sage-100 px-2 py-1 text-[11px] font-medium text-sage-800 2xl:inline-flex">
                {t('p13.draft.headerCount', { count: savedDraftCount })}
              </span>
            )}

            {/* Quick Task Create Button (hidden below lg where MobileBottomNav provides + New) */}
            {canQuickCreate && onQuickCreate && (
              <button
                type="button"
                aria-label={t('p13.quickCreate.title')}
                title={t('p13.quickCreate.title')}
                onClick={() => {
                  closePopovers();
                  onQuickCreate();
                }}
                className="hidden h-10 w-10 shrink-0 items-center justify-center gap-1 rounded-lg bg-brand-green text-xs font-semibold text-white transition-colors hover:bg-dusad-green-700 lg:inline-flex 2xl:w-auto 2xl:px-3"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="hidden 2xl:inline">{t('p13.quickCreate.shortBtn')}</span>
              </button>
            )}

            {/* Intelligence & Operations Hub */}
            {onOpenOperationsHub && (
              <button
                type="button"
                aria-label={t('p14.hub.title')}
                title={t('p14.hub.title')}
                onClick={() => {
                  closePopovers();
                  onOpenOperationsHub();
                }}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-sage-500 bg-white text-xs font-semibold text-dusad-green-700 transition-colors hover:bg-brand-green-soft sm:h-10 sm:w-10 2xl:w-auto 2xl:px-3"
              >
                <CalendarRange className="h-4 w-4" aria-hidden="true" />
                <span className="hidden 2xl:inline">{t('p14.hub.openBtn')}</span>
              </button>
            )}

            {/* PWA Install Button (desktop; also inside profile menu) */}
            <div className="hidden lg:inline-flex">
              <PWAInstallButton variant="header" />
            </div>

            {/* Dark / Light Theme Toggle */}
            <ThemeToggle variant="light" compact />

            {/* Always-Visible EN | हिंदी Switcher (sm+; inside profile menu on phones) */}
            <div className="hidden sm:inline-flex">
              <LanguageSwitcher variant="light" size="sm" showIcon={false} />
            </div>

            {/* Current Date */}
            <span className="hidden whitespace-nowrap rounded-lg border border-sage-300 bg-sage-100 px-2.5 py-1.5 font-mono text-[11px] font-medium tabular-nums text-sage-800 2xl:inline">
              {formattedDate}
            </span>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label={
                  unreadNotificationCount > 0
                    ? t('shell.notificationsUnreadAria', { count: unreadNotificationCount })
                    : t('shell.notifications')
                }
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                  setSearchFocused(false);
                }}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sage-500 bg-white text-sage-800 transition-colors hover:bg-sage-100 sm:h-10 sm:w-10"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-status-danger px-1 font-mono text-[10px] font-semibold leading-4 tabular-nums text-white ring-2 ring-white">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="anim-dropdown-enter fixed left-3 right-3 top-[4.25rem] z-40 overflow-hidden rounded-xl border border-sage-500 bg-white shadow-[var(--shadow-popover)] sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-80">
                  <div className="flex items-center justify-between gap-2 border-b border-sage-300 bg-sage-100/70 px-4 py-3">
                    <p className="text-sm font-semibold text-sage-900">
                      {t('shell.notifications')}
                      {unreadNotificationCount > 0 && (
                        <span className="ml-1.5 font-mono text-xs font-medium tabular-nums text-status-danger">
                          ({unreadNotificationCount})
                        </span>
                      )}
                    </p>
                    {unreadNotificationCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        className="text-[11px] font-semibold text-brand-green hover:underline"
                      >
                        {t('shell.markAllRead')}
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-sage-700">
                      {t('shell.noNotifications')}
                    </p>
                  ) : (
                    <ul className="max-h-72 divide-y divide-sage-300 overflow-y-auto">
                      {notifications.slice(0, 5).map((item) => (
                        <li
                          key={item.id}
                          className={`px-4 py-3 ${
                            item.read ? 'bg-white' : 'bg-dusad-green-100/55'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] font-semibold text-sage-900">
                              {item.category}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-sage-700">
                              {item.createdAt}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs leading-snug text-sage-800">
                            {item.message}
                          </p>
                          <div className="mt-1.5 flex items-center gap-3">
                            {item.taskId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNotificationsOpen(false);
                                  onOpenNotificationTask(item);
                                }}
                                className="text-[11px] font-semibold text-brand-green hover:underline"
                              >
                                {t('shell.openTask', { taskId: item.taskId })}
                              </button>
                            )}
                            {!item.read && (
                              <button
                                type="button"
                                onClick={() => onMarkNotificationRead(item.id, true)}
                                className="text-[11px] font-medium text-sage-700 hover:text-sage-900"
                              >
                                {t('shell.markRead')}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="border-t border-sage-300 bg-sage-100/70 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectRoute('comm-notifications', 'communication')}
                      className="text-xs font-semibold text-brand-green hover:underline"
                    >
                      {t('shell.openNotificationsCentre')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile & Demo Role Switcher */}
            <div className="relative">
              <button
                type="button"
                aria-label={t('shell.profileMenuAria')}
                aria-expanded={profileMenuOpen}
                onClick={() => {
                  setProfileMenuOpen((prev) => !prev);
                  setNotificationsOpen(false);
                  setSearchFocused(false);
                }}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-sage-500 bg-white px-1 text-left transition-colors hover:bg-sage-100 sm:h-10 sm:gap-2 sm:px-2.5"
              >
                <span className="bg-grad-primary inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-display text-[11px] font-semibold text-white">
                  {currentUser.initials}
                </span>
                <span className="hidden min-w-0 xl:block">
                  <span className="block max-w-36 truncate text-xs font-semibold text-sage-900 2xl:max-w-44">
                    {currentUser.name}
                  </span>
                  <span className="block max-w-36 truncate text-[11px] text-sage-700 2xl:max-w-44">
                    {currentRoleLabel}
                  </span>
                </span>
                <ChevronDown
                  className={`hidden h-3.5 w-3.5 shrink-0 text-sage-700 transition-transform duration-150 sm:block ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {profileMenuOpen && (
                <div className="anim-dropdown-enter fixed left-3 right-3 top-[4.25rem] z-40 overflow-hidden rounded-xl border border-sage-500 bg-white shadow-[var(--shadow-popover)] sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-72">
                  <div className="border-b border-sage-300 bg-sage-100/70 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-sage-900">
                      {currentUser.name}
                    </p>
                    <p className="truncate text-xs text-sage-700">{currentUser.email}</p>
                    <p className="mt-1 text-[11px] font-semibold text-dusad-green-700">
                      {supabaseEnabled
                        ? currentRoleLabel
                        : t('shell.demoRoleLabel', { role: currentRoleLabel })}
                    </p>
                  </div>

                  {/* Language Switcher & Theme inside Profile Menu */}
                  <div className="flex items-center justify-between gap-2 border-b border-sage-300 px-4 py-2.5">
                    <span className="text-[11px] font-semibold text-sage-700">
                      {t('language.switcherLabel')}
                    </span>
                    <LanguageSwitcher variant="light" size="sm" />
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-sage-300 px-4 py-2">
                    <span className="text-[11px] font-semibold text-sage-700">
                      {t('theme.appearanceLabel')}
                    </span>
                    <ThemeToggle variant="light" />
                  </div>
                  <div className="flex items-center justify-between gap-2 border-b border-sage-300 px-4 py-2">
                    <span className="text-[11px] font-semibold text-sage-700">
                      {t('menuMode.label')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMenuMode((prev) => toggleMenuMode(prev))}
                      className="rounded-md border border-sage-400 bg-sage-100 px-2.5 py-1 text-[11px] font-semibold text-sage-900 transition-colors hover:border-brand-green hover:text-brand-green"
                    >
                      {menuMode === 'simple' ? t('menuMode.simpleTag') : t('menuMode.fullTag')}
                    </button>
                  </div>

                  {/* Account Actions */}
                  <div className="p-1.5">
                    <PWAInstallButton variant="menu" />
                    {onOpenOperationsHub && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenOperationsHub();
                        }}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-dusad-green-700 transition-colors hover:bg-brand-green-soft sm:hidden"
                      >
                        <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('p14.hub.title')}</span>
                      </button>
                    )}
                    {onOpenPreferences && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenPreferences();
                        }}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-sage-800 transition-colors hover:bg-sage-100"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                        <span>{t('p15.prefs.menuItem')}</span>
                      </button>
                    )}
                    {onOpenShortcuts && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenShortcuts();
                        }}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-sage-800 transition-colors hover:bg-sage-100"
                      >
                        <Keyboard className="h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                        <span>{t('p15.shortcuts.title')}</span>
                      </button>
                    )}
                    {onOpenChangePassword && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenChangePassword();
                        }}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-sage-800 transition-colors hover:bg-sage-100"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                        <span>{t('companyAuth.changePasswordTitle')}</span>
                      </button>
                    )}
                    {visibleGroups.some((g) => g.id === 'administration') && (
                      <button
                        type="button"
                        onClick={() => handleSelectRoute('admin-settings', 'administration')}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-sage-800 transition-colors hover:bg-sage-100"
                      >
                        <Settings className="h-3.5 w-3.5 text-sage-700" aria-hidden="true" />
                        <span>{t('shell.profileAndSettings')}</span>
                      </button>
                    )}
                    {!supabaseEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onSimulateSessionExpiry();
                        }}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-brand-orange-text transition-colors hover:bg-brand-orange-soft"
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('shell.simulateSessionExpiry')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSignOut();
                      }}
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-status-danger transition-colors hover:bg-status-danger/8"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('shell.signOut')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Search Bar */}
        <div
          className={`no-print relative border-b border-sage-500 bg-white px-4 py-2 md:hidden ${
            searchFocused && searchQuery.trim().length > 0 ? 'z-30' : 'z-10'
          }`}
        >
          <div className="relative">
            <label htmlFor="mobile-nav-search" className="sr-only">
              {t('shell.searchLabel')}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              id="mobile-nav-search"
              type="search"
              value={searchQuery}
              onFocus={() => {
                setSearchFocused(true);
                setNotificationsOpen(false);
                setProfileMenuOpen(false);
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('shell.searchPlaceholder')}
              className="h-9 w-full rounded-lg border border-sage-500 bg-sage-100 pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/80 focus:border-brand-green focus:bg-white focus:ring-2 focus:ring-brand-green/20 focus-visible:outline-none"
            />
            {searchFocused && searchQuery.trim().length > 0 && (
              <div
                role="region"
                aria-label={t('shell.searchResultsAria')}
                className="anim-dropdown-enter absolute left-0 right-0 top-10 z-30 overflow-hidden rounded-xl border border-sage-500 bg-white shadow-[var(--shadow-popover)]"
              >
                {totalSearchHits === 0 ? (
                  <p className="px-4 py-3 text-xs text-sage-700">
                    {t('shell.searchEmptyMobile', { query: searchQuery.trim() })}
                  </p>
                ) : (
                  <div className="max-h-72 divide-y divide-sage-300 overflow-y-auto">
                    {globalResults.tasks.length > 0 && (
                      <div>
                        <p className="bg-sage-100/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                          {t('p13.search.tasks')}
                        </p>
                        <ul className="divide-y divide-sage-200">
                          {globalResults.tasks.map((tk) => (
                            <li key={tk.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenSearchTask?.(tk);
                                  setSearchQuery('');
                                  setSearchFocused(false);
                                }}
                                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-sage-900 hover:bg-sage-100"
                              >
                                <span className="truncate font-medium">
                                  <span className="mr-1 font-mono font-semibold text-dusad-green-700">
                                    {tk.id}
                                  </span>
                                  {tk.title}
                                </span>
                                <span className="shrink-0 text-[10px] text-sage-600">
                                  {tk.status}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {globalResults.employees.length > 0 && (
                      <div>
                        <p className="bg-sage-100/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                          {t('p13.search.employees')}
                        </p>
                        <ul className="divide-y divide-sage-200">
                          {globalResults.employees.map((emp) => (
                            <li key={emp.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (onOpenSearchEmployee) onOpenSearchEmployee(emp);
                                  else handleSelectRoute('org-employees', 'organisation');
                                  setSearchQuery('');
                                  setSearchFocused(false);
                                }}
                                className="flex w-full flex-col items-start px-3 py-2 text-left text-xs text-sage-900 hover:bg-sage-100"
                              >
                                <span className="font-medium">{emp.name}</span>
                                <span className="text-[10px] text-sage-600">{emp.designation}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {globalResults.departments.length > 0 && (
                      <div>
                        <p className="bg-sage-100/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                          {t('p13.search.departments')}
                        </p>
                        <ul className="divide-y divide-sage-200">
                          {globalResults.departments.map((dept) => (
                            <li key={dept.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (onOpenSearchDepartment) onOpenSearchDepartment(dept);
                                  else handleSelectRoute('org-departments', 'organisation');
                                  setSearchQuery('');
                                  setSearchFocused(false);
                                }}
                                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-sage-900 hover:bg-sage-100"
                              >
                                <span className="truncate">{dept.name}</span>
                                <span className="shrink-0 text-[10px] text-sage-600">
                                  {dept.active ? t('shell.deptActive') : t('shell.deptRestricted')}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {searchResults.length > 0 && (
                      <div>
                        <p className="bg-sage-100/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-sage-700">
                          {t('p13.search.screens')}
                        </p>
                        <ul className="divide-y divide-sage-200">
                        {searchResults.map(({ group, item }) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => handleSelectRoute(item.id, group.id)}
                              className="flex w-full flex-col items-start px-3 py-2 text-left transition-colors hover:bg-sage-100"
                            >
                              <span className="text-xs font-semibold text-sage-900">
                                {getNavItemLabel(language, item)}
                              </span>
                              <span className="text-[10px] text-sage-700">
                                {getNavGroupLabel(language, group)}
                              </span>
                            </button>
                          </li>
                        ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Workspace Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 focus:outline-none sm:px-6 lg:pb-8 lg:pt-8 print:max-w-none print:p-0"
        >
          <div key={activeItem.id} className="anim-page-enter">
            {children}
          </div>
        </main>
      </div>
      <MobileBottomNav
        role={currentUser.role}
        activeRouteId={activeItem.id}
        approvalBadgeCount={approvalNavBadge}
        canCreateTask={canQuickCreate}
        onNavigate={(routeId) => {
          const found = visibleGroups.find((g) => g.items.some((i) => i.id === routeId));
          handleSelectRoute(routeId, found?.id ?? activeGroup.id);
        }}
        onOpenMenu={() => {
          closePopovers();
          setMobileMenuOpen(true);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
