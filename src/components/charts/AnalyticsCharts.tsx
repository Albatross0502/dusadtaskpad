import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { Surface } from '../ui/StateDisplay';

export interface DeptChartDatum {
  name: string;
  completed: number;
  open: number;
  overdue: number;
  completionRate: number;
}

export interface EmployeeWorkloadDatum {
  name: string;
  completed: number;
  inProgress: number;
  review: number;
  overdue: number;
}

export interface CompletionRateDatum {
  name: string;
  completionRate: number;
  onTimeRate?: number;
  overdue?: number;
}

export interface CategoryMixDatum {
  category: string;
  completed: number;
  remaining: number;
  completionRate: number;
}

function useChartPalette() {
  const { isDark } = useTheme();
  return {
    grid: isDark ? '#274736' : '#CFE0D4',
    axisLine: isDark ? '#2A4D3B' : '#CFE0D4',
    tick: isDark ? '#C9DDD0' : '#112418',
    tickMuted: isDark ? '#93B19E' : '#647A6D',
    cursor: isDark ? '#1A3A28' : '#E4F5E9',
    tooltipBg: isDark ? '#10241A' : '#FFFFFF',
    tooltipBorder: isDark ? '#2E523F' : '#CFE0D4',
    tooltipText: isDark ? '#EAF5EE' : '#112418',
    tooltipMuted: isDark ? '#A3BFAE' : '#647A6D',
    completed: isDark ? '#4CD471' : '#008A2E',
    open: isDark ? '#8AD454' : '#7BC943',
    inProgress: isDark ? '#68B87A' : '#4E9A5E',
    review: isDark ? '#F59448' : '#F58634',
    overdue: isDark ? '#F26B70' : '#ED3237',
  };
}

function truncateLabel(value: string, max = 14): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

export function DepartmentComparisonChart({
  data,
  title,
  subtitle,
  action,
  height = 250,
}: {
  data: DeptChartDatum[];
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  height?: number;
}) {
  const { t } = useLanguage();
  const c = useChartPalette();

  const activeRows = data.filter((d) => d.completed + d.open + d.overdue > 0);
  const displayRows = (activeRows.length > 0 ? activeRows : data)
    .slice()
    .sort((a, b) => b.completed + b.open + b.overdue - (a.completed + a.open + a.overdue))
    .slice(0, 10);

  return (
    <Surface className="flex flex-col p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-sage-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
        </div>
        {action}
      </div>

      {displayRows.length === 0 ? (
        <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
          {t('charts.noData')}
        </div>
      ) : (
        <div className="w-full min-w-0" style={{ height: `${height}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={displayRows}
              margin={{ top: 8, right: 12, bottom: 8, left: -12 }}
              barGap={3}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
              <XAxis
                dataKey="name"
                interval={0}
                tickFormatter={(v) => truncateLabel(String(v), 12)}
                tick={{ fill: c.tick, fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}
                axisLine={{ stroke: c.axisLine }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: c.tickMuted, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: c.cursor, opacity: 0.45 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as DeptChartDatum | undefined;
                  if (!row) return null;
                  return (
                    <div
                      className="rounded-lg border px-3 py-2 text-xs shadow-md"
                      style={{ backgroundColor: c.tooltipBg, borderColor: c.tooltipBorder }}
                    >
                      <p className="font-semibold" style={{ color: c.tooltipText }}>
                        {row.name}
                      </p>
                      <div className="mt-1.5 flex flex-col gap-1 font-mono tabular-nums">
                        <span style={{ color: c.completed }}>
                          {t('charts.completed')}: {row.completed}
                        </span>
                        <span style={{ color: c.open }}>
                          {t('charts.open')}: {row.open}
                        </span>
                        <span style={{ color: c.overdue }}>
                          {t('charts.overdue')}: {row.overdue}
                        </span>
                        <span
                          className="mt-0.5 border-t pt-1 font-semibold"
                          style={{ borderColor: c.tooltipBorder, color: c.tooltipText }}
                        >
                          {t('charts.completionRate')}: {row.completionRate}%
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                verticalAlign="top"
                wrapperStyle={{ fontSize: 11, color: c.tickMuted, paddingBottom: 8 }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="completed"
                name={t('charts.completed')}
                fill={c.completed}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
              <Bar
                dataKey="open"
                name={t('charts.open')}
                fill={c.open}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
              <Bar
                dataKey="overdue"
                name={t('charts.overdue')}
                fill={c.overdue}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Surface>
  );
}

export function EmployeeWorkloadChart({
  data,
  title,
  subtitle,
  action,
  maxItems = 8,
}: {
  data: EmployeeWorkloadDatum[];
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  maxItems?: number;
}) {
  const { t } = useLanguage();
  const c = useChartPalette();
  const visible = data.slice(0, maxItems);
  const height = Math.max(210, visible.length * 36 + 52);

  return (
    <Surface className="flex flex-col p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-sage-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
        </div>
        {action}
      </div>

      {visible.length === 0 ? (
        <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
          {t('charts.noData')}
        </div>
      ) : (
        <div className="w-full min-w-0" style={{ height: `${height}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={visible}
              layout="vertical"
              margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={c.grid} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fill: c.tickMuted, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: c.axisLine }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={116}
                tickFormatter={(v) => truncateLabel(String(v), 15)}
                tick={{ fill: c.tick, fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: c.cursor, opacity: 0.45 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as EmployeeWorkloadDatum | undefined;
                  if (!row) return null;
                  return (
                    <div
                      className="rounded-lg border px-3 py-2 text-xs shadow-md"
                      style={{ backgroundColor: c.tooltipBg, borderColor: c.tooltipBorder }}
                    >
                      <p className="font-semibold" style={{ color: c.tooltipText }}>
                        {row.name}
                      </p>
                      <div className="mt-1.5 flex flex-col gap-1 font-mono tabular-nums">
                        <span style={{ color: c.completed }}>
                          {t('charts.completed')}: {row.completed}
                        </span>
                        <span style={{ color: c.inProgress }}>
                          {t('charts.inProgress')}: {row.inProgress}
                        </span>
                        <span style={{ color: c.review }}>
                          {t('charts.underReview')}: {row.review}
                        </span>
                        <span style={{ color: c.overdue }}>
                          {t('charts.overdue')}: {row.overdue}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, color: c.tickMuted }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="completed"
                name={t('charts.completed')}
                stackId="load"
                fill={c.completed}
                maxBarSize={20}
                isAnimationActive={false}
              />
              <Bar
                dataKey="inProgress"
                name={t('charts.inProgress')}
                stackId="load"
                fill={c.inProgress}
                maxBarSize={20}
                isAnimationActive={false}
              />
              <Bar
                dataKey="review"
                name={t('charts.underReview')}
                stackId="load"
                fill={c.review}
                maxBarSize={20}
                isAnimationActive={false}
              />
              <Bar
                dataKey="overdue"
                name={t('charts.overdue')}
                stackId="load"
                fill={c.overdue}
                radius={[0, 4, 4, 0]}
                maxBarSize={20}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Surface>
  );
}

export function CompletionRateBarChart({
  data,
  title,
  subtitle,
  showOnTime = false,
}: {
  data: CompletionRateDatum[];
  title: string;
  subtitle?: string;
  showOnTime?: boolean;
}) {
  const { t } = useLanguage();
  const c = useChartPalette();
  const displayRows =
    data.length > 10
      ? data
          .filter((d) => d.completionRate > 0 || (d.onTimeRate ?? 0) > 0 || (d.overdue ?? 0) > 0)
          .slice(0, 10)
      : data;
  const rows = displayRows.length > 0 ? displayRows : data.slice(0, 10);
  const height = Math.max(240, rows.length * 40 + 64);

  return (
    <Surface className="flex flex-col p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="font-display text-sm font-semibold text-sage-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
      </div>

      {rows.length === 0 ? (
        <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
          {t('charts.noData')}
        </div>
      ) : (
        <div className="w-full min-w-0" style={{ height: `${height}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 4, right: 20, bottom: 4, left: 4 }}
              barGap={3}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={c.grid} />
              <XAxis
                type="number"
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fill: c.tickMuted, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: c.axisLine }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={126}
                tickFormatter={(v) => truncateLabel(String(v), 16)}
                tick={{ fill: c.tick, fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: c.cursor, opacity: 0.45 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as CompletionRateDatum | undefined;
                  if (!row) return null;
                  return (
                    <div
                      className="rounded-lg border px-3 py-2 text-xs shadow-md"
                      style={{ backgroundColor: c.tooltipBg, borderColor: c.tooltipBorder }}
                    >
                      <p className="font-semibold" style={{ color: c.tooltipText }}>
                        {row.name}
                      </p>
                      <div className="mt-1 flex flex-col gap-0.5 font-mono tabular-nums">
                        <span style={{ color: c.completed }}>
                          {t('charts.completionRate')}: {row.completionRate}%
                        </span>
                        {showOnTime && row.onTimeRate !== undefined && (
                          <span style={{ color: c.review }}>
                            {t('charts.onTimeRate')}: {row.onTimeRate}%
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              {showOnTime && (
                <Legend
                  verticalAlign="top"
                  wrapperStyle={{ fontSize: 11, color: c.tickMuted, paddingBottom: 8 }}
                  iconType="circle"
                  iconSize={8}
                />
              )}
              <Bar
                dataKey="completionRate"
                name={t('charts.completionRate')}
                fill={c.completed}
                radius={[0, 4, 4, 0]}
                maxBarSize={14}
                isAnimationActive={false}
              >
                {rows.map((entry, idx) => (
                  <Cell
                    key={`${entry.name}-${idx}`}
                    fill={(entry.overdue ?? 0) > 0 && !showOnTime ? c.review : c.completed}
                  />
                ))}
              </Bar>
              {showOnTime && (
                <Bar
                  dataKey="onTimeRate"
                  name={t('charts.onTimeRate')}
                  fill={c.review}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={12}
                  isAnimationActive={false}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Surface>
  );
}

export function CategoryCompletionChart({
  data,
  title,
  subtitle,
}: {
  data: CategoryMixDatum[];
  title: string;
  subtitle?: string;
}) {
  const { t } = useLanguage();
  const c = useChartPalette();

  return (
    <Surface className="flex flex-col p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="font-display text-sm font-semibold text-sage-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-sage-700">{subtitle}</p>}
      </div>

      {data.length === 0 ? (
        <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed border-sage-400 bg-sage-100/60 px-4 text-center text-xs text-sage-700">
          {t('charts.noData')}
        </div>
      ) : (
        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
              <XAxis
                dataKey="category"
                tick={{ fill: c.tick, fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}
                axisLine={{ stroke: c.axisLine }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: c.tickMuted, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: c.cursor, opacity: 0.45 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as CategoryMixDatum | undefined;
                  if (!row) return null;
                  return (
                    <div
                      className="rounded-lg border px-3 py-2 text-xs shadow-md"
                      style={{ backgroundColor: c.tooltipBg, borderColor: c.tooltipBorder }}
                    >
                      <p className="font-semibold" style={{ color: c.tooltipText }}>
                        {row.category} ({row.completionRate}%)
                      </p>
                      <div className="mt-1 flex flex-col gap-0.5 font-mono tabular-nums">
                        <span style={{ color: c.completed }}>
                          {t('charts.completed')}: {row.completed}
                        </span>
                        <span style={{ color: c.open }}>
                          {t('charts.remaining')}: {row.remaining}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, color: c.tickMuted }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="completed"
                name={t('charts.completed')}
                stackId="cat"
                fill={c.completed}
                maxBarSize={36}
                isAnimationActive={false}
              />
              <Bar
                dataKey="remaining"
                name={t('charts.remaining')}
                stackId="cat"
                fill={c.open}
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Surface>
  );
}
