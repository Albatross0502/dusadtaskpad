import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  DemoDataset,
  RecurrenceFrequency,
  RecurringTemplateRecord,
  TaskCategory,
  TaskRecord,
  TaskTemplateRecord,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  getRecurrenceFrequencyLabel,
  getTaskCategoryLabel,
  getTaskStatusLabel,
} from '../../utils/i18n';
import {
  getGeneratedTasksForTemplate,
  getTaskTemplatesList,
  previewNextOccurrences,
  validateRecurringTemplateForm,
  type RecurringTemplateErrors,
  type RecurringTemplateInput,
  type TaskTemplateInput,
} from '../../utils/planning';
import { getSubDepartmentRecords } from '../../utils/organisation';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SelectInput, TextArea, TextInput } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { EmptyState, Surface } from '../ui/StateDisplay';
import { TaskTemplateLibraryPanel } from './TaskTemplateLibraryPanel';

type PlanningTab = 'recurring' | 'library';

interface RecurringTasksViewProps {
  dataset: DemoDataset;
  todayIso: string;
  activeEmployeeId?: string;
  onSaveTemplate: (
    input: RecurringTemplateInput,
    editingTemplate?: RecurringTemplateRecord | null
  ) => void;
  onToggleTemplate: (templateId: string) => void;
  onDeleteTemplate: (templateId: string) => void;
  onGenerateNow: (templateId: string) => void;
  onOpenTask?: (task: TaskRecord) => void;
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

function makeInitialForm(
  dataset: DemoDataset,
  todayIso: string,
  editing?: RecurringTemplateRecord | null
): RecurringTemplateInput {
  if (editing) {
    return {
      title: editing.title,
      description: editing.description ?? '',
      departmentId: editing.departmentId,
      subDepartment: editing.subDepartment ?? '',
      assigneeId: editing.assigneeId,
      category: editing.category,
      frequency: editing.frequency,
      nextOccurrence: editing.nextOccurrence,
      dueTime: editing.dueTime,
      active: editing.active,
    };
  }
  const defaultDept =
    dataset.departments.find((d) => d.active && d.id === 'dept-acc') ??
    dataset.departments.find((d) => d.active) ??
    dataset.departments[0];
  return {
    title: '',
    description: '',
    departmentId: defaultDept?.id ?? '',
    subDepartment: '',
    assigneeId: dataset.employees[0]?.id ?? '',
    category: 'Monthly',
    frequency: 'Monthly',
    nextOccurrence: todayIso,
    dueTime: '17:00',
    active: true,
  };
}

export function RecurringTasksView({
  dataset,
  todayIso,
  activeEmployeeId,
  onSaveTemplate,
  onToggleTemplate,
  onDeleteTemplate,
  onGenerateNow,
  onOpenTask,
  onSaveTaskTemplate,
  onToggleTaskTemplate,
  onDuplicateTaskTemplate,
  onDeleteTaskTemplate,
  onGenerateFromTaskTemplate,
  onOpenTemplateInTaskForm,
}: RecurringTasksViewProps) {
  const { language, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<PlanningTab>('recurring');
  const [frequencyFilter, setFrequencyFilter] = useState<'All' | RecurrenceFrequency>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringTemplateRecord | null>(null);
  const [form, setForm] = useState<RecurringTemplateInput>(() => makeInitialForm(dataset, todayIso));
  const [errors, setErrors] = useState<RecurringTemplateErrors>({});
  const [pendingDelete, setPendingDelete] = useState<RecurringTemplateRecord | null>(null);
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null);

  const taskTemplatesCount = useMemo(() => getTaskTemplatesList(dataset).length, [dataset]);

  const deptById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d])),
    [dataset.departments]
  );
  const empName = (id: string) =>
    dataset.employees.find((e) => e.id === id)?.name ?? 'Unassigned';

  const visibleTemplates = dataset.recurringTemplates.filter((r) =>
    frequencyFilter === 'All' ? true : r.frequency === frequencyFilter
  );

  const previewTemplate = previewTemplateId
    ? dataset.recurringTemplates.find((r) => r.id === previewTemplateId) ?? null
    : null;
  const previewOccurrences = useMemo(
    () =>
      previewTemplate
        ? previewNextOccurrences(
            previewTemplate.nextOccurrence,
            previewTemplate.frequency,
            5,
            dataset.tasks,
            previewTemplate.id
          )
        : [],
    [previewTemplate, dataset.tasks]
  );
  const previewLinkedTasks = useMemo(
    () =>
      previewTemplate
        ? getGeneratedTasksForTemplate(dataset.tasks, previewTemplate.id)
        : [],
    [previewTemplate, dataset.tasks]
  );
  const previewDept = previewTemplate ? deptById.get(previewTemplate.departmentId) : undefined;
  const previewDeptRestricted = Boolean(previewDept && !previewDept.active);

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
    setForm(makeInitialForm(dataset, todayIso));
    setErrors({});
    setModalOpen(true);
  }

  function openEdit(tpl: RecurringTemplateRecord) {
    setEditing(tpl);
    setForm(makeInitialForm(dataset, todayIso, tpl));
    setErrors({});
    setModalOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateRecurringTemplateForm(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }
    onSaveTemplate(form, editing);
    setModalOpen(false);
    setEditing(null);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Phase 7 Mode Tabs */}
      <div
        role="tablist"
        aria-label={t('planning.tabs.ariaLabel')}
        className="flex flex-wrap gap-2 border-b border-sage-400/70 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'recurring'}
          onClick={() => setActiveTab('recurring')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors ${
            activeTab === 'recurring'
              ? 'border-brand-green bg-brand-green text-white shadow-sm'
              : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
          }`}
        >
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          <span>
            {t('planning.tabs.recurring', { count: dataset.recurringTemplates.length })}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'library'}
          onClick={() => setActiveTab('library')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors ${
            activeTab === 'library'
              ? 'border-brand-green bg-brand-green text-white shadow-sm'
              : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
          }`}
        >
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span>{t('planning.tabs.library', { count: taskTemplatesCount })}</span>
        </button>
      </div>

      {activeTab === 'library' ? (
        <TaskTemplateLibraryPanel
          dataset={dataset}
          todayIso={todayIso}
          activeEmployeeId={activeEmployeeId}
          onSaveTaskTemplate={onSaveTaskTemplate}
          onToggleTaskTemplate={onToggleTaskTemplate}
          onDuplicateTaskTemplate={onDuplicateTaskTemplate}
          onDeleteTaskTemplate={onDeleteTaskTemplate}
          onGenerateFromTaskTemplate={onGenerateFromTaskTemplate}
          onOpenTemplateInTaskForm={onOpenTemplateInTaskForm}
        />
      ) : (
        <>
          {/* Header Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
                {t(
                  visibleTemplates.length === 1
                    ? 'planning.recurring.shownSingular'
                    : 'planning.recurring.shownPlural',
                  { count: visibleTemplates.length }
                )}
              </p>
              <h2 className="mt-0.5 font-display text-xl font-semibold text-sage-900">
                {t('planning.recurring.title')}
              </h2>
              <p className="mt-1 text-sm text-sage-700">{t('planning.recurring.subtitle')}</p>
            </div>
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreate}
              className="self-start sm:self-auto"
            >
              {t('planning.recurring.newTemplate')}
            </Button>
          </div>

          {/* Separation Banner */}
          <div className="flex items-start gap-2.5 rounded-lg border border-brand-green/25 bg-dusad-green-100/55 px-4 py-3 text-xs text-sage-900">
            <CalendarClock
              className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-dusad-green-700">
                {t('planning.recurring.separationTitle')}
              </p>
              <p className="mt-0.5 leading-relaxed text-sage-800">
                {t('planning.recurring.separationBody')}
              </p>
            </div>
          </div>

          {/* Frequency Filter Strip */}
          <Surface className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              {(['All', 'Daily', 'Weekly', 'Monthly', 'Yearly'] as const).map((freq) => {
                const active = frequencyFilter === freq;
                return (
                  <button
                    key={freq}
                    type="button"
                    onClick={() => setFrequencyFilter(freq)}
                    className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'border-brand-green bg-dusad-green-100 text-dusad-green-700'
                        : 'border-sage-500 bg-white text-sage-800 hover:bg-sage-100'
                    }`}
                  >
                    {freq === 'All'
                      ? t('planning.recurring.allFrequencies')
                      : getRecurrenceFrequencyLabel(language, freq)}
                  </button>
                );
              })}
            </div>
          </Surface>

          {/* Templates Table / Mobile Cards */}
          <Surface className="overflow-hidden">
            {visibleTemplates.length === 0 ? (
              <EmptyState
                title={t('planning.recurring.emptyTitle')}
                description={
                  frequencyFilter === 'All'
                    ? t('planning.recurring.emptyAll')
                    : t('planning.recurring.emptyFiltered', {
                        freq: getRecurrenceFrequencyLabel(language, frequencyFilter),
                      })
                }
                actionLabel={
                  frequencyFilter === 'All'
                    ? t('planning.recurring.newTemplate')
                    : t('planning.recurring.showAll')
                }
                onAction={
                  frequencyFilter === 'All' ? openCreate : () => setFrequencyFilter('All')
                }
              />
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-sage-300 bg-sage-100/80 text-xs font-semibold text-sage-800">
                        <th className="whitespace-nowrap py-3 pl-3 pr-2">
                          {t('planning.recurring.colId')}
                        </th>
                        <th className="px-2 py-3">{t('planning.recurring.colTemplate')}</th>
                        <th className="whitespace-nowrap px-2 py-3">
                          {t('planning.recurring.colAssignee')}
                        </th>
                        <th className="whitespace-nowrap px-2 py-3">
                          {t('planning.recurring.colCatFreq')}
                        </th>
                        <th className="whitespace-nowrap px-2 py-3">
                          {t('planning.recurring.colNextDue')}
                        </th>
                        <th className="whitespace-nowrap px-2 py-3">
                          {t('planning.recurring.colGenerated')}
                        </th>
                        <th className="whitespace-nowrap px-2 py-3">
                          {t('planning.recurring.colStatus')}
                        </th>
                        <th className="whitespace-nowrap py-3 pl-2 pr-3 text-right">
                          {t('planning.recurring.colActions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-300/70">
                      {visibleTemplates.map((tpl) => {
                        const dept = deptById.get(tpl.departmentId);
                        const linkedTasks = getGeneratedTasksForTemplate(dataset.tasks, tpl.id);
                        return (
                          <tr key={tpl.id} className="transition-colors hover:bg-sage-100/60">
                            <td className="whitespace-nowrap py-3 pl-3 pr-2 font-mono text-xs tabular-nums text-dusad-green-700">
                              {tpl.id}
                            </td>
                            <td className="max-w-[200px] px-2 py-3">
                              <p className="truncate text-[13px] font-medium text-sage-900">
                                {tpl.title}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-sage-700">
                                {dept?.name ?? 'Department'}
                                {tpl.subDepartment ? ` / ${tpl.subDepartment}` : ''}
                                {dept && !dept.active
                                  ? ` ${t('planning.recurring.restrictedHist')}`
                                  : ''}
                              </p>
                            </td>
                            <td className="max-w-[130px] truncate px-2 py-3 text-xs text-sage-800">
                              {empName(tpl.assigneeId)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-3 text-xs text-sage-700">
                              <div>{getTaskCategoryLabel(language, tpl.category)}</div>
                              <div className="text-[11px] font-semibold text-sage-900">
                                {getRecurrenceFrequencyLabel(language, tpl.frequency)}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-2 py-3 font-mono text-xs tabular-nums text-sage-800">
                              <div>{tpl.nextOccurrence}</div>
                              <div className="text-[11px] text-sage-700">{tpl.dueTime}</div>
                            </td>
                            <td className="whitespace-nowrap px-2 py-3 text-xs">
                              {linkedTasks.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewTemplateId(tpl.id)}
                                  className="font-medium text-dusad-green-700 hover:underline"
                                >
                                  {t('planning.recurring.generatedCount', {
                                    count: linkedTasks.length,
                                  })}
                                </button>
                              ) : (
                                <span className="text-sage-700">
                                  {t('planning.recurring.generatedNone')}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-3 text-xs font-medium">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  tpl.active
                                    ? 'bg-dusad-green-100 text-dusad-green-700'
                                    : 'bg-sage-300/80 text-sage-700'
                                }`}
                              >
                                {tpl.active
                                  ? t('planning.recurring.active')
                                  : t('planning.recurring.paused')}
                              </span>
                            </td>
                            <td className="whitespace-nowrap py-3 pl-2 pr-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                                  onClick={() => setPreviewTemplateId(tpl.id)}
                                  className="!px-2.5 !text-xs"
                                >
                                  {t('planning.recurring.previewBtn')}
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={!tpl.active}
                                  icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                                  onClick={() => onGenerateNow(tpl.id)}
                                  className="!px-2.5 !text-xs"
                                >
                                  {t('planning.recurring.generateBtn')}
                                </Button>
                                <button
                                  type="button"
                                  aria-label={t(
                                    tpl.active
                                      ? 'planning.templates.pauseAria'
                                      : 'planning.templates.resumeAria',
                                    { id: tpl.id }
                                  )}
                                  onClick={() => onToggleTemplate(tpl.id)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                                >
                                  {tpl.active ? (
                                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  aria-label={t('planning.templates.editAria', { id: tpl.id })}
                                  onClick={() => openEdit(tpl)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-sage-200 hover:text-sage-900"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={t('planning.templates.deleteAria', { id: tpl.id })}
                                  onClick={() => setPendingDelete(tpl)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sage-700 transition-colors hover:bg-status-danger/8 hover:text-status-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <ul className="divide-y divide-sage-300/70 md:hidden">
                  {visibleTemplates.map((tpl) => {
                    const linkedTasks = getGeneratedTasksForTemplate(dataset.tasks, tpl.id);
                    return (
                      <li key={tpl.id} className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] tabular-nums text-dusad-green-700">
                              {tpl.id} · {getTaskCategoryLabel(language, tpl.category)} ·{' '}
                              {getRecurrenceFrequencyLabel(language, tpl.frequency)}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-sage-900">
                              {tpl.title}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              tpl.active
                                ? 'bg-dusad-green-100 text-dusad-green-700'
                                : 'bg-sage-300/80 text-sage-700'
                            }`}
                          >
                            {tpl.active
                              ? t('planning.recurring.active')
                              : t('planning.recurring.paused')}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-sage-700">
                          {empName(tpl.assigneeId)} ·{' '}
                          <span className="font-mono tabular-nums text-sage-800">
                            {tpl.nextOccurrence} {tpl.dueTime}
                          </span>{' '}
                          ·{' '}
                          {linkedTasks.length > 0
                            ? t('planning.recurring.generatedCount', { count: linkedTasks.length })
                            : t('planning.recurring.generatedNone')}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => setPreviewTemplateId(tpl.id)}
                            >
                              {t('planning.recurring.previewBtn')}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={!tpl.active}
                              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => onGenerateNow(tpl.id)}
                            >
                              {t('planning.recurring.generateNowBtn')}
                            </Button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={t(
                                tpl.active
                                  ? 'planning.templates.pauseAria'
                                  : 'planning.templates.resumeAria',
                                { id: tpl.id }
                              )}
                              onClick={() => onToggleTemplate(tpl.id)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                            >
                              {tpl.active ? (
                                <Pause className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Play className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={t('planning.templates.editAria', { id: tpl.id })}
                              onClick={() => openEdit(tpl)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sage-700 hover:bg-sage-200 hover:text-sage-900"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={t('planning.templates.deleteAria', { id: tpl.id })}
                              onClick={() => setPendingDelete(tpl)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-status-danger hover:bg-status-danger/8"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Surface>
        </>
      )}

      {/* Schedule Generation Preview Modal */}
      <Modal
        open={Boolean(previewTemplate)}
        title={
          previewTemplate
            ? t('planning.recurring.previewModalTitle', { id: previewTemplate.id })
            : ''
        }
        subtitle={
          previewTemplate
            ? t('planning.recurring.previewModalSubtitle', {
                freq: getRecurrenceFrequencyLabel(language, previewTemplate.frequency),
              })
            : undefined
        }
        onClose={() => setPreviewTemplateId(null)}
        maxWidthClass="max-w-lg"
      >
        {previewTemplate && (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-sage-400 bg-sage-100/65 p-3.5 text-xs">
              <p className="font-semibold text-sage-900">{previewTemplate.title}</p>
              <p className="mt-1 text-sage-700">
                {previewDept?.name ?? '—'}
                {previewTemplate.subDepartment ? ` / ${previewTemplate.subDepartment}` : ''} ·{' '}
                {empName(previewTemplate.assigneeId)} ·{' '}
                {getTaskCategoryLabel(language, previewTemplate.category)} /{' '}
                {getRecurrenceFrequencyLabel(language, previewTemplate.frequency)} ·{' '}
                <span className="font-mono">{previewTemplate.dueTime}</span>
              </p>
              {previewTemplate.description && (
                <p className="mt-2 border-t border-sage-300 pt-2 text-[11px] text-sage-800">
                  {previewTemplate.description}
                </p>
              )}
            </div>

            {!previewTemplate.active && (
              <div className="rounded-lg border border-sage-500 bg-sage-200/80 px-3.5 py-2.5 text-xs text-sage-800">
                {t('planning.recurring.previewPausedNotice')}
              </div>
            )}

            {previewDeptRestricted && (
              <div className="flex items-start gap-2 rounded-lg border border-dusad-warm-200 bg-brand-orange-soft px-3.5 py-2.5 text-xs text-[#7A3B08]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  {t('planning.recurring.previewRestrictedNotice', {
                    dept: previewDept?.name ?? previewTemplate.departmentId,
                  })}
                </p>
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-sage-800">
                {t('planning.recurring.previewScheduleHeading')}
              </h4>
              {previewOccurrences.length === 0 ? (
                <p className="mt-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3 py-2 text-xs text-status-danger">
                  {t('planning.recurring.previewInvalidDate')}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-sage-300 rounded-lg border border-sage-400 bg-white text-xs">
                  {previewOccurrences.map((occ) => (
                    <li
                      key={occ.isoDate}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <span className="font-mono font-medium tabular-nums text-sage-900">
                        #{occ.index} · {occ.isoDate} {previewTemplate.dueTime}
                      </span>
                      {occ.alreadyExists ? (
                        <span className="inline-flex items-center gap-1 rounded bg-brand-orange-soft px-2 py-0.5 text-[11px] font-semibold text-[#7A3B08]">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {t('planning.recurring.previewStatusExists', {
                            id: occ.existingTaskId ?? '',
                          })}
                        </span>
                      ) : occ.index === 1 ? (
                        <span className="inline-flex items-center gap-1 rounded bg-dusad-green-100 px-2 py-0.5 text-[11px] font-semibold text-dusad-green-700">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {t('planning.recurring.previewStatusReady')}
                        </span>
                      ) : (
                        <span className="text-[11px] text-sage-700">
                          {t('planning.recurring.previewStatusNext')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-sage-800">
                {t('planning.recurring.previewLinkedHeading', {
                  count: previewLinkedTasks.length,
                })}
              </h4>
              {previewLinkedTasks.length === 0 ? (
                <p className="mt-1.5 text-xs text-sage-700">
                  {t('planning.recurring.previewLinkedEmpty')}
                </p>
              ) : (
                <ul className="mt-2 flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                  {previewLinkedTasks.map((task) => (
                    <li
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-300 bg-sage-100/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-dusad-green-700">
                          {task.id}
                        </span>{' '}
                        <span className="text-sage-900">{task.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-sage-700">{task.dueDate}</span>
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-sage-800">
                          {getTaskStatusLabel(language, task.status)}
                        </span>
                        {onOpenTask && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewTemplateId(null);
                              onOpenTask(task);
                            }}
                            className="font-medium text-brand-green hover:underline"
                          >
                            {t('tasks.common.view')}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-sage-300 pt-4">
              <Button variant="secondary" size="sm" onClick={() => setPreviewTemplateId(null)}>
                {t('planning.recurring.closePreview')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={
                  !previewTemplate.active ||
                  previewDeptRestricted ||
                  previewOccurrences.length === 0 ||
                  Boolean(previewOccurrences[0]?.alreadyExists)
                }
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onGenerateNow(previewTemplate.id)}
              >
                {t('planning.recurring.previewGenerateConfirm', {
                  date: previewTemplate.nextOccurrence,
                })}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Recurring Template Modal */}
      <Modal
        open={modalOpen}
        title={
          editing
            ? t('planning.recurring.modalEditTitle', { id: editing.id })
            : t('planning.recurring.modalCreateTitle')
        }
        subtitle={t('planning.recurring.modalSubtitle')}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextInput
                id="tpl-title"
                label={t('planning.recurring.fieldTitle')}
                required
                value={form.title}
                error={errors.title}
                onChange={(e) => {
                  setForm((p) => ({ ...p, title: e.target.value }));
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder={t('planning.recurring.fieldTitlePlaceholder')}
              />
            </div>

            <div className="sm:col-span-2">
              <TextArea
                id="tpl-desc"
                label={t('planning.recurring.fieldDesc')}
                rows={2}
                value={form.description ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder={t('planning.recurring.fieldDescPlaceholder')}
              />
            </div>

            <SelectInput
              id="tpl-dept"
              label={t('planning.recurring.fieldDept')}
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
                id="tpl-subdept"
                label={t('planning.recurring.fieldSubDept')}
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
                id="tpl-assignee"
                label={t('planning.recurring.fieldAssignee')}
                required
                value={form.assigneeId}
                error={errors.assigneeId}
                onChange={(e) => {
                  setForm((p) => ({ ...p, assigneeId: e.target.value }));
                  if (errors.assigneeId) setErrors((prev) => ({ ...prev, assigneeId: undefined }));
                }}
                options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
              />
            )}

            {subDeptOptions.length > 0 && (
              <div className="sm:col-span-2">
                <SelectInput
                  id="tpl-assignee"
                  label={t('planning.recurring.fieldAssignee')}
                  required
                  value={form.assigneeId}
                  error={errors.assigneeId}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, assigneeId: e.target.value }));
                    if (errors.assigneeId) setErrors((prev) => ({ ...prev, assigneeId: undefined }));
                  }}
                  options={dataset.employees.map((e) => ({ value: e.id, label: e.name }))}
                />
              </div>
            )}

            <SelectInput
              id="tpl-category"
              label={t('planning.recurring.fieldCategory')}
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as TaskCategory }))}
              options={(['Daily', 'Weekly', 'Monthly', 'Other'] as TaskCategory[]).map((cat) => ({
                value: cat,
                label: getTaskCategoryLabel(language, cat),
              }))}
            />

            <SelectInput
              id="tpl-frequency"
              label={t('planning.recurring.fieldFrequency')}
              value={form.frequency}
              onChange={(e) =>
                setForm((p) => ({ ...p, frequency: e.target.value as RecurrenceFrequency }))
              }
              options={(['Daily', 'Weekly', 'Monthly', 'Yearly'] as RecurrenceFrequency[]).map(
                (freq) => ({
                  value: freq,
                  label: getRecurrenceFrequencyLabel(language, freq),
                })
              )}
            />

            <TextInput
              id="tpl-next"
              label={t('planning.recurring.fieldNextDue')}
              type="date"
              required
              value={form.nextOccurrence}
              error={errors.nextOccurrence}
              onChange={(e) => {
                setForm((p) => ({ ...p, nextOccurrence: e.target.value }));
                if (errors.nextOccurrence)
                  setErrors((prev) => ({ ...prev, nextOccurrence: undefined }));
              }}
            />

            <TextInput
              id="tpl-time"
              label={t('planning.recurring.fieldDueTime')}
              type="time"
              required
              value={form.dueTime}
              error={errors.dueTime}
              onChange={(e) => {
                setForm((p) => ({ ...p, dueTime: e.target.value }));
                if (errors.dueTime) setErrors((prev) => ({ ...prev, dueTime: undefined }));
              }}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-sage-300 pt-4">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              {t('planning.recurring.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {editing
                ? t('planning.recurring.saveTemplate')
                : t('planning.recurring.createTemplate')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete
            ? t('planning.recurring.deleteTitle', { id: pendingDelete.id })
            : ''
        }
        description={
          pendingDelete
            ? t('planning.recurring.deleteBody', { title: pendingDelete.title })
            : ''
        }
        confirmLabel={t('planning.recurring.confirmDelete')}
        cancelLabel={t('planning.recurring.cancel')}
        tone="danger"
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteTemplate(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
