import type { DemoDataset, DemoUser, TaskRecord } from '../../types/domain';
import { findEmployeeByDemoUserId } from '../../utils/dashboard';
import { DirectorDashboard } from './DirectorDashboard';
import { AdminDashboard } from './AdminDashboard';
import { DepartmentManagerDashboard } from './DepartmentManagerDashboard';
import { TeamLeaderDashboard } from './TeamLeaderDashboard';
import { EmployeeDashboard } from './EmployeeDashboard';
import { ReviewerDashboard } from './ReviewerDashboard';

interface DashboardRouterProps {
  routeId: string;
  currentUser: DemoUser;
  dataset: DemoDataset;
  todayIso: string;
  onNavigate: (routeId: string) => void;
  onViewTask: (task: TaskRecord) => void;
}

export function DashboardRouter({
  routeId,
  currentUser,
  dataset,
  todayIso,
  onNavigate,
  onViewTask,
}: DashboardRouterProps) {
  const activeEmployee = findEmployeeByDemoUserId(dataset, currentUser.id);

  if (routeId === 'dashboard-company') {
    if (currentUser.role === 'super_admin') {
      return (
        <AdminDashboard
          key={currentUser.id}
          dataset={dataset}
          todayIso={todayIso}
          onNavigate={onNavigate}
        />
      );
    }
    return (
      <DirectorDashboard
        key={currentUser.id}
        dataset={dataset}
        todayIso={todayIso}
        onNavigate={onNavigate}
        onViewTask={onViewTask}
      />
    );
  }

  if (routeId === 'dashboard-department') {
    if (currentUser.role === 'team_leader') {
      return (
        <TeamLeaderDashboard
          key={currentUser.id}
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          onNavigate={onNavigate}
          onViewTask={onViewTask}
        />
      );
    }
    if (currentUser.role === 'reviewer') {
      return (
        <ReviewerDashboard
          key={currentUser.id}
          dataset={dataset}
          activeEmployee={activeEmployee}
          todayIso={todayIso}
          onNavigate={onNavigate}
          onViewTask={onViewTask}
        />
      );
    }
    const allowSwitch =
      currentUser.role === 'director' || currentUser.role === 'super_admin';
    return (
      <DepartmentManagerDashboard
        key={currentUser.id}
        dataset={dataset}
        activeEmployee={activeEmployee}
        allowDepartmentSwitch={allowSwitch}
        todayIso={todayIso}
        onNavigate={onNavigate}
        onViewTask={onViewTask}
      />
    );
  }

  return (
    <EmployeeDashboard
      key={currentUser.id}
      dataset={dataset}
      activeEmployee={activeEmployee}
      todayIso={todayIso}
      onNavigate={onNavigate}
      onViewTask={onViewTask}
    />
  );
}
