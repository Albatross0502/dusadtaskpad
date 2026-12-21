import type { DemoDataset, DemoUser } from '../../types/domain';
import { findEmployeeByDemoUserId } from '../../utils/dashboard';
import { DirectorDashboard } from './DirectorDashboard';
import { AdminDashboard } from './AdminDashboard';
import { DepartmentManagerDashboard } from './DepartmentManagerDashboard';
import { TeamLeaderDashboard } from './TeamLeaderDashboard';
import { EmployeeDashboard } from './EmployeeDashboard';

interface DashboardRouterProps {
  routeId: string;
  currentUser: DemoUser;
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
}

export function DashboardRouter({
  routeId,
  currentUser,
  dataset,
  todayIso,
  onNavigate,
}: DashboardRouterProps) {
  const activeEmployee = findEmployeeByDemoUserId(dataset, currentUser.id);

  if (routeId === 'dashboard-company') {
    if (currentUser.role === 'super_admin') {
      return (
        <AdminDashboard
          dataset={dataset}
          todayIso={todayIso}
          onNavigate={onNavigate}
        />
      );
    }
    return (
      <DirectorDashboard
        dataset={dataset}
        todayIso={todayIso}
        onNavigate={onNavigate}
      />
    );
  }

  if (routeId === 'dashboard-department') {
    if (currentUser.role === 'team_leader') {
      return (
        <TeamLeaderDashboard
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          onNavigate={onNavigate}
        />
      );
    }
    const allowSwitch =
      currentUser.role === 'director' ||
      currentUser.role === 'super_admin' ||
      currentUser.role === 'reviewer';
    return (
      <DepartmentManagerDashboard
        dataset={dataset}
        activeEmployee={activeEmployee}
        allowDepartmentSwitch={allowSwitch}
        todayIso={todayIso}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <EmployeeDashboard
      dataset={dataset}
      activeEmployee={activeEmployee}
      todayIso={todayIso}
      onNavigate={onNavigate}
    />
  );
}
