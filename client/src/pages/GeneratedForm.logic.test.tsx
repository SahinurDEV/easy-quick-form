import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import GeneratedForm from './GeneratedForm';

const axios = vi.hoisted(() => Object.assign(vi.fn(), { post: vi.fn() }));
vi.mock('../lib/axios', () => ({ default: axios }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../components/header/ThemeToggle', () => ({
  ThemeToggle: () => null,
}));

const question = (id: string, type: string, extra: object = {}) => ({
  id,
  type,
  label: `<p>${id}</p>`,
  required: false,
  ...extra,
});
const when = (...conditions: object[]) => ({
  visibility: { match: 'all', conditions },
});

const plans = [
  { label: 'Free', value: 'opt-free' },
  { label: 'Team', value: 'opt-team' },
];

const renderForm = async (elements: object[], entry = '/forms/form-1') => {
  axios.mockResolvedValue({
    data: {
      data: {
        form: { _id: 'form-1', name: 'Order', isActive: true, elements },
      },
    },
  });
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
  await screen.findByText('Order');
};

const submit = () =>
  fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);
const submitted = async () => {
  await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
  return Object.fromEntries(
    (
      axios.post.mock.calls[0][1].response as {
        elementId: string;
        answer: unknown;
      }[]
    ).map(({ elementId, answer }) => [elementId, answer]),
  );
};
const type = (placeholder: string, value: string, index = 0) =>
  fireEvent.change(screen.getAllByPlaceholderText(placeholder)[index], {
    target: { value },
  });
const texts = () => screen.queryAllByPlaceholderText('Single line text');
const numbers = () => screen.queryAllByPlaceholderText('Number');

// Radix measures its checkboxes, radios and switches; jsdom has no observer.
let resized: () => void = () => {};
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      // The page itself watches its <form> to report the height of an embed.
      observe(target: Element) {
        if (target.tagName === 'FORM') resized = this.callback;
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('public form: conditional logic', () => {
  const order = [
    question('plan', 'multi-choice', { options: plans, required: true }),
    question('seats', 'number', {
      required: true,
      ...when({ source: 'plan', operator: 'is', value: 'opt-team' }),
    }),
    question('invoice', 'single-line', {
      required: true,
      ...when({ source: 'seats', operator: 'gte', value: 10 }),
    }),
  ];

  it('does not render a question until its condition holds', async () => {
    await renderForm(order);
    expect(numbers()).toHaveLength(0);
    expect(texts()).toHaveLength(0);

    fireEvent.click(screen.getByRole('radio', { name: 'Team' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));
    expect(texts()).toHaveLength(0);

    type('Number', '12');
    await vi.waitFor(() => expect(texts()).toHaveLength(1));

    type('Number', '9');
    await vi.waitFor(() => expect(texts()).toHaveLength(0));
  });

  it('takes it away again, and everything that hangs off it', async () => {
    await renderForm(order);
    fireEvent.click(screen.getByRole('radio', { name: 'Team' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));
    type('Number', '12');
    await vi.waitFor(() => expect(texts()).toHaveLength(1));

    fireEvent.click(screen.getByRole('radio', { name: 'Free' }));

    await vi.waitFor(() => expect(numbers()).toHaveLength(0));
    expect(texts()).toHaveLength(0);
  });

  it('submits without a hidden required question, and without its value', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(order);

    fireEvent.click(screen.getByRole('radio', { name: 'Free' }));
    submit();

    expect(await submitted()).toEqual({ plan: 'Free' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('still asks for a required question that is shown', async () => {
    await renderForm([
      question('agree', 'checkbox'),
      question('extras', 'checklist', {
        options: plans,
        required: true,
        ...when({ source: 'agree', operator: 'is_checked' }),
      }),
    ]);

    fireEvent.click(screen.getByRole('checkbox'));
    await screen.findByRole('checkbox', { name: 'Team' });
    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('sends the answers of the questions that are shown', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(order);

    fireEvent.click(screen.getByRole('radio', { name: 'Team' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));
    type('Number', '12');
    await vi.waitFor(() => expect(texts()).toHaveLength(1));
    type('Single line text', '1 Main St');
    submit();

    expect(await submitted()).toEqual({
      plan: 'Team',
      seats: '12',
      invoice: '1 Main St',
    });
  });

  it('clears the answer of a question that gets hidden', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(order);
    fireEvent.click(screen.getByRole('radio', { name: 'Team' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));
    type('Number', '12');
    await vi.waitFor(() => expect(texts()).toHaveLength(1));
    type('Single line text', '1 Main St');

    // Away and back: both answers are gone, and Invoice stays hidden
    // because the 12 seats that brought it up are gone too.
    fireEvent.click(screen.getByRole('radio', { name: 'Free' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(0));
    fireEvent.click(screen.getByRole('radio', { name: 'Team' }));
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));

    expect(numbers()[0]).toHaveValue(null);
    expect(texts()).toHaveLength(0);

    type('Number', '3');
    submit();
    expect(await submitted()).toEqual({ plan: 'Team', seats: '3' });
  });

  it('does not submit a hidden answer that was typed before hiding', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm([
      question('agree', 'checkbox'),
      question(
        'why',
        'single-line',
        when({ source: 'agree', operator: 'is_not_checked' }),
      ),
    ]);

    type('Single line text', 'Because');
    fireEvent.click(screen.getByRole('checkbox'));
    await vi.waitFor(() => expect(texts()).toHaveLength(0));
    submit();

    expect(await submitted()).toEqual({ agree: true });
  });

  it('reads a checklist by option id and joins conditions with ANY', async () => {
    await renderForm([
      question('extras', 'checklist', { options: plans }),
      question('vip', 'switch'),
      question('note', 'single-line', {
        visibility: {
          match: 'any',
          conditions: [
            { source: 'extras', operator: 'includes', value: 'opt-team' },
            { source: 'vip', operator: 'is_checked' },
          ],
        },
      }),
    ]);
    expect(texts()).toHaveLength(0);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Free' }));
    expect(texts()).toHaveLength(0);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Team' }));
    await vi.waitFor(() => expect(texts()).toHaveLength(1));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Team' }));
    await vi.waitFor(() => expect(texts()).toHaveLength(0));
    fireEvent.click(screen.getByRole('switch'));
    await vi.waitFor(() => expect(texts()).toHaveLength(1));
  });

  it('reads text sources as they are typed', async () => {
    await renderForm([
      question('city', 'single-line'),
      question(
        'district',
        'number',
        when({ source: 'city', operator: 'contains', value: 'dhaka' }),
      ),
    ]);

    type('Single line text', 'North Dha');
    expect(numbers()).toHaveLength(0);
    type('Single line text', 'North DHAKA');
    await vi.waitFor(() => expect(numbers()).toHaveLength(1));
  });

  it('hides layout elements too', async () => {
    await renderForm([
      question('agree', 'checkbox'),
      {
        ...question(
          'thanks',
          'heading',
          when({ source: 'agree', operator: 'is_checked' }),
        ),
        label: '<h2>Thank you</h2>',
      },
    ]);
    expect(screen.queryByText('Thank you')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(await screen.findByText('Thank you')).toBeInTheDocument();
  });

  it('always shows a question whose rule no longer fits the form', async () => {
    await renderForm([
      // Reads a question that was deleted, one below it, and a deleted option.
      question(
        'a',
        'single-line',
        when({ source: 'gone', operator: 'is_checked' }),
      ),
      question(
        'b',
        'single-line',
        when({ source: 'plan', operator: 'is', value: 'opt-team' }),
      ),
      question('plan', 'multi-choice', { options: plans }),
      question(
        'c',
        'single-line',
        when({ source: 'plan', operator: 'is', value: 'opt-gone' }),
      ),
    ]);

    expect(texts()).toHaveLength(3);
  });

  it('leaves a form without rules exactly as it was', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm([
      question('title', 'heading'),
      question('name', 'single-line'),
      question('plan', 'multi-choice', { options: plans }),
      question('agree', 'checkbox'),
    ]);

    type('Single line text', 'Ada');
    submit();

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(axios.post.mock.calls[0][1].response).toEqual([
      {
        elementId: 'name',
        elementType: 'single-line',
        question: '<p>name</p>',
        answer: 'Ada',
      },
      {
        elementId: 'plan',
        elementType: 'multi-choice',
        question: '<p>plan</p>',
        answer: null,
      },
      {
        elementId: 'agree',
        elementType: 'checkbox',
        question: '<p>agree</p>',
        answer: false,
      },
    ]);
  });
});

describe('public form: conditional logic when embedded', () => {
  const parent = window.parent;
  const postMessage = vi.fn();
  let height = 200;

  afterEach(() => {
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: parent,
    });
    vi.restoreAllMocks();
  });

  it('reports the new height when a question appears or disappears', async () => {
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ height }) as DOMRect,
    );
    await renderForm(
      [
        question('agree', 'checkbox'),
        question(
          'why',
          'single-line',
          when({ source: 'agree', operator: 'is_checked' }),
        ),
      ],
      '/forms/form-1?embed=1',
    );
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'eqf:height', formId: 'form-1', height: 200 },
      '*',
    );

    // The browser tells the observer that the form grew by one question.
    fireEvent.click(screen.getByRole('checkbox'));
    await vi.waitFor(() => expect(texts()).toHaveLength(1));
    height = 320;
    resized();
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'eqf:height', formId: 'form-1', height: 320 },
      '*',
    );

    fireEvent.click(screen.getByRole('checkbox'));
    await vi.waitFor(() => expect(texts()).toHaveLength(0));
    height = 200;
    resized();
    expect(postMessage).toHaveBeenLastCalledWith(
      { type: 'eqf:height', formId: 'form-1', height: 200 },
      '*',
    );
  });
});
