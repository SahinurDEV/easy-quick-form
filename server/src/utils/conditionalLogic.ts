import {
  PAGE_BREAK_ELEMENT_TYPE,
  answersByElementId,
  getVisibleElementIds,
  isMissingAnswer,
  parseVisibilityRule,
} from '@form-builder/validation';
import type { FormElementsType } from '@form-builder/validation/types';
import AppError from './appError';

/** Elements that lay the form out and take no answer. */
const LAYOUT_TYPES = ['heading', 'description', PAGE_BREAK_ELEMENT_TYPE];

const isElement = (element: unknown): element is FormElementsType =>
  typeof element === 'object' &&
  element !== null &&
  typeof (element as FormElementsType).id === 'string';

/**
 * Checks the shape of an element's "show when" rule before a form is saved
 * and stores it without unknown fields. A rule that no longer fits the form
 * (its source was deleted or moved below it) is fine to save: such a rule is
 * ignored and the question is simply shown.
 */
export const prepareVisibility = (element: unknown): unknown => {
  if (typeof element !== 'object' || element === null) return element;
  const { visibility, ...rest } = element as Record<string, unknown>;
  // A page break only separates steps: it can't be required or conditional.
  if (rest.type === PAGE_BREAK_ELEMENT_TYPE)
    return { ...rest, required: false };
  if (visibility === undefined || visibility === null) return rest;

  const rule = parseVisibilityRule(visibility);
  if (!rule || typeof rest.id !== 'string')
    throw new AppError(
      'An element has an invalid visibility rule: it needs "match" ("all" or "any") and 1-10 conditions, each with a source element id, an operator and, where the operator takes one, a value',
      400,
    );

  return { ...rest, visibility: rule };
};

/**
 * Applies the form's conditional logic to a submitted response, with the same
 * evaluator the form page uses:
 *
 * - answers to questions that are hidden given the submitted answers are
 *   dropped (a client can't store an answer to a question it was not asked),
 * - every question that is visible and required must have an answer.
 *
 * Page breaks are not questions: whatever is submitted for one is dropped.
 * Other entries that name no element of the form are passed through
 * untouched.
 */
export const applyVisibility = (
  entries: unknown[],
  elements: unknown[],
): unknown[] => {
  const answers = answersByElementId(entries);
  const visible = getVisibleElementIds(elements, answers);
  const known = new Set(elements.filter(isElement).map(element => element.id));
  const pageBreaks = new Set(
    elements
      .filter(isElement)
      .filter(({ type }) => type === PAGE_BREAK_ELEMENT_TYPE)
      .map(({ id }) => id),
  );

  const unanswered = elements
    .filter(isElement)
    .filter(
      ({ id, required, type }) =>
        required === true &&
        !LAYOUT_TYPES.includes(type) &&
        visible.has(id) &&
        isMissingAnswer(answers.get(id)),
    );
  if (unanswered.length > 0)
    throw new AppError(
      'Please fill all required fields',
      400,
      { response: unanswered.map(({ id }) => `Element ${id} is required`) },
      'REQUIRED_FIELDS',
    );

  return entries.filter(entry => {
    const { elementId, elementType } = (entry ?? {}) as {
      elementId?: unknown;
      elementType?: unknown;
    };
    if (
      elementType === PAGE_BREAK_ELEMENT_TYPE ||
      (typeof elementId === 'string' && pageBreaks.has(elementId))
    )
      return false;
    return (
      typeof elementId !== 'string' ||
      !known.has(elementId) ||
      visible.has(elementId)
    );
  });
};
