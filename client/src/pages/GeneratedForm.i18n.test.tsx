import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import GeneratedForm from './GeneratedForm';

const axios = vi.hoisted(() => Object.assign(vi.fn(), { post: vi.fn() }));
vi.mock('../lib/axios', () => ({ default: axios }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const embed = vi.hoisted(() => ({ leaveTo: vi.fn(), isFramed: vi.fn() }));
vi.mock('../utils/embed', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/embed')>()),
  ...embed,
}));
vi.mock('../components/header/ThemeToggle', () => ({
  ThemeToggle: () => null,
}));

const question = (id: string, label: string, required = false) => ({
  id,
  type: 'single-line',
  label: `<p>${label}</p>`,
  required,
});

const singleStep = {
  _id: 'form-1',
  name: 'ভর্তি ফর্ম',
  isActive: true,
  elements: [question('name', 'আপনার নাম কী?', true)],
};

const multiStep = {
  ...singleStep,
  elements: [
    question('name', 'আপনার নাম কী?', true),
    {
      id: 'break',
      type: 'page-break',
      label: '<p>ঠিকানা</p>',
      required: false,
    },
    question('city', 'শহর'),
  ],
};

const renderForm = async (form: object, entry = '/forms/form-1') => {
  axios.mockImplementation(() => Promise.resolve({ data: { data: { form } } }));
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/forms/:id" element={<GeneratedForm />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findAllByText('ভর্তি ফর্ম');
};

// A key that was never translated would be shown as it is, e.g. "form.next".
const expectNoRawKeys = () =>
  expect(document.body.textContent).not.toMatch(
    /\b(form|field|upload|editor|calendar|theme|dialog|error)\.[a-zA-Z]/,
  );

beforeEach(() => {
  document.documentElement.lang = 'en';
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  embed.isFramed.mockReturnValue(false);
});

describe('public form: language of its own texts', () => {
  it('is English for a form that says nothing, in a browser that asks for English', async () => {
    await renderForm(singleStep);

    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('* Required')).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('lang', 'en');
  });

  it('never translates what the owner wrote', async () => {
    await renderForm(singleStep);

    expect(screen.getByText('আপনার নাম কী?')).toBeInTheDocument();
  });

  // Bangla was offered once: forms saved with it, and pages that embed with
  // ?lang=bn, have to keep working.
  it.each([
    ['the form was set to it', 'bn', '/forms/form-1'],
    ['the page around it asks for it', 'auto', '/forms/form-1?embed=1&lang=bn'],
  ])('is English for a language that is gone: %s', async (_, language, url) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['bn-BD']);
    await renderForm({ ...singleStep, language }, url);

    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
    expect(document.documentElement).toHaveAttribute('lang', 'en');
  });

  it('shows the steps', async () => {
    await renderForm(multiStep);

    expect(await screen.findByText('Step 1 of 2')).toBeInTheDocument();
    expectNoRawKeys();
  });
});
