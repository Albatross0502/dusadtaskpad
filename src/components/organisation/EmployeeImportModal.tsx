import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import type { DemoDataset, EmployeeRecord } from '../../types/domain';
import { downloadUtf8Csv } from '../../utils/reports';
import {
  autoMapEmployeeColumns,
  buildSampleEmployeeImportCsv,
  EMPLOYEE_IMPORT_FIELD_KEYS,
  parseEmployeeCsvText,
  validateAndBuildEmployeeImportRows,
  type EmployeeImportColumnMapping,
  type EmployeeImportFieldKey,
} from '../../utils/employeeImport';
import type { ParsedImportTable } from '../../utils/taskImport';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface EmployeeImportModalProps {
  open: boolean;
  dataset: DemoDataset;
  onClose: () => void;
  onImport: (employees: EmployeeRecord[]) => void;
}

type ImportStep = 'upload' | 'map' | 'preview';

const FIELD_LABELS: Record<EmployeeImportFieldKey, string> = {
  employeeCode: 'Employee Code',
  name: 'Full Name *',
  email: 'Contact Email (Optional)',
  phone: 'Phone Number *',
  department: 'Department *',
  subDepartment: 'Sub-Department',
  designation: 'Designation',
  role: 'Role',
  manager: 'Reports To (ID / Code / Email)',
  active: 'Status (Active / Inactive)',
};

export function EmployeeImportModal({
  open,
  dataset,
  onClose,
  onImport,
}: EmployeeImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<ImportStep>('upload');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImportTable | null>(null);
  const [mapping, setMapping] = useState<EmployeeImportColumnMapping | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  function resetState() {
    setStep('upload');
    setFileName('');
    setParsed(null);
    setMapping(null);
    setParseError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.csv') && file.type !== 'text/csv') {
        throw new Error('Please upload a UTF-8 .csv file.');
      }
      const text = await file.text();
      const table = parseEmployeeCsvText(text);
      if (table.headers.length === 0 || table.rows.length === 0) {
        throw new Error('This CSV file appears to be empty.');
      }
      setFileName(file.name);
      setParsed(table);
      setMapping(autoMapEmployeeColumns(table.headers));
      setStep('map');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not read CSV file.');
    }
  }

  function handleDownloadTemplate() {
    downloadUtf8Csv('dusad-employee-import-template.csv', buildSampleEmployeeImportCsv());
  }

  const validation = useMemo(() => {
    if (!parsed || !mapping) return null;
    return validateAndBuildEmployeeImportRows({
      rows: parsed.rows,
      mapping,
      dataset,
    });
  }, [parsed, mapping, dataset]);

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );

  const canProceedToPreview = Boolean(
    mapping &&
      mapping.name !== null &&
      mapping.phone !== null &&
      mapping.department !== null
  );

  function handleConfirmImport() {
    if (!validation || validation.validEmployees.length === 0) return;
    onImport(validation.validEmployees);
    handleClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Employees from CSV"
      maxWidthClass="max-w-3xl"
      footer={
        <>
          {step === 'upload' && (
            <Button variant="secondary" size="sm" onClick={handleClose}>
              Cancel
            </Button>
          )}
          {step === 'map' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setStep('upload')}>
                Back
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!canProceedToPreview}
                onClick={() => setStep('preview')}
              >
                Preview Rows
              </Button>
            </>
          )}
          {step === 'preview' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setStep('map')}>
                Back
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!validation || validation.validEmployees.length === 0}
                onClick={handleConfirmImport}
              >
                Import {validation?.validEmployees.length ?? 0} Employee(s)
              </Button>
            </>
          )}
        </>
      }
    >
      {step === 'upload' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-sage-700">
            Upload a CSV file with your real employee roster. Required columns are Full Name, Phone
            Number, and Department. Contact Email is optional (notifications only). Duplicate codes
            or provided emails are skipped safely.
          </p>

          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-sage-500 bg-sage-100/50 px-6 py-10 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-dusad-green-100 text-dusad-green-700">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-sage-900">Choose a CSV roster file</p>
              <p className="mt-0.5 text-xs text-sage-700">UTF-8 .csv format supported</p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Select CSV File
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleDownloadTemplate}
              >
                Download Sample CSV
              </Button>
            </div>
          </div>

          {parseError && (
            <div className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/8 px-3.5 py-2.5 text-xs text-status-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{parseError}</span>
            </div>
          )}
        </div>
      )}

      {step === 'map' && parsed && mapping && (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-sage-700">
            Matched columns from <span className="font-semibold text-sage-900">{fileName}</span> (
            {parsed.rows.length} row(s)). Confirm required mappings marked with *.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {EMPLOYEE_IMPORT_FIELD_KEYS.map((field) => (
              <label key={field} className="flex flex-col gap-1">
                <span className="text-xs font-medium text-sage-800">{FIELD_LABELS[field]}</span>
                <select
                  value={mapping[field] === null ? '' : String(mapping[field])}
                  onChange={(e) =>
                    setMapping((prev) =>
                      prev
                        ? {
                            ...prev,
                            [field]: e.target.value === '' ? null : Number(e.target.value),
                          }
                        : prev
                    )
                  }
                  className="h-9 w-full rounded-lg border border-sage-500 bg-white px-2.5 text-xs text-sage-900 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                >
                  <option value="">— Ignore / Not Mapped —</option>
                  {parsed.headers.map((header, idx) => (
                    <option key={`${header}-${idx}`} value={String(idx)}>
                      {header || `Column ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}

      {step === 'preview' && validation && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-dusad-green-100/80 px-3 py-1.5 font-semibold text-dusad-green-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {validation.validEmployees.length} ready to import
            </span>
            {validation.errorCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-status-danger/10 px-3 py-1.5 font-semibold text-status-danger">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {validation.errorCount} skipped (issues found)
              </span>
            )}
          </div>

          <div className="max-h-80 overflow-auto rounded-lg border border-sage-500/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-sage-100 text-[11px] font-semibold text-sage-800">
                <tr className="border-b border-sage-500/70">
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-500/50">
                {validation.rows.slice(0, 100).map((row) => (
                  <tr
                    key={row.rowIndex}
                    className={row.errors.length > 0 ? 'bg-status-danger/5' : 'bg-white'}
                  >
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-sage-700">
                      #{row.rowIndex}
                    </td>
                    <td className="px-3 py-2">
                      {row.employee ? (
                        <div>
                          <p className="font-medium text-sage-900">
                            {row.employee.name}{' '}
                            <span className="font-mono text-[10px] text-sage-700">
                              ({row.employee.employeeCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-sage-700">
                            {row.employee.email || 'No contact email'}
                          </p>
                        </div>
                      ) : (
                        <span className="text-sage-700">
                          {row.raw.slice(0, 3).filter(Boolean).join(' · ') || 'Invalid row'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-sage-800">
                      {row.employee ? deptNameById.get(row.employee.departmentId) ?? '—' : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {row.errors.length === 0 ? (
                        <span className="font-medium text-dusad-green-700">Valid</span>
                      ) : (
                        <span className="text-status-danger">{row.errors.join(' ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
