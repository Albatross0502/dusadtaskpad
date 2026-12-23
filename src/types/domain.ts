/**
 * DUSAD TASKPAD — Core Domain Type Definitions
 * Frontend-only demonstration data contract designed so the browser-side
 * storage layer can later be replaced by a backend without rewriting UI screens.
 */

export type UserRole =
  | 'director'
  | 'super_admin'
  | 'department_manager'
  | 'team_leader'
  | 'employee'
  | 'reviewer';

export type TaskCategory = 'Daily' | 'Weekly' | 'Monthly' | 'Other';

export type TaskPriority = 'High' | 'Medium' | 'Low';

export type TaskStatus =
  | 'Assigned'
  | 'Not Started'
  | 'In Progress'
  | 'Under Review'
  | 'Changes Requested'
  | 'On Hold'
  | 'Closed But Incomplete'
  | 'Completed';

export type RecurrenceFrequency = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';

export type AssignmentModel = 'single' | 'shared' | 'individual';

export type PhaseStatus = 'complete' | 'queued';

export type AuditStatus = 'Present' | 'Missing' | 'Planned';

export interface ProjectFileAuditItem {
  path: string;
  category: 'Config' | 'Entry' | 'Source' | 'Asset' | 'Reference';
  status: AuditStatus;
  notes: string;
}

export interface ModuleAuditItem {
  id: string;
  group: string;
  subItems: string[];
  targetPhase: string;
  currentState: 'Missing' | 'Foundation Ready';
  backendLimitation: string;
}

export interface PhaseDefinition {
  id: string;
  code: string;
  title: string;
  objective: string;
  deliverables: string[];
  status: PhaseStatus;
}

export interface ColorTokenSpec {
  name: string;
  variable: string;
  hex: string;
  usage: string;
  textColor: string;
}

export interface DepartmentBlueprint {
  name: string;
  subDepartments: string[];
}

export interface RoleSimulationSpec {
  role: UserRole;
  label: string;
  primaryDashboard: string;
  scopeNote: string;
}

/* Phase F2 — Auth & Navigation Shell Types */

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  roleLabel: string;
  department: string;
  designation: string;
  initials: string;
}

export interface NavSubItemConfig {
  id: string;
  label: string;
  phase: string;
  description: string;
  allowedRoles?: UserRole[];
}

export interface NavGroupConfig {
  id: string;
  label: string;
  iconName:
    | 'LayoutDashboard'
    | 'CheckSquare'
    | 'ListFilter'
    | 'CalendarRange'
    | 'ClipboardCheck'
    | 'BarChart3'
    | 'Building2'
    | 'MessageSquare'
    | 'Paperclip'
    | 'FileSpreadsheet'
    | 'History'
    | 'ShieldCheck'
    | 'HardDrive';
  allowedRoles?: UserRole[];
  items: NavSubItemConfig[];
}

export interface SessionRecord {
  userId: string;
  rememberMe: boolean;
  signedInAt: string;
}

/* Phase F3 — Single-Source Browser Data Layer Types */

export interface DepartmentRecord {
  id: string;
  name: string;
  subDepartments: string[];
  subDepartmentRecords?: SubDepartmentRecord[];
  active: boolean;
  restrictedAt?: string;
  restrictedById?: string;
  isLegacyDemo?: boolean;
  managerId: string;
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  departmentId: string;
  subDepartment?: string;
  designation: string;
  role: UserRole;
  managerId: string | null;
  teamLeaderId: string | null;
  active: boolean;
  linkedDemoUserId?: string;
}

export interface TaskAttachmentMeta {
  name: string;
  sizeBytes: number;
  mimeType: string;
}

export interface TaskAttachmentRecord extends TaskAttachmentMeta {
  id: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedAt: string;
  dataUrl?: string; // Present for small files cached safely in LocalStorage
  storageKind?: 'localstorage' | 'indexeddb' | 'metadata';
  previewNote?: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment?: string;
  category: TaskCategory;
  taskType?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignmentModel: AssignmentModel;
  creatorId: string;
  assigneeId: string;
  additionalAssigneeIds: string[];
  reviewerId: string;
  approvalChain?: string[];
  recurrenceFrequency?: 'None' | RecurrenceFrequency;
  requiredEvidence?: string;
  attachmentMeta?: TaskAttachmentMeta | null;
  attachments?: TaskAttachmentRecord[];
  notes?: string;
  startDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:mm
  submittedAt?: string;
  completedAt?: string;
  verifiedApproved: boolean;
  progressPercent: number;
  returnReason?: string;
  closedIncomplete?: boolean;
  rejectedReason?: string;
  rejectedAt?: string;
  rejectedById?: string;
  closedById?: string | null;
  closedByName?: string;
  closedDate?: string; // YYYY-MM-DD
  closedTime?: string; // HH:mm
  closureStatus?: TaskClosureStatus;
  closureReason?: string;
  closureHistory?: TaskClosureEvent[];
  editHistory?: TaskFieldChangeEvent[];
  recurringTemplateId?: string;
}

export interface RecurringTemplateRecord {
  id: string;
  title: string;
  departmentId: string;
  subDepartment?: string;
  assigneeId: string;
  category: TaskCategory;
  frequency: RecurrenceFrequency;
  nextOccurrence: string;
  dueTime: string;
  active: boolean;
}

export interface TaskCommentRecord {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  taskId?: string;
  actorId: string;
  actorName: string;
  departmentId?: string;
  action: string;
  detail: string;
  timestamp: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  category: string;
  message: string;
  taskId?: string;
  read: boolean;
  createdAt: string;
}

export type LinkedDocumentCategory =
  | 'SOP / Guideline'
  | 'GST / Accounts'
  | 'Compliance'
  | 'Quality Report'
  | 'External Sheet'
  | 'Other';

export interface LinkedDocumentRecord {
  id: string;
  taskId: string;
  title: string;
  url: string;
  category: LinkedDocumentCategory;
  note?: string;
  addedById: string;
  addedByName: string;
  createdAt: string;
}

export interface DemoDataset {
  departments: DepartmentRecord[];
  employees: EmployeeRecord[];
  tasks: TaskRecord[];
  recurringTemplates: RecurringTemplateRecord[];
  comments: TaskCommentRecord[];
  activities: ActivityLogRecord[];
  notifications: NotificationRecord[];
  linkedDocuments?: LinkedDocumentRecord[];
}

export type DateRangeFilter = 'all' | 'today' | 'next_7_days' | 'overdue' | 'this_month';

export interface DashboardFilters {
  departmentId: string;
  employeeId: string;
  category: 'All' | TaskCategory;
  dateRange: DateRangeFilter;
}

/* Super Master Foundation Contracts (Additive & Backward-Compatible) */

export type LanguageCode = 'en' | 'hi';

export type NotificationChannel = 'in_app' | 'gmail' | 'whatsapp';

export type TaskClosureStatus = 'Completed' | 'Closed But Incomplete';

export interface SubDepartmentRecord {
  id: string;
  name: string;
  active: boolean;
  restrictedAt?: string;
  restrictedById?: string;
}

export interface TaskClosureEvent {
  id: string;
  closedById: string | null;
  closedByName: string;
  closedDate: string; // YYYY-MM-DD
  closedTime: string; // HH:mm
  closureStatus: TaskClosureStatus;
  closureReason?: string;
}

export interface TaskFieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface TaskFieldChangeEvent {
  id: string;
  editorId: string;
  editorName: string;
  changedAt: string; // YYYY-MM-DD HH:mm
  reason?: string;
  changes: TaskFieldChange[];
}

export interface CustomDateRange {
  id: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export interface CustomDateSelection {
  ranges: CustomDateRange[];
  dates: string[]; // YYYY-MM-DD[]
}

export interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  mode: 'local_demo' | 'api';
}

export type PermissionScopeLevel =
  | 'company'
  | 'department'
  | 'sub_department'
  | 'team'
  | 'employee'
  | 'assigned_task';

export interface PermissionPolicyConfig {
  roleScopes: Record<UserRole, PermissionScopeLevel>;
  allowCrossDepartmentAssignment: boolean;
  receivingManagerMonitorsCrossDept: boolean;
  delegationEnabled: boolean;
  delegationNote: string;
  updatedAt: string;
  updatedBy: string;
}

