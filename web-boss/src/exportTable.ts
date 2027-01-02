function cell(value: unknown) {
  return String(value ?? '').replace(/\r?\n/g, ' ');
}

function csvEscape(value: unknown) {
  return `"${cell(value).replace(/"/g, '""')}"`;
}

function download(filename: string, body: string, type: string) {
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [headers, ...rows].map((row) => row.map(csvEscape).join(';'));
  download(filename, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
}

export function downloadExcel(filename: string, headers: string[], rows: unknown[][]) {
  const xmlRows = [headers, ...rows].map((row) => (
    `<Row>${row.map((value) => `<Cell><Data ss:Type="String">${cell(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Data></Cell>`).join('')}</Row>`
  )).join('');
  const body = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Sheet1"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
  download(filename, body, 'application/vnd.ms-excel');
}
