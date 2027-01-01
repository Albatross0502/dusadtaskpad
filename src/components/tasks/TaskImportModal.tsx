import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { DemoDataset, TaskRecord } from '../../types/domain';
import { downloadUtf8Csv } from '../../utils/reports';
import { downloadXlsxWorkbook } from '../../utils/xlsxExport';
import {
  autoMapImportColumns,
  buildSampleImportCsv,
  buildSampleTaskImportSheet,
  IMPORT_FIELD_KEYS,
  parseCsvText,
  parseDelimitedText,
  parseXlsxBuffer,
  validateAndBuildImportRows,
  type ImportColumnMapping,
  type ImportFieldKey,
  type ParsedImportTable,
} from '../../utils/taskImport';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface TaskImportModalProps {
  open: boolean;
  dataset: DemoDataset;
  creatorId: string;
  todayIso: string;
  timestamp: string;
  onClose: () => void;
  onImport: (tasks: TaskRecord[]) => void;
}

type ImportStep = 'upload' | 'map' | 'preview';

export function TaskImportModal({
  open,
  dataset,
  creatorId,
  todayIso,
  timestamp,
  onClose,
  onImport,
}: TaskImportModalProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<ImportStep>('upload');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImportTable | null>(null);
  const [mapping, setMapping] = useState<ImportColumnMapping | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  function resetState() {
    setStep('upload');
    setInputMode('file');
    setPasteText('');
    setFileName('');
    setParsed(null);
    setMapping(null);
    setParseError(null);
    setReading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    setReading(true);
    try {
      const lower = file.name.toLowerCase();
      let table: ParsedImportTable;
      if (lower.endsWith('.csv') || file.type === 'text/csv') {
        const text = await file.text();
        table = parseCsvText(text);
      } else if (lower.endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        table = await parseXlsxBuffer(buf);
      } else {
        throw new Error(t('import.errUnsupportedType'));
      }

      if (table.headers.length === 0 || table.rows.length === 0) {
        throw new Error(t('import.errEmptyFile'));
      }

      setFileName(file.name);
      setParsed(table);
      setMapping(autoMapImportColumns(table.headers));
      setStep('map');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : t('import.errGeneric'));
    } finally {
      setReading(false);
    }
  }

  function handlePreviewPasted() {
    setParseError(null);
    const table = parseDelimitedText(pasteText);
    if (table.headers.length === 0 || table.rows.length === 0) {
      setParseError(t('masterImport.errEmptyPaste'));
      return;
    }
    setFileName(t('masterImport.pasteSourceName'));
    setParsed(table);
    setMapping(autoMapImportColumns(table.headers));
    setStep('map');
  }

  function handleDownloadTemplate() {
    const csv = buildSampleImportCsv(dataset, todayIso);
    downloadUtf8Csv('dusad-task-import-template.csv', csv);
  }

  function handleDownloadExcelTemplate() {
    downloadXlsxWorkbook('dusad-task-import-template.xlsx', [
      buildSampleTaskImportSheet(dataset, todayIso),
    ]);
  }

  const validation = useMemo(() => {
    if (!parsed || !mapping) return null;
    return validateAndBuildImportRows({
      rows: parsed.rows,
      mapping,
      dataset,
      creatorId,
      todayIso,
      timestamp,
    });
  }, [parsed, mapping, dataset, creatorId, todayIso, timestamp]);

  const deptNameById = useMemo(
    () => new Map(dataset.departments.map((d) => [d.id, d.name])),
    [dataset.departments]
  );
  const empNameById = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e.name])),
    [dataset.employees]
  );

  function handleConfirmImport() {
    if (!validation || validation.validTasks.length === 0) return;
    onImport(validation.validTasks);
    handleClose();
  }

  const canProceedToPreview = Boolean(mapping && mapping.title !== null);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t('import.modalTitle')}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          {step === 'upload' && (
            <Button variant="secondary" size="sm" onClick={handleClose}>
              {t('tasks.common.cancel')}
            </Button>
          )}
          {step === 'map' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setStep('upload')}>
                {t('import.backBtn')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!canProceedToPreview}
                onClick={() => setStep('preview')}
              >
                {t('import.previewBtn')}
              </Button>
            </>
          )}
          {step === 'preview' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setStep('map')}>
                {t('import.backBtn')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!validation || validation.validTasks.length === 0}
                onClick={handleConfirmImport}
              >
                {t('import.confirmImportBtn', { count: validation?.validTasks.length ?? 0 })}
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Step Indicator */}
        <ol className="flex items-center gap-2 border-b border-sage-300 pb-3 text-xs font-medium">
          {(['upload', 'map', 'preview'] as ImportStep[]).map((id, idx) => {
            const active = step === id;
            const done =
              (step === 'map' && idx === 0) || (step === 'preview' && idx < 2);
            return (
              <li
                key={id}
                className={`flex items-center gap-1.5 ${
                  active
                    ? 'font-semibold text-dusad-green-700'
                    : done
                      ? 'text-sage-900'
                      : 'text-sage-600'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] ${
                    active
                      ? 'bg-brand-green text-white'
                      : done
                        ? 'bg-dusad-green-100 text-dusad-green-700'
                        : 'bg-sage-200 text-sage-700'
                  }`}
                >
                  {idx + 1}
                </span>
                <span>{t(`import.steps.${id}`)}</span>
                {idx < 2 && <span className="ml-1 text-sage-400">›</span>}
              </li>
            );
          })}
        </ol>

        {step === 'upload' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs leading-relaxed text-sage-700">{t('import.uploadDesc')}</p>

            <div
              className="inline-flex w-fit rounded-md border border-sage-500 bg-white p-0.5"
              role="tablist"
              aria-label="Task import input method"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'file'}
                data-testid="task-import-mode-file"
                onClick={() => {
                  setInputMode('file');
                  setParseError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  inputMode === 'file' ? 'bg-brand-green text-white' : 'text-sage-800 hover:bg-sage-100'
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t('masterImport.modeUpload')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'paste'}
                data-testid="task-import-mode-paste"
                onClick={() => {
                  setInputMode('paste');
                  setParseError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  inputMode === 'paste' ? 'bg-brand-green text-white' : 'text-sage-800 hover:bg-sage-100'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                {t('masterImport.modePaste')}
              </button>
            </div>

            {inputMode === 'file' ? (
              <label
                data-testid="import-dropzone"
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-sage-500 bg-sage-100/70 px-6 py-8 text-center transition-colors hover:border-brand-green hover:bg-dusad-green-100/30"
              >
                <Upload className="h-7 w-7 text-dusad-green-700" aria-hidden="true" />
                <span className="text-sm font-semibold text-sage-900">
                  {reading ? t('import.readingFile') : t('import.chooseFile')}
                </span>
                <span className="text-xs text-sage-700">{t('import.acceptedFormats')}</span>
                <input
                  ref={fileInputRef}
                  data-testid="import-file-input"
                  type="file"
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileSelected(e.target.files?.[0]);
                  }}
                />
              </label>
            ) : (
              <div className="flex flex-col gap-2.5 rounded-xl border border-sage-500/70 bg-sage-100/60 p-4">
                <label
                  htmlFor="task-import-paste-input"
                  className="text-xs font-semibold text-sage-900"
                >
                  {t('masterImport.pasteLabel')}
                </label>
                <textarea
                  id="task-import-paste-input"
                  data-testid="task-import-paste-input"
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={t('masterImport.pastePlaceholder')}
                  className="w-full rounded-md border border-sage-500 bg-white px-3 py-2 font-mono text-xs text-sage-900 placeholder:text-sage-600 focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!pasteText.trim()}
                    icon={<ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={handlePreviewPasted}
                    data-testid="task-import-paste-btn"
                  >
                    {t('masterImport.pastePreviewBtn')}
                  </Button>
                  {pasteText && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPasteText('');
                        setParseError(null);
                      }}
                    >
                      {t('masterImport.pasteClearBtn')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {parseError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{parseError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage-300 bg-white px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-sage-800">
                <FileSpreadsheet className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
                <span>{t('import.templateHint')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleDownloadExcelTemplate}
                >
                  {t('masterImport.downloadExcelTemplate')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleDownloadTemplate}
                >
                  {t('import.downloadTemplate')}
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === 'map' && parsed && mapping && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-sage-700">
              {t('import.mapDesc', { file: fileName, rows: parsed.rows.length })}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {IMPORT_FIELD_KEYS.map((field: ImportFieldKey) => {
                const isRequired = field === 'title';
                return (
                  <label
                    key={field}
                    className="flex flex-col gap-1 rounded-lg border border-sage-300 bg-sage-100/50 p-2.5 text-xs"
                  >
                    <span className="font-semibold text-sage-900">
                      {t(`import.fields.${field}`)}
                      {isRequired && <span className="ml-1 text-status-danger">*</span>}
                    </span>
                    <select
                      value={mapping[field] === null ? '' : String(mapping[field])}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMapping((prev) =>
                          prev ? { ...prev, [field]: raw === '' ? null : Number(raw) } : prev
                        );
                      }}
                      className="h-8 rounded-md border border-sage-500 bg-white px-2 text-xs text-sage-900"
                    >
                      <option value="">{t('import.skipColumn')}</option>
                      {parsed.headers.map((header, idx) => (
                        <option key={`${header}-${idx}`} value={String(idx)}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            {!canProceedToPreview && (
              <p role="alert" className="text-xs font-medium text-status-danger">
                {t('import.errTitleRequired')}
              </p>
            )}
          </div>
        )}

        {step === 'preview' && validation && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-green/30 bg-dusad-green-100 px-2.5 py-1.5 font-semibold text-dusad-green-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('import.validCount', { count: validation.validTasks.length })}
              </span>
              {validation.errorCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-status-danger/35 bg-status-danger/10 px-2.5 py-1.5 font-semibold text-status-danger">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('import.errorCount', { count: validation.errorCount })}
                </span>
              )}
            </div>

            <div className="max-h-72 overflow-auto rounded-lg border border-sage-400">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">{t('import.fields.title')}</th>
                    <th className="px-2.5 py-2">{t('import.fields.department')}</th>
                    <th className="px-2.5 py-2">{t('import.fields.assignee')}</th>
                    <th className="px-2.5 py-2">{t('import.fields.dueDate')}</th>
                    <th className="px-2.5 py-2">{t('import.colStatus')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sage-300">
                  {validation.rows.slice(0, 50).map((row) => (
                    <tr
                      key={row.rowIndex}
                      className={row.errors.length > 0 ? 'bg-status-danger/8' : ''}
                    >
                      <td className="px-2.5 py-2 font-mono text-sage-700">{row.rowIndex}</td>
                      <td className="max-w-[180px] truncate px-2.5 py-2 font-medium text-sage-900">
                        {row.task?.title ?? row.raw[mapping?.title ?? 0] ?? '—'}
                      </td>
                      <td className="px-2.5 py-2 text-sage-800">
                        {row.task ? deptNameById.get(row.task.departmentId) ?? row.task.departmentId : '—'}
                      </td>
                      <td className="px-2.5 py-2 text-sage-800">
                        {row.task ? empNameById.get(row.task.assigneeId) ?? row.task.assigneeId : '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono text-sage-800">
                        {row.task?.dueDate ?? '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        {row.errors.length === 0 ? (
                          <span className="font-semibold text-dusad-green-700">
                            {t('import.rowReady')}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-status-danger">
                            {row.errors.join(' ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {validation.rows.length > 50 && (
              <p className="text-[11px] text-sage-700">
                {t('import.previewTruncated', { total: validation.rows.length })}
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
