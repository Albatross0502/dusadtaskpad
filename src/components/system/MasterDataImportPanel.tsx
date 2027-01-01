import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  History,
  Info,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  DemoDataset,
  ImportAuditBatchRecord,
  ImportEntityType,
  ImportIssueSeverity,
} from '../../types/domain';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  buildMasterImportPreview,
  buildMasterTemplateCsv,
  buildMasterTemplateSheet,
  parseCsvVerbatim,
  parsePastedTableVerbatim,
  type MasterImportPreviewResult,
} from '../../utils/masterDataImport';
import { downloadUtf8Csv } from '../../utils/reports';
import { parseXlsxBuffer } from '../../utils/taskImport';
import { downloadXlsxWorkbook } from '../../utils/xlsxExport';
import { Button } from '../ui/Button';
import { Surface } from '../ui/StateDisplay';

interface MasterDataImportPanelProps {
  dataset: DemoDataset;
  todayIso: string;
  canCommit: boolean;
  onCommitBatch: (
    preview: MasterImportPreviewResult,
    approvedRowNumbers: number[],
    notes: string
  ) => void;
}

const ENTITY_OPTIONS: ImportEntityType[] = ['departments', 'employees', 'tasks'];

function severityClasses(severity: ImportIssueSeverity): string {
  switch (severity) {
    case 'error':
      return 'border-status-danger/35 bg-status-danger/10 text-status-danger';
    case 'duplicate':
      return 'border-dusad-warm-300 bg-brand-orange-soft text-[#7A3B08]';
    case 'inconsistency':
      return 'border-amber-300 bg-amber-50 text-amber-900';
    case 'warning':
    default:
      return 'border-sage-500 bg-sage-100 text-sage-800';
  }
}

function renderVerbatimCell(value: string) {
  if (value === '') {
    return <span className="italic text-sage-600">—</span>;
  }
  const hasEdgeSpace = value !== value.trim();
  const display = value.replace(/ /g, hasEdgeSpace ? '·' : ' ');
  return (
    <span
      className={`break-words whitespace-pre-wrap font-mono text-[11px] ${
        hasEdgeSpace
          ? 'rounded bg-amber-50 px-1 py-0.5 text-amber-900 ring-1 ring-amber-300/70'
          : 'text-sage-900'
      }`}
      title={hasEdgeSpace ? `Exact raw value includes leading/trailing spaces: "${value}"` : value}
    >
      {hasEdgeSpace ? display : value}
    </span>
  );
}

export function MasterDataImportPanel({
  dataset,
  todayIso,
  canCommit,
  onCommitBatch,
}: MasterDataImportPanelProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [entityType, setEntityType] = useState<ImportEntityType>('departments');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MasterImportPreviewResult | null>(null);
  const [approvedRows, setApprovedRows] = useState<Set<number>>(new Set());
  const [batchNotes, setBatchNotes] = useState('');
  const [expandedBatchIds, setExpandedBatchIds] = useState<Set<string>>(new Set());

  const auditHistory = dataset.importAuditHistory ?? [];

  const selectableRowNumbers = useMemo(() => {
    if (!preview) return [];
    return preview.rows.filter((r) => !r.hasError).map((r) => r.rowNumber);
  }, [preview]);

  const selectedCount = useMemo(() => {
    if (!preview) return 0;
    return preview.rows.filter((r) => !r.hasError && approvedRows.has(r.rowNumber)).length;
  }, [preview, approvedRows]);

  const entityLabel = (type: ImportEntityType): string => {
    if (type === 'departments') return t('masterImport.entityDepartments');
    if (type === 'employees') return t('masterImport.entityEmployees');
    return t('masterImport.entityTasks');
  };

  const severityLabel = (severity: ImportIssueSeverity): string => {
    if (severity === 'error') return t('masterImport.sevError');
    if (severity === 'duplicate') return t('masterImport.sevDuplicate');
    if (severity === 'inconsistency') return t('masterImport.sevInconsistency');
    return t('masterImport.sevWarning');
  };

  function handleEntityChange(nextType: ImportEntityType) {
    setEntityType(nextType);
    setParseError(null);
    setPreview(null);
    setApprovedRows(new Set());
    setBatchNotes('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleDownloadTemplate() {
    const csv = buildMasterTemplateCsv(entityType);
    downloadUtf8Csv(`dusad-master-template-${entityType}.csv`, csv);
  }

  function handleDownloadExcelTemplate() {
    const sheet = buildMasterTemplateSheet(entityType);
    downloadXlsxWorkbook(`dusad-master-template-${entityType}.xlsx`, [sheet]);
  }

  function handlePreviewPasted() {
    setParseError(null);
    const parsed = parsePastedTableVerbatim(pasteText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setParseError(t('masterImport.errEmptyPaste'));
      return;
    }
    const nextPreview = buildMasterImportPreview({
      entityType,
      sourceFileName: t('masterImport.pasteSourceName'),
      headers: parsed.headers,
      rows: parsed.rows,
      dataset,
      todayIso,
    });
    setPreview(nextPreview);
    setApprovedRows(
      new Set(nextPreview.rows.filter((r) => r.selectedByDefault).map((r) => r.rowNumber))
    );
    setBatchNotes('');
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParsing(true);
    try {
      const lowerName = file.name.toLowerCase();
      let headers: string[] = [];
      let rows: string[][] = [];

      if (lowerName.endsWith('.xlsx')) {
        const buffer = await file.arrayBuffer();
        const parsed = await parseXlsxBuffer(buffer, { preserveWhitespace: true });
        headers = parsed.headers;
        rows = parsed.rows;
      } else if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
        const text = await file.text();
        const parsed = parseCsvVerbatim(text);
        headers = parsed.headers;
        rows = parsed.rows;
      } else {
        setParseError(t('masterImport.errUnsupportedFile'));
        return;
      }

      if (headers.length === 0 || rows.length === 0) {
        setParseError(t('masterImport.errEmptyFile'));
        return;
      }

      const nextPreview = buildMasterImportPreview({
        entityType,
        sourceFileName: file.name,
        headers,
        rows,
        dataset,
        todayIso,
      });
      setPreview(nextPreview);
      setApprovedRows(
        new Set(nextPreview.rows.filter((r) => r.selectedByDefault).map((r) => r.rowNumber))
      );
      setBatchNotes('');
    } catch {
      setParseError(t('masterImport.errReadFailed'));
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function toggleRow(rowNumber: number, hasError: boolean) {
    if (hasError) return;
    setApprovedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  }

  function handleSelectCleanOnly() {
    if (!preview) return;
    setApprovedRows(
      new Set(preview.rows.filter((r) => r.selectedByDefault).map((r) => r.rowNumber))
    );
  }

  function handleSelectAllValid() {
    setApprovedRows(new Set(selectableRowNumbers));
  }

  function handleClearSelection() {
    setApprovedRows(new Set());
  }

  function handleDiscardPreview() {
    setPreview(null);
    setApprovedRows(new Set());
    setBatchNotes('');
    setParseError(null);
  }

  function handleCommit() {
    if (!preview || !canCommit || selectedCount === 0) return;
    const orderedRows = Array.from(approvedRows).sort((a, b) => a - b);
    onCommitBatch(preview, orderedRows, batchNotes);
    setPreview(null);
    setApprovedRows(new Set());
    setBatchNotes('');
  }

  function toggleBatchExpand(batchId: string) {
    setExpandedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  }

  const visibleHeaders = preview ? preview.headers.slice(0, 6) : [];

  return (
    <Surface className="p-5" data-testid="master-import-panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-dusad-green-700">
            {t('masterImport.eyebrow')}
          </p>
          <h3 className="mt-0.5 flex items-center gap-2 font-display text-base font-semibold text-sage-900">
            <FileSpreadsheet className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            {t('masterImport.title')}
          </h3>
          <p className="mt-1 text-xs text-sage-700">{t('masterImport.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleDownloadExcelTemplate}
            data-testid="master-import-excel-template-btn"
          >
            {t('masterImport.downloadExcelTemplate')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleDownloadTemplate}
            data-testid="master-import-template-btn"
          >
            {t('masterImport.downloadTemplate')}
          </Button>
        </div>
      </div>

      {/* Section 3 Data Preservation Policy */}
      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-dusad-green-200 bg-dusad-green-50/75 px-3.5 py-2.5 text-xs text-sage-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-dusad-green-700" aria-hidden="true" />
        <p className="leading-relaxed">
          <span className="font-semibold">{t('masterImport.policyTitle')}</span>{' '}
          {t('masterImport.policyBody')}
        </p>
      </div>

      {!canCommit && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-sage-500 bg-sage-100 px-3.5 py-2.5 text-xs text-sage-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" aria-hidden="true" />
          <p>{t('masterImport.readOnlyNotice')}</p>
        </div>
      )}

      {/* Controls Row */}
      <div className="mt-4 flex flex-col gap-3 rounded-lg border border-sage-500/60 bg-sage-100/70 p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="master-import-entity"
              className="text-[11px] font-semibold uppercase tracking-wide text-sage-700"
            >
              {t('masterImport.entityLabel')}
            </label>
            <select
              id="master-import-entity"
              data-testid="master-import-entity-select"
              value={entityType}
              onChange={(e) => handleEntityChange(e.target.value as ImportEntityType)}
              className="h-9 rounded-md border border-sage-500 bg-white px-3 text-xs font-medium text-sage-900 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
            >
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {entityLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex w-full flex-col gap-0.5 rounded-md border border-sage-500 bg-white p-0.5 sm:inline-flex sm:w-auto sm:flex-row sm:gap-0"
            role="tablist"
            aria-label="Import input method"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'file'}
              data-testid="master-import-mode-file"
              onClick={() => {
                setInputMode('file');
                setParseError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded px-3 py-2 text-xs font-medium transition-colors sm:py-1.5 ${
                inputMode === 'file'
                  ? 'bg-brand-green text-white'
                  : 'text-sage-800 hover:bg-sage-100'
              }`}
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('masterImport.modeUpload')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'paste'}
              data-testid="master-import-mode-paste"
              onClick={() => {
                setInputMode('paste');
                setParseError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded px-3 py-2 text-xs font-medium transition-colors sm:py-1.5 ${
                inputMode === 'paste'
                  ? 'bg-brand-green text-white'
                  : 'text-sage-800 hover:bg-sage-100'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('masterImport.modePaste')}
            </button>
          </div>
        </div>

        {inputMode === 'file' ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-sage-500/40 pt-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              id="master-import-file-input"
              data-testid="master-import-file-input"
              onChange={(e) => void handleFileChange(e)}
            />
            <Button
              variant="primary"
              size="sm"
              disabled={parsing}
              icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
              data-testid="master-import-upload-btn"
            >
              {parsing ? t('masterImport.parsingBtn') : t('masterImport.uploadBtn')}
            </Button>
            <span className="text-[11px] text-sage-700">{t('masterImport.acceptedFormats')}</span>
          </div>
        ) : (
          <div className="flex flex-col gap-2 border-t border-sage-500/40 pt-3">
            <label
              htmlFor="master-import-paste-input"
              className="text-[11px] font-semibold text-sage-800"
            >
              {t('masterImport.pasteLabel')}
            </label>
            <textarea
              id="master-import-paste-input"
              data-testid="master-import-paste-input"
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t('masterImport.pastePlaceholder')}
              className="w-full rounded-md border border-sage-500 bg-white px-3 py-2 font-mono text-xs text-sage-900 placeholder:text-sage-600 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={<ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />}
                disabled={!pasteText.trim()}
                onClick={handlePreviewPasted}
                data-testid="master-import-paste-btn"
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
      </div>

      {parseError && (
        <div
          className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger/35 bg-status-danger/10 px-3.5 py-2.5 text-xs text-status-danger"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{parseError}</p>
        </div>
      )}

      {/* Verbatim Preview Section */}
      {preview && (
        <div
          className="mt-5 rounded-lg border border-sage-500 bg-white p-4"
          data-testid="master-import-preview"
        >
          <div className="flex flex-col gap-2 border-b border-sage-500/60 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-sage-900">
                {t('masterImport.previewTitle', {
                  entity: entityLabel(preview.entityType),
                  file: preview.sourceFileName,
                })}
              </p>
              <p className="mt-0.5 break-all font-mono text-[11px] text-sage-700">
                {t('masterImport.sourceRefLabel')}: {preview.sourceRef}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleDiscardPreview}
            >
              {t('masterImport.discardBtn')}
            </Button>
          </div>

          {/* Preview KPI Strip */}
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-md border border-sage-500/60 bg-sage-100/70 px-3 py-2">
              <p className="text-[11px] text-sage-700">{t('masterImport.kpiTotal')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-sage-900">
                {preview.totalRows}
              </p>
            </div>
            <div className="rounded-md border border-dusad-green-200 bg-dusad-green-50/70 px-3 py-2">
              <p className="text-[11px] text-dusad-green-800">{t('masterImport.kpiReady')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-dusad-green-800">
                {preview.readyCount}
              </p>
            </div>
            <div className="rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2">
              <p className="text-[11px] text-amber-900">{t('masterImport.kpiWarnings')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-amber-900">
                {preview.warningCount}
              </p>
            </div>
            <div className="rounded-md border border-dusad-warm-200 bg-brand-orange-soft/75 px-3 py-2">
              <p className="text-[11px] text-[#7A3B08]">{t('masterImport.kpiDuplicates')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-[#7A3B08]">
                {preview.duplicateCount}
              </p>
            </div>
            <div className="rounded-md border border-status-danger/30 bg-status-danger/10 px-3 py-2">
              <p className="text-[11px] text-status-danger">{t('masterImport.kpiErrors')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-status-danger">
                {preview.errorCount}
              </p>
            </div>
            <div className="rounded-md border border-sage-500 bg-white px-3 py-2">
              <p className="text-[11px] text-sage-700">{t('masterImport.kpiSelected')}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-sage-900">
                {selectedCount}
              </p>
            </div>
          </div>

          {/* Separate Inconsistencies & Duplicate-Looking Report */}
          {preview.issues.length > 0 && (
            <div
              className="mt-4 rounded-lg border border-amber-300 bg-amber-50/75 p-3.5"
              data-testid="master-import-issues-report"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                {t('masterImport.issuesHeading', { count: preview.issues.length })}
              </div>
              <p className="mt-0.5 text-[11px] text-amber-900">
                {t('masterImport.issuesSub')}
              </p>
              <ul className="mt-2.5 max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {preview.issues.map((issue, idx) => (
                  <li
                    key={`${issue.rowNumber}-${issue.field}-${idx}`}
                    className="flex flex-col gap-1 rounded border border-amber-200/80 bg-white/90 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-sage-800">
                        {t('masterImport.rowLabel', { num: issue.rowNumber })}
                      </span>
                      <span className="mx-1.5 text-sage-500">·</span>
                      <span className="font-medium text-sage-900">{issue.field}</span>
                      {issue.originalValue !== '' && (
                        <span className="ml-1.5 break-all font-mono text-[11px] text-sage-700">
                          "{issue.originalValue}"
                        </span>
                      )}
                      <p className="mt-0.5 text-[11px] text-sage-800">{issue.message}</p>
                    </div>
                    <span
                      className={`shrink-0 self-start rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${severityClasses(
                        issue.severity
                      )}`}
                    >
                      {severityLabel(issue.severity)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Selection Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSelectCleanOnly}
                className="font-medium text-dusad-green-700 hover:underline"
              >
                {t('masterImport.selectClean')}
              </button>
              <span className="text-sage-500">·</span>
              <button
                type="button"
                onClick={handleSelectAllValid}
                className="font-medium text-sage-800 hover:underline"
              >
                {t('masterImport.selectAllValid')}
              </button>
              <span className="text-sage-500">·</span>
              <button
                type="button"
                onClick={handleClearSelection}
                className="font-medium text-sage-700 hover:underline"
              >
                {t('masterImport.clearSelection')}
              </button>
            </div>
            <span className="text-[11px] text-sage-700">
              {t('masterImport.verbatimHint')}
            </span>
          </div>

          {/* Desktop Preview Table */}
          <div className="mt-2.5 hidden overflow-x-auto rounded-md border border-sage-500/70 md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-500/70 bg-sage-100 text-[11px] font-semibold uppercase tracking-wide text-sage-800">
                  <th className="w-10 px-3 py-2">{t('masterImport.colApprove')}</th>
                  <th className="w-14 px-3 py-2">{t('masterImport.colRow')}</th>
                  {visibleHeaders.map((header) => (
                    <th key={header} className="px-3 py-2">
                      {header}
                    </th>
                  ))}
                  <th className="px-3 py-2">{t('masterImport.colFlags')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-500/45">
                {preview.rows.map((row) => {
                  const checked = !row.hasError && approvedRows.has(row.rowNumber);
                  return (
                    <tr
                      key={row.rowNumber}
                      data-testid={`master-import-row-${row.rowNumber}`}
                      className={
                        row.hasError
                          ? 'bg-status-danger/5'
                          : row.hasDuplicate
                            ? 'bg-brand-orange-soft/35'
                            : 'hover:bg-sage-100/50'
                      }
                    >
                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={row.hasError || !canCommit}
                          aria-label={t('masterImport.approveRowAria', { num: row.rowNumber })}
                          data-testid={`master-import-check-${row.rowNumber}`}
                          onChange={() => toggleRow(row.rowNumber, row.hasError)}
                          className="h-4 w-4 rounded border-sage-500 accent-brand-green disabled:opacity-40"
                        />
                      </td>
                      <td className="px-3 py-2.5 align-top font-mono text-[11px] text-sage-700">
                        #{row.rowNumber}
                      </td>
                      {visibleHeaders.map((header) => (
                        <td key={header} className="max-w-[200px] px-3 py-2.5 align-top">
                          {renderVerbatimCell(row.rawValues[header] ?? '')}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 align-top">
                        {row.issues.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-dusad-green-700">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('masterImport.statusClean')}
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {row.issues.map((it, idx) => (
                              <span
                                key={`${it.field}-${idx}`}
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${severityClasses(
                                  it.severity
                                )}`}
                                title={it.message}
                              >
                                {severityLabel(it.severity)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Preview Cards */}
          <div className="mt-2.5 space-y-2 md:hidden">
            {preview.rows.map((row) => {
              const checked = !row.hasError && approvedRows.has(row.rowNumber);
              return (
                <div
                  key={row.rowNumber}
                  className={`rounded-md border p-3 text-xs ${
                    row.hasError
                      ? 'border-status-danger/35 bg-status-danger/5'
                      : row.hasDuplicate
                        ? 'border-dusad-warm-200 bg-brand-orange-soft/35'
                        : 'border-sage-500/60 bg-sage-100/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-mono text-[11px] font-semibold text-sage-900">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={row.hasError || !canCommit}
                        onChange={() => toggleRow(row.rowNumber, row.hasError)}
                        className="h-4 w-4 rounded border-sage-500 accent-brand-green disabled:opacity-40"
                      />
                      #{row.rowNumber}
                    </label>
                    {row.issues.length === 0 ? (
                      <span className="text-[11px] font-medium text-dusad-green-700">
                        {t('masterImport.statusClean')}
                      </span>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1">
                        {row.issues.map((it, idx) => (
                          <span
                            key={`${it.field}-${idx}`}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityClasses(
                              it.severity
                            )}`}
                          >
                            {severityLabel(it.severity)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <dl className="mt-2 space-y-1">
                    {visibleHeaders.map((header) => (
                      <div key={header} className="flex items-start justify-between gap-2">
                        <dt className="shrink-0 text-[11px] text-sage-700">{header}</dt>
                        <dd className="min-w-0 text-right">
                          {renderVerbatimCell(row.rawValues[header] ?? '')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>

          {preview.headers.length > visibleHeaders.length && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-sage-700">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('masterImport.extraColsNote', {
                shown: visibleHeaders.length,
                total: preview.headers.length,
              })}
            </p>
          )}

          {/* Commit Controls */}
          <div className="mt-4 flex flex-col gap-3 border-t border-sage-500/60 pt-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label
                htmlFor="master-import-notes"
                className="text-[11px] font-semibold text-sage-800"
              >
                {t('masterImport.batchNotesLabel')}
              </label>
              <input
                id="master-import-notes"
                type="text"
                value={batchNotes}
                onChange={(e) => setBatchNotes(e.target.value)}
                placeholder={t('masterImport.batchNotesPlaceholder')}
                className="mt-1 h-9 w-full rounded-md border border-sage-500 bg-white px-3 text-xs text-sage-900 placeholder:text-sage-600 focus:border-dusad-green-700 focus:outline-none focus:ring-2 focus:ring-dusad-green-700/20"
              />
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={!canCommit || selectedCount === 0}
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={handleCommit}
              data-testid="master-import-commit-btn"
            >
              {t('masterImport.commitBtn', { count: selectedCount })}
            </Button>
          </div>
        </div>
      )}

      {/* Permanent Import Audit History */}
      <div
        className="mt-5 border-t border-sage-500/60 pt-4"
        data-testid="master-import-audit-history"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-semibold text-sage-900">
            <History className="h-4 w-4 text-dusad-green-700" aria-hidden="true" />
            {t('masterImport.historyTitle', { count: auditHistory.length })}
          </h4>
        </div>
        <p className="mt-0.5 text-xs text-sage-700">{t('masterImport.historySub')}</p>

        {auditHistory.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-sage-500 bg-sage-100/60 px-4 py-5 text-center text-xs text-sage-700">
            {t('masterImport.historyEmpty')}
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {auditHistory.map((batch: ImportAuditBatchRecord) => {
              const expanded = expandedBatchIds.has(batch.id);
              return (
                <div
                  key={batch.id}
                  data-testid={`master-import-batch-${batch.id}`}
                  className="rounded-lg border border-sage-500/70 bg-sage-100/50 p-3.5"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words text-xs font-semibold text-sage-900">
                        {batch.sourceFileName}
                        <span className="ml-2 rounded border border-sage-500 bg-white px-1.5 py-0.5 text-[10px] font-medium uppercase text-sage-700">
                          {entityLabel(batch.entityType)}
                        </span>
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-sage-700">
                        {batch.id} · {batch.importedByName} · {batch.importedAt}
                      </p>
                      {batch.notes && (
                        <p className="mt-1 text-xs text-sage-800">{batch.notes}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                      <span className="text-dusad-green-800">
                        {t('masterImport.statCommitted', { count: batch.committedCount })}
                      </span>
                      <span className="text-sage-700">
                        {t('masterImport.statSkipped', { count: batch.skippedCount })}
                      </span>
                      {batch.warningCount > 0 && (
                        <span className="text-amber-800">
                          {t('masterImport.statWarnings', { count: batch.warningCount })}
                        </span>
                      )}
                      {batch.duplicateCount > 0 && (
                        <span className="text-[#7A3B08]">
                          {t('masterImport.statDuplicates', { count: batch.duplicateCount })}
                        </span>
                      )}
                    </div>
                  </div>

                  {batch.issues.length > 0 && (
                    <div className="mt-2.5 border-t border-sage-500/45 pt-2">
                      <button
                        type="button"
                        onClick={() => toggleBatchExpand(batch.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-dusad-green-700 hover:underline"
                      >
                        {expanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {expanded
                          ? t('masterImport.hideIssues', { count: batch.issues.length })
                          : t('masterImport.viewIssues', { count: batch.issues.length })}
                      </button>

                      {expanded && (
                        <ul className="mt-2 space-y-1 text-[11px]">
                          {batch.issues.map((it, idx) => (
                            <li
                              key={`${batch.id}-iss-${idx}`}
                              className="flex flex-col gap-1 rounded border border-sage-500/45 bg-white px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-semibold text-sage-800">
                                  #{it.rowNumber}
                                </span>{' '}
                                <span className="font-medium text-sage-900">{it.field}</span>
                                {it.originalValue !== '' && (
                                  <span className="ml-1 break-all font-mono text-sage-700">
                                    "{it.originalValue}"
                                  </span>
                                )}
                                <span className="ml-1.5 text-sage-700">— {it.message}</span>
                              </div>
                              <span
                                className={`shrink-0 self-start rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityClasses(
                                  it.severity
                                )}`}
                              >
                                {severityLabel(it.severity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Surface>
  );
}
