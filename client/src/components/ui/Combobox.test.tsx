import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { Combobox } from './Combobox';

const options = [
  { label: 'Dhaka', value: '3f2a9c1e-0b7d-4e55-9a10-6c2d8f4b1a77' },
  { label: 'ঢাকা', value: 'b81d4fae-7dec-41d0-a765-00a0c91e6bf6' },
  { label: 'চট্টগ্রাম', value: '9b2f6d3a-5c14-4f8e-8d21-7a0e1c9b4f02' },
  { label: 'বরিশাল', value: 'd7c5a1b0-2e43-4b9f-b6a8-1f0d3c7e5a94' },
  { label: 'Dhaka', value: 'e1a0c4d2-8f36-4a7b-93c5-2b6d9e0f7c18' },
];

const labels = () =>
  screen.queryAllByRole('option').map(option => option.textContent);

async function open() {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <Combobox
      options={options}
      field={{
        value: '',
        onChange,
        onBlur: () => {},
        name: 'city',
        ref: () => {},
      }}
    />,
  );
  await user.click(screen.getByRole('combobox'));
  return { user, onChange };
}

const search = () => screen.getByPlaceholderText('Search an option...');

describe('Combobox search', () => {
  beforeAll(() => {
    // jsdom has neither, and cmdk and Radix call them
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it.each([
    ['dhak', ['Dhaka', 'Dhaka']],
    [' DHAKA ', ['Dhaka', 'Dhaka']],
    ['ঢাকা', ['ঢাকা']],
    ['গ্রাম', ['চট্টগ্রাম']],
    ['3f2a', []],
  ])('matches labels, not ids: %s', async (query, expected) => {
    const { user } = await open();
    await user.type(search(), query);
    expect(labels()).toEqual(expected);
  });

  // the same vowel sign or letter can be one code point or two
  it.each([
    ['ভ\u09CBলা', 'ভ\u09C7\u09BEলা'],
    ['ভ\u09C7\u09BEলা', 'ভ\u09CBলা'],
    ['রা\u09DF', 'রা\u09AF\u09BC'],
    ['রা\u09AF\u09BC', 'রা\u09DF'],
    // half typed: the first part of a two part vowel sign
    ['ভ\u09CBলা', 'ভ\u09C7'],
  ])('matches Bangla typed another way (%#)', async (label, query) => {
    options.push({ label, value: '5e0c7b19-4d2a-4c83-a1f6-8b3e9d2c4a50' });
    try {
      const { user } = await open();
      await user.type(search(), query);
      expect(labels()).toEqual([label]);
    } finally {
      options.pop();
    }
  });

  it('shows every option in order again when the search is cleared', async () => {
    const { user } = await open();
    await user.type(search(), 'বরি');
    await user.clear(search());
    expect(labels()).toEqual(options.map(option => option.label));
  });

  it('stores the id of whichever duplicate label is picked', async () => {
    const { user, onChange } = await open();
    await user.type(search(), 'dhaka');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(options[4].value);
  });
});
