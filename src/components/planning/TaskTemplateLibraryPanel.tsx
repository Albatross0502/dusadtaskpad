import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Copy,
  FilePlus2,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskTemplateRecord,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { getTaskCategoryLabel, getTaskPriorityLabel } from '../../utils/i18n';
import { getSubDepartmentRecords } from '../../utils/organisation';
import {
  addDaysIso,
  getTaskTemplatesList,
  validateTaskTemplateForm,
  type TaskTemplateErrors,
  type TaskTemplateInput,
} from '../../utils/planning';
import {
  APPROVAL_CHAIN_OPTIONS,
  EVIDENCE_OPTIONS,
  TASK_TYPE_OPTIONS,
} from '../../utils/tasks';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SelectInput, TextArea, TextInput } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';

interface TaskTemplateLibraryPanelProps {
  dataset: DemoDataset;
  todayIso: string;
  activeEmployeeId?: string;
  onSaveTaskTemplate: (
    input: TaskTemplateInput,
    editingTemplate?: TaskTemplateRecord | null
  ) => void;
  onToggleTaskTemplate: (templateId: string) => void;
  onDuplicateTaskTemplate: (templateId: string) => void;
  onDeleteTaskTemplate: (templateId: string) => void;
  onGenerateFromTaskTemplate: (
    templateId: string,
    overrides: {
      assigneeId: string;
      reviewerId: string;
      dueDate: string;
      dueTime: string;
    }
  ) => { ok: boolean; error?: string };
  onOpenTemplateInTaskForm: (
    template: TaskTemplateRecord,
    overrides: {
      assigneeId: string;
      reviewerId: string;
      dueDate: string;
      dueTime: string;
    }
  ) => void;
}

function buildInitialTemplateForm(
  dataset: DemoDataset,
  activeEmployeeId?: string,
  editing?: TaskTemplateRecord | null
): TaskTemplateInput {
  if (editing) {
    return {
      title: editing.title,
      instructions: editing.instructions,
      departmentId: editing.departmentId,
      subDepartment: editing.subDepartment ?? '',
      category: editing.category,
      taskType: editing.taskType,
      priority: editing.priority,
      defaultAssigneeId: editing.defaultAssigneeId,
      defaultReviewerId: editing.defaultReviewerId,
      defaultDueTime: editing.defaultDueTime,
      defaultOffsetDays: editing.defaultOffsetDays,
      approvalChain: [...editing.approvalChain],
      requiredEvidence: editing.requiredEvidence,
      checklistNote: editing.checklistNote ?? '',
      active: editing.active,
    };
  }
  const activeDept =
    dataset.departments.find((d) => d.active && d.id === 'dept-acc') ??
    dataset.departments.find((d) => d.active) ??
    dataset.departments[0];
  const fallbackAssignee = activeEmployeeId ?? dataset.employees[0]?.id ?? '';
  const fallbackReviewer =
    dataset.employees.find((e) => e.id === fallbackAssignee)?.managerId ??
    dataset.employees[0]?.id ??
    '';

  return {
    title: '',
    instructions: '',
    departmentId: activeDept?.id ?? '',
    subDepartment: '',
    category: 'Other',
    taskType: 'Operational',
    priority: 'Medium',
    defaultAssigneeId: fallbackAssignee,
    defaultReviewerId: fallbackReviewer,
    defaultDueTime: '17:00',
    defaultOffsetDays: 1,
    approvalChain: ['Department Manager'],
    requiredEvidence: 'Written Summary',
    checklistNote: '',
    active: true,
  };
}

export function TaskTemplateLibraryPanel({
  dataset,
  todayIso,
  activeEmployeeId,
  onSaveTaskTemplate,
  onToggleTaskTemplate,
  onDuplicateTaskTemplate,
  onDeleteTaskTemplate,
  onGenerateFromTaskTemplate,
  onOpenTemplateInTaskForm,
}: TaskTemplateLibraryPanelProps) {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Paused'>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskTemplateRecord | null>(null);
  const [form, setForm] = useState<TaskTemplateInput>(() =>
    buildInitialTemplateForm(dataset, activeEmployeeId)
  );
  const [errors, setErrors] = useState<TaskTemplateErrors>({});

  const [pendingDelete, setPendingDelete] = useState<TaskTemplateRecord | null>(null);

  const [applying, setApplying] = useState<TaskTemplateRecord | null>(null);
  const [applyAssigneeId, setApplyAssigneeId] = useState('');
  const [applyReviewerId, setApplyReviewerId] = useState('');
  const [applyDueDate, setApplyDueDate] = useState(todayIso);
  const [applyDueTime, setApplyDueTime] = useState('17:00');
  const [applyError, setApplyError] = useState<string | null>(null);

  const templates = useMemo(() => getTaskTemplatesList(dataset), [dataset]);

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d])),
    [dataset.departments]
  );
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';

  const visibleTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (deptFilter !== 'All' && tpl.departmentId !== deptFilter) {
        return false;
      }
      if (categoryFilter !== 'All' && tpl.category !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'Active' && !tpl.active) {
        return false;
      }
      if (statusFilter === 'Paused' && tpl.active) {
        return false;
      }
      if (q) {
        const haystack = `${tpl.id} ${tpl.title} ${tpl.instructions} ${tpl.checklistNote ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [templates, searchQuery, deptFilter, categoryFilter, statusFilter]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    deptFilter !== 'All' ||
    categoryFilter !== 'All' ||
    statusFilter !== 'All';

  const selectedDept = deptById.get(form.departmentId);
  const selectableDepartments = dataset.departments.filter(
    (d) => (d.active && !d.isLegacyDemo) || (editing && d.id === editing.departmentId)
  );
  const subDeptOptions = selectedDept
    ? getSubDepartmentRecords(selectedDept).filter(
        (s) =>
          s.active ||
          (editing && editing.departmentId === selectedDept.id && editing.subDepartment === s.name)
      )
    : [];

  function openCreate() {
    setEditing(null);
    setForm(buildInitialTemplateForm(dataset, activeEmployeeId));
    setErrors({});
    setModalOpen(true);
  }

  function openEdit(tpl: TaskTemplateRecord) {
    setEditing(tpl);
    setForm(buildInitialTemplateForm(dataset, activeEmployeeId, tpl));
    setErrors({});
    setModalOpen(true);
  }

  function openApply(tpl: TaskTemplateRecord) {
    setApplying(tpl);
    setApplyAssigneeId(tpl.defaultAssigneeId);
    setApplyReviewerId(tpl.defaultReviewerId);
    setApplyDueDate(addDaysIso(todayIso, tpl.defaultOffsetDays));
    setApplyDueTime(tpl.defaultDueTime);
    setApplyError(null);
  }

  function handleSaveSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateTaskTemplateForm(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    onSaveTaskTemplate(form, editing);
    setModalOpen(false);
    setEditing(null);
  }

  function toggleApprovalStep(stage: string) {
    setForm((prev) => {
      const exists = prev.approvalChain.includes(stage);
      return {
        ...prev,
        approvalChain: exists
          ? prev.approvalChain.filter((s) => s !== stage)
          : [...prev.approvalChain, stage],
      };
    });
  }

  const applyingDept = applying ? deptById.get(applying.departmentId) : undefined;
  const applyingDeptRestricted = Boolean(applyingDept && !applyingDept.active);

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
            {t(
              visibleTemplates.length === 1
                ? 'planning.templates.shownSingular'
                : 'planning.templates.shownPlural',
              { count: visibleTemplates.length }
            )}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {t('planning.templates.title')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('planning.templates.subtitle')}</p>
        </div>
        <Button
          variant="primary"
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={openCreate}
          className="self-start sm:self-auto"
        >
          {t('planning.templates.newTemplate')}
        </Button>
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-2.5 rounded-lg border border-brand-green/25 bg-dusad-green-100/55 px-4 py-3 text-xs text-sage-900">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <div>
          <p className="font-semibold text-dusad-green-700">{t('planning.templates.infoTitle')}</p>
          <p className="mt-0.5 leading-relaxed text-sage-800">{t('planning.templates.infoBody')}</p>
        </div>
      </div>

      {/* Filters */}
      <Surface className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('planning.templates.searchPlaceholder')}
              aria-label={t('planning.templates.searchPlaceholder')}
              className="min-h-10 w-full rounded-lg border border-sage-500 bg-white pl-9 pr-3 text-xs text-sage-900 placeholder:text-sage-700/75 focus:border-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
            />
          </div>

          <select
            value={deptFilter}
            aria-label={t('planning.templates.allDepartments')}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
          >
            <option value="All">{t('planning.templates.allDepartments')}</option>
            {dataset.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.active ? d.name : `${d.name} ${t('planning.recurring.restrictedHist')}`}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            aria-label={t('planning.templates.allCategories')}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | TaskCategory)}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
          >
            <option value="All">{t('planning.templates.allCategories')}</option>
            {(['Daily', 'Weekly', 'Monthly', 'Other'] as TaskCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {getTaskCategoryLabel(language, cat)}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            aria-label={t('planning.templates.allStatuses')}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Active' | 'Paused')}
            className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green/30"
          >
            <option value="All">{t('planning.templates.allStatuses')}</option>
            <option value="Active">{t('planning.templates.statusActive')}</option>
            <option value="Paused">{t('planning.templates.statusPaused')}</option>
          </select>
        </div>
      </Surface>

      {/* Template Cards Grid */}
      {visibleTemplates.length === 0 ? (
        <Surface className="overflow-hidden">
          <EmptyState
            title={t('planning.templates.emptyTitle')}
            description={
              hasActiveFilters
                ? t('planning.templates.emptyFiltered')
                : t('planning.templates.emptyAll')
            }
            actionLabel={
              hasActiveFilters
                ? t('planning.templates.resetFilters')
                : t('planning.templates.newTemplate')
            }
            onAction={
              hasActiveFilters
                ? () => {
                    setSearchQuery('');
                    setDeptFilter('All');
                    setCategoryFilter('All');
                    setStatusFilter('All');
                  }
                : openCreate
            }
          />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleTemplates.map((tpl) => {
            const dept = deptById.get(tpl.departmentId);
            const deptRestricted = Boolean(dept && !dept.active);
            return (
              <Surface
                key={tpl.id}
                className={`flex flex-col justify-between gap-4 p-5 ${
                  !tpl.active ? 'opacity-80' : ''
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-dusad-green-700">
                        {tpl.id}
                      </span>
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          tpl.active
                            ? 'bg-dusad-green-100 text-dusad-green-700'
                            : 'bg-sage-300/80 text-sage-700'
                        }`}
                      >
                        {tpl.active
                          ? t('planning.templates.statusActive')
                          : t('planning.templates.statusPaused')}
                      </span>
                      <span className="rounded-md bg-sage-200 px-2 py-0.5 text-[11px] font-medium text-sage-800">
                        {t('planning.templates.badgeUsed', { count: tpl.usageCount })}
                      </span>
                      {deptRestricted && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-brand-orange-soft px-2 py-0.5 text-[11px] font-semibold text-[#7A3B08]">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {t('planning.templates.badgeRestricted')}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-sage-700">
                      {t('planning.templates.badgeOffsetDue', {
                        days: tpl.defaultOffsetDays,
                        time: tpl.defaultDueTime,
                      })}
                    </span>
                  </div>

                  <h3 className="mt-2.5 font-display text-base font-semibold text-sage-900">
                    {tpl.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-sage-700">
                    {tpl.instructions}
                  </p>

                  {tpl.checklistNote && (
                    <p className="mt-2.5 rounded-md border border-sage-300 bg-sage-100/75 px-3 py-1.5 text-[11px] text-sage-800">
                      {tpl.checklistNote}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-sage-700">
                    <span>
                      <strong className="font-medium text-sage-900">{dept?.name ?? '—'}</strong>
                      {tpl.subDepartment ? ` / ${tpl.subDepartment}` : ''}
                    </span>
                    <span>
                      {getTaskCategoryLabel(language, tpl.category)} ·{' '}
                      {getTaskPriorityLabel(language, tpl.priority)}
                    </span>
                    <span>{empName(tpl.defaultAssigneeId)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300/70 pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => openApply(tpl)}
                  >
                    {t('planning.templates.applyPreviewBtn')}
                  </Button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={t(
                        tpl.active
                          ? 'planning.templates.pauseAria'
                          : 'planning.templates.resumeAria',
                        { id: tpl.id }
                      )}
                      onClick={() => onToggleTaskTemplate(tpl.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                    >
                      {tpl.active ? (
                        <Pause className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Play className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={t('planning.templates.duplicateAria', { id: tpl.id })}
                      onClick={() => onDuplicateTaskTemplate(tpl.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('planning.templates.editAria', { id: tpl.id })}
                      onClick={() => openEdit(tpl)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('planning.templates.deleteAria', { id: tpl.id })}
                      onClick={() => setPendingDelete(tpl)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Create / Edit Task Template Modal */}
      <Modal
        open={modalOpen}
        title={
          editing
            ? t('planning.templates.modalEditTitle', { id: editing.id })
            : t('planning.templates.modalCreateTitle')
        }
        subtitle={t('planning.templates.modalSubtitle')}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextInput
                id="task-tpl-title"
                label={t('planning.templates.fieldTitle')}
                required
                value={form.title}
                error={errors.title}
                placeholder={t('planning.templates.fieldTitlePlaceholder')}
                onChange={(e) => {
                  setForm((p) => ({ ...p, title: e.target.value }));
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
              />
            </div>

            <div className="sm:col-span-2">
              <TextArea
                id="task-tpl-instructions"
                label={t('planning.templates.fieldInstructions')}
                required
                rows={3}
                value={form.instructions}
                error={errors.instructions}
                placeholder={t('planning.templates.fieldInstructionsPlaceholder')}
                onChange={(e) => {
                  setForm((p) => ({ ...p, instructions: e.target.value }));
                  if (errors.instructions)
                    setErrors((prev) => ({ ...prev, instructions: undefined }));
                }}
              />
            </div>

            <SelectInput
              id="task-tpl-dept"
              label={t('planning.templates.fieldDept')}
              required
              value={form.departmentId}
              error={errors.departmentId}
              onChange={(e) => {
                setForm((p) => ({ ...p, departmentId: e.target.value, subDepartment: '' }));
                if (errors.departmentId) setErrors((prev) => ({ ...prev, departmentId: undefined }));
              }}
              options={selectableDepartments.map((d) => ({
                value: d.id,
                label: d.active ? d.name : `${d.name} ${t('planning.recurring.restrictedHist')}`,
              }))}
            />

            {subDeptOptions.length > 0 ? (
              <SelectInput
                id="task-tpl-subdept"
                label={t('planning.templates.fieldSubDept')}
                value={form.subDepartment}
                onChange={(e) => setForm((p) => ({ ...p, subDepartment: e.target.value }))}
                options={[
                  { value: '', label: t('planning.recurring.noneGeneral') },
                  ...subDeptOptions.map((s) => ({
                    value: s.name,
                    label: s.active
                      ? s.name
                      : `${s.name} ${t('planning.recurring.restrictedHist')}`,
                  })),
                ]}
              />
            ) : (
              <SelectInput
                id="task-tpl-type"
                label={t('planning.templates.fieldTaskType')}
                value={form.taskType}
                onChange={(e) => setForm((p) => ({ ...p, taskType: e.target.value }))}
                options={TASK_TYPE_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            )}

            {subDeptOptions.length > 0 && (
              <SelectInput
                id="task-tpl-type"
                label={t('planning.templates.fieldTaskType')}
                value={form.taskType}
                onChange={(e) => setForm((p) => ({ ...p, taskType: e.target.value }))}
                options={TASK_TYPE_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            )}

            <SelectInput
              id="task-tpl-category"
              label={t('planning.templates.fieldCategory')}
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as TaskCategory }))}
              options={(['Daily', 'Weekly', 'Monthly', 'Other'] as TaskCategory[]).map((cat) => ({
                value: cat,
                label: getTaskCategoryLabel(language, cat),
              }))}
            />

            <SelectInput
              id="task-tpl-priority"
              label={t('planning.templates.fieldPriority')}
              value={form.priority}
              onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value as TaskPriority }))}
              options={(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => ({
                value: p,
                label: getTaskPriorityLabel(language, p),
              }))}
            />

            <SelectInput
              id="task-tpl-assignee"
              label={t('planning.templates.fieldAssignee')}
              required
              value={form.defaultAssigneeId}
              error={errors.defaultAssigneeId}
              onChange={(e) => {
                setForm((p) => ({ ...p, defaultAssigneeId: e.target.value }));
                if (errors.defaultAssigneeId)
                  setErrors((prev) => ({ ...prev, defaultAssigneeId: undefined }));
              }}
              options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
            />

            <SelectInput
              id="task-tpl-reviewer"
              label={t('planning.templates.fieldReviewer')}
              required
              value={form.defaultReviewerId}
              error={errors.defaultReviewerId}
              onChange={(e) => {
                setForm((p) => ({ ...p, defaultReviewerId: e.target.value }));
                if (errors.defaultReviewerId)
                  setErrors((prev) => ({ ...prev, defaultReviewerId: undefined }));
              }}
              options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
            />

            <TextInput
              id="task-tpl-offset"
              label={t('planning.templates.fieldOffsetDays')}
              type="number"
              min={0}
              max={365}
              value={String(form.defaultOffsetDays)}
              error={errors.defaultOffsetDays}
              helperText={t('planning.templates.fieldOffsetHelper')}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                setForm((p) => ({ ...p, defaultOffsetDays: Number.isNaN(parsed) ? 0 : parsed }));
                if (errors.defaultOffsetDays)
                  setErrors((prev) => ({ ...prev, defaultOffsetDays: undefined }));
              }}
            />

            <TextInput
              id="task-tpl-time"
              label={t('planning.templates.fieldDueTime')}
              type="time"
              required
              value={form.defaultDueTime}
              error={errors.defaultDueTime}
              onChange={(e) => {
                setForm((p) => ({ ...p, defaultDueTime: e.target.value }));
                if (errors.defaultDueTime)
                  setErrors((prev) => ({ ...prev, defaultDueTime: undefined }));
              }}
            />

            <div className="sm:col-span-2">
              <SelectInput
                id="task-tpl-evidence"
                label={t('planning.templates.fieldEvidence')}
                value={form.requiredEvidence}
                onChange={(e) => setForm((p) => ({ ...p, requiredEvidence: e.target.value }))}
                options={EVIDENCE_OPTIONS.map((ev) => ({ value: ev, label: ev }))}
              />
            </div>

            <div className="sm:col-span-2">
              <p className="text-sm font-medium text-sage-900">
                {t('planning.templates.fieldApprovalSeq')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {APPROVAL_CHAIN_OPTIONS.map((stage) => {
                  const active = form.approvalChain.includes(stage);
                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => toggleApprovalStep(stage)}
                      className={`min-h-8 rounded-lg border px-3 text-xs font-medium transition-colors ${
                        active
                          ? 'border-dusad-warm-500 bg-brand-orange-soft font-semibold text-[#7A3B08]'
                          : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                      }`}
                    >
                      {stage}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <TextArea
                id="task-tpl-checklist"
                label={t('planning.templates.fieldChecklist')}
                rows={2}
                value={form.checklistNote}
                placeholder={t('planning.templates.fieldChecklistPlaceholder')}
                onChange={(e) => setForm((p) => ({ ...p, checklistNote: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-sage-300 pt-4">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
            >
              {t('planning.recurring.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {editing
                ? t('planning.templates.saveTemplate')
                : t('planning.templates.createTemplate')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Apply / Preview Modal */}
      <Modal
        open={Boolean(applying)}
        title={applying ? t('planning.templates.applyModalTitle', { id: applying.id }) : ''}
        subtitle={t('planning.templates.applyModalSubtitle')}
        onClose={() => {
          setApplying(null);
          setApplyError(null);
        }}
        maxWidthClass="max-w-lg"
      >
        {applying && (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-sage-400 bg-sage-100/70 p-3.5 text-xs">
              <p className="font-semibold text-sage-900">{applying.title}</p>
              <p className="mt-1 leading-relaxed text-sage-800">{applying.instructions}</p>
              {applying.checklistNote && (
                <p className="mt-2 border-t border-sage-300 pt-2 text-[11px] text-sage-700">
                  <strong className="text-sage-900">
                    {t('planning.templates.applyChecklistLabel')}:
                  </strong>{' '}
                  {applying.checklistNote}
                </p>
              )}
            </div>

            {applyingDeptRestricted && (
              <div className="flex items-start gap-2 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-3.5 py-2.5 text-xs text-[#7A3B08]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  {t('planning.templates.applyRestrictedError', {
                    dept: applyingDept?.name ?? applying.departmentId,
                  })}
                </p>
              </div>
            )}

            {!applying.active && (
              <div className="rounded-lg border border-sage-500 bg-sage-200/75 px-3.5 py-2.5 text-xs text-sage-800">
                {t('planning.templates.applyPausedError')}
              </div>
            )}

            {applyError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-status-danger/35 bg-status-danger/8 px-3.5 py-2.5 text-xs font-medium text-status-danger"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{applyError}</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectInput
                id="apply-tpl-assignee"
                label={t('planning.templates.applyAssignee')}
                value={applyAssigneeId}
                onChange={(e) => {
                  setApplyAssigneeId(e.target.value);
                  if (applyError) setApplyError(null);
                }}
                options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
              />
              <SelectInput
                id="apply-tpl-reviewer"
                label={t('planning.templates.applyReviewer')}
                value={applyReviewerId}
                onChange={(e) => setApplyReviewerId(e.target.value)}
                options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
              />
              <TextInput
                id="apply-tpl-due"
                label={t('planning.templates.applyDueDate')}
                type="date"
                value={applyDueDate}
                onChange={(e) => {
                  setApplyDueDate(e.target.value);
                  if (applyError) setApplyError(null);
                }}
              />
              <TextInput
                id="apply-tpl-time"
                label={t('planning.templates.applyDueTime')}
                type="time"
                value={applyDueTime}
                onChange={(e) => setApplyDueTime(e.target.value)}
              />
            </div>

            <p className="text-[11px] text-sage-700">
              {t('planning.templates.applyDuplicateNote')}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sage-300 pt-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setApplying(null);
                  setApplyError(null);
                }}
              >
                {t('planning.recurring.cancel')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onOpenTemplateInTaskForm(applying, {
                    assigneeId: applyAssigneeId,
                    reviewerId: applyReviewerId,
                    dueDate: applyDueDate,
                    dueTime: applyDueTime,
                  });
                  setApplying(null);
                  setApplyError(null);
                }}
              >
                {t('planning.templates.openInFormBtn')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!applying.active || applyingDeptRestricted}
                onClick={() => {
                  const res = onGenerateFromTaskTemplate(applying.id, {
                    assigneeId: applyAssigneeId,
                    reviewerId: applyReviewerId,
                    dueDate: applyDueDate,
                    dueTime: applyDueTime,
                  });
                  if (res.ok) {
                    setApplying(null);
                    setApplyError(null);
                  } else {
                    setApplyError(res.error ?? 'Could not create task from template.');
                  }
                }}
              >
                {t('planning.templates.generateNowBtn')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete
            ? t('planning.templates.deleteTitle', { id: pendingDelete.id })
            : ''
        }
        description={
          pendingDelete
            ? t('planning.templates.deleteBody', { title: pendingDelete.title })
            : ''
        }
        confirmLabel={t('planning.templates.confirmDelete')}
        cancelLabel={t('planning.recurring.cancel')}
        tone="danger"
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteTaskTemplate(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
