import type {
  FormElementsType,
  VisibilityCondition,
  VisibilityOperator,
  VisibilityRule,
} from '../types.js';

// ---------------------------------------------------------------------------
// Conditional logic: "show this question when ..."
//
// One implementation for the builder, the public form and the server. The
// answers it reads are the ones a response carries (see `answersByElementId`):
// option labels for choice questions, text for numbers, an ISO date and time
// for dates. Rules name options by their id, so the options of the source
// question are used to translate between the two.
//
// This file depends on nothing, so the form page can load it on its own
// (`@form-builder/validation/logic`) without the schemas next to it.
// ---------------------------------------------------------------------------

export const VISIBILITY_MAX_CONDITIONS = 10;
export const VISIBILITY_VALUE_MAX_LENGTH = 200;

export type VisibilitySourceKind =
  'choice' | 'checklist' | 'boolean' | 'number' | 'text' | 'date';

const SOURCE_KINDS = new Map<string, VisibilitySourceKind>(
  Object.entries({
    'multi-choice': 'choice',
    dropdown: 'choice',
    combobox: 'choice',
    checklist: 'checklist',
    checkbox: 'boolean',
    switch: 'boolean',
    number: 'number',
    'single-line': 'text',
    'multi-line': 'text',
    'rich-text': 'text',
    date: 'date',
  }),
);

/** How a question of this type can be used in a rule; null when it can't. */
export const visibilitySourceKind = (
  type: unknown,
): VisibilitySourceKind | null =>
  typeof type === 'string' ? (SOURCE_KINDS.get(type) ?? null) : null;

/** What an operator is compared with. */
export type VisibilityValueKind =
  'none' | 'option' | 'options' | 'number' | 'text' | 'date';

export interface VisibilityOperatorInfo {
  operator: VisibilityOperator;
  label: string;
  value: VisibilityValueKind;
}

/** The operators each kind of source question offers, in menu order. */
export const VISIBILITY_OPERATORS: Record<
  VisibilitySourceKind,
  VisibilityOperatorInfo[]
> = {
  choice: [
    { operator: 'is', label: 'is', value: 'option' },
    { operator: 'is_not', label: 'is not', value: 'option' },
    { operator: 'is_any_of', label: 'is any of', value: 'options' },
  ],
  checklist: [{ operator: 'includes', label: 'includes', value: 'option' }],
  boolean: [
    { operator: 'is_checked', label: 'is checked', value: 'none' },
    { operator: 'is_not_checked', label: 'is not checked', value: 'none' },
  ],
  number: [
    { operator: 'eq', label: '=', value: 'number' },
    { operator: 'neq', label: '≠', value: 'number' },
    { operator: 'lt', label: '<', value: 'number' },
    { operator: 'lte', label: '≤', value: 'number' },
    { operator: 'gt', label: '>', value: 'number' },
    { operator: 'gte', label: '≥', value: 'number' },
  ],
  text: [
    { operator: 'is_empty', label: 'is empty', value: 'none' },
    { operator: 'is_not_empty', label: 'is not empty', value: 'none' },
    { operator: 'equals', label: 'equals', value: 'text' },
    { operator: 'contains', label: 'contains', value: 'text' },
  ],
  date: [
    { operator: 'before', label: 'is before', value: 'date' },
    { operator: 'after', label: 'is after', value: 'date' },
  ],
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ALL_OPERATORS = new Set<string>(
  Object.values(VISIBILITY_OPERATORS).flatMap(operators =>
    operators.map(({ operator }) => operator),
  ),
);

const isValue = (value: unknown): value is VisibilityCondition['value'] =>
  value === undefined ||
  (typeof value === 'string' && value.length <= VISIBILITY_VALUE_MAX_LENGTH) ||
  (typeof value === 'number' && Number.isFinite(value)) ||
  (Array.isArray(value) &&
    value.length <= 100 &&
    value.every(item => typeof item === 'string' && item.length <= 64));

/**
 * Reads a stored rule: `{ match, conditions: [{ source, operator, value? }] }`
 * with 1 to 10 conditions and nothing nested. Gives the rule with only the
 * fields it knows, or null for anything else.
 *
 * This is about the shape alone. Whether a rule still fits its form (the
 * source exists, comes earlier, has that option...) is a separate question,
 * answered by `visibilityRuleProblems`: a form with a rule that no longer
 * fits can be saved and simply shows the question.
 */
export const parseVisibilityRule = (input: unknown): VisibilityRule | null => {
  if (!isObject(input)) return null;
  const { match, conditions } = input;
  if (
    (match !== 'all' && match !== 'any') ||
    !Array.isArray(conditions) ||
    conditions.length < 1 ||
    conditions.length > VISIBILITY_MAX_CONDITIONS
  )
    return null;

  const parsed: VisibilityCondition[] = [];
  for (const condition of conditions) {
    if (!isObject(condition)) return null;
    const { source, operator } = condition;
    // A missing value may have been stored as null.
    const value = condition.value ?? undefined;
    if (
      typeof source !== 'string' ||
      source === '' ||
      source.length > 64 ||
      typeof operator !== 'string' ||
      !ALL_OPERATORS.has(operator) ||
      !isValue(value)
    )
      return null;
    parsed.push({
      source,
      operator: operator as VisibilityOperator,
      ...(value === undefined ? {} : { value }),
    });
  }
  return { match, conditions: parsed };
};

const idOf = (element: unknown): string | null =>
  isObject(element) && typeof element.id === 'string' ? element.id : null;

const optionsOf = (element: unknown): { label: string; value: string }[] =>
  isObject(element) && Array.isArray(element.options)
    ? element.options.filter(
        (option): option is { label: string; value: string } =>
          isObject(option) &&
          typeof option.label === 'string' &&
          typeof option.value === 'string',
      )
    : [];

/** The stored rule of an element, or null when it has none (or nonsense). */
export const visibilityRuleOf = (element: unknown): VisibilityRule | null =>
  isObject(element) ? parseVisibilityRule(element.visibility) : null;

/** True when the element carries something where its rule should be. */
const hasVisibility = (element: unknown) =>
  isObject(element) &&
  element.visibility !== undefined &&
  element.visibility !== null;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  ISO_DAY.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/**
 * Why a condition can't be used:
 * - `source-missing`: the question it reads was deleted,
 * - `source-later`: that question is not before this one any more,
 * - `source-type`: that question's type has no such operator,
 * - `option-missing`: the option it names was deleted,
 * - `incomplete`: the value to compare with is missing or of the wrong kind.
 */
export type VisibilityProblem =
  | 'source-missing'
  | 'source-later'
  | 'source-type'
  | 'option-missing'
  | 'incomplete';

const conditionProblem = (
  elements: readonly unknown[],
  index: number,
  { source, operator, value }: VisibilityCondition,
): VisibilityProblem | null => {
  const sourceIndex = elements.findIndex(element => idOf(element) === source);
  if (sourceIndex < 0) return 'source-missing';
  if (sourceIndex >= index) return 'source-later';

  const sourceElement = elements[sourceIndex] as FormElementsType;
  const kind = visibilitySourceKind(sourceElement.type);
  const info = kind
    ? VISIBILITY_OPERATORS[kind].find(item => item.operator === operator)
    : undefined;
  if (!info) return 'source-type';

  const optionIds = optionsOf(sourceElement).map(option => option.value);
  switch (info.value) {
    case 'none':
      return null;
    case 'option':
      if (typeof value !== 'string' || value === '') return 'incomplete';
      return optionIds.includes(value) ? null : 'option-missing';
    case 'options':
      if (!Array.isArray(value) || value.length === 0) return 'incomplete';
      // Still usable while at least one of its options exists.
      return value.some(id => optionIds.includes(id)) ? null : 'option-missing';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? null
        : 'incomplete';
    case 'text':
      return typeof value === 'string' && value.trim() !== ''
        ? null
        : 'incomplete';
    case 'date':
      return isDay(value) ? null : 'incomplete';
  }
};

/**
 * What is wrong with the rule of `elements[index]`: one entry per condition,
 * null for a condition that is fine. Empty for an element without a rule; a
 * rule that is not even well-formed gives `['incomplete']`.
 */
export const visibilityRuleProblems = (
  elements: readonly unknown[],
  index: number,
): (VisibilityProblem | null)[] => {
  const element = elements[index];
  if (!hasVisibility(element)) return [];
  const rule = visibilityRuleOf(element);
  if (!rule) return ['incomplete'];
  return rule.conditions.map(condition =>
    conditionProblem(elements, index, condition),
  );
};

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};

/** The text of an answer; rich text loses its markup. */
const textOf = (answer: unknown, type: string) => {
  if (typeof answer === 'number') return String(answer);
  if (typeof answer !== 'string') return '';
  const text =
    type === 'rich-text'
      ? answer
          .replace(/<[^>]*>/g, ' ')
          .replace(
            /&(?:nbsp|lt|gt|quot|#39|amp);/g,
            entity => HTML_ENTITIES[entity],
          )
      : answer;
  return text.replace(/\s+/g, ' ').trim();
};

const numberOf = (answer: unknown): number | null => {
  if (typeof answer === 'number')
    return Number.isFinite(answer) ? answer : null;
  if (typeof answer !== 'string' || answer.trim() === '') return null;
  const number = Number(answer);
  return Number.isFinite(number) ? number : null;
};

// The date picker answers with midnight in the respondent's own time zone,
// stored as a moment in UTC. Shifting it by just under 14 hours gives back
// the day that was picked for every zone from UTC-10 to UTC+13; in the few
// places beyond those the day is off by one.
const DAY_SHIFT_MS = (14 * 60 - 1) * 60 * 1000;

/** The calendar day (YYYY-MM-DD) of a date answer, or null. */
const dayOf = (answer: unknown): string | null => {
  if (isDay(answer)) return answer;
  const time =
    answer instanceof Date
      ? answer.getTime()
      : typeof answer === 'string' && answer !== ''
        ? Date.parse(answer)
        : NaN;
  if (Number.isNaN(time)) return null;
  const shifted = new Date(time + DAY_SHIFT_MS);
  return Number.isNaN(shifted.getTime())
    ? null
    : shifted.toISOString().slice(0, 10);
};

/** The ids of the options an answer (one label, or a list of them) names. */
const chosenOptionIds = (source: FormElementsType, answer: unknown) => {
  const labels = (Array.isArray(answer) ? answer : [answer]).filter(
    (label): label is string => typeof label === 'string',
  );
  return optionsOf(source)
    .filter(option => labels.includes(option.label))
    .map(option => option.value);
};

/** Whether a condition that has no problems holds for the given answer. */
const conditionHolds = (
  source: FormElementsType,
  { operator, value }: VisibilityCondition,
  answer: unknown,
): boolean => {
  switch (operator) {
    case 'is':
    case 'includes':
      return chosenOptionIds(source, answer).includes(value as string);
    case 'is_not':
      return !chosenOptionIds(source, answer).includes(value as string);
    case 'is_any_of':
      return chosenOptionIds(source, answer).some(id =>
        (value as string[]).includes(id),
      );
    case 'is_checked':
      return answer === true;
    case 'is_not_checked':
      return answer !== true;
    case 'eq':
      return numberOf(answer) === value;
    case 'neq':
      return numberOf(answer) !== value;
    case 'lt':
    case 'lte':
    case 'gt':
    case 'gte': {
      const number = numberOf(answer);
      if (number === null) return false;
      const limit = value as number;
      return operator === 'lt'
        ? number < limit
        : operator === 'lte'
          ? number <= limit
          : operator === 'gt'
            ? number > limit
            : number >= limit;
    }
    case 'is_empty':
      return textOf(answer, source.type) === '';
    case 'is_not_empty':
      return textOf(answer, source.type) !== '';
    case 'equals':
      return (
        textOf(answer, source.type).toLowerCase() ===
        textOf(value, 'text').toLowerCase()
      );
    case 'contains':
      return textOf(answer, source.type)
        .toLowerCase()
        .includes(textOf(value, 'text').toLowerCase());
    case 'before':
    case 'after': {
      const day = dayOf(answer);
      if (day === null) return false;
      return operator === 'before'
        ? day < (value as string)
        : day > (value as string);
    }
    default:
      return false;
  }
};

/** Answers by element id, the form a response carries them in. */
export type VisibilityAnswers = ReadonlyMap<string, unknown>;

/**
 * Reads the answers out of the entries of a response
 * (`{ elementId, answer }`). Entries without an element id are skipped; of
 * two entries for one element the first counts.
 */
export const answersByElementId = (
  entries: readonly unknown[],
): Map<string, unknown> => {
  const answers = new Map<string, unknown>();
  for (const entry of entries) {
    if (!isObject(entry) || typeof entry.elementId !== 'string') continue;
    if (!answers.has(entry.elementId))
      answers.set(entry.elementId, entry.answer);
  }
  return answers;
};

/**
 * The ids of the elements a respondent with these answers gets to see.
 *
 * - An element without a rule is visible.
 * - A rule with any problem (see `visibilityRuleProblems`) is ignored: the
 *   element is visible. A form never breaks over a rule.
 * - A condition on a question that is itself hidden does not hold, whatever
 *   it tests and whatever was answered there. So when B depends on A and C on
 *   B, hiding B hides C.
 * - Negative operators hold for a visible question that was left empty:
 *   "is not Red" and "≠ 5" are true before anything is picked or typed.
 */
export const getVisibleElementIds = (
  elements: readonly unknown[],
  answers: VisibilityAnswers,
): Set<string> => {
  const visible = new Set<string>();
  const seen = new Set<string>();

  elements.forEach((element, index) => {
    const id = idOf(element);
    // Of two elements with one id only the first can be told apart.
    if (id === null || seen.has(id)) return;
    seen.add(id);

    const rule = visibilityRuleOf(element);
    if (
      !rule ||
      visibilityRuleProblems(elements, index).some(problem => problem !== null)
    ) {
      visible.add(id);
      return;
    }

    const holds = (condition: VisibilityCondition) => {
      if (!visible.has(condition.source)) return false;
      const source = elements.find(
        item => idOf(item) === condition.source,
      ) as FormElementsType;
      return conditionHolds(source, condition, answers.get(condition.source));
    };
    if (
      rule.match === 'any'
        ? rule.conditions.some(holds)
        : rule.conditions.every(holds)
    )
      visible.add(id);
  });

  return visible;
};

/**
 * True for an answer that leaves a required question unanswered: nothing,
 * empty text, an empty list, or a box that was not ticked.
 */
export const isMissingAnswer = (answer: unknown) =>
  answer === null ||
  answer === undefined ||
  answer === '' ||
  answer === false ||
  (Array.isArray(answer) && answer.length === 0);
