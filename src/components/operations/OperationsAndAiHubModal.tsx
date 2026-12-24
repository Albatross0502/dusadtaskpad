import { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Megaphone,
  Mic,
  MicOff,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  UserCheck,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  CompanyAnnouncementRecord,
  DemoDataset,
  DepartmentObjectiveRecord,
  OperationsStateRecord,
  SlaConfigRecord,
  TaskRecord,
} from '../../types/domain';
import {
  acknowledgePolicyRecord,
  answerMockAskTaskpad,
  buildDailyPlannerGroups,
  buildEmployeeTimeline,
  buildMockPerformanceInsights,
  buildMockReportSummary,
  computeSlaBreaches,
  deriveObjectiveStatus,
  detectBottlenecks,
  evaluateWorkflowRules,
  extractMeetingTasksMock,
  toggleAnnouncementAck,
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
  canManageOps,
  onClose,
  onUpdateOperations,
  onOpenTask,
  onOpenQuickCreateWithTitle,
}: OperationsAndAiHubModalProps) {
  const { language, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<HubTab>('planner');

  // Announcement draft state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<CompanyAnnouncementRecord['severity']>('info');
  const [annDept, setAnnDept] = useState('all');

  // Objective draft state
  const [objTitle, setObjTitle] = useState('');
  const [objMetric, setObjMetric] = useState('');
  const [objDept, setObjDept] = useState(dataset.departments[0]?.id ?? 'dept-acc');
  const [objDate, setObjDate] = useState(todayIso);

  // SLA draft state
  const [slaDraft, setSlaDraft] = useState<SlaConfigRecord>(operationsState.slaConfig);

  // Timeline selection
  const [timelineEmpId, setTimelineEmpId] = useState(dataset.employees[0]?.id ?? '');

  // Mock AI Studio state
  const [askInput, setAskInput] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [meetingText, setMeetingText] = useState('');
  const [meetingDrafts, setMeetingDrafts] = useState<ReturnType<typeof extractMeetingTasksMock>>([]);
  const [voiceText, setVoiceText] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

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

  const planner = useMemo(
    () => buildDailyPlannerGroups(scopedTasks, dataset.tasks, todayIso),
    [scopedTasks, dataset.tasks, todayIso]
  );
  const bottlenecks = useMemo(
    () => detectBottlenecks(dataset, scopedTasks, todayIso),
    [dataset, scopedTasks, todayIso]
  );
  const ruleMatches = useMemo(
    () => evaluateWorkflowRules(operationsState.workflowRules, scopedTasks, dataset.tasks, todayIso),
    [operationsState.workflowRules, scopedTasks, dataset.tasks, todayIso]
  );
  const slaBreaches = useMemo(
    () => computeSlaBreaches(scopedTasks, operationsState.slaConfig, todayIso),
    [scopedTasks, operationsState.slaConfig, todayIso]
  );
  const timelineItems = useMemo(
    () => (timelineEmpId ? buildEmployeeTimeline(timelineEmpId, dataset) : []),
    [timelineEmpId, dataset]
  );
  const aiInsights = useMemo(
    () => buildMockPerformanceInsights(dataset, scopedTasks, todayIso),
    [dataset, scopedTasks, todayIso]
  );
  const aiReportSummary = useMemo(
    () => buildMockReportSummary(dataset, scopedTasks, todayIso),
    [dataset, scopedTasks, todayIso]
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

  function handlePostAnnouncement() {
    if (!annTitle.trim() || !annBody.trim()) return;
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
      'Announcement posted.'
    );
    setAnnTitle('');
    setAnnBody('');
  }

  function handleAddObjective() {
    if (!objTitle.trim() || !objMetric.trim()) return;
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
      'Department objective added.'
    );
    setObjTitle('');
    setObjMetric('');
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
    onUpdateOperations(
      {
        ...operationsState,
        slaConfig: { ...slaDraft, updatedAt: timestamp, updatedBy: currentUserName },
      },
      'SLA targets saved locally.'
    );
  }

  function toggleVoiceCapture() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    if (!speechCtor) return;
    const rec = new speechCtor();
    rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript ?? '';
      if (text) setVoiceText((prev) => (prev ? `${prev} ${text}` : text));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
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
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand-green bg-brand-green text-white'
                    : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1. Daily Work Planner */}
        {activeTab === 'planner' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(
              [
                { key: 'emergency', title: t('p14.planner.emergency'), items: planner.emergency, accent: 'border-status-danger/40 bg-status-danger/5' },
                { key: 'overdue', title: t('p14.planner.overdue'), items: planner.overdue, accent: 'border-dusad-warm-500/40 bg-brand-orange-soft/40' },
                { key: 'dueToday', title: t('p14.planner.dueToday'), items: planner.dueToday, accent: 'border-dusad-green-500/40 bg-brand-green-soft/40' },
                { key: 'nextThreeDays', title: t('p14.planner.nextThreeDays'), items: planner.nextThreeDays, accent: 'border-sage-400 bg-sage-100/70' },
                { key: 'blocked', title: t('p14.planner.blocked'), items: planner.blocked, accent: 'border-status-danger/30 bg-sage-100/70' },
              ] as const
            ).map((bucket) => (
              <section
                key={bucket.key}
                className={`rounded-xl border p-3 ${bucket.accent} ${
                  bucket.key === 'blocked' ? 'md:col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-sage-900">
                    {bucket.key === 'emergency' && (
                      <AlertOctagon className="h-3.5 w-3.5 text-status-danger" aria-hidden="true" />
                    )}
                    {bucket.title}
                  </h4>
                  <span className="font-mono text-xs font-semibold text-sage-800">
                    {bucket.items.length}
                  </span>
                </div>
                {bucket.items.length === 0 ? (
                  <p className="mt-2 text-[11px] text-sage-600">{t('p14.planner.emptyGroup')}</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {bucket.items.slice(0, 5).map((task) => (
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
                )}
              </section>
            ))}
          </div>
        )}

        {/* 2. Intelligence (Bottlenecks & Workflow Rules) */}
        {activeTab === 'intelligence' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-sage-400 bg-white p-4">
              <h4 className="font-display text-sm font-semibold text-sage-900">
                {t('p14.intel.bottlenecksTitle')}
              </h4>
              {bottlenecks.length === 0 ? (
                <p className="mt-2 text-xs text-sage-600">{t('p14.intel.bottlenecksEmpty')}</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-sage-300 text-[11px] text-sage-600">
                        <th className="py-1.5 pr-2">Entity</th>
                        <th className="px-2 py-1.5">Type</th>
                        <th className="px-2 py-1.5 text-right">Overdue</th>
                        <th className="px-2 py-1.5 text-right">Blocked</th>
                        <th className="px-2 py-1.5 text-right">Review</th>
                        <th className="py-1.5 pl-2 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-200">
                      {bottlenecks.map((b) => (
                        <tr key={`${b.kind}-${b.id}`}>
                          <td className="py-1.5 pr-2 font-medium text-sage-900">{b.name}</td>
                          <td className="px-2 py-1.5 capitalize text-sage-600">{b.kind}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{b.overdueCount}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{b.blockedCount}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{b.pendingReviewCount}</td>
                          <td className="py-1.5 pl-2 text-right font-mono font-semibold text-status-danger">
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
                          {rule.enabled ? 'Enabled' : 'Paused'}
                        </button>
                      </div>
                      <p className="mt-0.5 text-[11px] text-sage-700">{rule.actionLabel}</p>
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
        )}

        {/* 3. Announcements */}
        {activeTab === 'announcements' && (
          <div className="flex flex-col gap-4">
            {canManageOps && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-sage-400 bg-sage-100/60 p-3 md:grid-cols-2">
                <input
                  type="text"
                  aria-label={t('p14.announcements.titleLabel')}
                  placeholder={t('p14.announcements.titleLabel')}
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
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
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="urgent">Urgent</option>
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
                  onChange={(e) => setAnnBody(e.target.value)}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs md:col-span-2"
                />
                <div className="md:col-span-2">
                  <Button
                    size="sm"
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    disabled={!annTitle.trim() || !annBody.trim()}
                    onClick={handlePostAnnouncement}
                  >
                    {t('p14.announcements.postBtn')}
                  </Button>
                </div>
              </div>
            )}

            <ul className="space-y-2.5">
              {operationsState.announcements.map((ann) => {
                const acked = ann.acknowledgedByIds.includes(currentUserId);
                const deptLabel =
                  ann.departmentId === 'all'
                    ? t('p14.announcements.allDepts')
                    : dataset.departments.find((d) => d.id === ann.departmentId)?.name ?? ann.departmentId;
                return (
                  <li key={ann.id} className="rounded-xl border border-sage-400 bg-white p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-sage-900">{ann.title}</p>
                        <p className="text-[11px] text-sage-600">
                          {deptLabel} · {ann.createdByName} · {ann.createdAt}
                        </p>
                      </div>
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
                    <p className="mt-2 text-xs leading-relaxed text-sage-800">{ann.body}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* 4. Policy Acknowledgements */}
        {activeTab === 'policies' && (
          <ul className="space-y-3">
            {operationsState.policies.map((pol) => {
              const userAck = pol.acknowledgedBy.some((a) => a.userId === currentUserId);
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
                          'Policy acknowledged.'
                        )
                      }
                    >
                      {userAck ? t('p14.policies.acked') : t('p14.policies.ackBtn')}
                    </Button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-sage-800">{pol.summary}</p>
                </li>
              );
            })}
          </ul>
        )}

        {/* 5. Department Objectives */}
        {activeTab === 'objectives' && (
          <div className="flex flex-col gap-4">
            {canManageOps && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-sage-400 bg-sage-100/60 p-3 md:grid-cols-2">
                <input
                  type="text"
                  aria-label={t('p14.objectives.titleLabel')}
                  placeholder={t('p14.objectives.titleLabel')}
                  value={objTitle}
                  onChange={(e) => setObjTitle(e.target.value)}
                  className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label={t('p14.objectives.metricLabel')}
                  placeholder={t('p14.objectives.metricLabel')}
                  value={objMetric}
                  onChange={(e) => setObjMetric(e.target.value)}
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
                <div className="md:col-span-2">
                  <Button
                    size="sm"
                    disabled={!objTitle.trim() || !objMetric.trim()}
                    onClick={handleAddObjective}
                  >
                    {t('p14.objectives.addBtn')}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {operationsState.objectives.map((obj) => {
                const dName =
                  dataset.departments.find((d) => d.id === obj.departmentId)?.name ?? obj.departmentId;
                const badgeTone =
                  obj.status === 'On Track'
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
                      <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}>
                        {obj.status}
                      </span>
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
          </div>
        )}

        {/* 6. SLA Config & Live Breaches */}
        {activeTab === 'sla' && (
          <div className="flex flex-col gap-4">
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

            <div className="rounded-xl border border-sage-400 bg-sage-100/60 p-4">
              <h4 className="font-display text-sm font-semibold text-sage-900">
                {t('p14.sla.title')}
              </h4>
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
                      onChange={(e) =>
                        setSlaDraft((prev) => ({
                          ...prev,
                          [field.key]: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                ))}
              </div>
              {canManageOps && (
                <div className="mt-3">
                  <Button size="sm" onClick={handleSaveSla}>
                    {t('p14.sla.saveBtn')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 7. Employee Activity Timeline */}
        {activeTab === 'timeline' && (
          <div className="flex flex-col gap-3">
            <div className="max-w-xs">
              <label className="mb-1 block text-xs font-semibold text-sage-800" htmlFor="p14-emp-tl">
                {t('p14.timeline.selectEmployee')}
              </label>
              <select
                id="p14-emp-tl"
                value={timelineEmpId}
                onChange={(e) => setTimelineEmpId(e.target.value)}
                className="w-full rounded-lg border border-sage-400 bg-white px-2.5 py-1.5 text-xs"
              >
                {dataset.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            {timelineItems.length === 0 ? (
              <p className="text-xs text-sage-600">{t('p14.timeline.empty')}</p>
            ) : (
              <ol className="space-y-2 border-l border-sage-400 pl-4">
                {timelineItems.map((item) => (
                  <li key={item.id} className="relative rounded-lg border border-sage-300 bg-white p-2.5 text-xs">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-3 h-2 w-2 rounded-full bg-brand-green"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold capitalize text-dusad-green-700">
                        {item.kind}
                        {item.taskId ? ` · ${item.taskId}` : ''}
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
            <div className="rounded-xl border border-dusad-warm-500/40 bg-brand-orange-soft/70 p-3 text-xs text-[#7A3B08]">
              <p className="flex items-center gap-1.5 font-semibold">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {t('p14.ai.mockBadge')}
              </p>
              <p className="mt-1 leading-relaxed">{t('p14.ai.disclaimer')}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Ask TASKPAD */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.askTitle')}</h4>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                    placeholder={t('p14.ai.askPlaceholder')}
                    className="min-w-0 flex-1 rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={() =>
                      setAskAnswer(answerMockAskTaskpad(askInput, dataset, scopedTasks, todayIso))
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
                {!speechCtor && (
                  <p className="mt-1 text-[11px] text-sage-600">{t('p14.ai.voiceUnsupported')}</p>
                )}
                <textarea
                  rows={2}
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
                <textarea
                  rows={3}
                  value={meetingText}
                  onChange={(e) => setMeetingText(e.target.value)}
                  placeholder={t('p14.ai.meetingPlaceholder')}
                  className="mt-2 w-full rounded-lg border border-sage-400 px-2.5 py-1.5 text-xs"
                />
                <div className="mt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!meetingText.trim()}
                    onClick={() => setMeetingDrafts(extractMeetingTasksMock(meetingText))}
                  >
                    {t('p14.ai.meetingBtn')}
                  </Button>
                </div>
                {meetingDrafts.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {meetingDrafts.map((draft) => (
                      <li
                        key={draft.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-300 bg-sage-100/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-sage-900">{draft.title}</p>
                          <p className="text-[11px] text-sage-600">
                            {draft.priority} · {draft.suggestedCategory}
                          </p>
                        </div>
                        {onOpenQuickCreateWithTitle && (
                          <Button
                            size="sm"
                            onClick={() => {
                              onClose();
                              onOpenQuickCreateWithTitle(draft.title);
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

              {/* Performance Insights */}
              <section className="rounded-xl border border-sage-400 bg-white p-3.5">
                <h4 className="text-xs font-semibold text-sage-900">{t('p14.ai.insightsTitle')}</h4>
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
