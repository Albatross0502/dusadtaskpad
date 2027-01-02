import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CheckSquare,
  Paperclip,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AssignmentModel,
  DemoDataset,
  EmployeeRecord,
  RecurrenceFrequency,
  TaskCategory,
  TaskChecklistDraftItem,
  TaskDraftRecord,
  TaskFieldChange,
  TaskPriority,
  TaskRecord,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  getRecurrenceFrequencyLabel,
  getTaskCategoryLabel,
  getTaskPriorityLabel,
} from '../../utils/i18n';
import {
  APPROVAL_CHAIN_OPTIONS,
  DEFAULT_MULTI_ASSIGNEE_MODEL,
  EVIDENCE_OPTIONS,
  TASK_TYPE_OPTIONS,
  buildTaskFormInput,
  computeTaskFieldChanges,
  hasCriticalTaskChanges,
  isTaskFormDirty,
  validateTaskForm,
  type TaskFormErrors,
  type TaskFormInput,
} from '../../utils/tasks';
import { getSubDepartmentRecords } from '../../utils/organisation';
import {
  deleteTaskDraft,
  getLatestDraftForUser,
  hasEditConflict,
  loadTaskDrafts,
  saveTaskDraft,
  wouldCreateDependencyCycle,
} from '../../utils/productivity';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SelectInput, TextArea, TextInput } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { Surface } from '../ui/StateDisplay';

interface TaskFormProps {
  dataset: DemoDataset;
  activeEmployee?: EmployeeRecord;
  todayIso: string;
  editingTask?: TaskRecord | null;
  initialTemplateInput?: TaskFormInput | null;
  sourceTemplateId?: string | null;
  currentUserId?: string;
  onSave: (input: TaskFormInput, editingTask?: TaskRecord | null, editReason?: string) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onDraftsChange?: () => void;
}

function buildInitialInput(
  dataset: DemoDataset,
  todayIso: string,
  activeEmployee?: EmployeeRecord,
  editingTask?: TaskRecord | null,
  initialTemplateInput?: TaskFormInput | null
): TaskFormInput {
  if (editingTask) {
    return buildTaskFormInput(editingTask);
  }
  if (initialTemplateInput) {
    return {
      ...initialTemplateInput,
      additionalAssigneeIds: [...initialTemplateInput.additionalAssigneeIds],
      approvalChain: [...initialTemplateInput.approvalChain],
    };
  }

  const defaultDepartment =
    dataset.departments.find(
      (d) => d.id === activeEmployee?.departmentId && d.active && !d.isLegacyDemo
    ) ??
    dataset.departments.find((d) => d.active && !d.isLegacyDemo) ??
    dataset.departments[0];

  return {
    title: '',
    instructions: '',
    departmentId: defaultDepartment?.id ?? '',
    subDepartment: '',
    category: 'Daily',
    taskType: 'Operational',
    priority: 'Medium',
    startDate: todayIso,
    dueDate: todayIso,
    dueTime: '17:00',
    assignmentModel: 'single',
    assigneeId: activeEmployee?.id ?? dataset.employees[0]?.id ?? '',
    additionalAssigneeIds: [],
    reviewerId: activeEmployee?.managerId ?? dataset.employees[0]?.id ?? '',
    approvalChain: ['Department Manager'],
    recurrenceFrequency: 'None',
    requiredEvidence: 'Written Summary',
    attachmentMeta: null,
    notes: '',
    dependsOnTaskIds: [],
    checklistItems: [],
  };
}

export function TaskForm({
  dataset,
  activeEmployee,
  todayIso,
  editingTask,
  initialTemplateInput,
  sourceTemplateId,
  currentUserId = 'demo-user',
  onSave,
  onCancel,
  onDirtyChange,
  onDraftsChange,
}: TaskFormProps) {
  const { language, t } = useLanguage();
  const initialRef = useRef<TaskFormInput>(
    buildInitialInput(dataset, todayIso, activeEmployee, editingTask, initialTemplateInput)
  );
  const baseUpdatedAtRef = useRef<string | undefined>(editingTask?.updatedAt);
  const [form, setForm] = useState<TaskFormInput>(initialRef.current);
  const [editReason, setEditReason] = useState('');
  const [errors, setErrors] = useState<TaskFormErrors>({});
  const [noChangesNotice, setNoChangesNotice] = useState(false);
  const [unsavedDialogOpen, setUnsavedDialogOpen] = useState(false);
  const [criticalChanges, setCriticalChanges] = useState<TaskFieldChange[] | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [availableDraft, setAvailableDraft] = useState<TaskDraftRecord | null>(() => {
    const mode = editingTask ? 'edit' : 'create';
    return getLatestDraftForUser(loadTaskDrafts(), currentUserId, mode, editingTask?.id);
  });
  const [depError, setDepError] = useState('');
  const [checklistTitleDraft, setChecklistTitleDraft] = useState('');
  const [checklistDescDraft, setChecklistDescDraft] = useState('');
  const [checklistError, setChecklistError] = useState('');
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null);
  const [editChecklistTitle, setEditChecklistTitle] = useState('');
  const [editChecklistDesc, setEditChecklistDesc] = useState('');

  const isDirty = useMemo(() => isTaskFormDirty(initialRef.current, form), [form]);
  const draftStorageId = editingTask
    ? `draft-${currentUserId}-edit-${editingTask.id}`
    : `draft-${currentUserId}-create`;

  const hasConflict = useMemo(() => {
    if (!editingTask) return false;
    const latest = dataset.tasks.find((item) => item.id === editingTask.id);
    return hasEditConflict(baseUpdatedAtRef.current, latest?.updatedAt);
  }, [dataset.tasks, editingTask]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Debounced Draft Autosave (B-02)
  useEffect(() => {
    if (!isDirty || isSubmitting) {
      return;
    }
    const timer = window.setTimeout(() => {
      const now = new Date().toISOString();
      const draft: TaskDraftRecord = {
        id: draftStorageId,
        mode: editingTask ? 'edit' : 'create',
        editingTaskId: editingTask?.id,
        ownerUserId: currentUserId,
        title: form.title,
        instructions: form.instructions,
        departmentId: form.departmentId,
        subDepartment: form.subDepartment,
        category: form.category,
        taskType: form.taskType,
        priority: form.priority,
        startDate: form.startDate,
        dueDate: form.dueDate,
        dueTime: form.dueTime,
        assignmentModel: form.assignmentModel,
        assigneeId: form.assigneeId,
        additionalAssigneeIds: form.additionalAssigneeIds,
        reviewerId: form.reviewerId,
        approvalChain: form.approvalChain,
        recurrenceFrequency: form.recurrenceFrequency,
        requiredEvidence: form.requiredEvidence,
        notes: form.notes,
        dependsOnTaskIds: form.dependsOnTaskIds ?? [],
        checklistDraftItems: form.checklistItems ?? [],
        updatedAt: now,
      };
      saveTaskDraft(draft);
      setDraftSavedAt(now.slice(11, 16));
      onDraftsChange?.();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [form, isDirty, isSubmitting, draftStorageId, editingTask, currentUserId, onDraftsChange]);

  function resumeDraft() {
    if (!availableDraft) return;
    setForm((prev) => ({
      ...prev,
      title: availableDraft.title,
      instructions: availableDraft.instructions,
      departmentId: availableDraft.departmentId || prev.departmentId,
      subDepartment: availableDraft.subDepartment ?? '',
      category: availableDraft.category,
      taskType: availableDraft.taskType ?? prev.taskType,
      priority: availableDraft.priority,
      startDate: availableDraft.startDate || prev.startDate,
      dueDate: availableDraft.dueDate || prev.dueDate,
      dueTime: availableDraft.dueTime || prev.dueTime,
      assignmentModel: availableDraft.assignmentModel ?? prev.assignmentModel,
      assigneeId: availableDraft.assigneeId || prev.assigneeId,
      additionalAssigneeIds: availableDraft.additionalAssigneeIds ?? [],
      reviewerId: availableDraft.reviewerId || prev.reviewerId,
      approvalChain: availableDraft.approvalChain ?? prev.approvalChain,
      recurrenceFrequency: availableDraft.recurrenceFrequency ?? prev.recurrenceFrequency,
      requiredEvidence: availableDraft.requiredEvidence ?? prev.requiredEvidence,
      notes: availableDraft.notes ?? '',
      dependsOnTaskIds: availableDraft.dependsOnTaskIds ?? [],
      checklistItems: availableDraft.checklistDraftItems ?? prev.checklistItems ?? [],
    }));
    setAvailableDraft(null);
  }

  function discardDraft() {
    if (availableDraft) {
      deleteTaskDraft(availableDraft.id);
      setAvailableDraft(null);
      onDraftsChange?.();
    }
    deleteTaskDraft(draftStorageId);
    setDraftSavedAt(null);
    onDraftsChange?.();
  }

  function handleAddChecklistItem() {
    const cleanTitle = checklistTitleDraft.trim();
    if (!cleanTitle) {
      setChecklistError(t('tasks.form.checklistTitleRequired'));
      return;
    }
    setChecklistError('');
    setNoChangesNotice(false);
    const nextItem: TaskChecklistDraftItem = {
      id: `chk-draft-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: cleanTitle,
      description: checklistDescDraft.trim() || undefined,
    };
    updateField('checklistItems', [...(form.checklistItems ?? []), nextItem]);
    setChecklistTitleDraft('');
    setChecklistDescDraft('');
  }

  function startEditChecklistItem(item: TaskChecklistDraftItem) {
    setEditingChecklistId(item.id);
    setEditChecklistTitle(item.title);
    setEditChecklistDesc(item.description ?? '');
    setChecklistError('');
  }

  function handleSaveChecklistItemEdit() {
    if (!editingChecklistId) return;
    const cleanTitle = editChecklistTitle.trim();
    if (!cleanTitle) {
      setChecklistError(t('tasks.form.checklistTitleRequired'));
      return;
    }
    setChecklistError('');
    setNoChangesNotice(false);
    updateField(
      'checklistItems',
      (form.checklistItems ?? []).map((item) =>
        item.id === editingChecklistId
          ? {
              ...item,
              title: cleanTitle,
              description: editChecklistDesc.trim() || undefined,
            }
          : item
      )
    );
    setEditingChecklistId(null);
    setEditChecklistTitle('');
    setEditChecklistDesc('');
  }

  function handleRemoveChecklistItem(itemId: string) {
    setNoChangesNotice(false);
    updateField(
      'checklistItems',
      (form.checklistItems ?? []).filter((item) => item.id !== itemId)
    );
    if (editingChecklistId === itemId) {
      setEditingChecklistId(null);
      setEditChecklistTitle('');
      setEditChecklistDesc('');
    }
  }

  function toggleDependency(candidateId: string) {
    setDepError('');
    setNoChangesNotice(false);
    const current = form.dependsOnTaskIds ?? [];
    if (current.includes(candidateId)) {
      updateField(
        'dependsOnTaskIds',
        current.filter((id) => id !== candidateId)
      );
      return;
    }
    if (editingTask && wouldCreateDependencyCycle(editingTask.id, candidateId, dataset.tasks)) {
      setDepError(t('p13.deps.cycleError'));
      return;
    }
    updateField('dependsOnTaskIds', [...current, candidateId]);
  }

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const selectedDepartment = dataset.departments.find((d) => d.id === form.departmentId);
  const selectableDepartments = dataset.departments.filter(
    (d) => (d.active && !d.isLegacyDemo) || (editingTask && d.id === editingTask.departmentId)
  );
  const subDepartmentOptions = selectedDepartment
    ? getSubDepartmentRecords(selectedDepartment).filter(
        (sub) =>
          sub.active ||
          (editingTask &&
            editingTask.departmentId === selectedDepartment.id &&
            editingTask.subDepartment === sub.name)
      )
    : [];
  const subDepartments = subDepartmentOptions.map((s) => s.name);
  const existingAssigneeSet = useMemo(
    () =>
      new Set(
        editingTask ? [editingTask.assigneeId, ...editingTask.additionalAssigneeIds] : []
      ),
    [editingTask]
  );
  const selectableEmployees = useMemo(
    () =>
      dataset.employees.filter(
        (e) => !e.archived || (Boolean(editingTask) && existingAssigneeSet.has(e.id))
      ),
    [dataset.employees, editingTask, existingAssigneeSet]
  );
  const deptEmployees = selectableEmployees.filter((e) => e.departmentId === form.departmentId);

  function updateField<K extends keyof TaskFormInput>(key: K, value: TaskFormInput[K]) {
    setNoChangesNotice(false);
    setForm((prev) => {
      if (key === 'assigneeId' && typeof value === 'string') {
        return {
          ...prev,
          assigneeId: value,
          additionalAssigneeIds: prev.additionalAssigneeIds.filter((id) => id !== value),
        };
      }
      return { ...prev, [key]: value };
    });
    if (key in errors || key === 'startDate') {
      setErrors((prev) => ({
        ...prev,
        [key]: undefined,
        ...(key === 'startDate' ? { dueDate: undefined } : {}),
      }));
    }
  }

  function toggleAdditionalAssignee(empId: string) {
    setNoChangesNotice(false);
    setForm((prev) => {
      const exists = prev.additionalAssigneeIds.includes(empId);
      const nextIds = exists
        ? prev.additionalAssigneeIds.filter((id) => id !== empId)
        : [...prev.additionalAssigneeIds, empId];
      return {
        ...prev,
        assignmentModel:
          nextIds.length > 0 && prev.assignmentModel === 'single'
            ? DEFAULT_MULTI_ASSIGNEE_MODEL
            : prev.assignmentModel,
        additionalAssigneeIds: nextIds,
      };
    });
  }

  function selectWholeDepartmentTeam() {
    setNoChangesNotice(false);
    const others = deptEmployees
      .map((e) => e.id)
      .filter((id) => id !== form.assigneeId);
    setForm((prev) => ({
      ...prev,
      assignmentModel:
        prev.assignmentModel === 'single'
          ? DEFAULT_MULTI_ASSIGNEE_MODEL
          : prev.assignmentModel,
      additionalAssigneeIds: others,
    }));
  }

  function toggleApprovalStep(step: string) {
    setNoChangesNotice(false);
    setForm((prev) => {
      const exists = prev.approvalChain.includes(step);
      return {
        ...prev,
        approvalChain: exists
          ? prev.approvalChain.filter((s) => s !== step)
          : [...prev.approvalChain, step],
      };
    });
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    updateField('attachmentMeta', {
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
    });
  }

  function performSave(reasonText: string) {
    // Duplicate submission prevention (B-03)
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    setCriticalChanges(null);
    deleteTaskDraft(draftStorageId);
    setDraftSavedAt(null);
    onDraftsChange?.();
    onDirtyChange?.(false);
    try {
      onSave(form, editingTask, reasonText);
    } finally {
      window.setTimeout(() => {
        submittingRef.current = false;
        setIsSubmitting(false);
      }, 300);
    }
  }

  function handleCancelClick() {
    if (isDirty) {
      setUnsavedDialogOpen(true);
      return;
    }
    onCancel();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    const validationErrors = validateTaskForm(form, dataset.employees, {
      isEditing: Boolean(editingTask),
      existingAssigneeIds: editingTask
        ? [editingTask.assigneeId, ...editingTask.additionalAssigneeIds]
        : [],
    });
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    if (editingTask) {
      const diffs = computeTaskFieldChanges(editingTask, form, dataset);
      if (diffs.length === 0) {
        setNoChangesNotice(true);
        return;
      }
      if (hasCriticalTaskChanges(diffs)) {
        setCriticalChanges(diffs);
        return;
      }
    }

    performSave(editReason);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-dusad-green-700">
            {editingTask
              ? t('tasks.form.editingEyebrow', { id: editingTask.id })
              : t('tasks.form.newEyebrow')}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
            {editingTask ? t('tasks.form.editTitle') : t('tasks.form.createTitle')}
          </h2>
          <p className="mt-1 text-sm text-sage-700">{t('tasks.form.subtitle')}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          onClick={handleCancelClick}
        >
          {t('tasks.common.backToTasks')}
        </Button>
      </div>

      {!editingTask && sourceTemplateId && (
        <div
          role="status"
          className="rounded-lg border border-brand-green/35 bg-dusad-green-100/55 px-4 py-3 text-xs text-sage-900"
        >
          <p className="font-semibold text-dusad-green-700">
            {t('planning.templates.formBannerTitle', { id: sourceTemplateId })}
          </p>
          <p className="mt-0.5 text-sage-800">{t('planning.templates.formBannerBody')}</p>
        </div>
      )}

      {/* B-02: Resume / Discard Draft Banner */}
      {availableDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-green/40 bg-dusad-green-100/50 px-4 py-3 text-xs text-sage-900"
        >
          <div className="min-w-0">
            <p className="font-semibold text-dusad-green-700">{t('p13.draft.foundTitle')}</p>
            <p className="mt-0.5 text-sage-700">
              {t('p13.draft.foundDesc', {
                title: availableDraft.title || t('p13.draft.untitled'),
              })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={discardDraft}>
              {t('p13.draft.discardBtn')}
            </Button>
            <Button variant="primary" size="sm" onClick={resumeDraft}>
              {t('p13.draft.resumeBtn')}
            </Button>
          </div>
        </div>
      )}

      {/* B-17: Offline Draft Protection & Conflict Indicators */}
      {isOffline && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-dusad-warm-300 bg-brand-orange-soft px-4 py-2.5 text-xs font-medium text-[#7A3B08]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('p13.offline.formNotice')}</span>
        </div>
      )}
      {hasConflict && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-status-danger/35 bg-status-danger/10 px-4 py-2.5 text-xs font-medium text-status-danger"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('p13.offline.conflictNotice')}</span>
        </div>
      )}
      {draftSavedAt && !availableDraft && (
        <p className="text-right font-mono text-[11px] text-dusad-green-700">
          {t('p13.draft.autosavedAt', { time: draftSavedAt })}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        {/* Section 1: Core Task Info */}
        <Surface className="p-6">
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-sage-900">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-dusad-green-100 font-mono text-xs font-semibold text-dusad-green-700">
              01
            </span>
            <span>{t('tasks.form.sec1Title')}</span>
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <TextInput
                id="task-title"
                label={t('tasks.form.titleLabel')}
                required
                value={form.title}
                onChange={(e) => updateField('title', e.target.value)}
                placeholder={t('tasks.form.titlePlaceholder')}
                error={errors.title}
              />
            </div>

            <div className="md:col-span-2">
              <TextArea
                id="task-instructions"
                label={t('tasks.form.instructionsLabel')}
                required
                rows={3}
                value={form.instructions}
                onChange={(e) => updateField('instructions', e.target.value)}
                placeholder={t('tasks.form.instructionsPlaceholder')}
                error={errors.instructions}
              />
            </div>

            <SelectInput
              id="task-department"
              label={t('tasks.form.departmentLabel')}
              required
              value={form.departmentId}
              error={errors.departmentId}
              onChange={(e) => {
                updateField('departmentId', e.target.value);
                updateField('subDepartment', '');
              }}
              options={selectableDepartments.map((d) => ({
                value: d.id,
                label: d.active ? d.name : `${d.name} (Restricted — historical)`,
              }))}
            />

            {subDepartmentOptions.length > 0 ? (
              <SelectInput
                id="task-subdept"
                label={t('tasks.form.subDepartmentLabel')}
                value={form.subDepartment}
                onChange={(e) => updateField('subDepartment', e.target.value)}
                options={[
                  { value: '', label: t('tasks.common.noneGeneral') },
                  ...subDepartmentOptions.map((sub) => ({
                    value: sub.name,
                    label: sub.active ? sub.name : `${sub.name} (Restricted — historical)`,
                  })),
                ]}
              />
            ) : (
              <SelectInput
                id="task-type"
                label={t('tasks.form.taskTypeLabel')}
                value={form.taskType}
                onChange={(e) => updateField('taskType', e.target.value)}
                options={TASK_TYPE_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            )}

            {subDepartments.length > 0 && (
              <SelectInput
                id="task-type"
                label={t('tasks.form.taskTypeLabel')}
                value={form.taskType}
                onChange={(e) => updateField('taskType', e.target.value)}
                options={TASK_TYPE_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            )}

            <SelectInput
              id="task-category"
              label={t('tasks.form.categoryLabel')}
              value={form.category}
              onChange={(e) => updateField('category', e.target.value as TaskCategory)}
              options={(['Daily', 'Weekly', 'Monthly', 'Other'] as TaskCategory[]).map((c) => ({
                value: c,
                label: getTaskCategoryLabel(language, c),
              }))}
              helperText={t('tasks.form.categoryHelper')}
            />

            <SelectInput
              id="task-priority"
              label={t('tasks.form.priorityLabel')}
              value={form.priority}
              onChange={(e) => updateField('priority', e.target.value as TaskPriority)}
              options={(['High', 'Medium', 'Low'] as TaskPriority[]).map((p) => ({
                value: p,
                label: getTaskPriorityLabel(language, p),
              }))}
              helperText={t('tasks.form.priorityHelper')}
            />
          </div>
        </Surface>

        {/* Section 2: Schedule & Recurrence */}
        <Surface className="p-6">
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-sage-900">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-dusad-green-100 font-mono text-xs font-semibold text-dusad-green-700">
              02
            </span>
            <span>{t('tasks.form.sec2Title')}</span>
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput
              id="task-start-date"
              label={t('tasks.form.startDateLabel')}
              type="date"
              required
              value={form.startDate}
              error={errors.startDate}
              onChange={(e) => updateField('startDate', e.target.value)}
            />
            <TextInput
              id="task-due-date"
              label={t('tasks.form.dueDateLabel')}
              type="date"
              required
              value={form.dueDate}
              error={errors.dueDate}
              onChange={(e) => updateField('dueDate', e.target.value)}
            />
            <TextInput
              id="task-due-time"
              label={t('tasks.form.dueTimeLabel')}
              type="time"
              required
              value={form.dueTime}
              error={errors.dueTime}
              onChange={(e) => updateField('dueTime', e.target.value)}
            />
            <SelectInput
              id="task-recurrence"
              label={t('tasks.form.recurrenceLabel')}
              value={form.recurrenceFrequency}
              onChange={(e) =>
                updateField('recurrenceFrequency', e.target.value as 'None' | RecurrenceFrequency)
              }
              options={[
                { value: 'None', label: t('tasks.form.recurrenceNone') },
                ...(['Daily', 'Weekly', 'Monthly', 'Yearly'] as RecurrenceFrequency[]).map((f) => ({
                  value: f,
                  label: getRecurrenceFrequencyLabel(language, f),
                })),
              ]}
              helperText={t('tasks.form.recurrenceHelper')}
            />
          </div>
        </Surface>

        {/* Section 3: Assignment & Approval Chain */}
        <Surface className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2.5 text-base font-semibold text-sage-900">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-dusad-green-100 font-mono text-xs font-semibold text-dusad-green-700">
                03
              </span>
              <span>{t('tasks.form.sec3Title')}</span>
            </h3>
            {activeEmployee && (
              <Button
                variant="secondary"
                size="sm"
                icon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => updateField('assigneeId', activeEmployee.id)}
              >
                {t('tasks.form.assignToSelf')}
              </Button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <SelectInput
              id="task-assignee"
              label={t('tasks.form.primaryAssigneeLabel')}
              required
              value={form.assigneeId}
              error={errors.assigneeId}
              onChange={(e) => updateField('assigneeId', e.target.value)}
              options={selectableEmployees.map((e) => ({
                value: e.id,
                label: `${e.name} (${e.designation})${e.archived ? ' [Archived — historical]' : ''}`,
              }))}
            />

            <SelectInput
              id="task-reviewer"
              label={t('tasks.form.primaryReviewerLabel')}
              required
              value={form.reviewerId}
              error={errors.reviewerId}
              onChange={(e) => updateField('reviewerId', e.target.value)}
              options={dataset.employees
                .filter((e) => !e.archived || e.id === editingTask?.reviewerId)
                .map((e) => ({
                  value: e.id,
                  label: `${e.name} (${e.designation})${e.archived ? ' [Archived — historical]' : ''}`,
                }))}
            />
          </div>

          {/* Explicit Assignment Model Selector */}
          <div className="mt-5 border-t border-sage-500/60 pt-5">
            <p className="text-sm font-medium text-sage-900">
              {t('tasks.form.assignmentModelLabel')}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    id: 'single',
                    label: t('tasks.form.modelSingleTitle'),
                    desc: t('tasks.form.modelSingleDesc'),
                  },
                  {
                    id: 'shared',
                    label: t('tasks.form.modelSharedTitle'),
                    desc: t('tasks.form.modelSharedDesc'),
                  },
                  {
                    id: 'individual',
                    label: t('tasks.form.modelIndividualTitle'),
                    desc: t('tasks.form.modelIndividualDesc'),
                  },
                ] as { id: AssignmentModel; label: string; desc: string }[]
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={form.assignmentModel === option.id}
                  disabled={Boolean(editingTask) && option.id === 'individual'}
                  onClick={() => updateField('assignmentModel', option.id)}
                  className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-50 ${
                    form.assignmentModel === option.id
                      ? 'border-brand-green bg-dusad-green-100/80'
                      : 'border-sage-500/80 bg-white hover:border-brand-green/50 hover:bg-sage-100/60'
                  }`}
                >
                  <p className="text-xs font-semibold text-sage-900">{option.label}</p>
                  <p className="mt-0.5 text-[11px] text-sage-700">{option.desc}</p>
                </button>
              ))}
            </div>

            {form.assignmentModel !== 'single' && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-sage-800">
                    {t('tasks.form.additionalAssignees', {
                      count: form.additionalAssigneeIds.length,
                    })}
                  </p>
                  {deptEmployees.length > 1 && (
                    <button
                      type="button"
                      onClick={selectWholeDepartmentTeam}
                      className="text-xs font-medium text-brand-green hover:underline"
                    >
                      {t('tasks.form.selectDeptTeam', {
                        dept: selectedDepartment?.name ?? t('tasks.common.department'),
                      })}
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {selectableEmployees
                    .filter((e) => e.id !== form.assigneeId)
                    .map((emp) => {
                      const checked = form.additionalAssigneeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                            checked
                              ? 'border-brand-green bg-dusad-green-100/65 text-sage-900'
                              : 'border-sage-500/80 text-sage-800 hover:bg-sage-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAdditionalAssignee(emp.id)}
                            className="h-3.5 w-3.5 accent-brand-green"
                          />
                          <span className="truncate">{emp.name}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Approval Chain */}
          <div className="mt-5 border-t border-sage-500/60 pt-5">
            <p className="text-sm font-medium text-sage-900">
              {t('tasks.form.approvalSeqLabel')}
            </p>
            <p className="mt-0.5 text-xs text-sage-700">{t('tasks.form.approvalSeqHelper')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {APPROVAL_CHAIN_OPTIONS.map((stage) => {
                const active = form.approvalChain.includes(stage);
                return (
                  <button
                    key={stage}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleApprovalStep(stage)}
                    className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-dusad-warm-500 bg-brand-orange-soft text-[#7A3B08] font-semibold'
                        : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                    }`}
                  >
                    {stage}
                  </button>
                );
              })}
            </div>
          </div>
        </Surface>

        {/* Section 4: Completion Evidence, Attachment & Notes */}
        <Surface className="p-6">
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-sage-900">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-dusad-green-100 font-mono text-xs font-semibold text-dusad-green-700">
              04
            </span>
            <span>{t('tasks.form.sec4Title')}</span>
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <SelectInput
              id="task-evidence"
              label={t('tasks.form.evidenceLabel')}
              value={form.requiredEvidence}
              onChange={(e) => updateField('requiredEvidence', e.target.value)}
              options={EVIDENCE_OPTIONS.map((ev) => ({ value: ev, label: ev }))}
            />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="task-attachment" className="text-sm font-medium text-sage-900">
                {t('tasks.form.attachmentLabel')}
              </label>
              <label
                htmlFor="task-attachment"
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-sage-500 bg-sage-100/70 px-3 text-xs text-sage-800 transition-colors hover:border-brand-green/60 hover:bg-dusad-green-100/35"
              >
                <Paperclip className="h-4 w-4 shrink-0 text-sage-700" aria-hidden="true" />
                <span className="truncate">
                  {form.attachmentMeta
                    ? `${form.attachmentMeta.name} (${(form.attachmentMeta.sizeBytes / 1024).toFixed(1)} KB)`
                    : t('tasks.form.attachmentChoose')}
                </span>
                <input
                  id="task-attachment"
                  type="file"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              {form.attachmentMeta && (
                <button
                  type="button"
                  onClick={() => updateField('attachmentMeta', null)}
                  className="inline-flex w-fit items-center gap-1 text-[11px] text-status-danger hover:underline"
                >
                  <X className="h-3 w-3" aria-hidden="true" /> {t('tasks.form.attachmentRemove')}
                </button>
              )}
              <p className="text-[11px] text-sage-700">{t('tasks.form.attachmentHelper')}</p>
            </div>

            <div className="md:col-span-2">
              <TextArea
                id="task-notes"
                label={t('tasks.form.notesLabel')}
                rows={2}
                value={form.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder={t('tasks.form.notesPlaceholder')}
              />
            </div>

            {/* B-06: Task Dependencies Picker */}
            <div className="md:col-span-2 border-t border-sage-400/60 pt-4">
              <p className="text-sm font-medium text-sage-900">{t('p13.deps.title')}</p>
              <p className="mt-0.5 text-xs text-sage-700">{t('p13.deps.formHelper')}</p>
              <div className="mt-2.5 flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-lg border border-sage-400/70 bg-sage-100/45 p-2.5">
                {dataset.tasks
                  .filter((other) => other.id !== editingTask?.id)
                  .slice(0, 24)
                  .map((other) => {
                    const selected = (form.dependsOnTaskIds ?? []).includes(other.id);
                    return (
                      <button
                        key={other.id}
                        type="button"
                        onClick={() => toggleDependency(other.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          selected
                            ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                            : 'border-sage-400 bg-white text-sage-800 hover:bg-sage-100'
                        }`}
                      >
                        <span className="font-mono font-semibold">{other.id}</span> ·{' '}
                        {other.title.length > 26 ? `${other.title.slice(0, 26)}…` : other.title}
                      </button>
                    );
                  })}
              </div>
              {depError && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-status-danger">
                  {depError}
                </p>
              )}
            </div>
          </div>
        </Surface>

        {/* Dedicated CHECKLIST Section (Prod Phase 4) */}
        <Surface className="p-6" data-testid="task-checklist-section">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-sage-900">
                <CheckSquare className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
                <span className="uppercase tracking-wide">{t('tasks.form.checklistSection')}</span>
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-sage-700">
                {editingTask
                  ? t('tasks.form.checklistEditNote')
                  : t('tasks.form.checklistHelper')}
              </p>
            </div>
            <span
              data-testid="task-checklist-count"
              className="rounded-md border border-sage-400 bg-sage-100 px-2.5 py-1 text-xs font-medium text-sage-800"
            >
              {t('tasks.form.checklistCount', {
                count: editingTask
                  ? (editingTask.subtasks ?? []).length
                  : (form.checklistItems ?? []).length,
              })}
            </span>
          </div>

          {editingTask ? (
            (editingTask.subtasks ?? []).length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-sage-400 bg-sage-100/45 px-4 py-3 text-xs text-sage-700">
                {t('p13.subtasks.empty')}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-sage-300 rounded-lg border border-sage-400/70 bg-white">
                {(editingTask.subtasks ?? []).map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className={`font-medium ${item.completed ? 'line-through text-sage-600' : 'text-sage-900'}`}>
                        {item.title}
                      </p>
                      {item.description && (
                        <p className="mt-0.5 text-[11px] text-sage-700">{item.description}</p>
                      )}
                      {item.completed && item.completedByName && (
                        <p className="mt-0.5 text-[11px] text-dusad-green-700">
                          {t('p13.subtasks.completedBy', {
                            name: item.completedByName,
                            timestamp: item.completedAt ?? '',
                          })}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${
                        item.completed
                          ? 'bg-dusad-green-100 text-dusad-green-700'
                          : 'bg-sage-100 text-sage-700'
                      }`}
                    >
                      {item.completed ? 'Done' : 'Pending'}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <>
              {/* Add New Checklist Item Row */}
              <div className="mt-4 rounded-lg border border-sage-400/80 bg-sage-100/50 p-3.5">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label
                      htmlFor="task-checklist-title-input"
                      className="mb-1 block text-xs font-medium text-sage-900"
                    >
                      {t('tasks.form.checklistItemTitleLabel')}
                    </label>
                    <input
                      id="task-checklist-title-input"
                      data-testid="task-checklist-title-input"
                      type="text"
                      value={checklistTitleDraft}
                      onChange={(e) => {
                        setChecklistTitleDraft(e.target.value);
                        if (checklistError) setChecklistError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistItem();
                        }
                      }}
                      placeholder={t('tasks.form.checklistItemTitlePlaceholder')}
                      className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="task-checklist-desc-input"
                      className="mb-1 block text-xs font-medium text-sage-900"
                    >
                      {t('tasks.form.checklistItemDescLabel')}
                    </label>
                    <input
                      id="task-checklist-desc-input"
                      data-testid="task-checklist-desc-input"
                      type="text"
                      value={checklistDescDraft}
                      onChange={(e) => setChecklistDescDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistItem();
                        }
                      }}
                      placeholder={t('tasks.form.checklistItemDescPlaceholder')}
                      className="min-h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {checklistError && (
                      <p role="alert" className="text-xs font-medium text-status-danger">
                        {checklistError}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="task-checklist-add-btn"
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={handleAddChecklistItem}
                  >
                    {t('tasks.form.checklistAddBtn')}
                  </Button>
                </div>
              </div>

              {/* Pre-Creation Checklist Items List */}
              {(form.checklistItems ?? []).length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-sage-400 bg-white px-4 py-3 text-xs text-sage-700">
                  {t('tasks.form.checklistEmpty')}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-sage-300 rounded-lg border border-sage-400/80 bg-white">
                  {(form.checklistItems ?? []).map((item, idx) => {
                    const isEditing = editingChecklistId === item.id;
                    return (
                      <li key={item.id} className="px-3.5 py-3">
                        {isEditing ? (
                          <div className="flex flex-col gap-2">
                            <input
                              type="text"
                              data-testid={`task-checklist-edit-title-${idx}`}
                              value={editChecklistTitle}
                              onChange={(e) => setEditChecklistTitle(e.target.value)}
                              className="min-h-9 w-full rounded-md border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                            />
                            <input
                              type="text"
                              data-testid={`task-checklist-edit-desc-${idx}`}
                              value={editChecklistDesc}
                              onChange={(e) => setEditChecklistDesc(e.target.value)}
                              placeholder={t('tasks.form.checklistItemDescPlaceholder')}
                              className="min-h-9 w-full rounded-md border border-sage-400 bg-white px-2.5 text-xs text-sage-800 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                            />
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setEditingChecklistId(null);
                                  setChecklistError('');
                                }}
                              >
                                {t('tasks.form.checklistCancelBtn')}
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                data-testid={`task-checklist-save-edit-${idx}`}
                                onClick={handleSaveChecklistItemEdit}
                              >
                                {t('tasks.form.checklistSaveBtn')}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-sage-400 bg-sage-100 font-mono text-[11px] font-semibold text-sage-800">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-sage-900">{item.title}</p>
                                {item.description && (
                                  <p className="mt-0.5 text-xs text-sage-700">{item.description}</p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                data-testid={`task-checklist-edit-btn-${idx}`}
                                aria-label={`${t('tasks.form.checklistEditBtn')} ${item.title}`}
                                onClick={() => startEditChecklistItem(item)}
                                className="rounded-md p-1.5 text-sage-600 transition-colors hover:bg-sage-100 hover:text-dusad-green-700"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                data-testid={`task-checklist-remove-btn-${idx}`}
                                aria-label={`${t('tasks.form.checklistRemoveBtn')} ${item.title}`}
                                onClick={() => handleRemoveChecklistItem(item.id)}
                                className="rounded-md p-1.5 text-sage-600 transition-colors hover:bg-status-danger/10 hover:text-status-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Surface>

        {/* Section 5: Edit Audit Reason (Edit Mode Only) */}
        {editingTask && (
          <Surface className="border-brand-green/35 bg-dusad-green-100/25 p-6">
            <h3 className="flex items-center gap-2 text-base font-semibold text-sage-900">
              <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
              <span>{t('tasks.form.editAuditSection')}</span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-sage-700">
              {t('tasks.form.editPreserveNote')}
            </p>
            <div className="mt-4">
              <TextArea
                id="task-edit-reason"
                label={t('tasks.form.editReasonLabel')}
                rows={2}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder={t('tasks.form.editReasonPlaceholder')}
              />
            </div>
          </Surface>
        )}

        {noChangesNotice && (
          <p
            role="status"
            className="rounded-lg border border-sage-500 bg-sage-100 px-4 py-2.5 text-xs font-medium text-sage-800"
          >
            {t('tasks.form.noChangesNotice')}
          </p>
        )}

        {/* Actions Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={handleCancelClick} disabled={isSubmitting}>
            {t('tasks.common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={isSubmitting}
            icon={<Save className="h-4 w-4" aria-hidden="true" />}
          >
            {isSubmitting
              ? t('tasks.form.saving')
              : editingTask
                ? t('tasks.common.saveChanges')
                : t('tasks.form.createTitle')}
          </Button>
        </div>
      </form>

      {/* Unsaved-Change Warning Dialog */}
      <ConfirmDialog
        open={unsavedDialogOpen}
        title={t('tasks.form.unsavedTitle')}
        description={t('tasks.form.unsavedDesc')}
        confirmLabel={t('tasks.form.unsavedConfirm')}
        cancelLabel={t('tasks.form.unsavedCancel')}
        tone="warning"
        onConfirm={() => {
          setUnsavedDialogOpen(false);
          onDirtyChange?.(false);
          onCancel();
        }}
        onClose={() => setUnsavedDialogOpen(false)}
      />

      {/* Critical Edit Diff Confirmation Modal */}
      <Modal
        open={Boolean(criticalChanges)}
        title={t('tasks.form.criticalEditTitle')}
        subtitle={editingTask ? `${editingTask.id} · ${editingTask.title}` : undefined}
        onClose={() => setCriticalChanges(null)}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCriticalChanges(null)}>
              {t('tasks.common.cancel')}
            </Button>
            <Button
              variant="orange"
              size="sm"
              loading={isSubmitting}
              onClick={() => performSave(editReason)}
            >
              {t('tasks.form.criticalEditConfirm')}
            </Button>
          </>
        }
      >
        {criticalChanges && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-3.5 py-2.5 text-xs text-[#7A3B08]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dusad-warm-700" aria-hidden="true" />
              <p className="leading-relaxed">{t('tasks.form.criticalEditDesc')}</p>
            </div>
            <ul className="divide-y divide-sage-300 rounded-lg border border-sage-400 bg-sage-100/50 text-xs">
              {criticalChanges.map((change) => (
                <li key={change.field} className="px-3.5 py-2.5">
                  <p className="font-semibold text-sage-900">{change.label}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sage-700">
                    <span className="line-through opacity-80">{change.oldValue}</span>
                    <span aria-hidden="true">→</span>
                    <span className="font-semibold text-dusad-green-700">{change.newValue}</span>
                  </p>
                </li>
              ))}
            </ul>
            <TextArea
              id="critical-edit-reason"
              label={t('tasks.form.criticalEditReasonLabel')}
              rows={2}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder={t('tasks.form.criticalEditReasonPlaceholder')}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
