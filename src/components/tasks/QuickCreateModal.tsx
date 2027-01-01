import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Zap } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
} from '../../types/domain';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface QuickCreatePayload {
  title: string;
  departmentId: string;
  assigneeId: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDate: string;
}

interface QuickCreateModalProps {
  open: boolean;
  dataset: DemoDataset;
  todayIso: string;
  defaultDepartmentId?: string;
  defaultAssigneeId?: string;
  initialTitle?: string;
  onClose: () => void;
  onSubmit: (payload: QuickCreatePayload) => void;
  onOpenFullForm: (prefill: Partial<QuickCreatePayload>) => void;
}

export function QuickCreateModal({
  open,
  dataset,
  todayIso,
  defaultDepartmentId,
  defaultAssigneeId,
  initialTitle,
  onClose,
  onSubmit,
  onOpenFullForm,
}: QuickCreateModalProps) {
  const { t } = useLanguage();
  const activeDepartments = useMemo(
    () => dataset.departments.filter((d) => d.active && !d.isLegacyDemo),
    [dataset.departments]
  );
  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.active && !e.archived),
    [dataset.employees]
  );

  const initialDept =
    defaultDepartmentId && activeDepartments.some((d) => d.id === defaultDepartmentId)
      ? defaultDepartmentId
      : activeDepartments[0]?.id ?? '';
  const initialEmp =
    defaultAssigneeId && activeEmployees.some((e) => e.id === defaultAssigneeId)
      ? defaultAssigneeId
      : activeEmployees.find((e) => e.departmentId === initialDept)?.id ?? activeEmployees[0]?.id ?? '';

  const [title, setTitle] = useState(initialTitle ?? '');
  const [departmentId, setDepartmentId] = useState(initialDept);
  const [assigneeId, setAssigneeId] = useState(initialEmp);
  const [category, setCategory] = useState<TaskCategory>('Daily');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [dueDate, setDueDate] = useState(todayIso);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && initialTitle) {
      setTitle(initialTitle);
    }
  }, [open, initialTitle]);

  function handleDeptChange(nextDept: string) {
    setDepartmentId(nextDept);
    const match = activeEmployees.find((e) => e.departmentId === nextDept);
    if (match) {
      setAssigneeId(match.id);
    }
  }

  function handleCreate() {
    const clean = title.trim();
    if (!clean) {
      setError(t('p13.quickCreate.titleRequired'));
      return;
    }
    if (!departmentId || !assigneeId || !dueDate) {
      setError(t('p13.quickCreate.fieldsRequired'));
      return;
    }
    setError('');
    onSubmit({
      title: clean,
      departmentId,
      assigneeId,
      category,
      priority,
      dueDate,
    });
    setTitle('');
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('p13.quickCreate.title')}
      maxWidthClass="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <p className="text-xs text-sage-700">{t('p13.quickCreate.subtitle')}</p>

        <div>
          <label
            htmlFor="quick-task-title"
            className="mb-1 block text-xs font-semibold text-sage-800"
          >
            {t('p13.quickCreate.taskTitle')} *
          </label>
          <input
            id="quick-task-title"
            type="text"
            autoFocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder={t('p13.quickCreate.titlePlaceholder')}
            className="h-10 w-full rounded-lg border border-sage-500 bg-white px-3 text-sm text-sage-900 placeholder:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quick-task-dept"
              className="mb-1 block text-xs font-semibold text-sage-800"
            >
              {t('p13.quickCreate.department')}
            </label>
            <select
              id="quick-task-dept"
              value={departmentId}
              onChange={(e) => handleDeptChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              {activeDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="quick-task-assignee"
              className="mb-1 block text-xs font-semibold text-sage-800"
            >
              {t('p13.quickCreate.assignee')}
            </label>
            <select
              id="quick-task-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="quick-task-category"
              className="mb-1 block text-xs font-semibold text-sage-800"
            >
              {t('p13.quickCreate.category')}
            </label>
            <select
              id="quick-task-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="quick-task-priority"
              className="mb-1 block text-xs font-semibold text-sage-800"
            >
              {t('p13.quickCreate.priority')}
            </label>
            <select
              id="quick-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="quick-task-due"
              className="mb-1 block text-xs font-semibold text-sage-800"
            >
              {t('p13.quickCreate.dueDate')}
            </label>
            <input
              id="quick-task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-sm text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-status-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-300 pt-3">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              onOpenFullForm({ title, departmentId, assigneeId, category, priority, dueDate });
              onClose();
            }}
          >
            {t('p13.quickCreate.openFullForm')}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              {t('tasks.common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleCreate}
            >
              {t('p13.quickCreate.createBtn')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
