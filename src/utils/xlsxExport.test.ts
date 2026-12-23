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
