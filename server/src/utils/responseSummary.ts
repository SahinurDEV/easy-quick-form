import type { PipelineStage, Types } from 'mongoose';
import { PAGE_BREAK_ELEMENT_TYPE } from '@form-builder/validation';
import type { FormElementsType } from '@form-builder/validation/types';
import FormResponse from '../models/formResponseModel';
import { htmlToText } from './notificationContent';

/**
 * A summary of all responses of one form, computed by MongoDB so the
 * responses themselves never have to be loaded: counts per option, number
 * statistics, date ranges, the latest text answers and responses per day.
 */

export const CHOICE_TYPES = [
  'multi-choice',
  'dropdown',
  'combobox',
  'checklist',
  'checkbox',
  'switch',
];
const BOOLEAN_TYPES = ['checkbox', 'switch'];
// Headings, descriptions and page breaks are not questions.
const LAYOUT_TYPES = ['heading', 'description', PAGE_BREAK_ELEMENT_TYPE];
const NUMBER_TYPES = ['number'];
const DATE_TYPES = ['date', 'date-range'];
const FILE_TYPES = ['file-upload'];
const NON_TEXT_TYPES = [
  ...CHOICE_TYPES,
  ...NUMBER_TYPES,
  ...DATE_TYPES,
  ...FILE_TYPES,
];

// Questions and answers come from anonymous respondents, so everything that
// could grow without bound is capped.
export const MAX_QUESTIONS = 100;
export const MAX_OPTIONS = 50;
export const LATEST_ANSWERS = 5;
const MAX_TEXT_LENGTH = 300;
const MAX_QUESTION_LENGTH = 300;
export const DAYS_IN_CHART = 30;

export type QuestionKind = 'choice' | 'number' | 'date' | 'text' | 'files';

export interface QuestionSummary {
  /** Stable within one summary; not meaningful otherwise. */
  key: string;
  elementId: string | null;
  type: string;
  kind: QuestionKind;
  /** Plain text. */
  question: string;
  /** False for a question that is no longer part of the form. */
  inForm: boolean;
  /** Responses in which the question was answered (not left empty). */
  answered: number;
  options?: { label: string; count: number }[];
  /** Distinct answers beyond the ones listed in `options`. */
  moreOptions?: number;
  numbers?: {
    count: number;
    min: number;
    max: number;
    average: number;
    median: number;
  } | null;
  dates?: { earliest: string; latest: string } | null;
  latest?: { answer: string; submittedAt: string }[];
  files?: { count: number; responses: number };
}

export interface ResponseSummary {
  total: number;
  firstResponseAt: string | null;
  lastResponseAt: string | null;
  timeZone: string;
  /** One entry per day, oldest first, ending today; days without responses included. */
  perDay: { date: string; count: number }[];
  questions: QuestionSummary[];
  /** True when the form has more distinct questions than are listed. */
  questionsTruncated: boolean;
}

const kindOf = (type: string): QuestionKind =>
  CHOICE_TYPES.includes(type)
    ? 'choice'
    : NUMBER_TYPES.includes(type)
      ? 'number'
      : DATE_TYPES.includes(type)
        ? 'date'
        : FILE_TYPES.includes(type)
          ? 'files'
          : 'text';

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max)}…` : value;

const questionText = (question: unknown, type: string) =>
  clip(
    htmlToText(typeof question === 'string' ? question : '')
      .replace(/\s+/g, ' ')
      .trim() ||
      type ||
      'Question',
    MAX_QUESTION_LENGTH,
  );

export const isValidTimeZone = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64)
    return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** The calendar days (YYYY-MM-DD) of the chart in the given zone, oldest first. */
export const chartDays = (timeZone: string, now = new Date()) => {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number);

  return Array.from({ length: DAYS_IN_CHART }, (_unused, index) =>
    new Date(Date.UTC(year, month - 1, day - (DAYS_IN_CHART - 1 - index)))
      .toISOString()
      .slice(0, 10),
  );
};

const answerableElements = (elements: unknown[]) =>
  elements.filter(
    (element): element is FormElementsType =>
      typeof element === 'object' &&
      element !== null &&
      typeof (element as FormElementsType).id === 'string' &&
      typeof (element as FormElementsType).type === 'string' &&
      !LAYOUT_TYPES.includes((element as FormElementsType).type),
  );

/**
 * The stages every per-question pipeline starts with: one document per
 * answer, with the `key` its question is grouped by.
 *
 * Answers are grouped by the id of their form element, so a question keeps
 * its statistics when its wording changes. Responses stored before element
 * ids were recorded have none: those are matched to a current element with
 * the same type and wording, and otherwise grouped by type and wording, the
 * way the CSV export builds its columns.
 */
const answerStages = (
  formId: Types.ObjectId,
  elements: FormElementsType[],
): PipelineStage[] => {
  const wordings = new Map<string, string | null>();
  for (const { id, type, label } of elements) {
    const wording = `${type}|${typeof label === 'string' ? label : ''}`;
    // Two elements with the same type and wording: can't tell which one an
    // old answer belonged to.
    wordings.set(wording, wordings.has(wording) ? null : id);
  }
  const known = [...wordings].filter(
    (entry): entry is [string, string] => entry[1] !== null,
  );

  const type = { $ifNull: ['$response.elementType', ''] };
  const wording = {
    $concat: [type, '|', { $ifNull: ['$response.question', ''] }],
  };
  const knownIndex = {
    $indexOfArray: [{ $literal: known.map(([text]) => text) }, wording],
  };

  return [
    { $match: { form: formId } },
    { $project: { createdAt: 1, response: 1 } },
    { $unwind: { path: '$response', includeArrayIndex: 'position' } },
    // Never stored by this server; left out all the same.
    { $match: { 'response.elementType': { $ne: PAGE_BREAK_ELEMENT_TYPE } } },
    {
      $project: {
        createdAt: 1,
        position: 1,
        type,
        question: '$response.question',
        answer: '$response.answer',
        key: {
          $cond: [
            { $gt: [{ $ifNull: ['$response.elementId', ''] }, ''] },
            { $concat: ['id:', '$response.elementId'] },
            {
              $cond: [
                { $gte: [knownIndex, 0] },
                {
                  $concat: [
                    'id:',
                    {
                      $arrayElemAt: [
                        { $literal: known.map(([, id]) => id) },
                        knownIndex,
                      ],
                    },
                  ],
                },
                { $concat: ['q:', wording] },
              ],
            },
          ],
        },
      },
    },
  ];
};

const isAnswered = {
  $not: [
    {
      $in: [{ $ifNull: ['$answer', null] }, { $literal: [null, '', []] }],
    },
  ],
};

const groupId = { key: '$key', type: '$type' };
type GroupId = { key: string; type: string };
const idOf = ({ key, type }: GroupId) => `${type}\u0000${key}`;

interface QuestionRow {
  _id: GroupId;
  question?: string;
  answered: number;
  position: number;
}

const questionsPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  {
    $group: {
      _id: groupId,
      // The latest wording.
      question: {
        $top: { sortBy: { createdAt: -1 }, output: '$question' },
      },
      answered: { $sum: { $cond: [isAnswered, 1, 0] } },
      position: { $min: '$position' },
      lastSeen: { $max: '$createdAt' },
    },
  },
  { $sort: { lastSeen: -1, position: 1, '_id.key': 1 } },
  { $limit: MAX_QUESTIONS + 1 },
];

interface ChoiceRow {
  _id: GroupId;
  options: { label: string; count: number }[];
  distinct: number;
}

const choicesPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  { $match: { type: { $in: CHOICE_TYPES } } },
  {
    $project: {
      key: 1,
      type: 1,
      labels: {
        $switch: {
          branches: [
            {
              case: { $in: ['$type', BOOLEAN_TYPES] },
              then: {
                $cond: [
                  { $eq: [{ $type: '$answer' }, 'bool'] },
                  [{ $cond: ['$answer', 'Yes', 'No'] }],
                  [],
                ],
              },
            },
            {
              // A checklist stores the labels that were ticked, each once.
              case: { $isArray: '$answer' },
              then: {
                $setUnion: [
                  {
                    $filter: {
                      input: '$answer',
                      cond: {
                        $and: [
                          { $eq: [{ $type: '$$this' }, 'string'] },
                          { $ne: ['$$this', ''] },
                        ],
                      },
                    },
                  },
                ],
              },
            },
            {
              case: {
                $and: [
                  { $eq: [{ $type: '$answer' }, 'string'] },
                  { $ne: ['$answer', ''] },
                ],
              },
              then: ['$answer'],
            },
          ],
          default: [],
        },
      },
    },
  },
  { $unwind: '$labels' },
  {
    $group: {
      _id: { key: '$key', type: '$type', label: '$labels' },
      count: { $sum: 1 },
    },
  },
  { $sort: { count: -1, '_id.label': 1 } },
  {
    $group: {
      _id: { key: '$_id.key', type: '$_id.type' },
      options: {
        $firstN: {
          n: MAX_OPTIONS,
          input: { label: '$_id.label', count: '$count' },
        },
      },
      distinct: { $sum: 1 },
    },
  },
];

// Number answers arrive as text ("42") or as numbers; anything else is ignored.
const numberStages: PipelineStage[] = [
  { $match: { type: { $in: NUMBER_TYPES } } },
  {
    $project: {
      key: 1,
      type: 1,
      value: {
        $convert: {
          input: {
            $cond: [
              { $eq: [{ $type: '$answer' }, 'string'] },
              { $trim: { input: '$answer' } },
              {
                $cond: [{ $isNumber: '$answer' }, '$answer', null],
              },
            ],
          },
          to: 'double',
          onError: null,
          onNull: null,
        },
      },
    },
  },
  // Also drops NaN and the infinities.
  {
    $match: { value: { $gte: -Number.MAX_VALUE, $lte: Number.MAX_VALUE } },
  },
];

interface NumberRow {
  _id: GroupId;
  count: number;
  min: number;
  max: number;
  average: number;
}

const numbersPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  ...numberStages,
  {
    $group: {
      _id: groupId,
      count: { $sum: 1 },
      min: { $min: '$value' },
      max: { $max: '$value' },
      average: { $avg: '$value' },
    },
  },
];

/**
 * The exact median of one question: the middle value of the sorted answers,
 * or the mean of the two middle ones. Sorting and skipping happen in the
 * database, so only one or two numbers come back however many there are.
 */
const medianOf = async (
  base: PipelineStage[],
  { key, type }: GroupId,
  count: number,
) => {
  const middle = await FormResponse.aggregate<{ value: number }>([
    ...base,
    { $match: { key, type } },
    ...numberStages,
    { $sort: { value: 1 } },
    { $skip: Math.floor((count - 1) / 2) },
    { $limit: count % 2 === 0 ? 2 : 1 },
  ]).allowDiskUse(true);
  if (middle.length === 0) return null;

  return middle.reduce((sum, { value }) => sum + value, 0) / middle.length;
};

interface DateRow {
  _id: GroupId;
  earliest: Date | null;
  latest: Date | null;
}

const toDate = (input: unknown) => ({
  $convert: { input, to: 'date', onError: null, onNull: null },
});

const datesPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  { $match: { type: { $in: DATE_TYPES } } },
  {
    $project: {
      key: 1,
      type: 1,
      // A date is one moment; a date range has a start and maybe an end.
      from: {
        $cond: [
          { $eq: [{ $type: '$answer' }, 'object'] },
          toDate('$answer.from'),
          toDate('$answer'),
        ],
      },
      to: {
        $cond: [
          { $eq: [{ $type: '$answer' }, 'object'] },
          toDate('$answer.to'),
          null,
        ],
      },
    },
  },
  {
    $group: {
      _id: groupId,
      earliest: { $min: '$from' },
      latestFrom: { $max: '$from' },
      latestTo: { $max: '$to' },
    },
  },
  {
    $project: {
      earliest: 1,
      latest: { $max: ['$latestFrom', '$latestTo'] },
    },
  },
];

interface TextRow {
  _id: GroupId;
  latest: { answer: string; submittedAt: Date }[];
}

const textsPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  {
    $match: {
      type: { $nin: NON_TEXT_TYPES },
      answer: { $type: 'string', $ne: '' },
    },
  },
  {
    $group: {
      _id: groupId,
      latest: {
        $topN: {
          n: LATEST_ANSWERS,
          sortBy: { createdAt: -1 },
          // Rich text can be long; enough is kept to show a few lines.
          output: {
            answer: { $substrCP: ['$answer', 0, MAX_TEXT_LENGTH * 10] },
            submittedAt: '$createdAt',
          },
        },
      },
    },
  },
];

interface FileRow {
  _id: GroupId;
  count: number;
  responses: number;
}

const filesPipeline = (base: PipelineStage[]): PipelineStage[] => [
  ...base,
  { $match: { type: { $in: FILE_TYPES } } },
  {
    $project: {
      key: 1,
      type: 1,
      files: { $cond: [{ $isArray: '$answer' }, { $size: '$answer' }, 0] },
    },
  },
  {
    $group: {
      _id: groupId,
      count: { $sum: '$files' },
      responses: { $sum: { $cond: [{ $gt: ['$files', 0] }, 1, 0] } },
    },
  },
];

const byId = <Row extends { _id: GroupId }>(rows: Row[]) =>
  new Map(rows.map(row => [idOf(row._id), row]));

/** The options of a choice question: the form's own first, in form order. */
const mergeOptions = (
  element: FormElementsType | undefined,
  type: string,
  counted: { label: string; count: number }[],
) => {
  const counts = new Map(counted.map(({ label, count }) => [label, count]));
  const labels = BOOLEAN_TYPES.includes(type)
    ? ['Yes', 'No']
    : (element?.options ?? [])
        .map(option => option?.label)
        .filter((label): label is string => typeof label === 'string');

  const ordered = [...new Set(labels)].map(label => ({
    label,
    count: counts.get(label) ?? 0,
  }));
  const known = new Set(labels);
  // Answers that are not (or no longer) an option of the form.
  const others = counted.filter(({ label }) => !known.has(label));
  const all = [...ordered, ...others];

  return {
    options: all.slice(0, MAX_OPTIONS).map(({ label, count }) => ({
      label: clip(label, MAX_TEXT_LENGTH),
      count,
    })),
    cut: Math.max(0, all.length - MAX_OPTIONS),
  };
};

export async function summarizeResponses(
  form: { _id: Types.ObjectId; elements: unknown[] },
  timeZone = 'UTC',
  now = new Date(),
): Promise<ResponseSummary> {
  const elements = answerableElements(form.elements ?? []);
  const base = answerStages(form._id, elements);
  const days = chartDays(timeZone, now);
  const run = <Row>(pipeline: PipelineStage[]) =>
    FormResponse.aggregate<Row>(pipeline).allowDiskUse(true);

  const [
    total,
    range,
    perDayRows,
    questionRows,
    choiceRows,
    numberRows,
    dateRows,
    textRows,
    fileRows,
  ] = await Promise.all([
    FormResponse.countDocuments({ form: form._id }),
    run<{ first: Date; last: Date }>([
      { $match: { form: form._id } },
      {
        $group: {
          _id: null,
          first: { $min: '$createdAt' },
          last: { $max: '$createdAt' },
        },
      },
    ]),
    run<{ _id: string; count: number }>([
      { $match: { form: form._id } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$createdAt',
              timezone: timeZone,
            },
          },
          count: { $sum: 1 },
        },
      },
      { $match: { _id: { $gte: days[0] } } },
    ]),
    run<QuestionRow>(questionsPipeline(base)),
    run<ChoiceRow>(choicesPipeline(base)),
    run<NumberRow>(numbersPipeline(base)),
    run<DateRow>(datesPipeline(base)),
    run<TextRow>(textsPipeline(base)),
    run<FileRow>(filesPipeline(base)),
  ]);

  const choices = byId(choiceRows);
  const numbers = byId(numberRows);
  const dates = byId(dateRows);
  const texts = byId(textRows);
  const files = byId(fileRows);
  const medians = new Map(
    await Promise.all(
      numberRows.map(
        async row =>
          [idOf(row._id), await medianOf(base, row._id, row.count)] as const,
      ),
    ),
  );

  // Questions of the form first, in form order; then the ones that were
  // removed from it, in the order they used to be asked.
  const elementOrder = new Map(
    elements.map((element, index) => [`id:${element.id}`, index]),
  );
  const elementByKey = new Map(
    elements.map(element => [`id:${element.id}`, element]),
  );
  const listed = questionRows.slice(0, MAX_QUESTIONS).sort((a, b) => {
    const orderA = elementOrder.get(a._id.key) ?? Infinity;
    const orderB = elementOrder.get(b._id.key) ?? Infinity;
    if (orderA !== orderB) return orderA - orderB;
    return a.position - b.position || idOf(a._id).localeCompare(idOf(b._id));
  });

  const questions = listed.map((row): QuestionSummary => {
    const { key, type } = row._id;
    const id = idOf(row._id);
    const kind = kindOf(type);
    // The element only counts as "this question" while its type is the same.
    const element =
      elementByKey.get(key)?.type === type ? elementByKey.get(key) : undefined;

    const question: QuestionSummary = {
      key: id,
      elementId: key.startsWith('id:') ? key.slice(3) : null,
      type,
      kind,
      question: questionText(element?.label ?? row.question, type),
      inForm: Boolean(element),
      answered: row.answered,
    };

    if (kind === 'choice') {
      const counted = choices.get(id);
      const { options, cut } = mergeOptions(
        element,
        type,
        counted?.options ?? [],
      );
      question.options = options;
      // Left out here, plus the ones the database already left out.
      question.moreOptions =
        cut + ((counted?.distinct ?? 0) - (counted?.options.length ?? 0));
    } else if (kind === 'number') {
      const stats = numbers.get(id);
      const median = medians.get(id);
      question.numbers =
        stats && median !== null && median !== undefined
          ? {
              count: stats.count,
              min: stats.min,
              max: stats.max,
              average: stats.average,
              median,
            }
          : null;
    } else if (kind === 'date') {
      const span = dates.get(id);
      question.dates =
        span?.earliest && span.latest
          ? {
              earliest: span.earliest.toISOString(),
              latest: span.latest.toISOString(),
            }
          : null;
    } else if (kind === 'files') {
      const stats = files.get(id);
      question.files = {
        count: stats?.count ?? 0,
        responses: stats?.responses ?? 0,
      };
    } else {
      question.latest = (texts.get(id)?.latest ?? []).map(entry => ({
        answer: clip(
          type === 'rich-text' ? htmlToText(entry.answer) : entry.answer.trim(),
          MAX_TEXT_LENGTH,
        ),
        submittedAt: entry.submittedAt.toISOString(),
      }));
    }

    return question;
  });

  const perDay = new Map(perDayRows.map(row => [row._id, row.count]));

  return {
    total,
    firstResponseAt: range[0]?.first?.toISOString() ?? null,
    lastResponseAt: range[0]?.last?.toISOString() ?? null,
    timeZone,
    perDay: days.map(date => ({ date, count: perDay.get(date) ?? 0 })),
    questions,
    questionsTruncated: questionRows.length > MAX_QUESTIONS,
  };
}
