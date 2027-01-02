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
  /** Optional branch ID for future multi-branch expansion (defaults to HQ branch). */
  branchId?: string;
  subDepartments: string[];
  subDepartmentRecords?: SubDepartmentRecord[];
  active: boolean;
  restrictedAt?: string;
  restrictedById?: string;
  isLegacyDemo?: boolean;
  managerId: string;
  rolePermissionOverrides?: Partial<Record<UserRole, Record<string, boolean>>>;
  sourceRef?: string;
  sourceRowNumber?: number;
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  /** Unique uppercase Company Login ID (e.g. DUSAD001). Never duplicated. */
  loginId?: string;
  name: string;
  /** Optional contact email for notifications only (never required for login). */
  email: string;
  phone: string;
  departmentId: string;
  subDepartment?: string;
  /** Optional branch ID for future multi-branch expansion (defaults to HQ branch). */
  branchId?: string;
  designation: string;
  role: UserRole;
  managerId: string | null;
  teamLeaderId: string | null;
  active: boolean;
  /** Immutable chronological log of department and sub-department transfers. */
  departmentTransferHistory?: DepartmentTransferRecord[];
  /** Account security status (server-managed; never editable by non-admins). */
  isLocked?: boolean;
  lockedAt?: string;
  lockedReason?: string;
  lockedUntil?: string;
  failedLoginCount?: number;
  mustChangePassword?: boolean;
  lastLoginAt?: string;
  passwordChangedAt?: string;
  /** Opaque non-secret authentication reference identifier. */
  authRef?: string;
  createdAt?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedById?: string;
  archivedByName?: string;
  archiveReason?: string;
  restoredAt?: string;
  restoredByName?: string;
  exitDate?: string;
  exitReason?: string;
  deactivatedAt?: string;
  deactivatedByName?: string;
  reportingHistory?: {
    managerId: string | null;
    teamLeaderId: string | null;
    departmentId: string;
    recordedAt: string;
    note: string;
  }[];
  linkedDemoUserId?: string;
  sourceRef?: string;
  sourceRowNumber?: number;
}

export interface DepartmentTransferRecord {
  id: string;
  employeeId: string;
  fromDepartmentId: string;
  fromDepartmentName: string;
  fromSubDepartment?: string;
  toDepartmentId: string;
  toDepartmentName: string;
  toSubDepartment?: string;
  reason?: string;
  transferredById: string;
  transferredByName: string;
  transferredAt: string;
  preservedOpenTasks: number;
  preservedTotalTasks: number;
}

export type AuthLoginAuditEventType =
  | 'login_success'
  | 'login_failed'
  | 'login_blocked'
  | 'account_created'
  | 'account_activated'
  | 'account_deactivated'
  | 'account_locked'
  | 'account_unlocked'
  | 'password_changed'
  | 'password_reset_by_admin'
  | 'forgot_password_requested'
  | 'role_or_dept_updated';

export interface AuthLoginAuditLogRecord {
  id: string;
  loginId?: string;
  employeeId?: string;
  eventType: AuthLoginAuditEventType;
  success: boolean;
  reason?: string;
  actorEmployeeId?: string;
  createdAt: string;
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
  storageKind?: 'localstorage' | 'indexeddb' | 'metadata' | 'google_drive';
  storageBucket?: string;
  storagePath?: string;
  driveFileId?: string;
  driveFolderId?: string;
  driveFolderPath?: string;
  driveWebViewLink?: string;
  previewNote?: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment?: string;
  /** Optional branch ID for future multi-branch expansion (defaults to HQ branch). */
  branchId?: string;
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
  currentApprovalStage?: number;
  approvalStageHistory?: ApprovalStageHistoryEntry[];
  editHistory?: TaskFieldChangeEvent[];
  recurringTemplateId?: string;
  sourceTemplateId?: string;
  dependsOnTaskIds?: string[];
  subtasks?: TaskSubtaskRecord[];
  checklistHistory?: TaskChecklistHistoryEvent[];
  extensionRequests?: TaskExtensionRequest[];
  handoverHistory?: TaskHandoverRecord[];
  acceptance?: TaskAcceptanceRecord;
  delayReasons?: TaskDelayReasonRecord[];
  workEvidence?: TaskWorkEvidenceRecord[];
  managementNotes?: TaskManagementNoteRecord[];
  isEmergency?: boolean;
  emergencyReason?: string;
  emergencyFlaggedByName?: string;
  emergencyFlaggedAt?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedByName?: string;
  archiveReason?: string;
  sourceRef?: string;
  sourceRowNumber?: number;
  updatedAt?: string;
}

export interface ApprovalStageHistoryEntry {
  id: string;
  stageIndex: number;
  stageLabel: string;
  decision: 'approved' | 'returned' | 'closed_incomplete' | 'reopened';
  actorId: string;
  actorName: string;
  decidedAt: string; // YYYY-MM-DD HH:mm
  note?: string;
}

export interface RecurringTemplateRecord {
  id: string;
  title: string;
  description?: string;
  departmentId: string;
  subDepartment?: string;
  assigneeId: string;
  category: TaskCategory;
  frequency: RecurrenceFrequency;
  nextOccurrence: string;
  dueTime: string;
  active: boolean;
}

export interface TaskTemplateRecord {
  id: string;
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment?: string;
  category: TaskCategory;
  taskType: string;
  priority: TaskPriority;
  defaultAssigneeId: string;
  defaultReviewerId: string;
  defaultDueTime: string;
  defaultOffsetDays: number;
  approvalChain: string[];
  requiredEvidence: string;
  checklistNote?: string;
  active: boolean;
  usageCount: number;
  createdById: string;
  updatedAt: string;
}

export interface TaskCommentAttachmentRef {
  attachmentId: string;
  name: string;
  storageKind?: 'localstorage' | 'indexeddb' | 'metadata' | 'google_drive';
}

export interface TaskCommentRecord {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  parentCommentId?: string | null;
  mentionedEmployeeIds?: string[];
  attachmentRefs?: TaskCommentAttachmentRef[];
}

export type ActivitySource = 'website' | 'integration' | 'migration' | 'system';

export type ActivityAffectedRecordType =
  | 'employee'
  | 'account'
  | 'task'
  | 'approval'
  | 'department'
  | 'permission'
  | 'document'
  | 'notification'
  | 'setting'
  | 'system';

export interface ActivityLogRecord {
  id: string;
  taskId?: string;
  actorId: string;
  actorName: string;
  actorEmployeeCode?: string;
  departmentId?: string;
  action: string;
  detail: string;
  timestamp: string;
  affectedRecordId?: string;
  affectedRecordType?: ActivityAffectedRecordType;
  previousValue?: string;
  updatedValue?: string;
  source?: ActivitySource;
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

export type ImportEntityType = 'departments' | 'employees' | 'tasks';

export type ImportIssueSeverity = 'warning' | 'duplicate' | 'inconsistency' | 'error';

export interface ImportIssueRecord {
  rowNumber: number;
  field: string;
  severity: ImportIssueSeverity;
  originalValue: string;
  message: string;
}

export interface ImportAuditBatchRecord {
  id: string;
  sourceFileName: string;
  entityType: ImportEntityType;
  importedById: string;
  importedByName: string;
  importedAt: string; // YYYY-MM-DD HH:mm
  totalRows: number;
  committedCount: number;
  skippedCount: number;
  warningCount: number;
  duplicateCount: number;
  notes?: string;
  issues: ImportIssueRecord[];
}

export interface DemoDataset {
  departments: DepartmentRecord[];
  employees: EmployeeRecord[];
  tasks: TaskRecord[];
  recurringTemplates: RecurringTemplateRecord[];
  taskTemplates?: TaskTemplateRecord[];
  comments: TaskCommentRecord[];
  activities: ActivityLogRecord[];
  notifications: NotificationRecord[];
  linkedDocuments?: LinkedDocumentRecord[];
  importAuditHistory?: ImportAuditBatchRecord[];
}

export type DateRangeFilter = 'all' | 'today' | 'next_7_days' | 'overdue' | 'this_month' | 'custom';

export interface DashboardFilters {
  departmentId: string;
  employeeId: string;
  category: 'All' | TaskCategory;
  dateRange: DateRangeFilter;
  customDates?: CustomDateSelection;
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

/* Phase 13 — Advanced Productivity Types (Additive & Backward-Compatible) */

export type TaskChecklistHistoryAction =
  | 'created'
  | 'updated'
  | 'completed'
  | 'reopened'
  | 'removed';

export interface TaskChecklistHistoryEvent {
  id: string;
  itemId: string;
  itemTitle: string;
  action: TaskChecklistHistoryAction;
  detail?: string;
  actorId: string;
  actorName: string;
  timestamp: string; // YYYY-MM-DD HH:mm
}

export interface TaskChecklistDraftItem {
  id: string;
  title: string;
  description?: string;
}

export interface TaskSubtaskRecord {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  createdAt?: string;
  createdById?: string;
  createdByName?: string;
  updatedAt?: string;
  updatedByName?: string;
  completedAt?: string;
  completedById?: string;
  completedByName?: string;
}

export type ExtensionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface TaskExtensionRequest {
  id: string;
  requestedById: string;
  requestedByName: string;
  requestedAt: string; // YYYY-MM-DD HH:mm
  currentDueDate: string; // YYYY-MM-DD
  requestedDueDate: string; // YYYY-MM-DD
  reason: string;
  status: ExtensionRequestStatus;
  decidedById?: string;
  decidedByName?: string;
  decidedAt?: string;
  decisionNote?: string;
}

export interface TaskHandoverRecord {
  id: string;
  fromEmployeeId: string;
  fromEmployeeName: string;
  toEmployeeId: string;
  toEmployeeName: string;
  reason: string;
  handedOverById: string;
  handedOverByName: string;
  handedOverAt: string; // YYYY-MM-DD HH:mm
}

export interface TaskDraftRecord {
  id: string;
  ownerUserId: string;
  mode: 'create' | 'edit';
  editingTaskId?: string;
  title: string;
  instructions: string;
  departmentId: string;
  subDepartment?: string;
  category: TaskCategory;
  taskType?: string;
  priority: TaskPriority;
  startDate?: string;
  assignmentModel?: AssignmentModel;
  assigneeId: string;
  additionalAssigneeIds?: string[];
  reviewerId?: string;
  approvalChain?: string[];
  recurrenceFrequency?: 'None' | RecurrenceFrequency;
  requiredEvidence?: string;
  notes?: string;
  dueDate: string;
  dueTime: string;
  dependsOnTaskIds?: string[];
  checklistDraftItems?: TaskChecklistDraftItem[];
  updatedAt: string; // ISO string
  baseTaskUpdatedAt?: string;
  offlineSaved?: boolean;
}

export interface SavedTaskViewFilters {
  searchQuery: string;
  departmentFilter: string;
  categoryFilter: 'All' | TaskCategory;
  priorityFilter: 'All' | TaskPriority;
  statusFilter: 'All' | TaskStatus;
  blockedOnly?: boolean;
  dateFrom?: string;
  dateTo?: string;
  customDates?: CustomDateSelection;
}

export interface SavedTaskViewRecord {
  id: string;
  name: string;
  ownerUserId: string;
  filters: SavedTaskViewFilters;
  createdAt: string;
}

export type EscalationTrigger = 'overdue_days' | 'review_pending' | 'blocked_dependency';

export interface EscalationRuleRecord {
  id: string;
  name: string;
  trigger: EscalationTrigger;
  thresholdDays: number;
  notifyRole: UserRole;
  enabled: boolean;
  autoBumpPriority: boolean;
  createdAt: string;
}

/* Phase 14 — Advanced Intelligence, Operations & Mock AI UI Types */

export type TaskRiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface TaskRiskAssessment {
  level: TaskRiskLevel;
  score: number; // 0..100
  reasons: string[];
}

export interface SmartPrioritySuggestion {
  suggestedPriority: TaskPriority;
  reason: string;
  shouldChange: boolean;
}

export type DelayReasonCategory =
  | 'Dependency'
  | 'Resource'
  | 'Approval Pending'
  | 'External Vendor'
  | 'Scope Change'
  | 'Technical Issue'
  | 'Other';

export interface TaskDelayReasonRecord {
  id: string;
  category: DelayReasonCategory;
  detail: string;
  recordedById: string;
  recordedByName: string;
  recordedAt: string; // YYYY-MM-DD HH:mm
}

export interface TaskWorkEvidenceRecord {
  id: string;
  label: string;
  reference: string; // URL or reference note
  submittedById: string;
  submittedByName: string;
  submittedAt: string; // YYYY-MM-DD HH:mm
}

export interface TaskManagementNoteRecord {
  id: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string; // YYYY-MM-DD HH:mm
}

export interface TaskAcceptanceRecord {
  acceptedById: string;
  acceptedByName: string;
  acceptedAt: string; // YYYY-MM-DD HH:mm
  note?: string;
}

export interface TaskOwnershipEvent {
  id: string;
  type: 'created' | 'assigned' | 'handover' | 'reassigned';
  ownerId: string;
  ownerName: string;
  actorName: string;
  timestamp: string;
  note?: string;
}

export interface WorkflowRuleRecord {
  id: string;
  name: string;
  condition: 'overdue_gt_days' | 'high_risk_unaccepted' | 'blocked_gt_days' | 'emergency_active';
  thresholdDays: number;
  actionLabel: string;
  enabled: boolean;
  createdAt: string;
}

export interface CompanyAnnouncementRecord {
  id: string;
  title: string;
  body: string;
  departmentId: string | 'all';
  severity: 'info' | 'warning' | 'urgent';
  createdById: string;
  createdByName: string;
  createdAt: string;
  acknowledgedByIds: string[];
}

export interface PolicyAcknowledgementRecord {
  id: string;
  title: string;
  summary: string;
  version: string;
  effectiveDate: string;
  departmentId: string | 'all';
  acknowledgedBy: Array<{
    userId: string;
    userName: string;
    acknowledgedAt: string;
  }>;
}

export interface DepartmentObjectiveRecord {
  id: string;
  departmentId: string;
  title: string;
  targetMetric: string;
  progressPercent: number; // 0..100
  status: 'On Track' | 'At Risk' | 'Behind';
  targetDate: string;
  updatedAt: string;
}

export interface SlaConfigRecord {
  highResponseHours: number;
  highResolutionHours: number;
  mediumResponseHours: number;
  mediumResolutionHours: number;
  lowResponseHours: number;
  lowResolutionHours: number;
  reviewerTurnaroundHours: number;
  updatedAt: string;
  updatedBy: string;
}

export interface OperationsStateRecord {
  workflowRules: WorkflowRuleRecord[];
  announcements: CompanyAnnouncementRecord[];
  policies: PolicyAcknowledgementRecord[];
  objectives: DepartmentObjectiveRecord[];
  slaConfig: SlaConfigRecord;
}
