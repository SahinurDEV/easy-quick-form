import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import FormElementCard from './FormElementCard';
import FormPreview from './FormPreview';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const store = () => useFormPlaygroundStore.getState();

function Card({ index }: { index: number }) {
  const formElement = useFormPlaygroundStore(
    state => state.formElements[index],
  );
  return <FormElementCard formElement={formElement} />;
}

beforeEach(() => {
  store().removeAllFormElements();
  store().addFormElement('Single Line', 'single-line');
  store().addFormElement('Page Break', 'page-break');
  store().addFormElement('Number', 'number');
});

afterEach(() => {
  cleanup();
});

describe('Page Break element in the builder', () => {
  it('starts without a title, options or upload settings', () => {
    expect(store().formElements[1]).toMatchObject({
      type: 'page-break',
      label: '',
      required: false,
    });
    expect(store().formElements[1].options).toBeUndefined();
    expect(store().formElements[1].fileUpload).toBeUndefined();
    // Other elements keep the name they were dragged in with.
    expect(store().formElements[0].label).toBe('Single Line');
  });

  it('says what it does and can be neither required nor conditional', () => {
    render(<Card index={1} />);

    expect(
      screen.getByText(/everything below starts a new step/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Required')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add a condition to show this' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('is not a question other elements can depend on', () => {
    render(<Card index={2} />);
    // The Number question has the Single Line above it to read, and may
    // be required; the page break between them changes nothing.
    expect(screen.getByLabelText('Required')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add a condition to show this' }),
    ).toBeInTheDocument();
  });

  it('is a line between steps in the preview, with its title', () => {
    store().updateLabel(store().formElements[1].id, '<p>Your address</p>');
    render(<FormPreview />);

    expect(screen.getByRole('separator')).toHaveTextContent(
      'Next step: Your address',
    );
    expect(
      screen.queryByText(/everything below starts a new step/),
    ).not.toBeInTheDocument();
  });

  it('is a plain line when it has no title', () => {
    render(<FormPreview />);
    expect(screen.getByRole('separator')).toHaveTextContent(/^Next step$/);
  });
});
