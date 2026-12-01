import { zipSync } from 'fflate';

export interface DownloadFile {
  blob: Blob;
  filename: string;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createJsonFile(data: unknown, filename: string): DownloadFile {
  const json = JSON.stringify(data, null, 2);
  return {
    blob: new Blob([json], { type: 'application/json;charset=utf-8' }),
    filename,
  };
}

export function createCsvFile(
  records: Array<Record<string, unknown>>,
  filename: string,
  emptyHeaders: string[] = [],
): DownloadFile {
  const headers = records.length ? [...new Set(records.flatMap(record => Object.keys(record)))] : emptyHeaders;
  const rows = records.map(record => headers.map(header => record[header]));
  const csv = [headers, ...rows]
    .map(row => row.map(value => {
      const cell = value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
      return `"${cell.replace(/"/g, '""')}"`;
    }).join(','))
    .join('\r\n');
  return {
    blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    filename,
  };
}

export type TabularExportFormat = 'csv' | 'xlsx' | 'pdf';

function exportValue(value: unknown): string {
  if (value && typeof value === 'object') return JSON.stringify(value);
  return String(value ?? '');
}

function getColumnName(index: number): string {
  let value = index + 1;
  let name = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, character => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[character] || character);
}

function createXlsxFile(
  records: Array<Record<string, unknown>>,
  baseFilename: string,
  emptyHeaders: string[],
): DownloadFile {
  const headers = records.length ? [...new Set(records.flatMap(record => Object.keys(record)))] : emptyHeaders;
  const rows = [headers, ...records.map(record => headers.map(header => record[header]))];
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = `${getColumnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${reference}"><v>${value}</v></c>`;
      if (typeof value === 'boolean') return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(exportValue(value))}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  const files = {
    '[Content_Types].xml': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    ),
    '_rels/.rels': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    ),
    'xl/workbook.xml': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="RecoverIQ Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>',
    ),
    'xl/worksheets/sheet1.xml': new TextEncoder().encode(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<sheetData>${sheetRows}</sheetData></worksheet>`,
    ),
  };
  const archive = zipSync(files);
  const bytes = new Uint8Array(archive);
  return {
    blob: new Blob([bytes.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename: `${baseFilename}.xlsx`,
  };
}

async function createPdfFile(
  records: Array<Record<string, unknown>>,
  baseFilename: string,
  emptyHeaders: string[],
  title: string,
): Promise<DownloadFile> {
  const headers = records.length ? [...new Set(records.flatMap(record => Object.keys(record)))] : emptyHeaders;
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');
  const document = new jsPDF({ orientation: headers.length > 7 ? 'landscape' : 'portrait' });
  document.setFontSize(14);
  document.text(title, 14, 16);
  document.setFontSize(8);
  document.text(`Generated ${new Date().toLocaleString()}`, 14, 21);
  autoTable(document, {
    head: [headers],
    body: records.map(record => headers.map(header => exportValue(record[header]))),
    startY: 26,
    styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [21, 38, 58] },
    margin: { left: 10, right: 10 },
  });
  return { blob: document.output('blob'), filename: `${baseFilename}.pdf` };
}

export async function createTabularExport(
  records: Array<Record<string, unknown>>,
  baseFilename: string,
  format: TabularExportFormat,
  emptyHeaders: string[] = [],
  title = 'RecoverIQ Export',
): Promise<DownloadFile> {
  if (format === 'csv') return createCsvFile(records, `${baseFilename}.csv`, emptyHeaders);
  if (format === 'xlsx') return createXlsxFile(records, baseFilename, emptyHeaders);
  return createPdfFile(records, baseFilename, emptyHeaders, title);
}

export type CurrentViewExporter = () => DownloadFile | Promise<DownloadFile>;

let currentViewExporter: CurrentViewExporter | null = null;

export function registerCurrentViewExporter(exporter: CurrentViewExporter): () => void {
  currentViewExporter = exporter;
  return () => {
    if (currentViewExporter === exporter) currentViewExporter = null;
  };
}

export function getCurrentViewExporter(): CurrentViewExporter | null {
  return currentViewExporter;
}

export function requiresCurrentViewExporter(pathname: string): boolean {
  return [
    '/cases',
    '/risk-analysis',
    '/agents',
    '/allocation',
    '/agent/worklist',
    '/territory',
    '/digital-campaigns',
    '/promises',
    '/analytics',
    '/reports',
    '/audit-logs',
  ].includes(pathname);
}
