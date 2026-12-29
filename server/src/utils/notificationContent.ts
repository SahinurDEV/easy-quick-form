/**
 * Turns a stored form response into the content of the owner notifications
 * (email and webhook). Questions and answers come from anonymous respondents,
 * so everything here is treated as untrusted text.
 */

export interface ResponseEntry {
  elementType?: string;
  question?: string;
  answer?: unknown;
}

const MAX_ANSWER_LENGTH = 2000;
const MAX_SUBJECT_LENGTH = 150;

const fromCodePoint = (code: number) =>
  Number.isFinite(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : '';

/**
 * Labels and rich-text answers are stored as HTML. Reduce them to plain text;
 * the result is still escaped before it is put into the HTML email, so markup
 * that survives this (or is produced by decoding entities) stays inert.
 */
export const htmlToText = (html: string) =>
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
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const truncate = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max)}…` : value;

export const questionToText = ({ question, elementType }: ResponseEntry) =>
  htmlToText(typeof question === 'string' ? question : '')
    .replace(/\s+/g, ' ')
    .trim() ||
  (typeof elementType === 'string' && elementType) ||
  'Question';

// Dates are stored as ISO timestamps without the respondent's time zone, so
// they are shown in UTC rather than guessing a local day.
const formatDate = (value: unknown) => {
  const date = new Date(value as string);
  if (
    (typeof value !== 'string' && !(value instanceof Date)) ||
    Number.isNaN(date.getTime())
  )
    return scalarToText(value);
  return date.toUTCString().replace('GMT', 'UTC');
};

const scalarToText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value) ?? '';
    } catch {
      return '';
    }
  }
  return String(value);
};

/** Plain-text version of an answer, mirroring how the app displays it. */
export const answerToText = ({ elementType, answer }: ResponseEntry) => {
  let text: string;

  if (answer === null || answer === undefined) text = '';
  else if (
    elementType === 'date-range' &&
    typeof answer === 'object' &&
    !Array.isArray(answer)
  ) {
    const { from, to } = answer as { from?: unknown; to?: unknown };
    text = [from, to]
      .filter(value => value !== null && value !== undefined)
      .map(formatDate)
      .join(' - ');
  } else if (elementType === 'date') text = formatDate(answer);
  else if (elementType === 'rich-text' && typeof answer === 'string')
    text = htmlToText(answer);
  else if (elementType === 'file-upload' && Array.isArray(answer))
    // Attached files: only their names. The owner downloads them in the app.
    text = answer
      .map(file =>
        typeof file?.name === 'string' ? file.name : scalarToText(file),
      )
      .join(', ');
  else if (Array.isArray(answer)) text = answer.map(scalarToText).join(', ');
  else text = scalarToText(answer);

  return truncate(text, MAX_ANSWER_LENGTH) || '-';
};

// Header values must be a single line (no CR/LF or other control characters).
const toSingleLine = (value: string) =>
  value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();

interface ResponseEmailInput {
  formName: string;
  entries: ResponseEntry[];
  submittedAt: Date;
  /** Link to the app, when the server knows its public URL. */
  appUrl?: string;
}

export const buildResponseEmail = ({
  formName,
  entries,
  submittedAt,
  appUrl,
}: ResponseEmailInput) => {
  const name = toSingleLine(formName) || 'Untitled form';
  const when = submittedAt.toUTCString().replace('GMT', 'UTC');
  const rows = entries.map(entry => ({
    question: questionToText(entry),
    answer: answerToText(entry),
  }));

  const subject = truncate(`New response: ${name}`, MAX_SUBJECT_LENGTH);

  const text = [
    `Your form "${name}" received a new response on ${when}.`,
    '',
    ...rows.flatMap(({ question, answer }) => [question, `  ${answer}`, '']),
    ...(appUrl ? [`View all responses: ${appUrl}`, ''] : []),
    'You get this email because response notifications are turned on for this form in Easy Quick Form.',
  ].join('\n');

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;">
<p>Your form <strong>${escapeHtml(name)}</strong> received a new response on ${escapeHtml(when)}.</p>
<table style="border-collapse:collapse;width:100%;max-width:640px;">
${rows
  .map(
    ({ question, answer }) =>
      `<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;"><div style="font-weight:bold;">${escapeHtml(question)}</div><div style="white-space:pre-wrap;">${escapeHtml(answer)}</div></td></tr>`,
  )
  .join('\n')}
</table>
${appUrl ? `<p><a href="${escapeHtml(appUrl)}">View all responses</a></p>` : ''}
<p style="font-size:13px;color:#6b7280;">You get this email because response notifications are turned on for this form in Easy Quick Form.</p>
</body>
</html>`;

  return { subject, text, html };
};
