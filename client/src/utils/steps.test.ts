import { describe, expect, it } from 'vitest';
import { PAGE_BREAK_ELEMENT_TYPE as SERVER_TYPE } from '@form-builder/validation';
import type { FormElementsType } from '@form-builder/validation/types';

import {
  PAGE_BREAK_ELEMENT_TYPE,
  isStepSkipped,
  splitIntoSteps,
} from './steps';

const element = (id: string, type = 'single-line'): FormElementsType => ({
  id,
  type,
  label: id,
  required: false,
});
const pageBreak = (id: string, label = ''): FormElementsType => ({
  id,
  type: 'page-break',
  label,
  required: false,
});
const shape = (elements: FormElementsType[]) =>
  splitIntoSteps(elements).map(step => [
    step.index,
    step.title,
    step.elements.map(({ id }) => id).join(' '),
  ]);

describe('steps of a form', () => {
  it('uses the element type of the server', () => {
    expect(PAGE_BREAK_ELEMENT_TYPE).toBe(SERVER_TYPE);
  });

  it('is one step without page breaks', () => {
    expect(shape([element('a'), element('b')])).toEqual([[0, '', 'a b']]);
    expect(shape([])).toEqual([]);
  });

  it('starts a new step at every page break, titled by its label', () => {
    expect(
      shape([
        element('a'),
        pageBreak('p1', '<p>Your <strong>address</strong></p>'),
        element('b'),
        element('c'),
        pageBreak('p2'),
        element('d'),
      ]),
    ).toEqual([
      [0, '', 'a'],
      [1, 'Your address', 'b c'],
      [2, '', 'd'],
    ]);
  });

  it('lets a leading page break title the first step', () => {
    expect(shape([pageBreak('p', 'Start'), element('a')])).toEqual([
      [0, 'Start', 'a'],
    ]);
  });

  it('leaves out steps without elements', () => {
    expect(
      shape([
        element('a'),
        pageBreak('p1', 'Empty'),
        pageBreak('p2', 'Second'),
        element('b'),
        pageBreak('p3', 'Nothing after'),
      ]),
    ).toEqual([
      [0, '', 'a'],
      [1, 'Second', 'b'],
    ]);
    expect(shape([pageBreak('p1'), pageBreak('p2')])).toEqual([]);
  });
});

describe('skipping steps', () => {
  const [step] = splitIntoSteps([
    element('intro', 'description'),
    element('q1'),
    element('q2'),
  ]);

  it('keeps a step while one of its questions is shown', () => {
    expect(isStepSkipped(step, new Set(['intro', 'q1', 'q2']))).toBe(false);
    expect(isStepSkipped(step, new Set(['q2']))).toBe(false);
  });

  it('skips a step whose questions are all hidden, whatever else it shows', () => {
    expect(isStepSkipped(step, new Set(['intro']))).toBe(true);
    expect(isStepSkipped(step, new Set())).toBe(true);
  });

  it('keeps a step that only informs, unless that is hidden too', () => {
    const [info] = splitIntoSteps([
      element('h', 'heading'),
      element('d', 'description'),
    ]);
    expect(isStepSkipped(info, new Set(['d']))).toBe(false);
    expect(isStepSkipped(info, new Set())).toBe(true);
  });
});
