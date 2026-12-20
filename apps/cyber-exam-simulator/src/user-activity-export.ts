import type { ActivityTable, ActivityTab } from './user-activity-tables';

function csvCell(value: string) {
  // Spreadsheet applications can execute cells that start with a formula marker.
  const safe = /^\s*[=+\-@]|^[\t\r]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function pdfReport(title: string, tables: ActivityTable[]) {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  document.setTitle(title);
  let page = document.addPage([612, 792]);
  let y = 745;
  function paragraph(value: string, size = 10, font = regular) {
    const printable = value.normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/[^\x20-\x7e]/g, '?');
    let line = '';
    const drawLine = () => {
      if (y < 45) { page = document.addPage([612, 792]); y = 745; }
      page.drawText(line.trim(), { x: 45, y, size, font });
      y -= size + 4;
      line = '';
    };
    for (const character of printable) {
      if (font.widthOfTextAtSize(line + character, size) > 522) drawLine();
      line += character;
    }
    if (line) drawLine();
  }
  paragraph(title, 18, bold);
  for (const table of tables) {
    y -= 12;
    paragraph(table.title, 14, bold);
    if (!table.rows.length) paragraph(table.empty ?? 'No records match these filters.');
    for (const row of table.rows) {
      paragraph(row.map((value, index) => table.headings[index] + ': ' + value).join(' | '));
      y -= 4;
    }
  }
  return document.save();
}

export async function downloadActivity(format: 'csv' | 'pdf', userId: string, tab: ActivityTab, tables: ActivityTable[]) {
  const title = 'User activity report - ' + tab;
  const blob = format === 'csv'
    ? new Blob(['\uFEFF', tables.flatMap(table => [[table.title], table.headings, ...table.rows, []])
      .map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
    : new Blob([new Uint8Array(await pdfReport(title, tables))], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'user-activity-' + userId + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
