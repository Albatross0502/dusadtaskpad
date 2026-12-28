/**
 * Sanitizes text for built-in PDF Helvetica fonts (WinAnsi/Latin-1 encoding),
 * preserving punctuation like em/en dashes and middle dots while preventing
 * garbled glyphs for characters outside Latin-1/WinAnsi.
 */
export function sanitizePdfText(raw: string | null | undefined): string {
  if (!raw) return '';
  const normalized = String(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\u2014/g, '—')
    .replace(/\u2013/g, '–')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .trim();

  // Keep printable ASCII + WinAnsi-safe punctuation (em-dash, en-dash, middle dot, rupee-free)
  let out = '';
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      ch === '—' ||
      ch === '–' ||
      ch === '•'
    ) {
      out += ch;
    } else if (code === 0x20b9) {
      out += 'INR ';
    } else if (code === 0x2713 || code === 0x2714) {
      out += '[done]';
    } else {
      out += '?';
    }
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}
