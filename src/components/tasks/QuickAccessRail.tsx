import { Clock, Pin, PinOff } from 'lucide-react';
import type { TaskRecord } from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import { Surface } from '../ui/StateDisplay';

interface QuickAccessRailProps {
  tasks: TaskRecord[];
  pinnedIds: string[];
  recentIds: string[];
  onViewTask: (task: TaskRecord) => void;
  onTogglePin: (taskId: string) => void;
}

export function QuickAccessRail({
  tasks,
  pinnedIds,
  recentIds,
  onViewTask,
  onTogglePin,
}: QuickAccessRailProps) {
  const { t } = useLanguage();
  const taskMap = new Map(tasks.map((task) => [task.id, task]));

  const pinnedTasks = pinnedIds
    .map((id) => taskMap.get(id))
    .filter((item): item is TaskRecord => Boolean(item));
  const recentTasks = recentIds
    .filter((id) => !pinnedIds.includes(id))
    .map((id) => taskMap.get(id))
    .filter((item): item is TaskRecord => Boolean(item))
    .slice(0, 5);

  if (pinnedTasks.length === 0 && recentTasks.length === 0) {
    return null;
  }

  return (
    <Surface className="mb-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
          {t('p15.quickAccess.title')}
        </p>
        {pinnedTasks.length > 0 && (
          <span className="font-mono text-[11px] font-medium text-sage-700">
            {t('p15.quickAccess.pinned', { count: pinnedTasks.length })}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {pinnedTasks.map((task) => (
          <div
            key={`pin-${task.id}`}
            className="inline-flex max-w-full items-center gap-1 rounded-lg border border-brand-green/35 bg-dusad-green-100/70 pl-2.5 pr-1 py-1 text-xs"
          >
            <Pin className="h-3 w-3 shrink-0 text-brand-green" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onViewTask(task)}
              className="min-w-0 max-w-[200px] truncate font-medium text-sage-900 hover:text-brand-green"
            >
              <span className="mr-1 font-mono font-semibold text-dusad-green-700">{task.id}</span>
              {task.title}
            </button>
            <button
              type="button"
              aria-label={t('p15.quickAccess.unpinTask')}
              title={t('p15.quickAccess.unpinTask')}
              onClick={() => onTogglePin(task.id)}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-sage-700 hover:bg-black/5 hover:text-sage-900"
            >
              <PinOff className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ))}

        {recentTasks.map((task) => (
          <button
            key={`rec-${task.id}`}
            type="button"
            onClick={() => onViewTask(task)}
            className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-sage-400 bg-sage-100/80 px-2.5 py-1 text-xs text-sage-800 transition-colors hover:border-brand-green/45 hover:bg-white"
          >
            <Clock className="h-3 w-3 shrink-0 text-sage-600" aria-hidden="true" />
            <span className="truncate">
              <span className="mr-1 font-mono font-semibold text-sage-900">{task.id}</span>
              {task.title}
            </span>
          </button>
        ))}
      </div>
    </Surface>
  );
}
