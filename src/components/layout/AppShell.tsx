import { useState, type ReactNode } from 'react';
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
  Layers,
  LayoutDashboard,
  ListFilter,
  LogOut,
  Menu,
  MessageSquare,
  Paperclip,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { DEMO_USERS } from '../../constants/demoUsers';
import type {
  DemoUser,
  NavGroupConfig,
  NavSubItemConfig,
  NotificationRecord,
} from '../../types/domain';
import { formatHeaderDate, searchNavigation } from '../../utils/navigation';
import { CompanyLogo } from '../ui/CompanyLogo';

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
  notifications: NotificationRecord[];
  unreadNotificationCount: number;
  onNavigate: (routeId: string) => void;
  onOpenNotificationTask: (notification: NotificationRecord) => void;
  onMarkNotificationRead: (notificationId: string, read: boolean) => void;
  onMarkAllNotificationsRead: () => void;
  onSwitchUser: (user: DemoUser) => void;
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
  notifications,
  unreadNotificationCount,
  onNavigate,
  onOpenNotificationTask,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onSwitchUser,
  onSignOut,
  onSimulateSessionExpiry,
  onOpenFoundation,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedGroupIds, setExpandedGroupIds] = useState<string[]>([activeGroup.id]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const searchResults = searchNavigation(visibleGroups, searchQuery);
  const formattedDate = formatHeaderDate(new Date());

  function toggleGroup(groupId: string) {
    setExpandedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  }

  function handleSelectRoute(routeId: string, groupId: string) {
    onNavigate(routeId);
    setMobileMenuOpen(false);
    setSearchQuery('');
    setSearchFocused(false);
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    setExpandedGroupIds((prev) => (prev.includes(groupId) ? prev : [...prev, groupId]));
  }

  function closePopovers() {
    setNotificationsOpen(false);
    setProfileMenuOpen(false);
    setSearchFocused(false);
  }

  const hasOpenPopover = notificationsOpen || profileMenuOpen || (searchFocused && searchQuery.trim().length > 0);

  return (
    <div className="flex min-h-screen bg-charcoal-50 text-charcoal-900 print:bg-white">
      {/* Click-outside backdrop for header popovers */}
      {hasOpenPopover && (
        <button
          type="button"
          aria-label="Close open menu"
          onClick={closePopovers}
          className="fixed inset-0 z-20 cursor-default bg-transparent"
        />
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-charcoal-950/60 lg:hidden"
        />
      )}

      {/* Persistent Left Sidebar */}
      <aside
        aria-label="Main navigation"
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-charcoal-900 text-white transition-transform duration-200 lg:static lg:w-64 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
          <button
            type="button"
            onClick={() => handleSelectRoute(visibleGroups[0].items[0].id, visibleGroups[0].id)}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <CompanyLogo size="sm" />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold tracking-wide text-white">
                {APP_NAME}
              </p>
              <p className="truncate text-[11px] text-charcoal-300">Demo Mode</p>
            </div>
          </button>
          <button
            type="button"
            aria-label="Close navigation drawer"
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-charcoal-300 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable 13-Group Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="flex flex-col gap-1">
            {visibleGroups.map((group) => {
              const Icon = ICON_MAP[group.iconName];
              const isExpanded =
                expandedGroupIds.includes(group.id) || group.id === activeGroup.id;
              const isGroupActive = group.id === activeGroup.id;

              return (
                <div key={group.id} className="flex flex-col">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleGroup(group.id)}
                    className={`flex min-h-9 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-medium transition-colors ${
                      isGroupActive
                        ? 'text-white'
                        : 'text-charcoal-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isGroupActive ? 'text-brand-gold' : 'text-charcoal-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{group.label}</span>
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-charcoal-400" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-charcoal-400" aria-hidden="true" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="ml-6 mt-0.5 flex flex-col gap-0.5 border-l border-white/10 pl-2.5 pb-1.5">
                      {group.items.map((item) => {
                        const isActive = item.id === activeItem.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => handleSelectRoute(item.id, group.id)}
                            className={`flex min-h-8 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isActive
                                ? 'bg-charcoal-800 font-semibold text-white ring-1 ring-brand-gold/40'
                                : 'text-charcoal-300 hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            <span className="truncate">{item.label}</span>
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
        <div className="border-t border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={onOpenFoundation}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-charcoal-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-brand-gold" aria-hidden="true" />
            <span className="truncate">Phase F1 Foundation</span>
          </button>
          <p className="mt-2 truncate px-2 text-[11px] text-charcoal-400">
            {COMPANY_NAME}
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-charcoal-100 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-50 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-[11px] text-charcoal-500 sm:flex">
                <button
                  type="button"
                  onClick={() => handleSelectRoute(activeGroup.items[0].id, activeGroup.id)}
                  className="hover:text-charcoal-900"
                >
                  {activeGroup.label}
                </button>
                <span aria-hidden="true">/</span>
                <span className="truncate text-charcoal-700">{activeItem.label}</span>
              </nav>
              <h1 className="truncate font-display text-base font-semibold text-charcoal-900 sm:text-lg">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <label htmlFor="global-nav-search" className="sr-only">
                Search screens and modules
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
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
                placeholder="Search screens..."
                className="h-9 w-52 rounded-lg border border-charcoal-200 bg-charcoal-50 pl-9 pr-3 text-xs text-charcoal-900 placeholder:text-charcoal-400 transition-colors focus:border-brand-green focus:bg-white lg:w-64"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div
                  role="listbox"
                  aria-label="Navigation search results"
                  className="absolute right-0 top-11 z-30 w-80 overflow-hidden rounded-xl border border-charcoal-200 bg-white shadow-lg"
                >
                  {searchResults.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-charcoal-500">
                      No screens match &ldquo;{searchQuery.trim()}&rdquo; for your role.
                    </p>
                  ) : (
                    <ul className="max-h-72 divide-y divide-charcoal-100 overflow-y-auto">
                      {searchResults.map(({ group, item }) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectRoute(item.id, group.id)}
                            className="flex w-full flex-col items-start px-4 py-2.5 text-left hover:bg-charcoal-50"
                          >
                            <span className="text-xs font-semibold text-charcoal-900">
                              {item.label}
                            </span>
                            <span className="mt-0.5 text-[11px] text-charcoal-500">
                              {group.label} · Phase {item.phase}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Current Date */}
            <span className="hidden whitespace-nowrap font-mono text-xs tabular-nums text-charcoal-500 xl:inline">
              {formattedDate}
            </span>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label={
                  unreadNotificationCount > 0
                    ? `Notifications (${unreadNotificationCount} unread)`
                    : 'Notifications'
                }
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                  setSearchFocused(false);
                }}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-50"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-status-danger px-1 font-mono text-[10px] font-semibold leading-4 tabular-nums text-white ring-2 ring-white">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-40 w-80 overflow-hidden rounded-xl border border-charcoal-200 bg-white shadow-lg">
                  <div className="flex items-center justify-between gap-2 border-b border-charcoal-100 px-4 py-3">
                    <p className="text-sm font-semibold text-charcoal-900">
                      Notifications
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
                        Mark all read
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-charcoal-500">
                      No in-session alerts for your demo account yet.
                    </p>
                  ) : (
                    <ul className="max-h-72 divide-y divide-charcoal-100 overflow-y-auto">
                      {notifications.slice(0, 5).map((item) => (
                        <li
                          key={item.id}
                          className={`px-4 py-3 ${
                            item.read ? 'bg-white' : 'bg-brand-green-soft/35'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] font-semibold text-charcoal-800">
                              {item.category}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-charcoal-400">
                              {item.createdAt}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs leading-snug text-charcoal-600">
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
                                Open {item.taskId}
                              </button>
                            )}
                            {!item.read && (
                              <button
                                type="button"
                                onClick={() => onMarkNotificationRead(item.id, true)}
                                className="text-[11px] font-medium text-charcoal-500 hover:text-charcoal-900"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="border-t border-charcoal-100 bg-charcoal-50/70 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectRoute('comm-notifications', 'communication')}
                      className="text-xs font-semibold text-brand-green hover:underline"
                    >
                      Open Notifications Centre
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile & Demo Role Switcher */}
            <div className="relative">
              <button
                type="button"
                aria-label="User profile and role menu"
                aria-expanded={profileMenuOpen}
                onClick={() => {
                  setProfileMenuOpen((prev) => !prev);
                  setNotificationsOpen(false);
                  setSearchFocused(false);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-charcoal-200 bg-white px-2.5 text-left hover:bg-charcoal-50"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-charcoal-900 font-display text-[11px] font-semibold text-white">
                  {currentUser.initials}
                </span>
                <span className="hidden min-w-0 sm:block">
                  <span className="block max-w-32 truncate text-xs font-semibold text-charcoal-900">
                    {currentUser.name}
                  </span>
                  <span className="block max-w-32 truncate text-[11px] text-charcoal-500">
                    {currentUser.roleLabel}
                  </span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-charcoal-400" aria-hidden="true" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 top-12 z-40 w-72 overflow-hidden rounded-xl border border-charcoal-200 bg-white shadow-lg">
                  <div className="border-b border-charcoal-100 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-charcoal-900">
                      {currentUser.name}
                    </p>
                    <p className="truncate text-xs text-charcoal-500">{currentUser.email}</p>
                    <p className="mt-1 text-[11px] font-medium text-brand-gold-text">
                      Demo Role: {currentUser.roleLabel}
                    </p>
                  </div>

                  {/* Quick Role Switcher */}
                  <div className="border-b border-charcoal-100 px-3 py-2">
                    <p className="px-1 pb-1.5 text-[11px] font-semibold text-charcoal-500">
                      Switch Demonstration Role
                    </p>
                    <div className="flex flex-col gap-0.5">
                      {DEMO_USERS.map((demoUser) => {
                        const isCurrent = demoUser.id === currentUser.id;
                        return (
                          <button
                            key={demoUser.id}
                            type="button"
                            onClick={() => {
                              onSwitchUser(demoUser);
                              setProfileMenuOpen(false);
                            }}
                            className={`flex items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                              isCurrent
                                ? 'bg-brand-green-soft font-semibold text-brand-green-text'
                                : 'text-charcoal-700 hover:bg-charcoal-50'
                            }`}
                          >
                            <span className="truncate">{demoUser.roleLabel}</span>
                            {isCurrent && (
                              <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Account Actions */}
                  <div className="p-1.5">
                    {visibleGroups.some((g) => g.id === 'administration') && (
                      <button
                        type="button"
                        onClick={() => handleSelectRoute('admin-settings', 'administration')}
                        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-charcoal-700 hover:bg-charcoal-50"
                      >
                        <Settings className="h-3.5 w-3.5 text-charcoal-400" aria-hidden="true" />
                        <span>Profile &amp; Settings</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSimulateSessionExpiry();
                      }}
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-status-warning hover:bg-amber-50"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Simulate Session Expiry</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSignOut();
                      }}
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-status-danger hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Search Bar */}
        <div className="no-print relative z-10 border-b border-charcoal-100 bg-white px-4 py-2 md:hidden">
          <div className="relative">
            <label htmlFor="mobile-nav-search" className="sr-only">
              Search screens and modules
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400"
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
              placeholder="Search screens..."
              className="h-9 w-full rounded-lg border border-charcoal-200 bg-charcoal-50 pl-9 pr-3 text-xs text-charcoal-900 placeholder:text-charcoal-400 focus:border-brand-green focus:bg-white"
            />
            {searchFocused && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-10 z-30 overflow-hidden rounded-xl border border-charcoal-200 bg-white shadow-lg">
                {searchResults.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-charcoal-500">
                    No screens match &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-charcoal-100 overflow-y-auto">
                    {searchResults.map(({ group, item }) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectRoute(item.id, group.id)}
                          className="flex w-full flex-col items-start px-4 py-2.5 text-left hover:bg-charcoal-50"
                        >
                          <span className="text-xs font-semibold text-charcoal-900">
                            {item.label}
                          </span>
                          <span className="text-[11px] text-charcoal-500">
                            {group.label} · Phase {item.phase}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Workspace Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
