import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import type { DemoDataset } from '../../types/domain';
import {
  auditDatasetIntegrity,
  BACKEND_VALIDATION_MATRIX,
  type DatasetIntegrityReport,
} from '../../utils/dataValidation';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface DataValidationCardProps {
  dataset: DemoDataset;
}

export function DataValidationCard({ dataset }: DataValidationCardProps) {
  const [lastReport, setLastReport] = useState<DatasetIntegrityReport | null>(null);

  const report = useMemo(
    () => lastReport ?? auditDatasetIntegrity(dataset),
    [dataset, lastReport]
  );

  function handleRunScan() {
    setLastReport(auditDatasetIntegrity(dataset, new Date().toISOString()));
  }

  const isHealthy = report.status === 'healthy';
  const totalDuplicates =
    report.duplicateEmployeeIds +
    report.duplicateEmployeeCodes +
    report.duplicateLoginIds +
    report.duplicateTaskIds;

  return (
    <Surface className="p-5" data-testid="data-validation-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            Data Integrity &amp; Duplicate Prevention
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <ShieldCheck className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            Central Validation &amp; Uniqueness Checks
          </h3>
          <p className="mt-0.5 text-xs text-sage-700">
            Verifies unique Employee IDs, Login IDs, and Task IDs, valid date ranges, mandatory
            fields, and department/employee references before records are saved or imported.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
              isHealthy
                ? 'border-brand-green/35 bg-dusad-green-100/70 text-dusad-green-800'
                : 'border-status-danger/35 bg-status-danger/10 text-status-danger'
            }`}
          >
            {isHealthy ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isHealthy ? 'All Checks Passing' : `${report.issues.length} Issue(s) Found`}
          </span>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleRunScan}
          >
            Run Integrity Scan
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Employee &amp; Login IDs</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {report.duplicateEmployeeIds + report.duplicateEmployeeCodes + report.duplicateLoginIds === 0
              ? 'Unique'
              : `${report.duplicateEmployeeIds + report.duplicateEmployeeCodes + report.duplicateLoginIds} Dup`}
          </p>
          <p className="text-[11px] text-sage-600">{report.employeeCount} employees checked</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Task IDs</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-dusad-green-700">
            {report.duplicateTaskIds === 0 ? 'Unique' : `${report.duplicateTaskIds} Dup`}
          </p>
          <p className="text-[11px] text-sage-600">{report.taskCount} tasks checked</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Broken References</p>
          <p
            className={`mt-0.5 font-mono text-lg font-semibold ${
              report.brokenReferences === 0 ? 'text-dusad-green-700' : 'text-status-danger'
            }`}
          >
            {report.brokenReferences}
          </p>
          <p className="text-[11px] text-sage-600">{report.departmentCount} departments</p>
        </div>
        <div className="rounded-lg border border-sage-300/80 bg-sage-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-sage-700">Dates &amp; Incomplete</p>
          <p
            className={`mt-0.5 font-mono text-lg font-semibold ${
              report.invalidDatesOrRanges + report.incompleteRecords === 0
                ? 'text-dusad-green-700'
                : 'text-status-danger'
            }`}
          >
            {report.invalidDatesOrRanges + report.incompleteRecords}
          </p>
          <p className="text-[11px] text-sage-600">
            {totalDuplicates === 0 ? '15s double-submit guard active' : `${totalDuplicates} duplicate(s)`}
          </p>
        </div>
      </div>

      {report.issues.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-status-danger/30 bg-status-danger/5">
          <table className="w-full text-left text-xs">
            <thead className="bg-status-danger/10 text-[11px] font-semibold uppercase tracking-wide text-status-danger">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Record</th>
                <th className="px-3 py-2">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-status-danger/15">
              {report.issues.slice(0, 10).map((issue, idx) => (
                <tr key={`${issue.code}-${issue.recordId}-${idx}`}>
                  <td className="px-3 py-2 font-mono text-[11px] font-semibold text-status-danger">
                    {issue.code}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-sage-800">
                    {issue.entityType}:{issue.recordId}
                  </td>
                  <td className="px-3 py-2 text-sage-900">{issue.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-sage-400/60 overflow-hidden">
        <div className="flex flex-col gap-1 bg-sage-100 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
            <Database className="h-3.5 w-3.5 shrink-0 text-dusad-green-700" aria-hidden="true" />
            Backend Enforcement Matrix (firestore.rules)
          </span>
          <span className="font-mono text-[11px] text-sage-600">
            Last scan: {report.checkedAt.slice(0, 19).replace('T', ' ')} UTC
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[580px] text-left text-xs">
          <thead className="border-t border-sage-300/70 bg-sage-50 text-[11px] font-semibold uppercase tracking-wide text-sage-700">
            <tr>
              <th className="px-3 py-2">Rule</th>
              <th className="px-3 py-2">Collection</th>
              <th className="px-3 py-2">Enforcement</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-300/70">
            {BACKEND_VALIDATION_MATRIX.map((row) => (
              <tr key={row.rule}>
                <td className="px-3 py-2 font-medium text-sage-900">{row.rule}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-sage-700">{row.collection}</td>
                <td className="px-3 py-2 text-sage-700">{row.enforcement}</td>
                <td className="px-3 py-2">
                  <span className="inline-flex rounded bg-brand-orange-soft px-2 py-0.5 text-[11px] font-semibold text-dusad-warm-700">
                    {row.liveStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </Surface>
  );
}
