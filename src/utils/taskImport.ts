import type {
  DemoDataset,
  TaskCategory,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/domain';
import { isValidIsoDate } from './dashboard';
import { isSubDepartmentActive } from './organisation';
import { generateNextTaskNumber } from './tasks';

export type ImportFieldKey =
  | 'title'
  | 'instructions'
  | 'department'
  | 'subDepartment'
  | 'assignee'
  | 'category'
  | 'priority'
  | 'dueDate'
  | 'dueTime'
  | 'status';

export const IMPORT_FIELD_KEYS: ImportFieldKey[] = [
  'title',
  'instructions',
  'department',
  'subDepartment',
  'assignee',
  'category',
  'priority',
  'dueDate',
  'dueTime',
  'status',
];

export type ImportColumnMapping = Record<ImportFieldKey, number | null>;

export interface ParsedImportTable {
  headers: string[];
  rows: string[][];
}

export interface ImportRowValidation {
  rowIndex: number; // 1-based data row number (excluding header)
  raw: string[];
  errors: string[];
  task: TaskRecord | null;
}

export interface ImportValidationResult {
  rows: ImportRowValidation[];
  validTasks: TaskRecord[];
  errorCount: number;
}

const HEADER_ALIASES: Record<ImportFieldKey, string[]> = {
  title: ['title', 'task title', 'task', 'subject', 'name', 'task name', 'शीर्षक', 'कार्य'],
  instructions: ['instructions', 'description', 'details', 'detail', 'notes', 'note', 'विवरण', 'निर्देश'],
  department: ['department', 'dept', 'department id', 'dept id', 'विभाग'],
  subDepartment: ['sub department', 'sub-department', 'subdepartment', 'sub dept', 'unit', 'उप-विभाग'],
  assignee: ['assignee', 'assigned to', 'owner', 'employee', 'employee code', 'staff', 'असाइनी', 'कर्मचारी'],
  category: ['category', 'type', 'cadence', 'श्रेणी'],
  priority: ['priority', 'urgency', 'प्राथमिकता'],
  dueDate: ['due date', 'deadline', 'due', 'target date', 'date', 'अंतिम तिथि'],
  dueTime: ['due time', 'time', 'deadline time', 'समय'],
  status: ['status', 'state', 'stage', 'स्थिति'],
};

const PRIORITY_ALIASES: Record<string, TaskPriority> = {
  high: 'High',
  urgent: 'High',
  critical: 'High',
  p1: 'High',
  'उच्च': 'High',
  medium: 'Medium',
  normal: 'Medium',
  moderate: 'Medium',
  p2: 'Medium',
  'मध्यम': 'Medium',
  low: 'Low',
  minor: 'Low',
  p3: 'Low',
  'निम्न': 'Low',
};

const CATEGORY_ALIASES: Record<string, TaskCategory> = {
  daily: 'Daily',
  'दैनिक': 'Daily',
  weekly: 'Weekly',
  'साप्ताहिक': 'Weekly',
  monthly: 'Monthly',
  'मासिक': 'Monthly',
  other: 'Other',
  adhoc: 'Other',
  'ad-hoc': 'Other',
  'अन्य': 'Other',
};

const STATUS_ALIASES: Record<string, TaskStatus> = {
  assigned: 'Assigned',
  'not started': 'Not Started',
  open: 'Not Started',
  'in progress': 'In Progress',
  active: 'In Progress',
  wip: 'In Progress',
  'under review': 'Under Review',
  review: 'Under Review',
  submitted: 'Under Review',
  'changes requested': 'Changes Requested',
  returned: 'Changes Requested',
  'on hold': 'On Hold',
  hold: 'On Hold',
  'closed but incomplete': 'Closed But Incomplete',
  incomplete: 'Closed But Incomplete',
  completed: 'Completed',
  done: 'Completed',
};

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, CRLF/LF newlines,
 * quoted fields, and escaped double quotes.
 */
export function parseCsvText(input: string): ParsedImportTable {
  const clean = input.replace(/^\uFEFF/, '');
  const rawRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c !== '')) rawRows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field.trim());
      field = '';
      if (row.some((c) => c !== '')) rawRows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) rawRows.push(row);

  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }
  const headers = rawRows[0].map((h, idx) => h || `Column ${idx + 1}`);
  const rows = rawRows.slice(1).map((r) => {
    if (r.length < headers.length) {
      return [...r, ...Array<string>(headers.length - r.length).fill('')];
    }
    return r;
  });
  return { headers, rows };
}

export type PastedDelimiter = '\t' | ',' | ';';

/**
 * Detects the most likely delimiter in pasted spreadsheet text (Excel / Google Sheets
 * copies produce tab-separated lines; plain pasted CSV uses commas or semicolons).
 */
export function detectPastedDelimiter(input: string): PastedDelimiter {
  const clean = input.replace(/^\uFEFF/, '');
  const firstNonEmpty = clean
    .split(/\r?\n/)
    .find((line) => line.trim().length > 0);
  if (!firstNonEmpty) return '\t';

  const countOutsideQuotes = (line: string, delim: string): number => {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') i += 1;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delim) {
        count += 1;
      }
    }
    return count;
  };

  const tabs = countOutsideQuotes(firstNonEmpty, '\t');
  const commas = countOutsideQuotes(firstNonEmpty, ',');
  const semis = countOutsideQuotes(firstNonEmpty, ';');

  if (tabs > 0 && tabs >= commas && tabs >= semis) return '\t';
  if (semis > commas) return ';';
  return ',';
}

/**
 * Parses pasted spreadsheet data (Excel TSV, Google Sheets TSV, CSV, or semicolon-separated)
 * while optionally preserving verbatim whitespace inside cells.
 */
export function parseDelimitedText(
  input: string,
  options?: { delimiter?: PastedDelimiter; preserveWhitespace?: boolean }
): ParsedImportTable {
  const clean = input.replace(/^\uFEFF/, '');
  if (!clean.trim()) return { headers: [], rows: [] };
  const delimiter = options?.delimiter ?? detectPastedDelimiter(clean);
  const preserve = Boolean(options?.preserveWhitespace);

  const rawRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const pushField = () => {
    row.push(preserve ? field : field.trim());
    field = '';
  };

  const flushRow = () => {
    pushField();
    if (row.some((c) => c.trim() !== '')) {
      rawRows.push(row);
    }
    row = [];
  };

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      pushField();
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      flushRow();
    } else if (ch === '\n') {
      flushRow();
    } else {
      field += ch;
    }
  }

  flushRow();
  if (rawRows.length === 0) return { headers: [], rows: [] };

  const headers = rawRows[0].map((h, idx) => (h.trim().length > 0 ? h : `Column ${idx + 1}`));
  const rows = rawRows.slice(1).map((r) =>
    r.length < headers.length
      ? [...r, ...Array<string>(headers.length - r.length).fill('')]
      : r
  );
  return { headers, rows };
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

async function inflateRawBytes(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support compressed .xlsx files. Please upload a CSV file.');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy).then(() => writer.close());

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  // Locate End of Central Directory signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (readUint32LE(bytes, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx archive: missing ZIP directory.');
  }
  const cdCount = readUint16LE(bytes, eocdOffset + 10);
  const cdOffset = readUint32LE(bytes, eocdOffset + 16);
  const entries = new Map<string, Uint8Array>();

  let cursor = cdOffset;
  for (let i = 0; i < cdCount; i += 1) {
    if (cursor + 46 > bytes.length || readUint32LE(bytes, cursor) !== 0x02014b50) {
      break;
    }
    const method = readUint16LE(bytes, cursor + 10);
    const compressedSize = readUint32LE(bytes, cursor + 20);
    const nameLen = readUint16LE(bytes, cursor + 28);
    const extraLen = readUint16LE(bytes, cursor + 30);
    const commentLen = readUint16LE(bytes, cursor + 32);
    const localHeaderOffset = readUint32LE(bytes, cursor + 42);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (
      name === 'xl/sharedStrings.xml' ||
      name === 'xl/workbook.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)
    ) {
      if (localHeaderOffset + 30 > bytes.length) continue;
      const localNameLen = readUint16LE(bytes, localHeaderOffset + 26);
      const localExtraLen = readUint16LE(bytes, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) {
        entries.set(name, compressed);
      } else if (method === 8) {
        entries.set(name, await inflateRawBytes(compressed));
      } else {
        throw new Error(`Unsupported .xlsx compression method (${method}). Please export as CSV.`);
      }
    }
  }
  return entries;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function columnLettersToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSharedStringsXml(xml: string): string[] {
  const result: string[] = [];
  const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) ?? [];
  for (const si of siMatches) {
    const tMatches = si.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) ?? [];
    const combined = tMatches
      .map((tag) => {
        const inner = tag.replace(/^<t(?:\s[^>]*)?>/, '').replace(/<\/t>$/, '');
        return decodeXmlEntities(inner);
      })
      .join('');
    result.push(combined);
  }
  return result;
}

function parseWorksheetXml(
  xml: string,
  sharedStrings: string[],
  preserveWhitespace = false
): string[][] {
  const rows: string[][] = [];
  const rowMatches = xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) ?? [];

  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowXml.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? [];
    for (const cellXml of cellMatches) {
      const refMatch = /\br="([A-Z]+\d+)"/i.exec(cellXml);
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : cells.length;
      const typeMatch = /\bt="([^"]+)"/.exec(cellXml);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tMatches = cellXml.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) ?? [];
        value = tMatches
          .map((tag) =>
            decodeXmlEntities(tag.replace(/^<t(?:\s[^>]*)?>/, '').replace(/<\/t>$/, ''))
          )
          .join('');
      } else {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(cellXml);
        if (vMatch) {
          const rawVal = decodeXmlEntities(vMatch[1]);
          if (cellType === 's') {
            value = sharedStrings[Number(rawVal)] ?? '';
          } else if (cellType === 'b') {
            value = rawVal === '1' ? 'TRUE' : 'FALSE';
          } else {
            value = rawVal;
          }
        }
      }

      while (cells.length < colIdx) cells.push('');
      cells[colIdx] = preserveWhitespace ? value : value.trim();
    }
    if (cells.some((c) => c.trim() !== '')) {
      rows.push(cells);
    }
  }
  return rows;
}

/**
 * Parses the first non-empty data worksheet of an .xlsx file purely on the client side
 * without extra npm dependencies. Supports both stored (method 0) and deflate (method 8) ZIP entries.
 */
export async function parseXlsxBuffer(
  buffer: ArrayBuffer,
  options?: { preserveWhitespace?: boolean }
): Promise<ParsedImportTable> {
  const entries = await readZipEntries(buffer);
  const decoder = new TextDecoder('utf-8');
  const sharedBytes = entries.get('xl/sharedStrings.xml');
  const sharedStrings = sharedBytes ? parseSharedStringsXml(decoder.decode(sharedBytes)) : [];

  const sheetNames = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (sheetNames.length === 0) {
    throw new Error('No worksheets found inside this .xlsx workbook.');
  }

  const preserveWhitespace = Boolean(options?.preserveWhitespace);

  // Pick the first sheet that has header + at least 1 data row, or fallback to sheet1
  let chosenRows: string[][] = [];
  for (const sheetName of sheetNames) {
    const raw = entries.get(sheetName);
    if (!raw) continue;
    const parsed = parseWorksheetXml(decoder.decode(raw), sharedStrings, preserveWhitespace);
    if (parsed.length > 0 && chosenRows.length === 0) {
      chosenRows = parsed;
    }
    // Prefer a sheet whose name matches tasks or has >= 2 rows when sheet1 is metadata-only
    if (parsed.length >= 2) {
      const firstRowText = parsed[0].join(' ').toLowerCase();
      if (firstRowText.includes('title') || firstRowText.includes('task')) {
        chosenRows = parsed;
        break;
      }
    }
  }

  if (chosenRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const maxCols = Math.max(...chosenRows.map((r) => r.length));
  const padded = chosenRows.map((r) =>
    r.length < maxCols ? [...r, ...Array<string>(maxCols - r.length).fill('')] : r
  );
  const headers = padded[0].map((h, idx) => h || `Column ${idx + 1}`);
  return { headers, rows: padded.slice(1) };
}

export function autoMapImportColumns(headers: string[]): ImportColumnMapping {
  const mapping: ImportColumnMapping = {
    title: null,
    instructions: null,
    department: null,
    subDepartment: null,
    assignee: null,
    category: null,
    priority: null,
    dueDate: null,
    dueTime: null,
    status: null,
  };
  const usedIndices = new Set<number>();
  const normalizedHeaders = headers.map((h) => h.trim().toLowerCase().replace(/[_-]+/g, ' '));

  // Pass 1: exact alias matches
  for (const key of IMPORT_FIELD_KEYS) {
    const aliases = HEADER_ALIASES[key];
    const idx = normalizedHeaders.findIndex((h, i) => !usedIndices.has(i) && aliases.includes(h));
    if (idx !== -1) {
      mapping[key] = idx;
      usedIndices.add(idx);
    }
  }

  // Pass 2: substring matches for unmapped fields
  for (const key of IMPORT_FIELD_KEYS) {
    if (mapping[key] !== null) continue;
    const aliases = HEADER_ALIASES[key];
    const idx = normalizedHeaders.findIndex(
      (h, i) => !usedIndices.has(i) && aliases.some((alias) => alias.length >= 4 && h.includes(alias))
    );
    if (idx !== -1) {
      mapping[key] = idx;
      usedIndices.add(idx);
    }
  }

  return mapping;
}

export function normalizeImportDate(raw: string): string | null {
  const val = raw.trim();
  if (!val) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return isValidIsoDate(val) ? val : null;
  }
  // Support Excel serial date numbers (e.g., 46023)
  if (/^\d{5}(\.\d+)?$/.test(val)) {
    const serial = Math.floor(Number(val));
    if (serial > 20000 && serial < 90000) {
      const utc = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      const iso = utc.toISOString().slice(0, 10);
      return isValidIsoDate(iso) ? iso : null;
    }
  }
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(val);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    const iso = `${yyyy}-${mm}-${dd}`;
    return isValidIsoDate(iso) ? iso : null;
  }
  return null;
}

export function normalizeImportTime(raw: string): string {
  const val = raw.trim();
  if (/^\d{1,2}:\d{2}$/.test(val)) {
    const [h, m] = val.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return '17:00';
}

export function validateAndBuildImportRows(params: {
  rows: string[][];
  mapping: ImportColumnMapping;
  dataset: DemoDataset;
  creatorId: string;
  todayIso: string;
  timestamp: string;
}): ImportValidationResult {
  const { rows, mapping, dataset, creatorId, todayIso, timestamp } = params;
  const startNum = generateNextTaskNumber(dataset.tasks);
  let assignedOffset = 0;

  const getVal = (row: string[], field: ImportFieldKey): string => {
    const idx = mapping[field];
    if (idx === null || idx < 0 || idx >= row.length) return '';
    return (row[idx] ?? '').trim();
  };

  const results: ImportRowValidation[] = [];
  const validTasks: TaskRecord[] = [];
  let errorCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i];
    const errors: string[] = [];

    const title = getVal(raw, 'title');
    if (!title) {
      errors.push('Title is required.');
    } else if (title.length < 3) {
      errors.push('Title must be at least 3 characters.');
    } else if (title.length > 140) {
      errors.push('Title must be 140 characters or fewer.');
    }

    const rawDept = getVal(raw, 'department');
    let matchedDept = dataset.departments.find(
      (d) =>
        d.id.toLowerCase() === rawDept.toLowerCase() ||
        d.name.toLowerCase() === rawDept.toLowerCase()
    );
    const rawSubDept = getVal(raw, 'subDepartment');
    if (rawDept && !matchedDept) {
      errors.push(`Department "${rawDept}" not found.`);
    } else if (matchedDept && !matchedDept.active) {
      errors.push(`Department "${matchedDept.name}" is restricted and cannot receive new tasks.`);
    } else if (matchedDept && rawSubDept && !isSubDepartmentActive(matchedDept, rawSubDept)) {
      errors.push(`Sub-department "${rawSubDept}" is restricted and cannot receive new tasks.`);
    }

    const rawAssignee = getVal(raw, 'assignee');
    let matchedEmp = dataset.employees.find(
      (e) =>
        e.id.toLowerCase() === rawAssignee.toLowerCase() ||
        e.employeeCode.toLowerCase() === rawAssignee.toLowerCase() ||
        e.name.toLowerCase() === rawAssignee.toLowerCase()
    );
    if (rawAssignee && !matchedEmp) {
      errors.push(`Assignee "${rawAssignee}" not found.`);
    }

    // Fallback sensible defaults when optional column is unmapped/blank
    if (!matchedEmp && !rawAssignee) {
      matchedEmp =
        (matchedDept
          ? dataset.employees.find((e) => e.active && e.departmentId === matchedDept?.id)
          : undefined) ??
        dataset.employees.find((e) => e.id === creatorId) ??
        dataset.employees[0];
    }
    if (!matchedDept && !rawDept) {
      matchedDept =
        dataset.departments.find((d) => d.id === matchedEmp?.departmentId) ??
        dataset.departments[0];
    }

    const rawPriority = getVal(raw, 'priority');
    let priority: TaskPriority = 'Medium';
    if (rawPriority) {
      const normalized = PRIORITY_ALIASES[rawPriority.toLowerCase()];
      if (!normalized) {
        errors.push(`Invalid priority "${rawPriority}" (use High, Medium, or Low).`);
      } else {
        priority = normalized;
      }
    }

    const rawCategory = getVal(raw, 'category');
    let category: TaskCategory = 'Daily';
    if (rawCategory) {
      const normalized = CATEGORY_ALIASES[rawCategory.toLowerCase()];
      if (!normalized) {
        errors.push(`Invalid category "${rawCategory}" (use Daily, Weekly, Monthly, or Other).`);
      } else {
        category = normalized;
      }
    }

    const rawStatus = getVal(raw, 'status');
    let status: TaskStatus = 'Assigned';
    if (rawStatus) {
      const normalized = STATUS_ALIASES[rawStatus.toLowerCase()];
      if (!normalized) {
        errors.push(`Invalid status "${rawStatus}".`);
      } else {
        status = normalized;
      }
    }

    const rawDue = getVal(raw, 'dueDate');
    let dueDate = todayIso;
    if (rawDue) {
      const parsedDate = normalizeImportDate(rawDue);
      if (!parsedDate) {
        errors.push(`Invalid due date "${rawDue}" (use YYYY-MM-DD or DD/MM/YYYY).`);
      } else {
        dueDate = parsedDate;
      }
    }

    if (errors.length > 0 || !matchedDept || !matchedEmp) {
      errorCount += 1;
      results.push({ rowIndex: i + 1, raw, errors, task: null });
      continue;
    }

    const instructions = getVal(raw, 'instructions') || title;
    const subDepartment = getVal(raw, 'subDepartment') || undefined;
    const dueTime = normalizeImportTime(getVal(raw, 'dueTime'));
    const reviewerId =
      matchedEmp.managerId ??
      dataset.employees.find((e) => e.role === 'department_manager' && e.departmentId === matchedDept.id)?.id ??
      dataset.employees[0].id;

    const task: TaskRecord = {
      id: `TSK-${startNum + assignedOffset}`,
      title,
      instructions,
      departmentId: matchedDept.id,
      subDepartment,
      category,
      taskType: 'Operational',
      priority,
      status,
      assignmentModel: 'single',
      assigneeId: matchedEmp.id,
      additionalAssigneeIds: [],
      creatorId,
      reviewerId,
      approvalChain: ['Department Manager'],
      recurrenceFrequency: 'None',
      requiredEvidence: 'Written Summary',
      attachmentMeta: null,
      startDate: todayIso <= dueDate ? todayIso : dueDate,
      dueDate,
      dueTime,
      verifiedApproved: false,
      progressPercent: status === 'Completed' ? 100 : status === 'In Progress' ? 40 : 0,
      completedAt: status === 'Completed' ? todayIso : undefined,
      updatedAt: timestamp,
    };
    assignedOffset += 1;
    validTasks.push(task);
    results.push({ rowIndex: i + 1, raw, errors: [], task });
  }

  return { rows: results, validTasks, errorCount };
}

export function buildSampleImportCsv(dataset: DemoDataset, todayIso: string): string {
  const deptA = dataset.departments[0]?.name ?? 'Production';
  const deptB = dataset.departments[1]?.name ?? deptA;
  const empA = dataset.employees.find((e) => e.active)?.name ?? 'EMP-101';
  const empB = dataset.employees.filter((e) => e.active)[1]?.name ?? empA;

  const lines = [
    ['Title', 'Instructions', 'Department', 'Sub Department', 'Assignee', 'Category', 'Priority', 'Due Date', 'Due Time', 'Status'],
    [
      'Verify Cold Storage Temperature Log',
      'Check morning and afternoon compressor readings and sign sheet.',
      deptA,
      '',
      empA,
      'Daily',
      'High',
      todayIso,
      '16:00',
      'Assigned',
    ],
    [
      'Monthly Dispatch Reconciliation',
      'Match dispatched crate count against GST e-way bills.',
      deptB,
      '',
      empB,
      'Monthly',
      'Medium',
      todayIso,
      '17:30',
      'Not Started',
    ],
  ];

  const escape = (cell: string) =>
    /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;

  return `\uFEFF${lines.map((row) => row.map(escape).join(',')).join('\r\n')}`;
}

export function buildSampleTaskImportSheet(dataset: DemoDataset, todayIso: string): {
  name: string;
  headers: string[];
  rows: string[][];
} {
  const deptA = dataset.departments.find((d) => d.active && !d.isLegacyDemo)?.name ?? 'Production';
  const deptB =
    dataset.departments.find((d) => d.active && !d.isLegacyDemo && d.name !== deptA)?.name ?? deptA;
  const empA = dataset.employees.find((e) => e.active)?.name ?? 'EMP-101';
  const empB = dataset.employees.filter((e) => e.active)[1]?.name ?? empA;

  return {
    name: 'Tasks',
    headers: [
      'Title',
      'Instructions',
      'Department',
      'Sub Department',
      'Assignee',
      'Category',
      'Priority',
      'Due Date',
      'Due Time',
      'Status',
    ],
    rows: [
      [
        'Verify Cold Storage Temperature Log',
        'Check morning and afternoon compressor readings and sign sheet.',
        deptA,
        '',
        empA,
        'Daily',
        'High',
        todayIso,
        '16:00',
        'Assigned',
      ],
      [
        'Monthly Dispatch Reconciliation',
        'Match dispatched crate count against GST e-way bills.',
        deptB,
        '',
        empB,
        'Monthly',
        'Medium',
        todayIso,
        '17:30',
        'Not Started',
      ],
    ],
  };
}
