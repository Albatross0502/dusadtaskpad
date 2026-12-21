import type { DemoUser, UserRole } from '../types/domain';

export const DEMO_PASSWORD = 'demo123';

/**
 * Fictional demonstration accounts for testing all 6 roles in the frontend.
 * These are NOT real company employee records and NOT secure authentication.
 */
export const DEMO_USERS: DemoUser[] = [
  {
    id: 'demo-director',
    name: 'Rajesh Sharma (Demo)',
    email: 'director@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'director',
    roleLabel: 'Director',
    department: 'Director / Company Management',
    designation: 'Managing Director (Sample)',
    initials: 'RS',
  },
  {
    id: 'demo-admin',
    name: 'Neha Verma (Demo)',
    email: 'admin@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'super_admin',
    roleLabel: 'Super Administrator',
    department: 'Admin',
    designation: 'System Administrator (Sample)',
    initials: 'NV',
  },
  {
    id: 'demo-manager',
    name: 'Amit Kulkarni (Demo)',
    email: 'manager@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'department_manager',
    roleLabel: 'Department Manager',
    department: 'Accounts',
    designation: 'Accounts Manager (Sample)',
    initials: 'AK',
  },
  {
    id: 'demo-tl',
    name: 'Priya Nair (Demo)',
    email: 'tl@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'team_leader',
    roleLabel: 'Team Leader',
    department: 'Production',
    designation: 'Shift Supervisor (Sample)',
    initials: 'PN',
  },
  {
    id: 'demo-employee',
    name: 'Suresh Yadav (Demo)',
    email: 'employee@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'employee',
    roleLabel: 'Employee',
    department: 'Quality',
    designation: 'Quality Executive (Sample)',
    initials: 'SY',
  },
  {
    id: 'demo-reviewer',
    name: 'Kavita Joshi (Demo)',
    email: 'reviewer@dusad-demo.local',
    password: DEMO_PASSWORD,
    role: 'reviewer',
    roleLabel: 'Authorised Reviewer',
    department: 'Management',
    designation: 'Compliance Reviewer (Sample)',
    initials: 'KJ',
  },
];

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  director: 'Director',
  super_admin: 'Administrator',
  department_manager: 'Dept. Manager',
  team_leader: 'Team Leader',
  employee: 'Employee',
  reviewer: 'Reviewer',
};
