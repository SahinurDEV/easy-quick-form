import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import GeneratedForm from './GeneratedForm';
import { getDictionary } from '../i18n/resources';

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

  it('is Bangla when the owner set the form to Bangla', async () => {
    await renderForm({ ...singleStep, language: 'bn' });

    expect(
      (await screen.findAllByRole('button', { name: 'জমা দিন' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('* আবশ্যক')).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'ফর্ম খালি করুন' }).length,
    ).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText('এক লাইনের লেখা')).toBeInTheDocument();
    expect(screen.queryByText('Submit Form')).not.toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('lang', 'bn');
    expectNoRawKeys();
  });

  it('never translates what the owner wrote', async () => {
    await renderForm({
      ...singleStep,
      name: 'ভর্তি ফর্ম',
      language: 'en',
    });

    expect(screen.getByText('আপনার নাম কী?')).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
  });

  it('loads the texts of a form in that one language only', async () => {
    await renderForm({ ...singleStep, language: 'bn' });
    await screen.findAllByRole('button', { name: 'জমা দিন' });

    expect(getDictionary('form', 'bn')).toBeDefined();
    // The texts of the app (builder, My Forms, settings) stay away.
    expect(getDictionary('app', 'bn')).toBeUndefined();
  });

  it('shows the steps in Bangla, with Bangla digits', async () => {
    await renderForm({ ...multiStep, language: 'bn' });

    expect(await screen.findByText('ধাপ ১ / ২')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'অগ্রগতি' })).toHaveAttribute(
      'aria-valuetext',
      'ধাপ ১ / ২',
    );
    expect(screen.queryByRole('button', { name: 'পূর্ববর্তী' })).toBeNull();

    // A required question stops "Next", and says so in Bangla.
    fireEvent.click(screen.getByRole('button', { name: 'পরবর্তী' }));
    expect(toast.error).toHaveBeenCalledWith('অনুগ্রহ করে সব আবশ্যক ঘর পূরণ করুন');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'এগিয়ে যাওয়ার আগে এই প্রশ্নের উত্তর দিতে হবে।',
    );

    fireEvent.change(screen.getByPlaceholderText('এক লাইনের লেখা'), {
      target: { value: 'রহিম' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'পরবর্তী' }));

    expect(await screen.findByText('ধাপ ২ / ২')).toBeInTheDocument();
    // The title of the step is the owner's.
    expect(screen.getByText('ঠিকানা')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'পূর্ববর্তী' })).toBeInTheDocument();
    expectNoRawKeys();
  });

  it('shows the default closed and thank-you texts in Bangla', async () => {
    await renderForm({
      ...singleStep,
      language: 'bn',
      closed: true,
      closedMessage: 'The form is no longer accepting submissions',
      customClosedMessage: null,
    });

    expect(
      await screen.findByText('এই ফর্মে আর উত্তর নেওয়া হচ্ছে না'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('The form is no longer accepting submissions'),
    ).not.toBeInTheDocument();
    cleanup();

    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm({
      ...singleStep,
      language: 'bn',
      elements: [question('name', 'আপনার নাম কী?')],
    });
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'জমা দিন' }))[0],
    );

    expect(
      await screen.findByText('আপনার উত্তর জমা হয়েছে।'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'আরেকটি উত্তর জমা দিন' }),
    ).toBeInTheDocument();
    expectNoRawKeys();
  });

  it('keeps the closed and thank-you texts the owner wrote', async () => {
    await renderForm({
      ...singleStep,
      language: 'bn',
      closed: true,
      closedMessage: 'Registration is over.',
      customClosedMessage: 'Registration is over.',
    });

    expect(
      await screen.findByText('Registration is over.'),
    ).toBeInTheDocument();
  });

  it('says in Bangla why the server refused a submission', async () => {
    axios.post.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: {
          status: 429,
          data: { message: 'Too many responses from this network' },
        },
      }),
    );
    await renderForm({
      ...singleStep,
      language: 'bn',
      elements: [question('name', 'আপনার নাম কী?')],
    });

    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'জমা দিন' }))[0],
    );

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'এই নেটওয়ার্ক থেকে অনেক বেশি উত্তর জমা পড়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
      ),
    );
  });

  it('follows the browser of the respondent when the form is set to auto', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['bn-BD', 'en']);

    await renderForm({ ...singleStep, language: 'auto' });

    expect(
      (await screen.findAllByRole('button', { name: 'জমা দিন' })).length,
    ).toBeGreaterThan(0);
  });

  it('is in the language of the form whatever the browser asks for', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['bn-BD']);

    await renderForm({ ...singleStep, language: 'en' });

    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
  });

  it('reads a language it does not know as auto', async () => {
    await renderForm({ ...singleStep, language: 'tlh' });

    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
  });
});

describe('embedded form: ?lang=', () => {
  it('overrides the language of the form', async () => {
    await renderForm(
      { ...multiStep, language: 'en' },
      '/forms/form-1?embed=1&lang=bn',
    );

    expect(await screen.findByText('ধাপ ১ / ২')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'পরবর্তী' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('lang', 'bn');
  });

  it('can ask for English on a Bangla form', async () => {
    await renderForm(
      { ...singleStep, language: 'bn' },
      '/forms/form-1?embed=1&lang=en',
    );

    expect(
      screen.getByRole('button', { name: 'Submit Form' }),
    ).toBeInTheDocument();
  });

  it('is ignored when it names no language we have', async () => {
    await renderForm(
      { ...singleStep, language: 'bn' },
      '/forms/form-1?embed=1&lang=fr',
    );

    expect(
      await screen.findByRole('button', { name: 'জমা দিন' }),
    ).toBeInTheDocument();
  });

  it('is ignored on a form page that is not embedded', async () => {
    await renderForm(
      { ...singleStep, language: 'en' },
      '/forms/form-1?lang=bn',
    );

    expect(
      screen.getAllByRole('button', { name: 'Submit Form' }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('জমা দিন')).not.toBeInTheDocument();
  });
});
