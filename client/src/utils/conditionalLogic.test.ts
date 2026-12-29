import { describe, expect, it } from 'vitest';
import type { FormElementsType } from '@form-builder/validation/types';

import {
  answerOf,
  canBeVisibilitySource,
  emptyFieldValue,
  isEmptyFieldValue,
  labelText,
  visibleElementIds,
} from './conditionalLogic';

const question = (
  id: string,
  type: string,
  extra: Partial<FormElementsType> = {},
): FormElementsType => ({ id, type, label: id, required: false, ...extra });

const options = [
  { label: 'Yes', value: 'opt-yes' },
  { label: 'No', value: 'opt-no' },
];
const whenYes = (source: string, operator: 'is' | 'includes' = 'is') => ({
  visibility: {
    match: 'all' as const,
    conditions: [{ source, operator, value: 'opt-yes' }],
  },
});

describe('answers of the form page', () => {
  it('turns the id a choice field holds into the label that is submitted', () => {
    for (const type of ['multi-choice', 'dropdown', 'combobox']) {
      expect(answerOf(question('q', type, { options }), 'opt-no')).toBe('No');
      expect(answerOf(question('q', type, { options }), '')).toBeNull();
      expect(answerOf(question('q', type, { options }), null)).toBeNull();
    }
  });

  it('leaves other values as they are', () => {
    expect(answerOf(question('q', 'checklist', { options }), ['Yes'])).toEqual([
      'Yes',
    ]);
    expect(answerOf(question('q', 'single-line'), 'hi')).toBe('hi');
    expect(answerOf(question('q', 'checkbox'), false)).toBe(false);
    expect(answerOf(question('q', 'number'), undefined)).toBeNull();
  });

  it('gives the ids of the files that finished uploading', () => {
    expect(
      answerOf(question('q', 'file-upload'), [
        { id: 'a'.repeat(32), name: 'a.pdf', size: 1, type: 'application/pdf' },
      ]),
    ).toEqual(['a'.repeat(32)]);
  });

  it('knows the untouched value of every field', () => {
    expect(emptyFieldValue('switch')).toBe(false);
    expect(emptyFieldValue('checkbox')).toBe(false);
    expect(emptyFieldValue('checklist')).toEqual([]);
    expect(emptyFieldValue('file-upload')).toEqual([]);
    expect(emptyFieldValue('single-line')).toBeNull();
    for (const type of ['switch', 'checklist', 'date', 'number'])
      expect(isEmptyFieldValue(emptyFieldValue(type))).toBe(true);
    expect(isEmptyFieldValue(undefined)).toBe(true);
    for (const value of ['', 'x', 0, true, ['x'], new Date()])
      expect(isEmptyFieldValue(value)).toBe(false);
  });
});

describe('visible elements of the form page', () => {
  it('evaluates rules on the values the fields hold', () => {
    const elements = [
      question('single', 'dropdown', { options }),
      question('many', 'checklist', { options }),
      question('a', 'single-line', whenYes('single')),
      question('b', 'single-line', whenYes('many', 'includes')),
    ];
    const visible = (values: Record<string, unknown>) =>
      [...visibleElementIds(elements, values)].join(' ');

    expect(visible({})).toBe('single many');
    // A single choice holds the option id, a checklist the labels.
    expect(visible({ single: 'opt-yes' })).toBe('single many a');
    expect(visible({ single: 'opt-no', many: ['No', 'Yes'] })).toBe(
      'single many b',
    );
  });

  it('reads a picked date', () => {
    const elements = [
      question('day', 'date'),
      question('late', 'single-line', {
        visibility: {
          match: 'all',
          conditions: [
            { source: 'day', operator: 'after', value: '2027-03-15' },
          ],
        },
      }),
    ];
    // The date picker gives midnight, local time.
    expect(
      visibleElementIds(elements, { day: new Date(2027, 2, 16) }).has('late'),
    ).toBe(true);
    expect(
      visibleElementIds(elements, { day: new Date(2027, 2, 15) }).has('late'),
    ).toBe(false);
  });
});

describe('builder helpers', () => {
  it('knows which questions a rule can read', () => {
    for (const type of [
      'single-line',
      'multi-line',
      'rich-text',
      'number',
      'checklist',
      'multi-choice',
      'dropdown',
      'combobox',
      'checkbox',
      'switch',
      'date',
    ])
      expect(canBeVisibilitySource(type), type).toBe(true);
    for (const type of [
      'heading',
      'description',
      'file-upload',
      'time',
      'date-range',
    ])
      expect(canBeVisibilitySource(type), type).toBe(false);
  });

  it('reads the text of a label', () => {
    expect(
      labelText('<p>Your <strong>name</strong>&nbsp;&amp; title</p>'),
    ).toBe('Your name & title');
    expect(labelText('')).toBe('');
  });
});
