export interface ResponseEntry {
  /** Id of the form element; missing on responses from before it was kept. */
  elementId?: string;
  elementType: string;
  question: string;
  answer: unknown;
}

export interface FormResponse {
  createdAt: string;
  response: ResponseEntry[];
}

const PAGE_BREAK_ELEMENT_TYPE = 'page-break';
const SUBMITTED_AT_HEADER = 'Submitted At';
const NUMERIC_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

const fromCodePoint = (code: number) =>
  Number.isFinite(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : '';

// Labels and rich-text answers are stored as HTML (see BubbleMenuEditor),
// so strip the tags for a spreadsheet-friendly plain-text value.
const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|ul|ol|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) =>
      fromCodePoint(parseInt(dec, 10)),
    )
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');

const questionToHeader = (question: string, elementType: string) => {
  const text = htmlToText(question ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || elementType || 'Question';
};

const richTextToText = (html: string) =>
  htmlToText(html)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const formatDateValue = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  return String(value);
};

const formatScalar = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return formatDateValue(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

type DateFormatter = (value: unknown) => string;

/** The words for a ticked and an unticked box. */
export interface AnswerTexts {
  yes: string;
  no: string;
}

// A CSV file is data for other programs: it is the same in every language.
const CSV_TEXTS: AnswerTexts = { yes: 'Yes', no: 'No' };

// Mirrors how ResponsesDialog renders each answer type.
const formatAnswer = (
  entry: ResponseEntry,
  formatDateValue: DateFormatter,
  texts: AnswerTexts,
): string => {
  const { elementType, answer } = entry;
  if (answer === null || answer === undefined) return '';

  if (
    elementType === 'date-range' &&
    typeof answer === 'object' &&
    !Array.isArray(answer) &&
    !(answer instanceof Date)
  ) {
    const range = answer as { from?: unknown; to?: unknown };
    return [formatDateValue(range.from), formatDateValue(range.to)]
      .filter(Boolean)
      .join(' - ');
  }
  if (elementType === 'date') return formatDateValue(answer);
  if (elementType === 'rich-text' && typeof answer === 'string')
    return richTextToText(answer);
  if (typeof answer === 'boolean') return answer ? texts.yes : texts.no;
  // Attached files: their names. The files themselves stay on the server.
  if (elementType === 'file-upload' && Array.isArray(answer))
    return answer
      .map(file =>
        typeof (file as { name?: unknown } | null)?.name === 'string'
          ? (file as { name: string }).name
          : formatScalar(file),
      )
      .join('; ');
  if (Array.isArray(answer))
    return answer.map(item => formatScalar(item)).join('; ');
  if (typeof answer === 'object') return JSON.stringify(answer);
  return String(answer);
};

export const escapeCsvField = (value: string): string => {
  // Neutralise spreadsheet formula injection: a cell starting with
  // =, +, - or @ would be executed as a formula by Excel/Sheets.
  // Pure numbers (e.g. a "-5" number answer) are left untouched.
  const safeValue =
    /^[=+\-@]/.test(value) && !NUMERIC_PATTERN.test(value.trim())
      ? `'${value}`
      : value;
  return /[",\r\n]/.test(safeValue)
    ? `"${safeValue.replace(/"/g, '""')}"`
    : safeValue;
};

export interface Column {
  id: string;
  header: string;
}

export interface ResponseTable {
  columns: Column[];
  rows: { submittedAt: string; cells: Map<string, string> }[];
}

/**
 * Lays responses out as a table: one column per form element (in the order
 * questions first appear) and one row per response, every answer as text.
 * `formatDate` changes how date answers are written (ISO by default), and
 * `texts` the words for a ticked box (English by default): the table on
 * screen passes those of the interface language.
 *
 * A response need not hold every question: questions hidden by conditional
 * logic are not part of it, and its row has an empty cell there. Answers are
 * therefore put in the column of their form element, so two questions with
 * the same wording stay apart even when one of them is missing; only entries
 * without an element id (older responses) are matched by their position.
 */
export function responsesToTable(
  responses: FormResponse[],
  formatDate: DateFormatter = formatDateValue,
  texts: AnswerTexts = CSV_TEXTS,
): ResponseTable {
  const columns: Column[] = [];
  const columnsByKey = new Map<string, Column[]>();
  const columnsByElement = new Map<string, Column>();
  const elementOfColumn = new Map<Column, string>();
  const rows: ResponseTable['rows'] = [];

  for (const response of responses ?? []) {
    const cells = new Map<string, string>();
    const occurrenceByKey = new Map<string, number>();
    const entries = Array.isArray(response.response) ? response.response : [];

    for (const entry of entries) {
      // A page break separates steps; it was never a question.
      if (entry.elementType === PAGE_BREAK_ELEMENT_TYPE) continue;
      const header = questionToHeader(entry.question, entry.elementType);
      const key = `${entry.elementType ?? ''}|${header}`;
      // The same question can occur twice in one form; the n-th
      // occurrence in a response maps to the n-th column for that key.
      const occurrence = occurrenceByKey.get(key) ?? 0;
      occurrenceByKey.set(key, occurrence + 1);

      let columnsForKey = columnsByKey.get(key);
      if (!columnsForKey) {
        columnsForKey = [];
        columnsByKey.set(key, columnsForKey);
      }
      const elementKey =
        typeof entry.elementId === 'string' && entry.elementId
          ? `${key}|${entry.elementId}`
          : null;

      let column = elementKey
        ? // The column of this element, or else one that older responses
          // made for the same question and no other element has taken.
          (columnsByElement.get(elementKey) ??
          columnsForKey.find(
            candidate =>
              !elementOfColumn.has(candidate) && !cells.has(candidate.id),
          ))
        : columnsForKey[occurrence];
      if (!column) {
        column = { id: `${key}#${columnsForKey.length}`, header };
        columnsForKey.push(column);
        columns.push(column);
      }
      if (elementKey && !elementOfColumn.has(column)) {
        columnsByElement.set(elementKey, column);
        elementOfColumn.set(column, elementKey);
      }
      cells.set(column.id, formatAnswer(entry, formatDate, texts));
    }

    rows.push({
      submittedAt: response.createdAt ? String(response.createdAt) : '',
      cells,
    });
  }

  return { columns, rows };
}

/**
 * Builds an RFC 4180 CSV string from the responses returned by
 * `GET /forms/:id/responses`: one column per form element (in the
 * order questions first appear, with a "Submitted At" column last)
 * and one row per response. Fields containing commas, quotes or
 * newlines are quoted, and embedded quotes are doubled.
 */
export function responsesToCsv(responses: FormResponse[]): string {
  const { columns, rows } = responsesToTable(responses);

  const lines = [
    [...columns.map(column => column.header), SUBMITTED_AT_HEADER]
      .map(escapeCsvField)
      .join(','),
    ...rows.map(row =>
      [
        ...columns.map(column => row.cells.get(column.id) ?? ''),
        row.submittedAt,
      ]
        .map(escapeCsvField)
        .join(','),
    ),
  ];

  return lines.join('\r\n');
}

export function downloadCsv(csv: string, filename: string): void {
  // The BOM makes Excel detect the file as UTF-8.
  const blob = new Blob([`\uFEFF${csv}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
