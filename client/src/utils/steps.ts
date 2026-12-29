import type { FormElementsType } from '@form-builder/validation/types';

import { labelText } from './conditionalLogic';

/**
 * Client-side copy of the server's constant (see `packages/validation`);
 * `steps.test.ts` fails if the two drift apart.
 */
export const PAGE_BREAK_ELEMENT_TYPE = 'page-break';

export interface FormStep {
  /** Position among the steps of the form, from 0. */
  index: number;
  /** Plain text; empty when the page break has no title. */
  title: string;
  /** The elements of the step, without page breaks. */
  elements: FormElementsType[];
}

/**
 * Splits the elements of a form at its page breaks. The elements before the
 * first page break are the first step; the label of a page break is the title
 * of the step it starts. A step without any element (two page breaks in a
 * row, or one at the very end) is left out. A form without page breaks is
 * one step.
 */
export const splitIntoSteps = (elements: FormElementsType[]): FormStep[] => {
  const steps: Omit<FormStep, 'index'>[] = [{ title: '', elements: [] }];
  for (const element of elements) {
    if (element.type === PAGE_BREAK_ELEMENT_TYPE)
      steps.push({ title: labelText(element.label), elements: [] });
    else steps[steps.length - 1].elements.push(element);
  }
  return steps
    .filter(step => step.elements.length > 0)
    .map((step, index) => ({ ...step, index }));
};

const LAYOUT_TYPES = ['heading', 'description'];

/**
 * A step is skipped when conditional logic leaves nothing to do on it:
 * nothing of it is shown, or it has questions and every one of them is
 * hidden. A step that only informs (headings and descriptions) is shown.
 */
export const isStepSkipped = (
  step: FormStep,
  visibleIds: ReadonlySet<string>,
) => {
  const questions = step.elements.filter(
    ({ type }) => !LAYOUT_TYPES.includes(type),
  );
  return questions.length > 0
    ? !questions.some(({ id }) => visibleIds.has(id))
    : !step.elements.some(({ id }) => visibleIds.has(id));
};
