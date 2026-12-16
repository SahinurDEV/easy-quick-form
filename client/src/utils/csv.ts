import { format } from 'date-fns';

export type CsvResponseItem = {
  elementType: string;
  question: string;
  answer: unknown;
  _id: string;
};

export type CsvFormResponse = {
  createdAt: string;
  response: CsvResponseItem[];
  _id: string;
};

const FORMULA_PREFIX_RE = /^[=+@\t\r]|^-(?!\d+(?:\.\d+)?$)/;
const CSV_NEEDS_QUOTES_RE = /[",\n\r]/;

/**
 * Strip HTML tags from rich-text questions/answers and decode common entities
 * so spreadsheet headers and cells stay human-readable.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Escape a single CSV cell per RFC 4180 and neutralize spreadsheet formula
 * injection (`=`, `+`, `@`, tab, CR, or non-numeric `-` prefixes).
 */
export function escapeCsvCell(value: unknown): string {
  let text = value == null ? '' : String(value);

  if (FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`;
  }

  if (CSV_NEEDS_QUOTES_RE.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function formatDateSafe(value: unknown, pattern: string): string {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return value == null ? '' : String(value);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return format(date, pattern);
}

/**
 * Format a single form response answer into a plain-text cell value.
 */
export function formatAnswerForCsv(
  elementType: string,
  answer: unknown,
): string {
  if (answer === undefined || answer === null) {
    return '';
  }

  if (elementType === 'checklist') {
    return Array.isArray(answer) ? answer.join(', ') : String(answer);
  }

  if (elementType === 'date') {
    return formatDateSafe(answer, 'PPP');
  }

  if (elementType === 'date-range' && typeof answer === 'object') {
    const range = answer as { from?: unknown; to?: unknown };
    const fromText = formatDateSafe(range.from, 'LLL dd, y');
    return range.to
      ? `${fromText} - ${formatDateSafe(range.to, 'LLL dd, y')}`
      : fromText;
  }

  if (elementType === 'rich-text') {
    return stripHtml(String(answer));
  }

  if (elementType === 'switch' || elementType === 'checkbox') {
    return answer ? 'Yes' : 'No';
  }

  if (Array.isArray(answer)) {
    return answer.join(', ');
  }

  if (typeof answer === 'object') {
    return JSON.stringify(answer);
  }

  return String(answer);
}

/**
 * Convert an array of form responses into an RFC 4180 CSV string with a
 * `Submitted At` column followed by one column per form question.
 */
export function responsesToCsv(responses: CsvFormResponse[]): string {
  const columns: string[] = [];
  const columnSet = new Set<string>();

  for (const entry of responses) {
    for (const item of entry.response) {
      const label = stripHtml(item.question) || 'Untitled Question';
      if (!columnSet.has(label)) {
        columnSet.add(label);
        columns.push(label);
      }
    }
  }

  const headerRow = ['Submitted At', ...columns].map(escapeCsvCell).join(',');

  const dataRows = responses.map(entry => {
    const submittedDate = new Date(entry.createdAt);
    const submittedAt = Number.isNaN(submittedDate.getTime())
      ? entry.createdAt
      : submittedDate.toISOString();

    const answerByQuestion = new Map<string, string>();
    for (const item of entry.response) {
      const label = stripHtml(item.question) || 'Untitled Question';
      answerByQuestion.set(
        label,
        formatAnswerForCsv(item.elementType, item.answer),
      );
    }

    const cells = [
      submittedAt,
      ...columns.map(col => answerByQuestion.get(col) ?? ''),
    ];
    return cells.map(escapeCsvCell).join(',');
  });

  return [headerRow, ...dataRows].join('\r\n');
}

/**
 * Trigger a browser download of a UTF-8 CSV file (with BOM for Excel).
 */
export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
