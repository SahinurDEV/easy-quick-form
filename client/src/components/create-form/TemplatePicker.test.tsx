import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import TemplatePicker from './TemplatePicker';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import { formTemplates } from '../../utils/formTemplates';

const contact = formTemplates.find(({ id }) => id === 'contact')!;
const elements = () => useFormPlaygroundStore.getState().formElements;

beforeEach(() => useFormPlaygroundStore.getState().removeAllFormElements());
afterEach(cleanup);

async function openPicker() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Start from template' }));
  return user;
}

describe('TemplatePicker', () => {
  it('lists every template', async () => {
    render(<TemplatePicker />);
    await openPicker();

    for (const { name } of formTemplates)
      expect(
        screen.getByRole('button', { name: new RegExp(name) }),
      ).toBeInTheDocument();
  });

  it('fills an empty builder straight away', async () => {
    const onApply = vi.fn();
    render(<TemplatePicker onApply={onApply} />);
    const user = await openPicker();

    await user.click(screen.getByRole('button', { name: /Contact form/ }));

    expect(elements().map(({ label }) => label)).toEqual(
      contact.elements.map(({ label }) => label),
    );
    expect(onApply).toHaveBeenCalledWith(contact);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before replacing existing elements', async () => {
    useFormPlaygroundStore.getState().addFormElement('My question', 'number');
    render(<TemplatePicker />);
    const user = await openPicker();

    await user.click(screen.getByRole('button', { name: /Contact form/ }));
    expect(screen.getByText('Replace the current form?')).toBeInTheDocument();
    expect(elements().map(({ label }) => label)).toEqual(['My question']);

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(elements().map(({ label }) => label)).toEqual(['My question']);

    await user.click(screen.getByRole('button', { name: /Contact form/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, replace form' }));
    expect(elements()).toHaveLength(contact.elements.length);
    expect(elements()[0].label).toBe(contact.elements[0].label);
  });
});
