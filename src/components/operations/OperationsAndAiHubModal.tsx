import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  Info,
  Megaphone,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  CompanyAnnouncementRecord,
  DemoDataset,
  DepartmentObjectiveRecord,
  OperationsStateRecord,
  SlaConfigRecord,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  WorkflowRuleRecord,
} from '../../types/domain';
import { localMockAiPreviewService } from '../../services/aiPreviewAdapter';
import {
  acknowledgePolicyRecord,
  buildBottleneckReasonSummary,
  buildDailyPlannerGroups,
  buildEmployeeTimeline,
  computeSlaBreaches,
  deriveObjectiveStatus,
  detectBottlenecks,
  evaluateWorkflowRules,
  filterDailyPlannerTasks,
  filterEmployeeTimeline,
  getVisibleAnnouncementsForUser,
  isSlaDraftDirty,
  toggleAnnouncementAck,
  updateAnnouncementRecord,
  updateObjectiveRecord,
  validateSlaConfigDraft,
  type EmployeeTimelineItem,
  type MeetingTaskDraftPreview,
} from '../../utils/operations';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

type HubTab =
  | 'planner'
  | 'intelligence'
  | 'announcements'
  | 'policies'
  | 'objectives'
  | 'sla'
  | 'timeline'
  | 'ai';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface OperationsAndAiHubModalProps {
  open: boolean;
  dataset: DemoDataset;
  scopedTasks: TaskRecord[];
  operationsState: OperationsStateRecord;
  todayIso: string;
  timestamp: string;
  currentUserId: string;
  currentUserName: string;
  currentUserDepartmentId?: string;
  canManageOps: boolean;
  onClose: () => void;
  onUpdateOperations: (next: OperationsStateRecord, toastMessage?: string) => void;
  onOpenTask: (taskId: string) => void;
  onOpenQuickCreateWithTitle?: (title: string) => void;
}

export function OperationsAndAiHubModal({
  open,
  dataset,
  scopedTasks,
  operationsState,
  todayIso,
  timestamp,
  currentUserId,
  currentUserName,
  currentUserDepartmentId,
  canManageOps,
  onClose,
  onUpdateOperations,
  onOpenTask,
  onOpenQuickCreateWithTitle,
}: OperationsAndAiHubModalProps) {
  const { language, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<HubTab>('planner');

  // Daily planner filters & bucket expansion
  const [plannerDept, setPlannerDept] = useState('all');
  const [plannerPriority, setPlannerPriority] = useState<TaskPriority | 'all'>('all');
  const [plannerQuery, setPlannerQuery] = useState('');
  const [expandedBuckets, setExpandedBuckets] = useState<Record<string, boolean>>({});

  // Announcement draft & edit state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<CompanyAnnouncementRecord['severity']>('info');
  const [annDept, setAnnDept] = useState('all');
  const [annError, setAnnError] = useState('');
  const [annPreview, setAnnPreview] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);

  // Policy acknowledgement history toggles
  const [expandedPolicyIds, setExpandedPolicyIds] = useState<Record<string, boolean>>({});

  // Objective draft & edit state
  const [objTitle, setObjTitle] = useState('');
  const [objMetric, setObjMetric] = useState('');
  const [objDept, setObjDept] = useState(dataset.departments[0]?.id ?? 'dept-acc');
  const [objDate, setObjDate] = useState(todayIso);
  const [objError, setObjError] = useState('');
  const [editingObjId, setEditingObjId] = useState<string | null>(null);

  // SLA draft state (stays synced when operationsState.slaConfig updates externally)
  const [slaDraft, setSlaDraft] = useState<SlaConfigRecord>(operationsState.slaConfig);
  const [slaError, setSlaError] = useState('');
  useEffect(() => {
    setSlaDraft(operationsState.slaConfig);
    setSlaError('');
  }, [operationsState.slaConfig]);

  // Timeline selection & filters
  const [timelineEmpId, setTimelineEmpId] = useState(dataset.employees[0]?.id ?? '');
  const [timelineFromDate, setTimelineFromDate] = useState('');
  const [timelineToDate, setTimelineToDate] = useState('');
  const [timelineKind, setTimelineKind] = useState<EmployeeTimelineItem['kind'] | 'all'>('all');

  // Mock AI Studio state
  const [askInput, setAskInput] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [meetingText, setMeetingText] = useState('');
  const [meetingDrafts, setMeetingDrafts] = useState<MeetingTaskDraftPreview[]>([]);
  const [selectedMeetingIds, setSelectedMeetingIds] = useState<Record<string, boolean>>({});
  const [voiceText, setVoiceText] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Task Description & Checklist Assistant state
  const [assistTitle, setAssistTitle] = useState('');
  const [assistNotes, setAssistNotes] = useState('');
  const [assistCategory, setAssistCategory] = useState<TaskCategory>('Daily');
  const [assistOutputTitle, setAssistOutputTitle] = useState('');
  const [assistOutputDesc, setAssistOutputDesc] = useState('');
  const [assistOutputInstr, setAssistOutputInstr] = useState('');
  const [assistOutputChecklist, setAssistOutputChecklist] = useState<string[]>([]);

  function stopVoiceRecognition() {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore browser stop errors when already inactive
      }
    }
    setListening(false);
  }

  useEffect(() => {
    if (!open) {
      stopVoiceRecognition();
    }
    return () => {
      stopVoiceRecognition();
    };
  }, [open]);

  const speechCtor =
    typeof window !== 'undefined'
      ? (window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).SpeechRecognition ??
        (window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).webkitSpeechRecognition
      : undefined;

  const filteredPlannerTasks = useMemo(
    () =>
      filterDailyPlannerTasks(scopedTasks, {
        departmentId: plannerDept,
        priority: plannerPriority,
        query: plannerQuery,
      }),
    [scopedTasks, plannerDept, plannerPriority, plannerQuery]
  );
  const filteredOpenPlannerCount = useMemo(
    () =>
      filteredPlannerTasks.filter(
        (task) => task.status !== 'Completed' && task.status !== 'Closed But Incomplete'
      ).length,
    [filteredPlannerTasks]
  );
  const planner = useMemo(
    () => buildDailyPlannerGroups(filteredPlannerTasks, dataset.tasks, todayIso),
    [filteredPlannerTasks, dataset.tasks, todayIso]
  );
  const bottlenecks = useMemo(
    () => detectBottlenecks(dataset, scopedTasks, todayIso),
    [dataset, scopedTasks, todayIso]
  );
  const ruleMatches = useMemo(
    () => evaluateWorkflowRules(operationsState.workflowRules, scopedTasks, dataset.tasks, todayIso),
    [operationsState.workflowRules, scopedTasks, dataset.tasks, todayIso]
  );
  const visibleAnnouncements = useMemo(
    () =>
      getVisibleAnnouncementsForUser(
        operationsState.announcements,
        canManageOps,
        currentUserDepartmentId
      ),
    [operationsState.announcements, canManageOps, currentUserDepartmentId]
  );
  const slaBreaches = useMemo(
    () => computeSlaBreaches(scopedTasks, operationsState.slaConfig, todayIso),
    [scopedTasks, operationsState.slaConfig, todayIso]
  );
  const slaDirty = isSlaDraftDirty(slaDraft, operationsState.slaConfig);
  const timelineItems = useMemo(
    () => (timelineEmpId ? buildEmployeeTimeline(timelineEmpId, dataset) : []),
    [timelineEmpId, dataset]
  );
  const filteredTimelineItems = useMemo(
    () =>
      filterEmployeeTimeline(timelineItems, {
        fromDate: timelineFromDate,
        toDate: timelineToDate,
        kind: timelineKind,
      }),
    [timelineItems, timelineFromDate, timelineToDate, timelineKind]
  );
  const aiInsights = useMemo(
    () =>
      localMockAiPreviewService.buildPerformanceInsights({
        dataset,
        scopedTasks,
        todayIso,
        language,
      }),
    [dataset, scopedTasks, todayIso, language]
  );
  const aiReportSummary = useMemo(
    () =>
      localMockAiPreviewService.buildReportSummary({
        dataset,
        scopedTasks,
        todayIso,
        language,
      }),
    [dataset, scopedTasks, todayIso, language]
  );

  const tabs: Array<{ id: HubTab; label: string; icon: typeof CalendarClock }> = [
    { id: 'planner', label: t('p14.hub.tabPlanner'), icon: CalendarClock },
    { id: 'intelligence', label: t('p14.hub.tabIntelligence'), icon: ShieldCheck },
    { id: 'announcements', label: t('p14.hub.tabAnnouncements'), icon: Megaphone },
    { id: 'policies', label: t('p14.hub.tabPolicies'), icon: ClipboardList },
    { id: 'objectives', label: t('p14.hub.tabObjectives'), icon: Target },
    { id: 'sla', label: t('p14.hub.tabSla'), icon: Timer },
    { id: 'timeline', label: t('p14.hub.tabTimeline'), icon: UserCheck },
    { id: 'ai', label: t('p14.hub.tabAi'), icon: Sparkles },
  ];

  function formatRuleThreshold(rule: WorkflowRuleRecord): string {
    if (rule.condition === 'emergency_active') return t('p14.intel.thresholdEmergency');
    if (rule.condition === 'overdue_gt_days') {
      return t('p14.intel.thresholdOverdue', { days: rule.thresholdDays });
    }
    if (rule.condition === 'high_risk_unaccepted') return t('p14.intel.thresholdHighRisk');
    return t('p14.intel.thresholdBlocked');
  }

  function resetAnnouncementForm() {
    setAnnTitle('');
    setAnnBody('');
    setAnnSeverity('info');
    setAnnDept('all');
    setAnnError('');
    setAnnPreview(false);
    setEditingAnnId(null);
  }

  function handleStartEditAnnouncement(ann: CompanyAnnouncementRecord) {
    setEditingAnnId(ann.id);
    setAnnTitle(ann.title);
    setAnnBody(ann.body);
    setAnnSeverity(ann.severity);
    setAnnDept(ann.departmentId);
    setAnnError('');
    setAnnPreview(false);
  }

  function handleSubmitAnnouncement() {
    if (!annTitle.trim() || !annBody.trim()) {
      setAnnError(t('p14.announcements.validationRequired'));
      return;
    }
    setAnnError('');
    if (editingAnnId) {
      onUpdateOperations(
        {
          ...operationsState,
          announcements: updateAnnouncementRecord(operationsState.announcements, editingAnnId, {
            title: annTitle,
            body: annBody,
            severity: annSeverity,
            departmentId: annDept,
          }),
        },
        t('p14.announcements.updatedToast')
      );
      resetAnnouncementForm();
      return;
    }
    const item: CompanyAnnouncementRecord = {
      id: `ann-${Date.now()}`,
      title: annTitle.trim(),
      body: annBody.trim(),
      departmentId: annDept,
      severity: annSeverity,
      createdById: currentUserId,
      createdByName: currentUserName,
      createdAt: timestamp,
      acknowledgedByIds: [currentUserId],
    };
    onUpdateOperations(
      { ...operationsState, announcements: [item, ...operationsState.announcements] },
      language === 'hi' ? 'घोषणा पोस्ट हो गई।' : 'Announcement posted.'
    );
    resetAnnouncementForm();
  }

  function resetObjectiveForm() {
    setObjTitle('');
    setObjMetric('');
    setObjDept(dataset.departments[0]?.id ?? 'dept-acc');
    setObjDate(todayIso);
    setObjError('');
    setEditingObjId(null);
  }

  function handleStartEditObjective(obj: DepartmentObjectiveRecord) {
    setEditingObjId(obj.id);
    setObjTitle(obj.title);
    setObjMetric(obj.targetMetric);
    setObjDept(obj.departmentId);
    setObjDate(obj.targetDate);
    setObjError('');
  }

  function handleSubmitObjective() {
    if (!objTitle.trim() || !objMetric.trim()) {
      setObjError(t('p14.objectives.validationRequired'));
      return;
    }
    setObjError('');
    if (editingObjId) {
      onUpdateOperations(
        {
          ...operationsState,
          objectives: updateObjectiveRecord(
            operationsState.objectives,
            editingObjId,
            {
              title: objTitle,
              targetMetric: objMetric,
              departmentId: objDept,
              targetDate: objDate,
            },
            todayIso
          ),
        },
        t('p14.objectives.updatedToast')
      );
      resetObjectiveForm();
      return;
    }
    const item: DepartmentObjectiveRecord = {
      id: `obj-${Date.now()}`,
      departmentId: objDept,
      title: objTitle.trim(),
      targetMetric: objMetric.trim(),
      progressPercent: 0,
      status: 'Behind',
      targetDate: objDate || todayIso,
      updatedAt: todayIso,
    };
    onUpdateOperations(
      { ...operationsState, objectives: [item, ...operationsState.objectives] },
      language === 'hi' ? 'विभाग का लक्ष्य जुड़ गया।' : 'Department objective added.'
    );
    resetObjectiveForm();
  }

  function handleUpdateObjectiveProgress(id: string, progressPercent: number) {
    const clamped = Math.max(0, Math.min(100, progressPercent));
    onUpdateOperations({
      ...operationsState,
      objectives: operationsState.objectives.map((o) =>
        o.id === id
          ? {
              ...o,
              progressPercent: clamped,
              status: deriveObjectiveStatus(clamped),
              updatedAt: todayIso,
            }
          : o
      ),
    });
  }

  function handleSaveSla() {
    const invalid = validateSlaConfigDraft(slaDraft);
    if (invalid) {
      setSlaError(t('p14.sla.validationError'));
      return;
    }
    setSlaError('');
    onUpdateOperations(
      {
        ...operationsState,
        slaConfig: { ...slaDraft, updatedAt: timestamp, updatedBy: currentUserName },
      },
      language === 'hi' ? 'SLA लक्ष्य लोकल ब्राउज़र में सेव हो गए।' : 'SLA targets saved locally.'
    );
  }

  function toggleVoiceCapture() {
    if (listening || recognitionRef.current) {
      stopVoiceRecognition();
      return;
    }
    if (!speechCtor) return;
    setVoiceError('');
    try {
      const rec = new speechCtor();
      rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript ?? '';
        if (text) setVoiceText((prev) => (prev ? `${prev} ${text}` : text));
      };
      rec.onerror = () => {
        recognitionRef.current = null;
        setListening(false);
        setVoiceError(t('p14.ai.voiceErrorGeneric'));
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceError(t('p14.ai.voiceErrorStart'));
    }
  }

  function handleGenerateAssistantDrafts() {
    const deptName =
      dataset.departments.find((d) => d.id === currentUserDepartmentId)?.name ??
      dataset.departments[0]?.name ??
      '';
    setAssistOutputTitle(localMockAiPreviewService.improveTaskTitle(assistTitle, assistCategory, language));
    setAssistOutputDesc(
      localMockAiPreviewService.draftDescription(assistTitle, assistCategory, deptName, language)
    );
    setAssistOutputInstr(
      localMockAiPreviewService.draftClearerInstructions(assistTitle, assistNotes, language)
    );
    setAssistOutputChecklist(
      localMockAiPreviewService.suggestChecklist(assistTitle, assistCategory, language)
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('p14.hub.title')}
      subtitle={t('p14.hub.subtitle')}
      maxWidthClass="max-w-5xl"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('p14.hub.closeBtn')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Scrollable Tab Strip */}
        <div
          role="tablist"
          aria-label={t('p14.hub.title')}
          className="flex flex-wrap gap-1.5 border-b border-sage-300 pb-3"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-brand-green bg-brand-green text-white'
                    : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1. Daily Work Planner */}
        {activeTab === 'planner' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span>{t('p14.planner.intro')}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sage-300 bg-white p-2.5">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-sage-500" aria-hidden="true" />
                <input
                  type="text"
                  aria-label={t('p14.planner.filterSearch')}
                  placeholder={t('p14.planner.filterSearch')}
                  value={plannerQuery}
                  onChange={(e) => setPlannerQuery(e.target.value)}
                  className="w-full rounded-lg border border-sage-400 bg-white py-1.5 pl-8 pr-2.5 text-xs"
                />
              </div>
              <select
                aria-label={t('p14.planner.filterDept')}
                value={plannerDept}
                onChange={(e) => setPlannerDept(e.target.value)}
                className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">{t('p14.planner.allDepts')}</option>
                {dataset.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('p14.planner.filterPriority')}
                value={plannerPriority}
                onChange={(e) => setPlannerPriority(e.target.value as TaskPriority | 'all')}
                className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">{t('p14.planner.allPriorities')}</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              {(plannerDept !== 'all' || plannerPriority !== 'all' || plannerQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setPlannerDept('all');
                    setPlannerPriority('all');
                    setPlannerQuery('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-sage-400 bg-sage-100 px-2.5 py-1.5 text-xs font-medium text-sage-800 hover:bg-sage-200"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  {t('p14.planner.clearFilters')}
                </button>
              )}
              <span className="ml-auto font-mono text-[11px] text-sage-600">
                {t('p14.planner.showingCount', { count: filteredOpenPlannerCount })}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(
                [
                  { key: 'emergency', title: t('p14.planner.emergency'), desc: t('p14.planner.descEmergency'), items: planner.emergency, accent: 'border-status-danger/40 bg-status-danger/5' },
                  { key: 'overdue', title: t('p14.planner.overdue'), desc: t('p14.planner.descOverdue'), items: planner.overdue, accent: 'border-dusad-warm-500/40 bg-brand-orange-soft/40' },
                  { key: 'dueToday', title: t('p14.planner.dueToday'), desc: t('p14.planner.descDueToday'), items: planner.dueToday, accent: 'border-dusad-green-500/40 bg-brand-green-soft/40' },
                  { key: 'nextThreeDays', title: t('p14.planner.nextThreeDays'), desc: t('p14.planner.descNextThreeDays'), items: planner.nextThreeDays, accent: 'border-sage-400 bg-sage-100/70' },
                  { key: 'blocked', title: t('p14.planner.blocked'), desc: t('p14.planner.descBlocked'), items: planner.blocked, accent: 'border-status-danger/30 bg-sage-100/70' },
                ] as const
              ).map((bucket) => {
                const isExpanded = Boolean(expandedBuckets[bucket.key]);
                const visibleItems = isExpanded ? bucket.items : bucket.items.slice(0, 5);
                return (
                  <section
                    key={bucket.key}
                    className={`rounded-xl border p-3 ${bucket.accent} ${
                      bucket.key === 'blocked' ? 'md:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-sage-900">
                          {bucket.key === 'emergency' && (
                            <AlertOctagon className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                          )}
                          {bucket.title}
                        </h4>
                        <p className="mt-0.5 text-[11px] text-sage-600">{bucket.desc}</p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-sage-800">
                        {bucket.items.length}
                      </span>
                    </div>
                    {bucket.items.length === 0 ? (
                      <p className="mt-2 text-[11px] text-sage-600">{t('p14.planner.emptyGroup')}</p>
                    ) : (
                      <>
                        <ul className="mt-2 space-y-1.5">
                          {visibleItems.map((task) => (
                            <li key={task.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenTask(task.id);
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-left text-xs hover:border-brand-green"
                              >
                                <span className="min-w-0 truncate font-medium text-sage-900">
                                  <span className="mr-1.5 font-mono text-[11px] text-dusad-green-700">
                                    {task.id}
                                  </span>
                                  {task.title}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-sage-600">
                                  {task.dueDate}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        {bucket.items.length > 5 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBuckets((prev) => ({
                                ...prev,
                                [bucket.key]: !prev[bucket.key],
                              }))
                            }
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                {t('p14.planner.showLess')}
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                {t('p14.planner.showAll', { count: bucket.items.length })}
                              </>
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. Intelligence (Bottlenecks & Workflow Rules) */}
        {activeTab === 'intelligence' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>{t('p14.intel.intro')}</span>
              </div>
              <span className="shrink-0 rounded-md border border-dusad-green-500/40 bg-brand-green-soft px-2 py-0.5 text-[10px] font-semibold text-dusad-green-700">
                {t('p14.intel.calcBadge')}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-sage-400 bg-white p-4">
                <h4 className="font-display text-sm font-semibold text-sage-900">
                  {t('p14.intel.bottlenecksTitle')}
                </h4>
                <p className="mt-1 text-[11px] text-sage-600">{t('p14.intel.formulaNote')}</p>
                {bottlenecks.length === 0 ? (
                  <p className="mt-3 text-xs text-sage-600">{t('p14.intel.bottlenecksEmpty')}</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-sage-300 text-[11px] text-sage-600">
                          <th className="py-1.5 pr-2">{language === 'hi' ? 'नाम' : 'Entity'}</th>
                          <th className="px-2 py-1.5">{language === 'hi' ? 'प्रकार' : 'Type'}</th>
                          <th className="px-2 py-1.5 text-right">{language === 'hi' ? 'लेट' : 'Overdue'}</th>
                          <th className="px-2 py-1.5 text-right">{language === 'hi' ? 'रुका हुआ' : 'Blocked'}</th>
                          <th className="px-2 py-1.5 text-right">{language === 'hi' ? 'रिव्यू' : 'Review'}</th>
                          <th className="py-1.5 pl-2 text-right">{language === 'hi' ? 'स्कोर' : 'Score'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-200">
                        {bottlenecks.map((b) => (
                          <tr key={`${b.kind}-${b.id}`}>
                            <td className="py-2 pr-2">
                              <div className="font-medium text-sage-900">{b.name}</div>
                              <div className="mt-0.5 text-[10px] text-sage-600">
                                {buildBottleneckReasonSummary(b, language)}
                              </div>
                              {b.sampleTaskIds && b.sampleTaskIds.length > 0 && (
                                <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-sage-600">
                                  <span>{t('p14.intel.tasksLabel')}</span>
                                  {b.sampleTaskIds.map((taskId) => (
                                    <button
                                      key={taskId}
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenTask(taskId);
                                      }}
                                      className="rounded border border-sage-300 bg-sage-100 px-1.5 py-0.5 font-mono text-[10px] text-dusad-green-700 hover:border-brand-green"
                                    >
                                      {taskId}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2 align-top capitalize text-sage-600">
                              {language === 'hi'
                                ? b.kind === 'department'
                                  ? 'विभाग'
                                  : b.kind === 'reviewer'
                                    ? 'रिव्यूअर'
                                    : 'कर्मचारी'
                                : b.kind}
                            </td>
                            <td className="px-2 py-2 text-right align-top font-mono">{b.overdueCount}</td>
                            <td className="px-2 py-2 text-right align-top font-mono">{b.blockedCount}</td>
                            <td className="px-2 py-2 text-right align-top font-mono">{b.pendingReviewCount}</td>
                            <td className="py-2 pl-2 text-right align-top font-mono font-semibold text-status-danger">
                              {b.score}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-sage-400 bg-white p-4">
                <h4 className="font-display text-sm font-semibold text-sage-900">
                  {t('p14.intel.rulesTitle')}
                </h4>
                <p className="mt-1 rounded-lg border border-dusad-warm-500/30 bg-brand-orange-soft/50 px-2.5 py-1.5 text-[11px] text-[#7A3B08]">
                  {t('p14.intel.rulesSimulatedNote')}
                </p>
                <ul className="mt-3 space-y-2">
                  {operationsState.workflowRules.map((rule) => {
                    const matchCount =
                      ruleMatches.find((m) => m.rule.id === rule.id)?.tasks.length ?? 0;
                    return (
                      <li
                        key={rule.id}
                        className="rounded-lg border border-sage-300 bg-sage-100/60 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-sage-900">{rule.name}</p>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOperations({
                                ...operationsState,
                                workflowRules: operationsState.workflowRules.map((r) =>
                                  r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                                ),
                              })
                            }
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              rule.enabled
                                ? 'border-brand-green bg-brand-green-soft text-dusad-green-700'
                                : 'border-sage-400 bg-white text-sage-600'
                            }`}
                          >
                            {rule.enabled
                              ? language === 'hi'
                                ? 'चालू'
                                : 'Enabled'
                              : language === 'hi'
                                ? 'रुका हुआ'
                                : 'Paused'}
                          </button>
                        </div>
                        <p className="mt-0.5 text-[11px] text-sage-700">{rule.actionLabel}</p>
                        <p className="mt-0.5 text-[10px] text-sage-600">{formatRuleThreshold(rule)}</p>
                        {rule.enabled && (
                          <p className="mt-1 font-mono text-[10px] text-dusad-green-700">
                            {t('p14.intel.matchedCount', { count: matchCount })}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>
        )}

        {/* 3. Announcements */}
        {activeTab === 'announcements' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span>{t('p14.announcements.intro')}</span>
            </div>

            {canManageOps && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-sage-400 bg-sage-100/60 p-3 md:grid-cols-2">
                <input
                  type="text"
                  aria-label={t('p14.announcements.titleLabel')}
                  placeholder={t('p14.announcements.titleLabel')}
                  value={annTitle}
                  onChange={(e) => {
                    setAnnTitle(e.target.value);
                    if (annError) setAnnError('');
                  }}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                />
                <div className="flex gap-2">
                  <select
                    aria-label={t('p14.announcements.severityLabel')}
                    value={annSeverity}
                    onChange={(e) =>
                      setAnnSeverity(e.target.value as CompanyAnnouncementRecord['severity'])
                    }
                    className="w-1/2 rounded-lg border border-sage-400 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="info">{language === 'hi' ? 'सामान्य जानकारी' : 'Info'}</option>
                    <option value="warning">{language === 'hi' ? 'ध्यान दें' : 'Warning'}</option>
                    <option value="urgent">{language === 'hi' ? 'तुरंत ज़रूरी' : 'Urgent'}</option>
                  </select>
                  <select
                    aria-label={t('p14.announcements.deptLabel')}
                    value={annDept}
                    onChange={(e) => setAnnDept(e.target.value)}
                    className="w-1/2 rounded-lg border border-sage-400 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="all">{t('p14.announcements.allDepts')}</option>
                    {dataset.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={2}
                  aria-label={t('p14.announcements.bodyLabel')}
                  placeholder={t('p14.announcements.bodyLabel')}
                  value={annBody}
                  onChange={(e) => {
                    setAnnBody(e.target.value);
                    if (annError) setAnnError('');
                  }}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs md:col-span-2"
                />
                {annError && (
                  <p className="text-xs font-medium text-status-danger md:col-span-2" role="alert">
                    {annError}
                  </p>
                )}
                {annPreview && (annTitle.trim() || annBody.trim()) && (
                  <div className="rounded-xl border border-dusad-green-500/40 bg-white p-3 md:col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-dusad-green-700">
                      {t('p14.announcements.previewLabel')}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-sage-900">{annTitle || '—'}</p>
                    <p className="text-[11px] text-sage-600">
                      {annDept === 'all'
                        ? t('p14.announcements.allDepts')
                        : dataset.departments.find((d) => d.id === annDept)?.name ?? annDept}{' '}
                      ·{' '}
                      {annSeverity === 'urgent'
                        ? language === 'hi'
                          ? 'तुरंत ज़रूरी'
                          : 'Urgent'
                        : annSeverity === 'warning'
                          ? language === 'hi'
                            ? 'ध्यान दें'
                            : 'Warning'
                          : language === 'hi'
                            ? 'सामान्य जानकारी'
                            : 'Info'}
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs text-sage-800">{annBody || '—'}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                  <Button
                    size="sm"
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={handleSubmitAnnouncement}
                  >
                    {editingAnnId
                      ? t('p14.announcements.saveEditBtn')
                      : t('p14.announcements.postBtn')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => setAnnPreview((prev) => !prev)}
                  >
                    {annPreview
                      ? t('p14.announcements.hidePreviewBtn')
                      : t('p14.announcements.previewBtn')}
                  </Button>
                  {editingAnnId && (
                    <Button variant="secondary" size="sm" onClick={resetAnnouncementForm}>
                      {t('p14.announcements.cancelEditBtn')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {visibleAnnouncements.length === 0 ? (
              <p className="rounded-xl border border-dashed border-sage-400 bg-white p-4 text-center text-xs text-sage-600">
                {t('p14.announcements.emptyList')}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {visibleAnnouncements.map((ann) => {
                  const acked = ann.acknowledgedByIds.includes(currentUserId);
                  const deptLabel =
                    ann.departmentId === 'all'
                      ? t('p14.announcements.allDepts')
                      : dataset.departments.find((d) => d.id === ann.departmentId)?.name ?? ann.departmentId;
                  const sevClass =
                    ann.severity === 'urgent'
                      ? 'bg-status-danger/10 text-status-danger'
                      : ann.severity === 'warning'
                        ? 'bg-brand-orange-soft text-[#9E470A]'
                        : 'bg-brand-green-soft text-dusad-green-700';
                  const sevLabel =
                    ann.severity === 'urgent'
                      ? language === 'hi'
                        ? 'तुरंत ज़रूरी'
                        : 'Urgent'
                      : ann.severity === 'warning'
                        ? language === 'hi'
                          ? 'ध्यान दें'
                          : 'Warning'
                        : language === 'hi'
                          ? 'सामान्य जानकारी'
                          : 'Info';
                  return (
                    <li key={ann.id} className="rounded-xl border border-sage-400 bg-white p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-sage-900">{ann.title}</p>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${sevClass}`}>
                              {sevLabel}
                            </span>
                            <span className="rounded border border-sage-300 bg-sage-100 px-1.5 py-0.5 text-[10px] font-medium text-sage-700">
                              {t('p14.announcements.localStatus')}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-sage-600">
                            {deptLabel} · {ann.createdByName} · {ann.createdAt}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canManageOps && (
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                              onClick={() => handleStartEditAnnouncement(ann)}
                            >
                              {t('p14.announcements.editBtn')}
                            </Button>
                          )}
                          <Button
                            variant={acked ? 'secondary' : 'primary'}
                            size="sm"
                            disabled={acked}
                            onClick={() =>
                              onUpdateOperations({
                                ...operationsState,
                                announcements: toggleAnnouncementAck(
                                  operationsState.announcements,
                                  ann.id,
                                  currentUserId
                                ),
                              })
                            }
                          >
                            {acked
                              ? t('p14.announcements.acked', { count: ann.acknowledgedByIds.length })
                              : t('p14.announcements.ackBtn')}
                          </Button>
                        </div>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-sage-800">{ann.body}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* 4. Policy Acknowledgements */}
        {activeTab === 'policies' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span>{t('p14.policies.intro')}</span>
            </div>
            <div className="rounded-xl border border-dusad-warm-500/35 bg-brand-orange-soft/60 px-3 py-2 text-[11px] font-medium text-[#7A3B08]">
              {t('p14.policies.localStorageNote')}
            </div>

            <ul className="space-y-3">
              {operationsState.policies.map((pol) => {
                const userAck = pol.acknowledgedBy.some((a) => a.userId === currentUserId);
                const showHistory = Boolean(expandedPolicyIds[pol.id]);
                return (
                  <li key={pol.id} className="rounded-xl border border-sage-400 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-semibold text-sage-900">
                          {pol.title}{' '}
                          <span className="ml-1 font-mono text-[11px] text-dusad-green-700">
                            {pol.version}
                          </span>
                        </p>
                        <p className="text-[11px] text-sage-600">
                          {t('p14.policies.effective', { date: pol.effectiveDate })} ·{' '}
                          {t('p14.policies.countLabel', { count: pol.acknowledgedBy.length })}
                        </p>
                      </div>
                      <Button
                        variant={userAck ? 'secondary' : 'primary'}
                        size="sm"
                        disabled={userAck}
                        icon={
                          userAck ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-dusad-green-700" aria-hidden="true" />
                          ) : undefined
                        }
                        onClick={() =>
                          onUpdateOperations(
                            {
                              ...operationsState,
                              policies: acknowledgePolicyRecord(
                                operationsState.policies,
                                pol.id,
                                currentUserId,
                                currentUserName,
                                timestamp
                              ),
                            },
                            language === 'hi' ? 'पॉलिसी स्वीकार कर ली गई।' : 'Policy acknowledged.'
                          )
                        }
                      >
                        {userAck ? t('p14.policies.acked') : t('p14.policies.ackBtn')}
                      </Button>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-sage-800">{pol.summary}</p>
                    <div className="mt-2.5 border-t border-sage-200 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPolicyIds((prev) => ({
                            ...prev,
                            [pol.id]: !prev[pol.id],
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
                      >
                        {showHistory ? (
                          <>
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                            {t('p14.policies.historyHide')}
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                            {t('p14.policies.historyShow', { count: pol.acknowledgedBy.length })}
                          </>
                        )}
                      </button>
                      {showHistory && (
                        <div className="mt-2">
                          {pol.acknowledgedBy.length === 0 ? (
                            <p className="text-[11px] text-sage-600">{t('p14.policies.historyEmpty')}</p>
                          ) : (
                            <ul className="space-y-1 text-[11px] text-sage-800">
                              {pol.acknowledgedBy.map((ack) => (
                                <li
                                  key={`${pol.id}-${ack.userId}-${ack.acknowledgedAt}`}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sage-200 bg-sage-100/70 px-2.5 py-1"
                                >
                                  <span className="font-medium">{ack.userName}</span>
                                  <span className="font-mono text-[10px] text-sage-600">
                                    {ack.acknowledgedAt}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* 5. Department Objectives */}
        {activeTab === 'objectives' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>{t('p14.objectives.intro')}</span>
              </div>
              <p className="pl-5 text-[11px] text-sage-600">{t('p14.objectives.formulaNote')}</p>
            </div>

            {canManageOps && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-sage-400 bg-sage-100/60 p-3 md:grid-cols-2">
                <input
                  type="text"
                  aria-label={t('p14.objectives.titleLabel')}
                  placeholder={t('p14.objectives.titleLabel')}
                  value={objTitle}
                  onChange={(e) => {
                    setObjTitle(e.target.value);
                    if (objError) setObjError('');
                  }}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label={t('p14.objectives.metricLabel')}
                  placeholder={t('p14.objectives.metricLabel')}
                  value={objMetric}
                  onChange={(e) => {
                    setObjMetric(e.target.value);
                    if (objError) setObjError('');
                  }}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                />
                <select
                  aria-label={t('p14.objectives.deptLabel')}
                  value={objDept}
                  onChange={(e) => setObjDept(e.target.value)}
                  className="rounded-lg border border-sage-400 bg-white px-2 py-1.5 text-xs"
                >
                  {dataset.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  aria-label={t('p14.objectives.dateLabel')}
                  value={objDate}
                  onChange={(e) => setObjDate(e.target.value)}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                />
                {objError && (
                  <p className="text-xs font-medium text-status-danger md:col-span-2" role="alert">
                    {objError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                  <Button size="sm" onClick={handleSubmitObjective}>
                    {editingObjId
                      ? t('p14.objectives.saveEditBtn')
                      : t('p14.objectives.addBtn')}
                  </Button>
                  {editingObjId && (
                    <Button variant="secondary" size="sm" onClick={resetObjectiveForm}>
                      {t('p14.objectives.cancelEditBtn')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {operationsState.objectives.length === 0 ? (
              <p className="rounded-xl border border-dashed border-sage-400 bg-white p-4 text-center text-xs text-sage-600">
                {t('p14.objectives.emptyList')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {operationsState.objectives.map((obj) => {
                  const dName =
                    dataset.departments.find((d) => d.id === obj.departmentId)?.name ?? obj.departmentId;
                  const isCompleted = obj.progressPercent >= 100;
                  const badgeTone = isCompleted
                    ? 'bg-brand-green text-white'
                    : obj.status === 'On Track'
                      ? 'bg-brand-green-soft text-dusad-green-700'
                      : obj.status === 'At Risk'
                        ? 'bg-brand-orange-soft text-[#9E470A]'
                        : 'bg-status-danger/10 text-status-danger';
                  return (
                    <div key={obj.id} className="rounded-xl border border-sage-400 bg-white p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-sage-900">{obj.title}</p>
                          <p className="text-[11px] text-sage-600">
                            {dName} · {obj.targetMetric}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}>
                            {isCompleted
                              ? t('p14.objectives.completedBadge')
                              : language === 'hi'
                                ? obj.status === 'On Track'
                                  ? 'सही गति'
                                  : obj.status === 'At Risk'
                                    ? 'ध्यान ज़रूरी'
                                    : 'पीछे चल रहा है'
                                : obj.status}
                          </span>
                          {canManageOps && (
                            <button
                              type="button"
                              aria-label={`${t('p14.objectives.editBtn')} ${obj.title}`}
                              onClick={() => handleStartEditObjective(obj)}
                              className="rounded border border-sage-300 bg-sage-100 p-1 text-sage-700 hover:border-brand-green"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-3">
                        <div className="flex justify-between text-[11px] text-sage-700">
                          <span>{t('p14.objectives.progress', { pct: obj.progressPercent })}</span>
                          <span className="font-mono">{obj.targetDate}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          disabled={!canManageOps}
                          aria-label={`${obj.title} progress`}
                          value={obj.progressPercent}
                          onChange={(e) =>
                            handleUpdateObjectiveProgress(obj.id, Number(e.target.value))
                          }
                          className="mt-1.5 w-full accent-brand-green"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 6. SLA Config & Live Breaches */}
        {activeTab === 'sla' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
              <span>{t('p14.sla.intro')}</span>
            </div>
            <div className="rounded-xl border border-dusad-warm-500/35 bg-brand-orange-soft/60 px-3 py-2 text-[11px] font-medium text-[#7A3B08]">
              {t('p14.sla.simulatedNotice')}
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { label: t('p14.sla.breachOverdue'), value: slaBreaches.overdueBreaches, warn: slaBreaches.overdueBreaches > 0 },
                { label: t('p14.sla.breachHigh'), value: slaBreaches.highPriorityBreaches, warn: slaBreaches.highPriorityBreaches > 0 },
                { label: t('p14.sla.breachReview'), value: slaBreaches.reviewPendingOverSla, warn: slaBreaches.reviewPendingOverSla > 0 },
                { label: t('p14.sla.unacceptedHigh'), value: slaBreaches.unacceptedHighPriority, warn: slaBreaches.unacceptedHighPriority > 0 },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-sage-400 bg-white p-3">
                  <p className="text-[11px] text-sage-600">{kpi.label}</p>
                  <p className={`mt-1 font-mono text-2xl font-bold ${kpi.warn ? 'text-status-danger' : 'text-dusad-green-700'}`}>
                    {kpi.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-sage-400 bg-white p-4">
                <h4 className="font-display text-sm font-semibold text-sage-900">
                  {t('p14.sla.targetVsActualTitle')}
                </h4>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {[
                    {
                      label: t('p14.sla.highRes'),
                      hours: operationsState.slaConfig.highResolutionHours,
                      count: slaBreaches.highPriorityBreaches,
                    },
                    {
                      label: t('p14.sla.reviewTurn'),
                      hours: operationsState.slaConfig.reviewerTurnaroundHours,
                      count: slaBreaches.reviewPendingOverSla,
                    },
                    {
                      label: t('p14.sla.breachOverdue'),
                      hours: operationsState.slaConfig.mediumResolutionHours,
                      count: slaBreaches.overdueBreaches,
                    },
                  ].map((row) => (
                    <li
                      key={row.label}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-200 bg-sage-100/60 px-3 py-2"
                    >
                      <div>
                        <p className="font-semibold text-sage-900">{row.label}</p>
                        <p className="font-mono text-[10px] text-sage-600">
                          {t('p14.sla.targetHoursLabel', { hours: row.hours })} ·{' '}
                          {t('p14.sla.actualCountLabel', { count: row.count })}
                        </p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          row.count > 0
                            ? 'bg-status-danger/10 text-status-danger'
                            : 'bg-brand-green-soft text-dusad-green-700'
                        }`}
                      >
                        {row.count > 0 ? t('p14.sla.statusBreached') : t('p14.sla.statusWithin')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-xl border border-sage-400 bg-white p-4">
                <h4 className="font-display text-sm font-semibold text-sage-900">
                  {t('p14.sla.activeRulesTitle')}
                </h4>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {operationsState.workflowRules.map((rule) => {
                    const count = ruleMatches.find((m) => m.rule.id === rule.id)?.tasks.length ?? 0;
                    return (
                      <li
                        key={rule.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-200 bg-sage-100/60 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-sage-900">{rule.name}</p>
                          <p className="text-[10px] text-sage-600">{formatRuleThreshold(rule)}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            !rule.enabled
                              ? 'bg-white text-sage-500 border border-sage-300'
                              : count > 0
                                ? 'bg-brand-orange-soft text-[#9E470A]'
                                : 'bg-brand-green-soft text-dusad-green-700'
                          }`}
                        >
                          {!rule.enabled
                            ? language === 'hi'
                              ? 'रुका हुआ'
                              : 'Paused'
                            : t('p14.sla.activeRulesCount', { count })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>

            <div className="rounded-xl border border-sage-400 bg-sage-100/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-sage-900">
                  {t('p14.sla.title')}
                </h4>
                <span className="font-mono text-[10px] text-sage-600">
                  {t('p14.sla.lastUpdated', {
                    date: operationsState.slaConfig.updatedAt,
                    by: operationsState.slaConfig.updatedBy,
                  })}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                {(
                  [
                    { key: 'highResolutionHours', label: t('p14.sla.highRes') },
                    { key: 'mediumResolutionHours', label: t('p14.sla.medRes') },
                    { key: 'lowResolutionHours', label: t('p14.sla.lowRes') },
                    { key: 'reviewerTurnaroundHours', label: t('p14.sla.reviewTurn') },
                  ] as const
                ).map((field) => (
                  <label key={field.key} className="flex flex-col gap-1 text-xs text-sage-800">
                    <span>{field.label}</span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      disabled={!canManageOps}
                      value={slaDraft[field.key]}
                      onChange={(e) => {
                        setSlaError('');
                        setSlaDraft((prev) => ({
                          ...prev,
                          [field.key]: Number(e.target.value),
                        }));
                      }}
                      className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                ))}
              </div>
              {slaError && (
                <p className="mt-2 text-xs font-medium text-status-danger" role="alert">
                  {slaError}
                </p>
              )}
              {canManageOps && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={handleSaveSla}>
                    {t('p14.sla.saveBtn')}
                  </Button>
                  {slaDirty && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => {
                        setSlaDraft(operationsState.slaConfig);
                        setSlaError('');
                      }}
                    >
                      {t('p14.sla.resetBtn')}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 7. Employee Activity Timeline */}
        {activeTab === 'timeline' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 rounded-xl border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs text-sage-800">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
                <span>{t('p14.timeline.intro')}</span>
              </div>
              <p className="pl-5 text-[11px] text-sage-600">{t('p14.timeline.honestyNote')}</p>
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-xl border border-sage-300 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-sage-800">
                <span>{t('p14.timeline.selectEmployee')}</span>
                <select
                  id="p14-emp-tl"
                  value={timelineEmpId}
                  onChange={(e) => setTimelineEmpId(e.target.value)}
                  className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs font-normal"
                >
                  {dataset.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-semibold text-sage-800">
                <span>{t('p14.timeline.kindFilter')}</span>
                <select
                  value={timelineKind}
                  onChange={(e) => setTimelineKind(e.target.value as EmployeeTimelineItem['kind'] | 'all')}
                  className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs font-normal"
                >
                  <option value="all">{t('p14.timeline.allKinds')}</option>
                  <option value="activity">Activity / Handover</option>
                  <option value="acceptance">Acceptance</option>
                  <option value="delay">Delay</option>
                  <option value="evidence">Evidence</option>
                  <option value="note">Review Note</option>
                  <option value="closure">Closure</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-semibold text-sage-800">
                <span>{t('p14.timeline.fromDate')}</span>
                <input
                  type="date"
                  value={timelineFromDate}
                  onChange={(e) => setTimelineFromDate(e.target.value)}
                  className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs font-normal"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-semibold text-sage-800">
                <span>{t('p14.timeline.toDate')}</span>
                <input
                  type="date"
                  value={timelineToDate}
                  onChange={(e) => setTimelineToDate(e.target.value)}
                  className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs font-normal"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sage-600">
              <span className="font-mono">
                {t('p14.timeline.showingCount', { count: filteredTimelineItems.length })}
              </span>
              {(timelineFromDate || timelineToDate || timelineKind !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setTimelineFromDate('');
                    setTimelineToDate('');
                    setTimelineKind('all');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-sage-300 bg-sage-100 px-2 py-0.5 font-semibold text-sage-800 hover:bg-sage-200"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  {t('p14.timeline.clearFilters')}
                </button>
              )}
            </div>

            {filteredTimelineItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-sage-400 bg-white p-4 text-center text-xs text-sage-600">
                {t('p14.timeline.empty')}
              </p>
            ) : (
              <ol className="space-y-2 border-l border-sage-400 pl-4">
                {filteredTimelineItems.map((item) => (
                  <li key={item.id} className="relative rounded-lg border border-sage-300 bg-white p-2.5 text-xs">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-3 h-2 w-2 rounded-full bg-brand-green"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold capitalize text-dusad-green-700">
                        {item.kind}
                        {item.taskId ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenTask(item.taskId);
                            }}
                            className="ml-1.5 rounded border border-sage-300 bg-sage-100 px-1.5 py-0.5 font-mono text-[10px] text-dusad-green-700 hover:border-brand-green"
                          >
                            {item.taskId}
                          </button>
                        ) : null}
                      </span>
                      <span className="font-mono text-[10px] text-sage-600">{item.timestamp}</span>
                    </div>
                    <p className="mt-1 text-sage-900">{item.summary}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* 8. AI Studio (Mock / Local Preview Only) */}
        {activeTab === 'ai' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              <div className="rounded-xl border border-dusad-warm-500/40 bg-brand-orange-soft/70 p-3 text-xs text-[#7A3B08]">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('p14.ai.mockBadge')}
                </p>
                <p className="mt-1 leading-relaxed">{t('p14.ai.disclaimer')}</p>
              </div>
              <div className="rounded-xl border border-dusad-green-500/35 bg-brand-green-soft/60 p-3 text-xs text-dusad-green-800">
                <p className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('p14.ai.safetyTitle')}
                </p>
                <p className="mt-1 leading-relaxed">{t('p14.ai.safetyRules')}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Ask TASKPAD */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.askTitle')}</h4>
                <p className="mt-1 text-[11px] text-sage-600">
                  {t('p14.ai.askScopeNote', { count: scopedTasks.length })}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    aria-label={t('p14.ai.askTitle')}
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setAskAnswer(
                          localMockAiPreviewService.askTaskpad({
                            query: askInput,
                            dataset,
                            scopedTasks,
                            todayIso,
                            language,
                          })
                        );
                      }
                    }}
                    placeholder={t('p14.ai.askPlaceholder')}
                    className="min-w-0 flex-1 rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={() =>
                      setAskAnswer(
                        localMockAiPreviewService.askTaskpad({
                          query: askInput,
                          dataset,
                          scopedTasks,
                          todayIso,
                          language,
                        })
                      )
                    }
                  >
                    {t('p14.ai.askBtn')}
                  </Button>
                </div>
                {askAnswer && (
                  <p className="mt-2 rounded-lg border border-sage-300 bg-sage-100 p-2.5 text-xs text-sage-900">
                    {askAnswer}
                  </p>
                )}
              </section>

              {/* Voice-to-Task Draft */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.voiceTitle')}</h4>
                  {speechCtor && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={listening ? <MicOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={toggleVoiceCapture}
                    >
                      {listening ? t('p14.ai.voiceStop') : t('p14.ai.voiceStart')}
                    </Button>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-sage-600">{t('p14.ai.voicePermissionNote')}</p>
                {!speechCtor && (
                  <p className="mt-1 rounded border border-sage-300 bg-sage-100 px-2 py-1 text-[11px] text-sage-700">
                    {t('p14.ai.voiceUnsupported')}
                  </p>
                )}
                {voiceError && (
                  <p className="mt-1.5 text-[11px] font-medium text-status-danger" role="alert">
                    {voiceError}
                  </p>
                )}
                <textarea
                  rows={2}
                  aria-label={t('p14.ai.voiceTitle')}
                  value={voiceText}
                  onChange={(e) => setVoiceText(e.target.value)}
                  placeholder={t('p14.ai.voicePlaceholder')}
                  className="mt-2 w-full rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs"
                />
                {onOpenQuickCreateWithTitle && (
                  <div className="mt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!voiceText.trim()}
                      onClick={() => {
                        onClose();
                        onOpenQuickCreateWithTitle(voiceText.trim());
                      }}
                    >
                      {t('p14.ai.voiceUseBtn')}
                    </Button>
                  </div>
                )}
              </section>

              {/* Meeting-to-Task Extractor */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5 lg:col-span-2">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.meetingTitle')}</h4>
                <p className="mt-1 text-[11px] text-sage-600">{t('p14.ai.meetingHint')}</p>
                <textarea
                  rows={3}
                  aria-label={t('p14.ai.meetingTitle')}
                  value={meetingText}
                  onChange={(e) => setMeetingText(e.target.value)}
                  placeholder={t('p14.ai.meetingPlaceholder')}
                  className="mt-2 w-full rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!meetingText.trim()}
                    onClick={() => {
                      const extracted = localMockAiPreviewService.extractMeetingTasks(meetingText, language);
                      setMeetingDrafts(extracted);
                      const initialSel: Record<string, boolean> = {};
                      extracted.forEach((d) => {
                        initialSel[d.id] = true;
                      });
                      setSelectedMeetingIds(initialSel);
                    }}
                  >
                    {t('p14.ai.meetingBtn')}
                  </Button>
                  {onOpenQuickCreateWithTitle && meetingDrafts.length > 0 && (() => {
                    const selected = meetingDrafts.filter((d) => selectedMeetingIds[d.id]);
                    return (
                      <Button
                        size="sm"
                        disabled={selected.length === 0}
                        onClick={() => {
                          if (selected[0]?.title.trim()) {
                            onClose();
                            onOpenQuickCreateWithTitle(selected[0].title.trim());
                          }
                        }}
                      >
                        {t('p14.ai.meetingSendSelected', { count: selected.length })}
                      </Button>
                    );
                  })()}
                </div>
                {meetingDrafts.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {meetingDrafts.map((draft) => (
                      <li
                        key={draft.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${draft.title}`}
                          checked={Boolean(selectedMeetingIds[draft.id])}
                          onChange={(e) =>
                            setSelectedMeetingIds((prev) => ({
                              ...prev,
                              [draft.id]: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 accent-brand-green"
                        />
                        <div className="min-w-[200px] flex-1 space-y-1">
                          <input
                            type="text"
                            aria-label={t('p14.ai.meetingEditTitle')}
                            value={draft.title}
                            onChange={(e) =>
                              setMeetingDrafts((prev) =>
                                prev.map((d) => (d.id === draft.id ? { ...d, title: e.target.value } : d))
                              )
                            }
                            className="w-full rounded border border-sage-300 bg-white px-2 py-1 text-xs font-medium text-sage-900"
                          />
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-sage-600">
                            <select
                              aria-label={`${draft.id} priority`}
                              value={draft.priority}
                              onChange={(e) =>
                                setMeetingDrafts((prev) =>
                                  prev.map((d) =>
                                    d.id === draft.id
                                      ? { ...d, priority: e.target.value as TaskPriority }
                                      : d
                                  )
                                )
                              }
                              className="rounded border border-sage-300 bg-white px-1.5 py-0.5 text-[11px]"
                            >
                              <option value="High">High</option>
                              <option value="Medium">Medium</option>
                              <option value="Low">Low</option>
                            </select>
                            <span className="rounded border border-sage-300 bg-white px-1.5 py-0.5 text-[10px] font-medium">
                              {draft.suggestedCategory}
                            </span>
                            {draft.possibleDeadline && (
                              <span className="rounded bg-brand-green-soft px-1.5 py-0.5 text-[10px] font-semibold text-dusad-green-700">
                                {t('p14.ai.meetingDeadlineLabel')} {draft.possibleDeadline}
                              </span>
                            )}
                            {draft.isUncertain && (
                              <span className="rounded bg-brand-orange-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#9E470A]">
                                {t('p14.ai.meetingUncertain')}
                              </span>
                            )}
                          </div>
                        </div>
                        {onOpenQuickCreateWithTitle && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!draft.title.trim()}
                            onClick={() => {
                              onClose();
                              onOpenQuickCreateWithTitle(draft.title.trim());
                            }}
                          >
                            {t('p14.ai.openQuickCreate')}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Task Description & Checklist Assistant */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5 lg:col-span-2">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.assistantTitle')}</h4>
                <p className="mt-0.5 text-[11px] text-sage-600">{t('p14.ai.assistantSubtitle')}</p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-3">
                  <input
                    type="text"
                    aria-label={t('p14.ai.assistantInputTitle')}
                    placeholder={t('p14.ai.assistantInputTitlePh')}
                    value={assistTitle}
                    onChange={(e) => setAssistTitle(e.target.value)}
                    className="rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs md:col-span-2"
                  />
                  <select
                    aria-label={t('p14.ai.assistantCategory')}
                    value={assistCategory}
                    onChange={(e) => setAssistCategory(e.target.value as TaskCategory)}
                    className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="Daily">Daily</option>
                    <option value="Weekly">Weekly</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    type="text"
                    aria-label={t('p14.ai.assistantInputNotes')}
                    placeholder={t('p14.ai.assistantInputNotesPh')}
                    value={assistNotes}
                    onChange={(e) => setAssistNotes(e.target.value)}
                    className="rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs md:col-span-3"
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={handleGenerateAssistantDrafts}>
                    {t('p14.ai.assistantGenerateBtn')}
                  </Button>
                  {onOpenQuickCreateWithTitle && assistOutputTitle.trim() && (
                    <Button
                      size="sm"
                      onClick={() => {
                        onClose();
                        onOpenQuickCreateWithTitle(assistOutputTitle.trim());
                      }}
                    >
                      {t('p14.ai.assistantUseTitleBtn')}
                    </Button>
                  )}
                </div>
                {(assistOutputTitle || assistOutputDesc || assistOutputChecklist.length > 0) && (
                  <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <div className="space-y-2">
                      <label className="block text-[11px] font-semibold text-sage-800">
                        {t('p14.ai.assistantImprovedTitle')}
                        <input
                          type="text"
                          value={assistOutputTitle}
                          onChange={(e) => setAssistOutputTitle(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-sage-300 bg-sage-100/60 px-2.5 py-1.5 text-xs font-normal"
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-sage-800">
                        {t('p14.ai.assistantDescription')}
                        <textarea
                          rows={6}
                          value={assistOutputDesc}
                          onChange={(e) => setAssistOutputDesc(e.target.value)}
                          className="mt-1 min-h-[128px] w-full resize-y rounded-lg border border-sage-300 bg-sage-100/60 px-2.5 py-2 text-xs font-normal leading-relaxed"
                        />
                      </label>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-[11px] font-semibold text-sage-800">
                        {t('p14.ai.assistantInstructions')}
                        <textarea
                          rows={6}
                          value={assistOutputInstr}
                          onChange={(e) => setAssistOutputInstr(e.target.value)}
                          className="mt-1 min-h-[128px] w-full resize-y rounded-lg border border-sage-300 bg-sage-100/60 px-2.5 py-2 text-xs font-normal leading-relaxed"
                        />
                      </label>
                      <div className="rounded-lg border border-sage-300 bg-sage-100/60 p-2.5">
                        <p className="text-[11px] font-semibold text-sage-800">
                          {t('p14.ai.assistantChecklist')}
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs text-sage-800">
                          {assistOutputChecklist.map((step, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="font-mono text-[10px] text-dusad-green-700">{idx + 1}.</span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* Performance Insights */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.insightsTitle')}</h4>
                <p className="mt-0.5 text-[11px] text-sage-600">{t('p14.ai.insightsNote')}</p>
                <ul className="mt-2 space-y-1.5 text-xs text-sage-800">
                  {aiInsights.map((line, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-dusad-green-500" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Report Executive Brief */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.summaryTitle')}</h4>
                <p className="mt-0.5 text-[11px] text-sage-600">{t('p14.ai.summaryNote')}</p>
                <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-sage-300 bg-sage-100 p-2.5 font-sans text-[11px] leading-relaxed text-sage-900">
                  {aiReportSummary}
                </pre>
              </section>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
