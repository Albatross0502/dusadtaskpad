import {
  INITIAL_DEPARTMENTS,
  PROPOSED_FOLDER_TREE,
  ROLE_SIMULATION_MATRIX,
} from '../../constants/foundation';
import { Surface } from '../ui/StateDisplay';

export function ArchitectureSection() {
  return (
    <div className="flex flex-col gap-8">
      {/* Honest Frontend-Only Boundary Notice */}
      <Surface className="p-6">
        <h2 className="text-lg font-semibold text-charcoal-900">
          Frontend-Only Architecture Contract
        </h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-charcoal-600">
          DUSAD TASKPAD is strictly a frontend demonstration application. All data will flow
          through a single browser-side state provider backed by{' '}
          <span className="font-mono text-xs text-charcoal-900">LocalStorage</span> (structured
          records and settings) and{' '}
          <span className="font-mono text-xs text-charcoal-900">IndexedDB</span> (larger local file
          attachments). No Firebase, database, Google Sheets, server authentication, or external
          APIs are connected.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-charcoal-100 pt-4 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold text-charcoal-900">Supported Locally</h3>
            <p className="mt-1 text-xs leading-relaxed text-charcoal-600">
              Full CRUD workflows, client-side validation, role simulation, approval chain updates,
              dynamic dashboard calculations, CSV exports, and print-friendly reports.
            </p>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-charcoal-900">Requires Future Backend</h3>
            <p className="mt-1 text-xs leading-relaxed text-charcoal-600">
              Real login security, cross-device sync, server-enforced permissions, background
              reminders when closed, shared file storage, and tamper-proof audit logs.
            </p>
          </div>
        </div>
      </Surface>

      {/* Proposed Component & Data Layer Structure */}
      <Surface className="overflow-hidden">
        <div className="border-b border-charcoal-100 p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">
            Proposed Modular Folder Structure
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Structured so the browser storage adapter can later be swapped for a real API without
            rebuilding UI screens.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-charcoal-100 bg-charcoal-50/70 text-xs font-semibold text-charcoal-600">
                <th className="px-6 py-3">Path</th>
                <th className="px-6 py-3">Responsibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {PROPOSED_FOLDER_TREE.map((entry) => (
                <tr key={entry.path} className="hover:bg-charcoal-50/50">
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-xs font-medium text-charcoal-900">
                    {entry.path}
                  </td>
                  <td className="px-6 py-3 text-charcoal-600">{entry.responsibility}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Departments & Role Simulation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Surface className="p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">
            Initial Department Structure
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            7 company departments with the 6 specified Accounts sub-departments (editable in F6).
          </p>
          <ul className="mt-5 divide-y divide-charcoal-100">
            {INITIAL_DEPARTMENTS.map((dept) => (
              <li key={dept.name} className="py-3">
                <p className="text-sm font-medium text-charcoal-900">{dept.name}</p>
                {dept.subDepartments.length > 0 && (
                  <p className="mt-1 text-xs text-charcoal-500">
                    Sub-departments: {dept.subDepartments.join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Surface>

        <Surface className="p-6">
          <h2 className="text-lg font-semibold text-charcoal-900">
            Simulated Role Matrix (6 Roles)
          </h2>
          <p className="mt-1 text-sm text-charcoal-500">
            Frontend demonstration roles only — switching roles previews each UI perspective without
            providing real security.
          </p>
          <ul className="mt-5 divide-y divide-charcoal-100">
            {ROLE_SIMULATION_MATRIX.map((item) => (
              <li key={item.role} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-charcoal-900">{item.label}</p>
                  <span className="text-xs text-brand-gold-text">{item.primaryDashboard}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-charcoal-500">{item.scopeNote}</p>
              </li>
            ))}
          </ul>
        </Surface>
      </div>
    </div>
  );
}
