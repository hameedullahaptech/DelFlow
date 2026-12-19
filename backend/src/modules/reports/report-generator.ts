/** Deterministic, dependency-free serializers for phase 4 report exports. */

export interface ReportRow {
  [key: string]: string | number | boolean | null;
}

function csvCell(value: string | number | boolean | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: ReportRow[]): Buffer {
  if (rows.length === 0) return Buffer.from('', 'utf8');
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.map((header) => csvCell(header)).join(','),
    ...rows.map((row) => headers.map((header) => csvCell(row[header] ?? null)).join(',')),
  ];
  return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8');
}

function pdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/** Minimal text PDF writer that avoids adding an unrequested rendering dependency. */
export function toPdf(title: string, rows: ReportRow[]): Buffer {
  const lines = [title, `Generated: ${new Date().toISOString()}`, `Rows: ${rows.length}`, ''];
  if (rows.length === 0) {
    lines.push('No report rows matched the selected filters.');
  } else {
    const headers = Object.keys(rows[0]!);
    lines.push(headers.join(' | ').slice(0, 110));
    for (const row of rows) {
      lines.push(
        headers
          .map((header) => `${header}=${String(row[header] ?? '-')}`)
          .join(' | ')
          .slice(0, 110),
      );
    }
  }

  const perPage = 58;
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }

  const totalObjects = 3 + pages.length * 2;
  const objects: string[] = new Array(totalObjects + 1);
  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj';
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj';

  const pageIds: number[] = [];
  pages.forEach((pageLines, index) => {
    const contentId = 4 + index * 2;
    const pageId = contentId + 1;
    const stream = [
      'BT',
      '/F1 10 Tf',
      '40 802 Td',
      '12 TL',
      ...pageLines.map((line) => `(${pdfText(line)}) Tj T*`),
      'ET',
    ].join('\n');
    objects[contentId] =
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj`;
    objects[pageId] =
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`;
    pageIds.push(pageId);
  });

  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj`;

  let output = '%PDF-1.4\n';
  const offsets: number[] = new Array(totalObjects + 1).fill(0);
  for (let id = 1; id <= totalObjects; id += 1) {
    offsets[id] = Buffer.byteLength(output, 'latin1');
    output += `${objects[id]}\n`;
  }

  const xrefOffset = Buffer.byteLength(output, 'latin1');
  const xref = ['xref', `0 ${totalObjects + 1}`, '0000000000 65535 f '];
  for (let id = 1; id <= totalObjects; id += 1) {
    xref.push(`${String(offsets[id]).padStart(10, '0')} 00000 n `);
  }
  output += `${xref.join('\n')}\ntrailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output, 'latin1');
}
