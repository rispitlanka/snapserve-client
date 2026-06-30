type ReportPrintColumn = {
  header: string;
  align?: 'left' | 'right' | 'center';
};

type ReportPrintSection = {
  title: string;
  columns: ReportPrintColumn[];
  rows: string[][];
};

type ReportPrintOptions = {
  title: string;
  subtitle?: string;
  columns?: ReportPrintColumn[];
  rows?: string[][];
  sections?: ReportPrintSection[];
  footerNote?: string;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const buildReportTableHtml = (
  columns: ReportPrintColumn[],
  rows: string[][],
): string => {
  const headerCells = columns
    .map(
      (col) =>
        `<th style="text-align:${col.align ?? 'left'};padding:8px 10px;border:1px solid #ddd;background:#f5f5f5;font-size:12px;">${escapeHtml(col.header)}</th>`,
    )
    .join('');

  const bodyRows = rows
    .map((row) => {
      const cells = row
        .map((cell, index) => {
          const align = columns[index]?.align ?? 'left';
          return `<td style="text-align:${align};padding:8px 10px;border:1px solid #ddd;font-size:12px;">${escapeHtml(cell)}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  return `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`;
};

export const buildReportPrintHtml = ({
  title,
  subtitle,
  columns,
  rows,
  sections,
  footerNote,
}: ReportPrintOptions): string => {
  const resolvedSections =
    sections ??
    (columns && rows
      ? [
          {
            title: '',
            columns,
            rows,
          },
        ]
      : []);

  const tablesBlock = resolvedSections
    .map((section) => {
      const titleBlock = section.title
        ? `<h2 style="margin:20px 0 8px;font-size:16px;">${escapeHtml(section.title)}</h2>`
        : '';
      return `${titleBlock}${buildReportTableHtml(section.columns, section.rows)}`;
    })
    .join('');

  const subtitleBlock = subtitle
    ? `<p style="margin:0 0 12px;color:#555;font-size:13px;">${escapeHtml(subtitle)}</p>`
    : '';

  const footerBlock = footerNote
    ? `<p style="margin:16px 0 0;color:#777;font-size:11px;">${escapeHtml(footerNote)}</p>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @media print { body { margin: 12mm; } }
    body { font-family: system-ui, -apple-system, sans-serif; color: #111; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  </style>
</head>
<body>
  <h1 style="margin:0 0 8px;font-size:20px;">${escapeHtml(title)}</h1>
  ${subtitleBlock}
  ${tablesBlock}
  ${footerBlock}
</body>
</html>`;
};
