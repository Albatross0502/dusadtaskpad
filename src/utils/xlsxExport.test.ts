import test from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsxWorkbook, sanitizeSheetName } from './xlsxExport';

const decoder = new TextDecoder();

function readZipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const map = new Map<string, string>();
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) {
      break;
    }
    const compressionMethod = view.getUint16(offset + 8, true);
    assert.equal(compressionMethod, 0, 'Expected STORE compression method');
    const dataLength = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const content = decoder.decode(bytes.subarray(dataStart, dataStart + dataLength));
    map.set(name, content);
    offset = dataStart + dataLength;
  }

  return map;
}

test('sanitizeSheetName removes forbidden characters, trims to 31 chars, and deduplicates', () => {
  const used = new Set<string>();
  const first = sanitizeSheetName('Dept: Sales / Dispatch * [Q4] Very Long Extra Name', used);
  assert.ok(first.length <= 31);
  assert.equal(/[\\/?*[\]:]/.test(first), false);

  const dup1 = sanitizeSheetName('Daily Summary', used);
  const dup2 = sanitizeSheetName('daily summary', used);
  const dup3 = sanitizeSheetName('Daily Summary', used);
  assert.equal(dup1, 'Daily Summary');
  assert.equal(dup2, 'daily summary (2)');
  assert.equal(dup3, 'Daily Summary (3)');

  const empty = sanitizeSheetName('   ', used);
  assert.equal(empty, 'Sheet');
});

test('buildXlsxWorkbook generates a valid multi-sheet OOXML ZIP package with Unicode and typed cells', () => {
  const bytes = buildXlsxWorkbook([
    {
      name: 'Summary / रिपोर्ट',
      metadataLines: ['DUSAD TASKPAD — Executive Report', 'Range: 2026-12-01 to 2026-12-21'],
      headers: ['Task ID', 'Title', 'Count', 'Verified', 'Notes'],
      rows: [
        ['TSK-101', 'समीक्षा & Dispatch <Urgent>', 5, true, 'Line "One" & \'Two\''],
        ['TSK-102', 'Audit Closing', 0, false, null],
      ],
    },
    {
      name: 'Details',
      headers: ['Employee', 'Score %'],
      rows: [['Rajesh Sharma', 92.5]],
    },
  ]);

  // ZIP magic bytes: PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  // Confirm EOCD signature exists at the tail (no ZIP comment)
  const tailView = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 22, 22);
  assert.equal(tailView.getUint32(0, true), 0x06054b50);
  assert.equal(tailView.getUint16(8, true), 7); // 5 core XMLs + 2 worksheets

  const entries = readZipEntries(bytes);
  assert.ok(entries.has('[Content_Types].xml'));
  assert.ok(entries.has('_rels/.rels'));
  assert.ok(entries.has('xl/workbook.xml'));
  assert.ok(entries.has('xl/_rels/workbook.xml.rels'));
  assert.ok(entries.has('xl/styles.xml'));
  assert.ok(entries.has('xl/worksheets/sheet1.xml'));
  assert.ok(entries.has('xl/worksheets/sheet2.xml'));

  const sheet1 = entries.get('xl/worksheets/sheet1.xml')!;
  // Unicode Devanagari preserved, XML entities escaped, numeric & boolean typed
  assert.ok(sheet1.includes('समीक्षा &amp; Dispatch &lt;Urgent&gt;'));
  assert.ok(sheet1.includes('Line &quot;One&quot; &amp; &apos;Two&apos;'));
  assert.ok(sheet1.includes('t="n"'));
  assert.ok(sheet1.includes('<v>5</v>'));
  assert.ok(sheet1.includes('t="b"'));
  assert.ok(sheet1.includes('<v>1</v>'));
  assert.ok(sheet1.includes('<v>0</v>'));
  assert.ok(sheet1.includes('state="frozen"'));
  assert.ok(sheet1.includes('DUSAD TASKPAD — Executive Report'));

  const workbookXml = entries.get('xl/workbook.xml')!;
  assert.ok(workbookXml.includes('name="Summary रिपोर्ट"'));
  assert.ok(workbookXml.includes('name="Details"'));
});

test('buildXlsxWorkbook applies executive formatting, autoFilter, merged banner, summaryRow, print setup, and formula-injection escaping', () => {
  const bytes = buildXlsxWorkbook([
    {
      name: 'Formatted Report',
      metadataLines: ['DUSAD TASKPAD — Formatted Summary', 'Generated: 2026-12-28'],
      headers: ['Item', 'Count', 'Variance', 'Formula Risk'],
      rows: [
        ['Alpha', 12, -3.5, '=SUM(1,2)'],
        ['Beta', 8, 4.25, '+CMD()'],
        ['Gamma', 5, -2, '@HYPERLINK'],
      ],
      summaryRow: ['TOTAL', 25, 0, ''],
    },
  ]);

  const entries = readZipEntries(bytes);
  const stylesXml = entries.get('xl/styles.xml')!;
  const sheetXml = entries.get('xl/worksheets/sheet1.xml')!;

  // Custom numeric formats and brand palette styles
  assert.ok(stylesXml.includes('numFmtId="164" formatCode="#,##0"'));
  assert.ok(stylesXml.includes('numFmtId="165" formatCode="#,##0.0"'));
  assert.ok(stylesXml.includes('rgb="FF0F291A"'));
  assert.ok(stylesXml.includes('rgb="FFE4F5E9"'));
  assert.ok(stylesXml.includes('rgb="FFF7FBF8"'));
  assert.ok(stylesXml.includes('rgb="FF008A2E"'));

  // Title banner merged across columns, metadata row merged, autoFilter over header+data only
  assert.ok(sheetXml.includes('<mergeCells count="2">'));
  assert.ok(sheetXml.includes('<mergeCell ref="A1:D1"/>'));
  assert.ok(sheetXml.includes('<mergeCell ref="A2:D2"/>'));
  assert.ok(sheetXml.includes('s="3"'));
  assert.ok(sheetXml.includes('<autoFilter ref="A4:D7"/>'));

  // Alternating zebra row & numeric styles
  assert.ok(sheetXml.includes('r="A5" t="inlineStr" s="0"')); // odd data row white
  assert.ok(sheetXml.includes('r="A6" t="inlineStr" s="4"')); // even data row zebra
  assert.ok(sheetXml.includes('r="B5" t="n" s="5"><v>12</v>')); // int white
  assert.ok(sheetXml.includes('r="B6" t="n" s="6"><v>8</v>')); // int zebra
  assert.ok(sheetXml.includes('r="C5" t="n" s="7"><v>-3.5</v>')); // negative float stays numeric
  assert.ok(sheetXml.includes('r="C6" t="n" s="8"><v>4.25</v>')); // float zebra
  assert.ok(sheetXml.includes('r="C7" t="n" s="5"><v>-2</v>')); // negative int stays numeric

  // Summary row styled with soft mint totals styles (11 text / 12 int)
  assert.ok(sheetXml.includes('r="A8" t="inlineStr" s="11"'));
  assert.ok(sheetXml.includes('r="B8" t="n" s="12"><v>25</v>'));

  // Print setup: landscape fit-to-width
  assert.ok(sheetXml.includes('<pageSetUpPr fitToPage="1"/>'));
  assert.ok(sheetXml.includes('orientation="landscape" fitToWidth="1" fitToHeight="0"'));

  // Formula-injection protection on string cells (apostrophe escaped as &apos; in XML)
  assert.ok(sheetXml.includes('&apos;=SUM(1,2)'));
  assert.ok(sheetXml.includes('&apos;+CMD()'));
  assert.ok(sheetXml.includes('&apos;@HYPERLINK'));
});
