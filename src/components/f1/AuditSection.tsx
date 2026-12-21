import { useState } from 'react';
import {
  EXISTING_PROJECT_AUDIT,
  NAVIGATION_MODULE_AUDIT,
  COMPANY_NAME,
} from '../../constants/foundation';
import { summarizeFileAudit, countTotalSubModules } from '../../utils/foundation';
import { CompanyLogo } from '../ui/CompanyLogo';
import { Surface } from '../ui/StateDisplay';

type AuditFilter = 'all' | 'Present' | 'Missing';

export function AuditSection() {
  const [fileFilter, setFileFilter] = useState<AuditFilter>('all');
  const summary = summarizeFileAudit(EXISTING_PROJECT_AUDIT);
  const totalSubModules = countTotalSubModules(NAVIGATION_MODULE_AUDIT);

  const visibleFiles =
    fileFilter === 'all'
      ? EXISTING_PROJECT_AUDIT
      : EXISTING_PROJECT_AUDIT.filter((item) => item.status === fileFilter);

  return (
    <div className="flex flex-col gap-8">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Surface className="p-5">
          <p className="text-xs font-medium text-charcoal-500">Files Present</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {summary.present}
          </p>
          <p className="mt-1 text-xs text-charcoal-500">Starter template &amp; logo</p>
        </Surface>
        <Surface className="p-5">
          <p className="text-xs font-medium text-charcoal-500">Missing References</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-status-warning">
            {summary.missing}
          </p>
          <p className="mt-1 text-xs text-charcoal-500">Not attached in workspace</p>
        </Surface>
        <Surface className="p-5">
          <p className="text-xs font-medium text-charcoal-500">Navigation Groups</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {NAVIGATION_MODULE_AUDIT.length}
          </p>
          <p className="mt-1 text-xs text-charcoal-500">Planned across F2–F15</p>
        </Surface>
        <Surface className="p-5">
          <p className="text-xs font-medium text-charcoal-500">Target Sub-Screens</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-charcoal-900">
            {totalSubModules}
          </p>
          <p className="mt-1 text-xs text-charcoal-500">Awaiting upcoming phases</p>
        </Surface>
      </div>

      {/* Logo & Supplied Assets Check */}
      <Surface className="p-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <CompanyLogo size="lg" />
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-charcoal-900">
              Company Logo Verification
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-charcoal-600">
              The exact logo image supplied for {COMPANY_NAME} is stored at{' '}
              <span className="font-mono text-xs text-charcoal-900">
                /assets/aistudio/image_f16cf10c.png
              </span>
              . Because the curved company wordmark uses black typography, the logo is placed on a
              clean white backing with <span className="font-mono text-xs">object-contain</span>{' '}
              to prevent stretching, cropping, or low-contrast display on dark surfaces.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-charcoal-500">
              <span>Status: Verified</span>
              <span aria-hidden="true">·</span>
              <span>No replacement generated</span>
              <span aria-hidden="true">·</span>
              <span>Aspect ratio preserved</span>
            </div>
          </div>
        </div>
      </Surface>

      {/* Existing Project & Missing Reference Table */}
      <Surface className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-charcoal-100 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-charcoal-900">
              Existing Project &amp; Reference Inspection
            </h2>
            <p className="mt-1 text-sm text-charcoal-500">
              Audit of all starter workspace files, assets, and referenced documents.
            </p>
          </div>
          <div
            role="group"
            aria-label="Filter file audit"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-charcoal-50 p-1"
          >
            {(['all', 'Present', 'Missing'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setFileFilter(option)}
                className={`min-h-8 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  fileFilter === option
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-600 hover:text-charcoal-900'
                }`}
              >
                {option === 'all' ? 'All Items' : option}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">File / Reference</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3">Inspection Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {visibleFiles.map((item) => (
                <tr key={item.path} className="hover:bg-charcoal-50/50">
                  <td className="px-6 py-3.5 font-mono text-xs font-medium text-charcoal-900">
                    {item.path}
                  </td>
                  <td className="px-4 py-3.5 text-charcoal-600">{item.category}</td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`text-xs font-semibold ${
                        item.status === 'Present'
                          ? 'text-status-success'
                          : 'text-status-warning'
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-charcoal-600">{item.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Missing Functionality Report */}
      <Surface className="overflow-hidden">
        <div className="border-b border-charcoal-100 p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">
            Missing Functionality Report (13 Modules)
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Because the project started as a blank template, all functional application modules
            below are scheduled across phases F2–F15. No backend features are simulated as real security.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Module Group</th>
                <th className="px-4 py-3">Sub-Screens</th>
                <th className="px-4 py-3">Target Phase</th>
                <th className="px-6 py-3">Frontend-Only Boundary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {NAVIGATION_MODULE_AUDIT.map((mod) => (
                <tr key={mod.id} className="align-top hover:bg-charcoal-50/50">
                  <td className="whitespace-nowrap px-6 py-3.5 font-medium text-charcoal-900">
                    {mod.group}
                  </td>
                  <td className="px-4 py-3.5 text-xs leading-relaxed text-charcoal-600">
                    {mod.subItems.join(' · ')}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-medium text-brand-gold-text">
                    {mod.targetPhase}
                  </td>
                  <td className="px-6 py-3.5 text-xs leading-relaxed text-charcoal-600">
                    {mod.backendLimitation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
