/**
 * Zero-dependency client-side OOXML Excel (.xlsx) workbook generator.
 * Works identically in browser and Node.js (for unit testing).
 * Uses uncompressed ZIP (STORE) entries with exact CRC-32 checksums so every
 * generated .xlsx opens natively in Excel, LibreOffice Calc, and Google Sheets.
 */

export type XlsxCellValue = string | number | boolean | null | undefined;

export interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: XlsxCellValue[][];
  metadataLines?: string[];
  summaryRow?: XlsxCellValue[];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Strip illegal XML 1.0 control characters while preserving tabs/newlines
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function sanitizeFormulaCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Sanitizes Excel sheet names: max 31 chars, removes forbidden characters,
 * and deduplicates names inside a workbook.
 */
export function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (cleaned || 'Sheet').slice(0, 31);
  if (!used.has(base.toLowerCase())) {
    used.add(base.toLowerCase());
    return base;
  }
  for (let i = 2; i < 100; i += 1) {
    const suffix = ` (${i})`;
    const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
  }
  const fallback = `Sheet-${used.size + 1}`;
  used.add(fallback.toLowerCase());
  return fallback;
}

function colIndexToLetter(indexZeroBased: number): string {
  let n = indexZeroBased;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function buildCellXml(
  colIdx: number,
  rowNum: number,
  value: XlsxCellValue,
  styleIndex: number
): string {
  const ref = `${colIndexToLetter(colIdx)}${rowNum}`;
  if (value === null || value === undefined || value === '') {
    return `<c r="${ref}" s="${styleIndex}"/>`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" t="n" s="${styleIndex}"><v>${value}</v></c>`;
  }
  if (typeof value === 'boolean') {
    return `<c r="${ref}" t="b" s="${styleIndex}"><v>${value ? 1 : 0}</v></c>`;
  }
  const safeText = sanitizeFormulaCell(String(value));
  return `<c r="${ref}" t="inlineStr" s="${styleIndex}"><is><t xml:space="preserve">${escapeXml(safeText)}</t></is></c>`;
}

function resolveDataCellStyle(value: XlsxCellValue, isZebra: boolean): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value)) {
      return isZebra ? 6 : 5;
    }
    return isZebra ? 8 : 7;
  }
  if (typeof value === 'boolean') {
    return isZebra ? 10 : 9;
  }
  return isZebra ? 4 : 0;
}

function buildWorksheetXml(sheet: XlsxSheetInput): string {
  const colCount = Math.max(
    sheet.headers.length,
    ...sheet.rows.map((r) => r.length),
    sheet.summaryRow ? sheet.summaryRow.length : 0,
    1
  );
  const widths = new Array<number>(colCount).fill(12);
  sheet.headers.forEach((h, i) => {
    widths[i] = Math.max(widths[i], Math.min(44, String(h).length + 5));
  });
  sheet.rows.forEach((row) => {
    row.forEach((cell, i) => {
      if (cell !== null && cell !== undefined) {
        const len = String(cell).length;
        widths[i] = Math.max(widths[i], Math.min(44, len + 3));
      }
    });
  });
  if (sheet.summaryRow) {
    sheet.summaryRow.forEach((cell, i) => {
      if (cell !== null && cell !== undefined) {
        const len = String(cell).length;
        widths[i] = Math.max(widths[i], Math.min(44, len + 4));
      }
    });
  }

  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const lastCol = colIndexToLetter(colCount - 1);
  const xmlRows: string[] = [];
  const mergeRefs: string[] = [];
  let rowNum = 1;

  const metaLines = sheet.metadataLines ?? [];
  metaLines.forEach((line, idx) => {
    if (idx === 0) {
      // Title banner across entire table width
      const bannerCells: string[] = [buildCellXml(0, rowNum, line, 3)];
      for (let c = 1; c < colCount; c += 1) {
        bannerCells.push(`<c r="${colIndexToLetter(c)}${rowNum}" s="3"/>`);
      }
      xmlRows.push(`<row r="${rowNum}" ht="24" customHeight="1">${bannerCells.join('')}</row>`);
      if (colCount > 1) {
        mergeRefs.push(`A${rowNum}:${lastCol}${rowNum}`);
      }
    } else {
      xmlRows.push(
        `<row r="${rowNum}" ht="17" customHeight="1">${buildCellXml(0, rowNum, line, 2)}</row>`
      );
      if (colCount > 1) {
        mergeRefs.push(`A${rowNum}:${lastCol}${rowNum}`);
      }
    }
    rowNum += 1;
  });

  if (metaLines.length > 0) {
    rowNum += 1; // visual spacer row before table headers
  }

  const headerRowNum = rowNum;
  const headerCells = sheet.headers
    .map((h, colIdx) => buildCellXml(colIdx, headerRowNum, h, 1))
    .join('');
  xmlRows.push(`<row r="${headerRowNum}" ht="24" customHeight="1">${headerCells}</row>`);
  rowNum += 1;

  sheet.rows.forEach((row, rowIdx) => {
    const isZebra = rowIdx % 2 === 1;
    const cells = Array.from({ length: colCount }, (_, colIdx) => {
      const val = row[colIdx];
      return buildCellXml(colIdx, rowNum, val, resolveDataCellStyle(val, isZebra));
    }).join('');
    xmlRows.push(`<row r="${rowNum}" ht="19" customHeight="1">${cells}</row>`);
    rowNum += 1;
  });

  const lastDataRow = Math.max(headerRowNum, rowNum - 1);

  if (sheet.summaryRow && sheet.summaryRow.length > 0) {
    const sumCells = Array.from({ length: colCount }, (_, colIdx) => {
      const val = sheet.summaryRow![colIdx];
      const isNum = typeof val === 'number' && Number.isFinite(val);
      return buildCellXml(colIdx, rowNum, val, isNum ? 12 : 11);
    }).join('');
    xmlRows.push(`<row r="${rowNum}" ht="22" customHeight="1">${sumCells}</row>`);
    rowNum += 1;
  }

  const lastRow = Math.max(headerRowNum, rowNum - 1);
  const autoFilterXml = `<autoFilter ref="A${headerRowNum}:${lastCol}${lastDataRow}"/>`;
  const mergeCellsXml =
    mergeRefs.length > 0
      ? `<mergeCells count="${mergeRefs.length}">${mergeRefs
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="${headerRowNum}" topLeftCell="A${headerRowNum + 1}" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${xmlRows.join('')}</sheetData>
  ${autoFilterXml}
  ${mergeCellsXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0" paperSize="9"/>
</worksheet>`;
}

function buildStylesXml(): string {
  // s=0: default white; s=1: deep-pine header; s=2: italic muted metadata;
  // s=3: mint title banner; s=4: zebra row text;
  // s=5/6: integer white/zebra; s=7/8: decimal white/zebra;
  // s=9/10: boolean center white/zebra;
  // s=11/12: totals row text / integer on soft mint
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.0"/>
  </numFmts>
  <fonts count="5">
    <font><sz val="10"/><color rgb="FF112418"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><i/><sz val="9.5"/><color rgb="FF3B5244"/><name val="Calibri"/></font>
    <font><b/><sz val="12"/><color rgb="FF0F291A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F291A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F291A"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE4F5E9"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF7FBF8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCFE0D4"/></left>
      <right style="thin"><color rgb="FFCFE0D4"/></right>
      <top style="thin"><color rgb="FFCFE0D4"/></top>
      <bottom style="thin"><color rgb="FFCFE0D4"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/><top/>
      <bottom style="medium"><color rgb="FF008A2E"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFCFE0D4"/></left>
      <right style="thin"><color rgb="FFCFE0D4"/></right>
      <top style="medium"><color rgb="FF008A2E"/></top>
      <bottom style="thin"><color rgb="FF0F291A"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="13">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="3" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;
}

interface ZipEntry {
  nameBytes: Uint8Array;
  dataBytes: Uint8Array;
  crc: number;
  offset: number;
}

function writeUint16(view: DataView, offset: number, val: number) {
  view.setUint16(offset, val, true);
}

function writeUint32(view: DataView, offset: number, val: number) {
  view.setUint32(offset, val >>> 0, true);
}

function buildZip(files: { path: string; content: string }[]): Uint8Array {
  const entries: ZipEntry[] = [];
  let offset = 0;
  const localParts: Uint8Array[] = [];

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    const header = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(header.buffer);
    writeUint32(view, 0, 0x04034b50); // local file header signature
    writeUint16(view, 4, 20); // version needed
    writeUint16(view, 6, 0x0800); // UTF-8 filename flag
    writeUint16(view, 8, 0); // STORE compression method
    writeUint16(view, 10, 0); // mod time
    writeUint16(view, 12, 0x5421); // mod date
    writeUint32(view, 14, crc);
    writeUint32(view, 18, dataBytes.length);
    writeUint32(view, 22, dataBytes.length);
    writeUint16(view, 26, nameBytes.length);
    writeUint16(view, 28, 0); // extra len
    header.set(nameBytes, 30);

    entries.push({ nameBytes, dataBytes, crc, offset });
    localParts.push(header, dataBytes);
    offset += header.length + dataBytes.length;
  }

  const centralParts: Uint8Array[] = [];
  let centralSize = 0;

  for (const entry of entries) {
    const cd = new Uint8Array(46 + entry.nameBytes.length);
    const view = new DataView(cd.buffer);
    writeUint32(view, 0, 0x02014b50); // central dir header
    writeUint16(view, 4, 20); // version made by
    writeUint16(view, 6, 20); // version needed
    writeUint16(view, 8, 0x0800); // UTF-8 flag
    writeUint16(view, 10, 0); // STORE
    writeUint16(view, 12, 0);
    writeUint16(view, 14, 0x5421);
    writeUint32(view, 16, entry.crc);
    writeUint32(view, 20, entry.dataBytes.length);
    writeUint32(view, 24, entry.dataBytes.length);
    writeUint16(view, 28, entry.nameBytes.length);
    writeUint16(view, 30, 0);
    writeUint16(view, 32, 0);
    writeUint16(view, 34, 0);
    writeUint16(view, 36, 0);
    writeUint32(view, 38, 0);
    writeUint32(view, 42, entry.offset);
    cd.set(entry.nameBytes, 46);

    centralParts.push(cd);
    centralSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32(eocdView, 0, 0x06054b50);
  writeUint16(eocdView, 4, 0);
  writeUint16(eocdView, 6, 0);
  writeUint16(eocdView, 8, entries.length);
  writeUint16(eocdView, 10, entries.length);
  writeUint32(eocdView, 12, centralSize);
  writeUint32(eocdView, 16, offset);
  writeUint16(eocdView, 20, 0);

  const totalLength = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

/**
 * Generates an OOXML .xlsx binary workbook buffer from one or more sheets.
 */
export function buildXlsxWorkbook(sheets: XlsxSheetInput[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', headers: ['Empty'], rows: [] }];
  const usedNames = new Set<string>();
  const normalized = safeSheets.map((s) => ({
    ...s,
    name: sanitizeSheetName(s.name, usedNames),
  }));

  const sheetOverrides = normalized
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetEntriesXml = normalized
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetEntriesXml}</sheets>
</workbook>`;

  const wbRelsEntries = normalized
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');
  const stylesRelId = `rId${normalized.length + 1}`;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsEntries}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipFiles: { path: string; content: string }[] = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: buildStylesXml() },
    ...normalized.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  return buildZip(zipFiles);
}

/**
 * Triggers a client-side download for an .xlsx workbook (no server required).
 */
export function downloadXlsxWorkbook(filename: string, sheets: XlsxSheetInput[]): void {
  const bytes = buildXlsxWorkbook(sheets);
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
