import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { TaskPriority, TaskRecord, TaskStatus } from '../../types/domain';
import { getTaskPriorityLabel, getTaskStatusLabel } from '../../utils/i18n';
import {
  buildPriorityDistributionData,
  buildPriorityStatusStackData,
  PRIORITY_CHART_COLORS,
} from '../../utils/reports';
import { Surface } from '../ui/StateDisplay';

interface ReportsDistributionChartsProps {
  tasks: TaskRecord[];
  subtitle?: string;
}

interface PriorityTooltipPayloadItem {
  payload: {
    key: string;
    label: string;
    count: number;
    percent: number;
    color: string;
  };
}

interface StackTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  color?: string;
  payload?: {
    displayLabel: string;
    total: number;
  };
}

export function ReportsDistributionCharts({ tasks, subtitle }: ReportsDistributionChartsProps) {
  const { language, t } = useLanguage();
  const { isDark } = useTheme();
  const gridColor = isDark ? '#274736' : '#CFE0D4';
  const tickColor = isDark ? '#C9DDD0' : '#112418';
  const tickMutedColor = isDark ? '#93B19E' : '#647A6D';
  const cursorColor = isDark ? '#1A3A28' : '#E4F5E9';
  const pieStroke = isDark ? '#132A1E' : '#FFFFFF';

  const priorityData = useMemo(
    () =>
      buildPriorityDistributionData(tasks).map((item) => ({
        ...item,
        label: getTaskPriorityLabel(language, item.key as TaskPriority),
      })),
    [tasks, language]
  );

  const nonZeroPriorityData = useMemo(
    () => priorityData.filter((item) => item.count > 0),
    [priorityData]
  );

  const statusStackData = useMemo(
    () =>
      buildPriorityStatusStackData(tasks).map((row) => ({
        ...row,
        displayLabel: getTaskStatusLabel(language, row.status as TaskStatus),
      })),
    [tasks, language]
  );

  const statusChartHeight = Math.max(220, statusStackData.length * 36 + 44);

  return (
    <section
      aria-label={t('reports.charts.sectionAria')}
      className="grid grid-cols-1 gap-4 xl:grid-cols-12"
    >
      {/* Priority Distribution Donut Chart */}
      <Surface className="flex flex-col p-4 sm:p-5 xl:col-span-5">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-sage-900">
              {t('reports.charts.priorityTitle')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">
              {subtitle ?? t('reports.charts.prioritySub')}
            </p>
          </div>
          <span className="shrink-0 rounded-md bg-sage-200 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sage-800">
            {tasks.length}
          </span>
        </div>

        {tasks.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
            {t('reports.charts.empty')}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 items-center gap-4 sm:grid-cols-[190px_1fr]">
            <div className="relative mx-auto h-[196px] w-[196px] min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroPriorityData}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={nonZeroPriorityData.length > 1 ? 2 : 0}
                    stroke={pieStroke}
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {nonZeroPriorityData.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = (payload[0] as unknown as PriorityTooltipPayloadItem).payload;
                      return (
                        <div className="rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs shadow-md">
                          <div className="flex items-center gap-2 font-semibold text-sage-900">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: item.color }}
                              aria-hidden="true"
                            />
                            <span>{item.label}</span>
                          </div>
                          <p className="mt-1 font-mono tabular-nums text-sage-800">
                            {t('reports.charts.tooltipCount', {
                              count: item.count,
                              percent: item.percent,
                            })}
                          </p>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-semibold tabular-nums text-sage-900">
                  {tasks.length}
                </span>
                <span className="text-[11px] font-medium text-sage-700">
                  {t('reports.charts.tasksUnit')}
                </span>
              </div>
            </div>

            <dl className="flex flex-col gap-2.5">
              {priorityData.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-sage-300/80 bg-sage-100/60 px-3 py-2 text-xs"
                >
                  <dt className="flex min-w-0 items-center gap-2 font-medium text-sage-900">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </dt>
                  <dd className="shrink-0 font-mono tabular-nums text-sage-800">
                    <strong className="font-semibold text-sage-900">{item.count}</strong>{' '}
                    <span className="text-sage-700">({item.percent}%)</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Surface>

      {/* Status × Priority Stacked Horizontal Bar Chart */}
      <Surface className="flex flex-col p-4 sm:p-5 xl:col-span-7">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-sage-900">
              {t('reports.charts.statusTitle')}
            </h3>
            <p className="mt-0.5 text-xs text-sage-700">{t('reports.charts.statusSub')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-sage-800">
            {(['High', 'Medium', 'Low'] as TaskPriority[]).map((priority) => (
              <span key={priority} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: PRIORITY_CHART_COLORS[priority] }}
                  aria-hidden="true"
                />
                {getTaskPriorityLabel(language, priority)}
              </span>
            ))}
          </div>
        </div>

        {statusStackData.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
            {t('reports.charts.empty')}
          </div>
        ) : (
          <div className="w-full min-w-0" style={{ height: `${statusChartHeight}px` }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={statusStackData}
                layout="vertical"
                margin={{ top: 4, right: 20, bottom: 4, left: 4 }}
                barCategoryGap="24%"
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: tickMutedColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="displayLabel"
                  width={132}
                  tick={{ fill: tickColor, fontSize: 11.5, fontFamily: 'DM Sans, sans-serif' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: cursorColor, opacity: 0.45 }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const items = payload as unknown as StackTooltipPayloadItem[];
                    const rowMeta = items[0]?.payload;
                    if (!rowMeta) return null;
                    return (
                      <div className="rounded-lg border border-sage-500 bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-sage-900">
                          {rowMeta.displayLabel}{' '}
                          <span className="font-mono font-normal text-sage-700">
                            ({rowMeta.total})
                          </span>
                        </p>
                        <ul className="mt-1.5 flex flex-col gap-1">
                          {items
                            .filter((item) => (item.value ?? 0) > 0)
                            .map((item) => (
                              <li
                                key={String(item.dataKey)}
                                className="flex items-center justify-between gap-4 text-sage-800"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="h-2 w-2 rounded-xs"
                                    style={{ backgroundColor: item.color }}
                                    aria-hidden="true"
                                  />
                                  {getTaskPriorityLabel(
                                    language,
                                    String(item.dataKey) as TaskPriority
                                  )}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-sage-900">
                                  {item.value}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="High"
                  stackId="priority"
                  fill={PRIORITY_CHART_COLORS.High}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="Medium"
                  stackId="priority"
                  fill={PRIORITY_CHART_COLORS.Medium}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="Low"
                  stackId="priority"
                  fill={PRIORITY_CHART_COLORS.Low}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Surface>
    </section>
  );
}
