import { useMemo, useState } from 'react';
import { Bell, Building2, Mail, MessageCircle, Search, ShieldCheck, Users } from 'lucide-react';
import type { DepartmentRecord, EmployeeRecord, NotificationChannel, UserRole } from '../../types/domain';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventType,
} from '../../utils/communication';
import {
  canManageDepartmentChannels,
  type NotificationChannelState,
} from '../../utils/notificationChannels';
import { useLanguage } from '../../contexts/LanguageContext';
import { Surface } from '../ui/StateDisplay';

interface ChannelPrefsMatrixProps {
  channelState: NotificationChannelState;
  currentRole: UserRole;
  actorId: string;
  departments: DepartmentRecord[];
  employees: EmployeeRecord[];
  onToggleEventChannel: (
    eventType: NotificationEventType,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
  onToggleDepartmentChannel: (
    departmentId: string,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
  onToggleEmployeeChannelPref: (
    employeeId: string,
    channel: NotificationChannel,
    enabled: boolean
  ) => void;
}

export function ChannelPrefsMatrix({
  channelState,
  currentRole,
  actorId,
  departments,
  employees,
  onToggleEventChannel,
  onToggleDepartmentChannel,
  onToggleEmployeeChannelPref,
}: ChannelPrefsMatrixProps) {
  const { t } = useLanguage();
  const canEditDepts = canManageDepartmentChannels(currentRole);
  const canEditAllEmployees =
    currentRole === 'director' || currentRole === 'super_admin' || currentRole === 'department_manager';

  const [deptQuery, setDeptQuery] = useState('');
  const [empQuery, setEmpQuery] = useState('');

  const filteredDepartments = useMemo(() => {
    const q = deptQuery.trim().toLowerCase();
    return departments.filter(
      (d) => d.active && (!q || d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q))
    );
  }, [departments, deptQuery]);

  const visibleEmployees = useMemo(() => {
    const q = empQuery.trim().toLowerCase();
    const pool = canEditAllEmployees
      ? employees.filter((e) => e.active)
      : employees.filter((e) => e.id === actorId);
    return pool.filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.departmentId.toLowerCase().includes(q)
    );
  }, [employees, canEditAllEmployees, actorId, empQuery]);

  const deptNameMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments]
  );

  const summaryCards: {
    key: NotificationChannel;
    label: string;
    enabled: boolean;
    failed: boolean;
    icon: typeof Bell;
  }[] = [
    {
      key: 'in_app',
      label: t('comm.channels.chInApp'),
      enabled: true,
      failed: channelState.inAppSimulatedHealth === 'simulated_failure',
      icon: Bell,
    },
    {
      key: 'gmail',
      label: t('comm.channels.chGmail'),
      enabled: channelState.gmail.enabled,
      failed: channelState.gmail.simulatedHealth === 'simulated_failure',
      icon: Mail,
    },
    {
      key: 'whatsapp',
      label: t('comm.channels.chWhatsApp'),
      enabled: channelState.whatsapp.enabled,
      failed: channelState.whatsapp.simulatedHealth === 'simulated_failure',
      icon: MessageCircle,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-brand-green/30 bg-dusad-green-100/50 px-4 py-3 text-xs text-sage-800">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p>{t('comm.channels.isolationNote')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          const statusLabel = card.failed
            ? t('comm.channels.statusSimFail')
            : card.enabled
              ? t('comm.channels.statusDemoReady')
              : t('comm.channels.statusPaused');
          return (
            <Surface key={card.key} className="flex items-center justify-between gap-3 p-3.5">
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-brand-green" aria-hidden="true" />
                <span className="text-sm font-semibold text-sage-900">{card.label}</span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                  card.failed
                    ? 'border-status-danger/35 bg-status-danger/10 text-status-danger'
                    : card.enabled
                      ? 'border-brand-green/35 bg-dusad-green-100 text-dusad-green-700'
                      : 'border-sage-500 bg-sage-200 text-sage-700'
                }`}
              >
                {statusLabel}
              </span>
            </Surface>
          );
        })}
      </div>

      {/* Event × Channel Matrix */}
      <Surface className="overflow-hidden">
        <div className="border-b border-sage-400/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-sage-900">
            {t('comm.channels.matrixTitle')}
          </h3>
          <p className="text-xs text-sage-700">{t('comm.channels.matrixDesc')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-sage-400/70 bg-sage-100/80 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
                <th className="px-4 py-2.5">{t('comm.channels.colEvent')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chInApp')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chGmail')}</th>
                <th className="px-4 py-2.5 text-center">{t('comm.channels.chWhatsApp')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {NOTIFICATION_EVENT_TYPES.map((meta) => {
                const row = channelState.eventChannels[meta.type];
                return (
                  <tr key={meta.type} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-sage-900">{meta.type}</p>
                      <p className="text-[11px] text-sage-700">{meta.description}</p>
                    </td>
                    {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                      <td key={ch} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${meta.type} via ${ch}`}
                          checked={row?.[ch] ?? true}
                          onChange={(e) => onToggleEventChannel(meta.type, ch, e.target.checked)}
                          className="h-4 w-4 cursor-pointer accent-brand-green"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Department-Wise Channel Settings (Phase 13A) */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-sage-400/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
              <Building2 className="h-4 w-4 text-brand-green" aria-hidden="true" />
              <span>Department Notification Channels</span>
            </h3>
            <p className="text-xs text-sage-700">
              Enable or pause In-App, Gmail, or WhatsApp notifications separately for each department.
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-700"
              aria-hidden="true"
            />
            <input
              type="search"
              value={deptQuery}
              onChange={(e) => setDeptQuery(e.target.value)}
              placeholder="Search department..."
              aria-label="Search department notification settings"
              className="h-8 w-full rounded-lg border border-sage-500 bg-white pl-8 pr-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
            />
          </div>
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
              <tr className="border-b border-sage-400/70">
                <th className="px-4 py-2">Department</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chInApp')}</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chGmail')}</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chWhatsApp')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {filteredDepartments.map((dept) => {
                const rule = channelState.departmentChannels[dept.id];
                return (
                  <tr key={dept.id} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2 font-medium text-sage-900">{dept.name}</td>
                    {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                      <td key={ch} className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEditDepts}
                          aria-label={`${dept.name} ${ch} notifications`}
                          checked={rule?.[ch] ?? true}
                          onChange={(e) => onToggleDepartmentChannel(dept.id, ch, e.target.checked)}
                          className="h-4 w-4 cursor-pointer accent-brand-green disabled:opacity-50"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Employee-Specific Channel Preferences (Phase 13A) */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-sage-400/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
              <Users className="h-4 w-4 text-brand-green" aria-hidden="true" />
              <span>Employee Notification Preferences</span>
            </h3>
            <p className="text-xs text-sage-700">
              {canEditAllEmployees
                ? 'Choose In-App, Gmail, WhatsApp, or both for permitted employees.'
                : 'Manage your personal notification channel preferences.'}
            </p>
          </div>
          {canEditAllEmployees && (
            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sage-700"
                aria-hidden="true"
              />
              <input
                type="search"
                value={empQuery}
                onChange={(e) => setEmpQuery(e.target.value)}
                placeholder="Search employee..."
                aria-label="Search employee notification preferences"
                className="h-8 w-full rounded-lg border border-sage-500 bg-white pl-8 pr-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none"
              />
            </div>
          )}
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
              <tr className="border-b border-sage-400/70">
                <th className="px-4 py-2">Employee</th>
                <th className="px-4 py-2">Department</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chInApp')}</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chGmail')}</th>
                <th className="px-4 py-2 text-center">{t('comm.channels.chWhatsApp')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-400/50">
              {visibleEmployees.map((emp) => {
                const pref = channelState.employeeChannelPrefs[emp.id];
                return (
                  <tr key={emp.id} className="hover:bg-sage-100/50">
                    <td className="px-4 py-2">
                      <span className="font-medium text-sage-900">{emp.name}</span>
                      <span className="ml-1.5 font-mono text-[10px] text-sage-600">
                        {emp.employeeCode}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-sage-700">
                      {deptNameMap.get(emp.departmentId) ?? emp.departmentId}
                    </td>
                    {(['in_app', 'gmail', 'whatsapp'] as NotificationChannel[]).map((ch) => (
                      <td key={ch} className="px-4 py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${emp.name} ${ch} preference`}
                          checked={pref?.[ch] ?? true}
                          onChange={(e) => onToggleEmployeeChannelPref(emp.id, ch, e.target.checked)}
                          className="h-4 w-4 cursor-pointer accent-brand-green"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
