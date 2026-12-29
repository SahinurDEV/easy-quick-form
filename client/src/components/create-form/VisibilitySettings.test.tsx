import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormElementsType } from '@form-builder/validation/types';

import VisibilitySettings from './VisibilitySettings';
import FormPreview from './FormPreview';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';

// Radix measures checkboxes and scrolls its select menus; jsdom cannot.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;

const store = () => useFormPlaygroundStore.getState();
const element = (id: string) =>
  store().formElements.find(item => item.id === id)!;

const question = (
  id: string,
  type: string,
  extra: Partial<FormElementsType> = {},
): FormElementsType => ({
  id,
  type,
  label: `<p>${id} <strong>question</strong></p>`,
  required: false,
  ...extra,
});

const colours = [
  { label: 'Red', value: 'opt-red' },
  { label: 'Green', value: 'opt-green' },
  { label: 'Blue', value: 'opt-blue' },
];

const elements = (): FormElementsType[] => [
  question('title', 'heading'),
  question('colour', 'dropdown', { options: colours }),
  question('age', 'number'),
  question('upload', 'file-upload'),
  question('agree', 'checkbox'),
  question('target', 'single-line'),
  question('after', 'single-line'),
];

function Settings({ id }: { id: string }) {
  const formElement = useFormPlaygroundStore(state =>
    state.formElements.find(item => item.id === id),
  );
  return formElement ? <VisibilitySettings formElement={formElement} /> : null;
}

const renderSettings = (id = 'target') => render(<Settings id={id} />);

/** Picks an item of one of the (Radix) selects, with the keyboard. */
const choose = (select: string, option: string) => {
  fireEvent.keyDown(screen.getByRole('combobox', { name: select }), {
    key: 'ArrowDown',
  });
  fireEvent.keyDown(screen.getByRole('option', { name: option }), {
    key: 'Enter',
  });
};

beforeEach(() => {
  store().setFormElements(elements());
});

afterEach(() => {
  cleanup();
});

describe('conditional logic in the builder', () => {
  it('offers no rule to an element with nothing above to depend on', () => {
    renderSettings('title');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    cleanup();

    // Only a heading above: still nothing to read.
    renderSettings('colour');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('starts a rule on the nearest question above', () => {
    renderSettings();

    fireEvent.click(
      screen.getByRole('button', { name: 'Add a condition to show this' }),
    );

    expect(element('target').visibility).toEqual({
      match: 'all',
      conditions: [{ source: 'agree', operator: 'is_checked' }],
    });
    expect(screen.getByText('Show this question when')).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Condition 1: question' }),
    ).toHaveTextContent('5. agree question');
    // A complete rule: nothing is flagged.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('lists only earlier questions that can be read, by their text', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [{ source: 'agree', operator: 'is_checked' }],
    });
    renderSettings();

    fireEvent.keyDown(
      screen.getByRole('combobox', { name: 'Condition 1: question' }),
      { key: 'ArrowDown' },
    );

    // No heading, no file upload, not itself, nothing below.
    expect(
      screen.getAllByRole('option').map(option => option.textContent),
    ).toEqual(['2. colour question', '3. age question', '5. agree question']);
  });

  it('offers the operators of the source type and stores options by id', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [{ source: 'agree', operator: 'is_checked' }],
    });
    renderSettings();

    choose('Condition 1: question', '2. colour question');
    expect(element('target').visibility?.conditions).toEqual([
      { source: 'colour', operator: 'is' },
    ]);
    // Nothing to compare with yet: said so, and not applied.
    expect(screen.getByText(/Finish this condition/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'the question is always shown',
    );

    fireEvent.keyDown(
      screen.getByRole('combobox', { name: 'Condition 1: comparison' }),
      { key: 'ArrowDown' },
    );
    expect(
      screen.getAllByRole('option').map(option => option.textContent),
    ).toEqual(['is', 'is not', 'is any of']);
    fireEvent.keyDown(screen.getByRole('option', { name: 'is not' }), {
      key: 'Enter',
    });

    choose('Condition 1: option', 'Green');
    expect(element('target').visibility?.conditions).toEqual([
      { source: 'colour', operator: 'is_not', value: 'opt-green' },
    ]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps showing a renamed option, because the rule holds its id', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [{ source: 'colour', operator: 'is', value: 'opt-green' }],
    });
    renderSettings();
    expect(
      screen.getByRole('combobox', { name: 'Condition 1: option' }),
    ).toHaveTextContent('Green');

    act(() => store().updateOption('colour', 'opt-green', 'Lime'));

    expect(
      screen.getByRole('combobox', { name: 'Condition 1: option' }),
    ).toHaveTextContent('Lime');
    expect(element('target').visibility?.conditions[0].value).toBe('opt-green');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('picks several options for "is any of"', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [
        {
          source: 'colour',
          operator: 'is_any_of',
          value: ['opt-blue', 'gone'],
        },
      ],
    });
    renderSettings();
    expect(screen.getByLabelText('Blue')).toBeChecked();
    expect(screen.getByLabelText('Red')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('Red'));
    // In the order of the question, and without the option that is gone.
    expect(element('target').visibility?.conditions[0].value).toEqual([
      'opt-red',
      'opt-blue',
    ]);

    fireEvent.click(screen.getByLabelText('Red'));
    fireEvent.click(screen.getByLabelText('Blue'));
    expect(element('target').visibility?.conditions[0].value).toEqual([]);
    expect(screen.getByText(/Finish this condition/)).toBeInTheDocument();
  });

  it('takes a number, and drops the value when the kind of comparison changes', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [{ source: 'age', operator: 'gte' }],
    });
    renderSettings();

    fireEvent.change(screen.getByLabelText('Condition 1: number'), {
      target: { value: '18' },
    });
    expect(element('target').visibility?.conditions[0]).toEqual({
      source: 'age',
      operator: 'gte',
      value: 18,
    });

    // Another number comparison keeps the 18 ...
    choose('Condition 1: comparison', '<');
    expect(element('target').visibility?.conditions[0]).toEqual({
      source: 'age',
      operator: 'lt',
      value: 18,
    });
    // ... another question starts over.
    choose('Condition 1: question', '5. agree question');
    expect(element('target').visibility?.conditions[0]).toEqual({
      source: 'agree',
      operator: 'is_checked',
    });
  });

  it('takes text and dates', () => {
    store().setFormElements([
      question('city', 'single-line'),
      question('day', 'date'),
      question('target', 'single-line', {
        visibility: {
          match: 'all',
          conditions: [
            { source: 'city', operator: 'contains' },
            { source: 'day', operator: 'after' },
          ],
        },
      }),
    ]);
    renderSettings();

    fireEvent.change(screen.getByLabelText('Condition 1: text'), {
      target: { value: 'Dhaka' },
    });
    fireEvent.change(screen.getByLabelText('Condition 2: date'), {
      target: { value: '2027-03-15' },
    });

    expect(element('target').visibility?.conditions).toEqual([
      { source: 'city', operator: 'contains', value: 'Dhaka' },
      { source: 'day', operator: 'after', value: '2027-03-15' },
    ]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('joins several conditions with ALL or ANY', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: [{ source: 'agree', operator: 'is_checked' }],
    });
    renderSettings();
    // One condition: nothing to join.
    expect(
      screen.queryByRole('combobox', {
        name: 'How the conditions are combined',
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add condition' }));
    expect(element('target').visibility?.conditions).toHaveLength(2);

    choose('How the conditions are combined', 'any');
    expect(element('target').visibility?.match).toBe('any');
  });

  it('stops at ten conditions', () => {
    store().setVisibility('target', {
      match: 'all',
      conditions: Array.from({ length: 10 }, () => ({
        source: 'agree',
        operator: 'is_checked' as const,
      })),
    });
    renderSettings();

    expect(
      screen.queryByRole('button', { name: 'Add condition' }),
    ).not.toBeInTheDocument();
  });

  it('removes conditions, and the rule with the last one', () => {
    store().setVisibility('target', {
      match: 'any',
      conditions: [
        { source: 'agree', operator: 'is_checked' },
        { source: 'age', operator: 'gt', value: 3 },
      ],
    });
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: 'Remove condition 1' }));
    expect(element('target').visibility).toEqual({
      match: 'any',
      conditions: [{ source: 'age', operator: 'gt', value: 3 }],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove condition 1' }));
    expect(element('target')).not.toHaveProperty('visibility');
    expect(
      screen.getByRole('button', { name: 'Add a condition to show this' }),
    ).toBeInTheDocument();
  });

  it('speaks of an element for headings and descriptions', () => {
    store().setFormElements([
      question('agree', 'checkbox'),
      question('thanks', 'heading', {
        visibility: {
          match: 'all',
          conditions: [{ source: 'agree', operator: 'is_checked' }],
        },
      }),
    ]);
    renderSettings('thanks');
    expect(screen.getByText('Show this element when')).toBeInTheDocument();
  });
});

describe('conditional logic in the builder: rules that broke', () => {
  const rule = {
    match: 'all' as const,
    conditions: [
      { source: 'colour', operator: 'is' as const, value: 'opt-green' },
    ],
  };

  beforeEach(() => {
    store().setVisibility('target', rule);
  });

  it('flags a rule whose source was deleted, and keeps it to be fixed', () => {
    renderSettings();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => store().removeFormElement('colour'));

    expect(
      screen.getByText('The question this condition reads was deleted.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'This rule is not applied: the question is always shown',
    );
    expect(element('target').visibility).toEqual(rule);
    expect(
      screen.getByRole('combobox', { name: 'Condition 1: question' }),
    ).toHaveTextContent('Pick a question');
  });

  it('flags a rule whose source was moved below the question', () => {
    renderSettings();

    // colour (index 1) goes to the end, below target.
    act(() => store().moveFormElement(1, 6));

    expect(screen.getByText(/now comes after this one/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();

    // Moved back above, the rule works again as it was.
    act(() => store().moveFormElement(6, 1));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(element('target').visibility).toEqual(rule);
  });

  it('flags a rule when the question itself is moved above its source', () => {
    renderSettings();

    act(() => store().moveFormElement(5, 0));

    expect(screen.getByText(/now comes after this one/)).toBeInTheDocument();
  });

  it('flags a rule whose option was deleted', () => {
    renderSettings();

    act(() => store().deleteOption('colour', 'opt-green'));

    expect(
      screen.getByText('The option this condition names was deleted.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Condition 1: option' }),
    ).toHaveTextContent('Pick an option');
  });

  it('can be repaired by picking another question', () => {
    store().removeFormElement('colour');
    renderSettings();

    choose('Condition 1: question', '4. agree question');

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(element('target').visibility?.conditions).toEqual([
      { source: 'agree', operator: 'is_checked' },
    ]);
  });
});

describe('conditional logic in the preview of the builder', () => {
  it('says that an element is conditional, since the preview shows them all', () => {
    store().setFormElements([
      question('agree', 'checkbox'),
      question('target', 'single-line', {
        visibility: {
          match: 'all',
          conditions: [{ source: 'agree', operator: 'is_checked' }],
        },
      }),
    ]);
    render(<FormPreview />);

    expect(
      screen.getAllByText('Shown only when its condition is met'),
    ).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: 'Add a condition to show this' }),
    ).not.toBeInTheDocument();
  });
});
