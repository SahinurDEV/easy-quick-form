import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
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
const pageBreak = (id: string, title = '') => ({
  id,
  type: 'page-break',
  label: title ? `<p>${title}</p>` : '',
  required: false,
});
const whenChecked = (source: string) => ({
  visibility: {
    match: 'all',
    conditions: [{ source, operator: 'is_checked' }],
  },
});

// Step 1: name (required), company?   Step 2 "Company": employees (required,
// only for companies)   Step 3 "Contact": phone, notes (required)
const threeSteps = [
  question('name', 'single-line', { required: true }),
  question('company', 'checkbox'),
  pageBreak('p1', 'Company'),
  question('employees', 'number', {
    required: true,
    ...whenChecked('company'),
  }),
  pageBreak('p2', 'Contact'),
  question('phone', 'number'),
  question('notes', 'multi-line', { required: true }),
];

const renderForm = async (
  elements: object[],
  { entry = '/forms/form-1', ...overrides }: Record<string, unknown> = {},
) => {
  axios.mockImplementation((url: string) =>
    Promise.resolve(
      url === '/forms/protection-config'
        ? { data: { data: { turnstileSiteKey: 'site-key' } } }
        : {
            data: {
              data: {
                form: {
                  _id: 'form-1',
                  name: 'Sign up',
                  isActive: true,
                  elements,
                  ...overrides,
                },
              },
            },
          },
    ),
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[entry as string]}>
        <Routes>
          <Route path="/forms/:id" element={<GeneratedForm />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText('Sign up');
};

const button = (name: string) => screen.queryAllByRole('button', { name })[0];
const next = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const back = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
const type = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), {
    target: { value },
  });
const heading = () => screen.getByRole('heading', { level: 2 });
const progress = () => screen.getByRole('progressbar');
const field = (placeholder: string) =>
  screen.queryByPlaceholderText(placeholder);

// Radix measures its checkboxes; the page watches its <form> when embedded.
let resized: () => void = () => {};
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      observe(target: Element) {
        if (target.tagName === 'FORM') resized = this.callback;
      }
      unobserve() {}
      disconnect() {}
    },
  );
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  delete window.turnstile;
});

describe('public form without page breaks', () => {
  it('is one page, as before: no steps, no progress, no Next or Back', async () => {
    await renderForm([
      question('name', 'single-line'),
      question('phone', 'number'),
    ]);

    expect(field('Single line text')).toBeInTheDocument();
    expect(field('Number')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(button('Next')).toBeUndefined();
    expect(button('Back')).toBeUndefined();
    // One in the header of the page, one under the questions.
    expect(screen.getAllByRole('button', { name: 'Submit Form' })).toHaveLength(
      2,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores a page break that separates nothing', async () => {
    await renderForm([
      pageBreak('p0', 'Only step'),
      question('name', 'single-line'),
      pageBreak('p1', 'Nothing here'),
    ]);

    expect(field('Single line text')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(button('Next')).toBeUndefined();
    expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
  });
});

describe('public form in steps', () => {
  it('shows the first step only, with where you are', async () => {
    await renderForm(threeSteps);

    expect(field('Single line text')).toBeInTheDocument();
    expect(field('Multi line text...')).not.toBeInTheDocument();
    // The company step is skipped unless the box is ticked: two steps.
    expect(heading()).toHaveTextContent('Step 1 of 2');
    expect(progress()).toHaveAttribute('aria-valuenow', '1');
    expect(progress()).toHaveAttribute('aria-valuemax', '2');
    expect(progress()).toHaveAttribute('aria-valuetext', 'Step 1 of 2');

    expect(button('Next')).toBeInTheDocument();
    expect(button('Back')).toBeUndefined();
    // Submitting belongs to the last step, in the header too.
    expect(button('Submit Form')).toBeUndefined();
    // A page break is never a question.
    expect(screen.queryByText('Company')).not.toBeInTheDocument();
  });

  it('checks only the current step on Next and points at what is missing', async () => {
    await renderForm(threeSteps);

    next();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(heading()).toHaveTextContent('Step 1 of 2');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This question needs an answer before you go on.',
    );
    await vi.waitFor(() =>
      expect(screen.getByPlaceholderText('Single line text')).toHaveFocus(),
    );

    // Answering takes the message away; "notes" on the last step is
    // required too, but it is not this step's business.
    type('Single line text', 'Ada');
    await vi.waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
    next();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 2'));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('moves the focus to the heading of the new step, with its title', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');

    next();

    await vi.waitFor(() => expect(heading()).toHaveFocus());
    expect(heading()).toHaveTextContent('Step 2 of 2');
    expect(heading()).toHaveTextContent('Contact');
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(field('Single line text')).not.toBeInTheDocument();
    expect(field('Multi line text...')).toBeInTheDocument();

    back();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 1 of 2'));
    expect(heading()).toHaveFocus();
  });

  it('keeps the answers when going back and forth', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');
    type('Number', '555');
    type('Multi line text...', 'Call me');

    back();
    expect(await screen.findByPlaceholderText('Single line text')).toHaveValue(
      'Ada',
    );
    next();

    expect(await screen.findByPlaceholderText('Number')).toHaveValue(555);
    expect(screen.getByPlaceholderText('Multi line text...')).toHaveValue(
      'Call me',
    );
  });

  it('goes back without checking the step it leaves', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');

    back();

    await screen.findByPlaceholderText('Single line text');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('visits a step that conditional logic brings up, and counts it', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    fireEvent.click(screen.getByRole('checkbox'));
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 1 of 3'));

    next();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 3'));
    expect(heading()).toHaveTextContent('Company');
    expect(progress()).toHaveAttribute('aria-valuenow', '2');

    // Its required question holds this step until it is answered.
    next();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(heading()).toHaveTextContent('Step 2 of 3');
    type('Number', '40');
    next();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 3 of 3'));

    back();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 3'));
    expect(screen.getByPlaceholderText('Number')).toHaveValue(40);
  });

  it('skips a step whose questions are all hidden, both ways', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');

    next();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 2'));
    expect(heading()).toHaveTextContent('Contact');
    expect(heading()).not.toHaveTextContent('Company');

    back();
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 1 of 2'));
    expect(field('Single line text')).toBeInTheDocument();
  });

  it('submits on the last step, with the answers of every step and no page breaks', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    fireEvent.click(screen.getByRole('checkbox'));
    next();
    await screen.findByText('Company');
    type('Number', '40');
    next();
    await screen.findByPlaceholderText('Multi line text...');
    expect(button('Next')).toBeUndefined();
    type('Multi line text...', 'Call me');

    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
    const body = axios.post.mock.calls[0][1];
    expect(
      body.response.map((entry: { elementId: string; answer: unknown }) => [
        entry.elementId,
        entry.answer,
      ]),
    ).toEqual([
      ['name', 'Ada'],
      ['company', true],
      ['employees', '40'],
      ['phone', null],
      ['notes', 'Call me'],
    ]);
    // The spam traps go along as on a form of one page.
    expect(body.website).toBe('');
    expect(typeof body.elapsedMs).toBe('number');
  });

  it('leaves out the answers of a skipped step', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');
    type('Multi line text...', 'Hi');
    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
    expect(
      axios.post.mock.calls[0][1].response.map(
        (entry: { elementId: string }) => entry.elementId,
      ),
    ).toEqual(['name', 'company', 'phone', 'notes']);
  });

  it('does not submit the last step while it misses a required answer', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');

    // Without the browser's own check of the field.
    fireEvent.submit(document.querySelector('form')!);

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(axios.post).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(screen.getByPlaceholderText('Multi line text...')).toHaveFocus(),
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('treats Enter on an earlier step as Next, never as submit', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(threeSteps);

    fireEvent.submit(document.querySelector('form')!);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(heading()).toHaveTextContent('Step 1 of 2');

    type('Single line text', 'Ada');
    fireEvent.submit(document.querySelector('form')!);

    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 2'));
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('moves on when Enter is pressed in a text field', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');

    const notPrevented = fireEvent.keyDown(
      screen.getByPlaceholderText('Single line text'),
      { key: 'Enter' },
    );

    expect(notPrevented).toBe(false);
    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 2 of 2'));

    // On the last step Enter is left to the browser, and so is a new line
    // in a text area.
    expect(
      fireEvent.keyDown(screen.getByPlaceholderText('Number'), {
        key: 'Enter',
      }),
    ).toBe(true);
    expect(
      fireEvent.keyDown(screen.getByPlaceholderText('Multi line text...'), {
        key: 'Enter',
      }),
    ).toBe(true);
    expect(heading()).toHaveTextContent('Step 2 of 2');
  });

  it('starts again at the first step after submitting', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');
    type('Multi line text...', 'Hi');
    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Submit another response' }),
    );

    expect(heading()).toHaveTextContent('Step 1 of 2');
    expect(screen.getByPlaceholderText('Single line text')).toHaveValue('');
  });

  it('goes back to the first step when the form is cleared', async () => {
    await renderForm(threeSteps);
    type('Single line text', 'Ada');
    next();
    await screen.findByPlaceholderText('Multi line text...');

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear Form' })[0]);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Yes, clear form' }),
    );

    await vi.waitFor(() => expect(heading()).toHaveTextContent('Step 1 of 2'));
    expect(screen.getByPlaceholderText('Single line text')).toHaveValue('');
  });
});

describe('public form in steps: uploads, Turnstile and embedding', () => {
  const fileId = 'a'.repeat(32);
  const withUpload = [
    question('cv', 'file-upload', {
      required: true,
      fileUpload: { kinds: ['pdf'], maxSizeMb: 1, maxFiles: 1 },
    }),
    pageBreak('p1'),
    question('name', 'single-line'),
  ];
  const chooseCv = () =>
    fireEvent.change(screen.getByTestId('file-input-cv'), {
      target: { files: [new File(['%PDF-1.7'], 'cv.pdf')] },
    });

  it('waits on its step for an upload that is still running', async () => {
    axios.post.mockReturnValue(new Promise(() => {}));
    await renderForm(withUpload);

    chooseCv();
    await screen.findByText('Uploading…');
    next();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please wait until your files are uploaded',
      ),
    );
    expect(heading()).toHaveTextContent('Step 1 of 2');
  });

  it('asks for a required file before leaving its step', async () => {
    await renderForm(withUpload);

    next();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(heading()).toHaveTextContent('Step 1 of 2');
  });

  it('keeps an uploaded file across steps and submits its id', async () => {
    axios.post.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/uploads/')
          ? {
              data: {
                data: {
                  file: {
                    id: fileId,
                    name: 'cv.pdf',
                    size: 8,
                    type: 'application/pdf',
                  },
                },
              },
            }
          : { data: { status: 'success' } },
      ),
    );
    await renderForm(withUpload);
    chooseCv();
    await screen.findByText('8 B');

    next();
    await screen.findByPlaceholderText('Single line text');
    back();
    // Still there after coming back.
    expect(await screen.findByText('cv.pdf')).toBeInTheDocument();
    next();
    await screen.findByPlaceholderText('Single line text');
    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);

    await vi.waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        '/forms/form-1/responses',
        expect.anything(),
      ),
    );
    const body = axios.post.mock.calls.find(
      ([url]) => url === '/forms/form-1/responses',
    )![1];
    expect(body.response[0]).toMatchObject({
      elementId: 'cv',
      answer: [fileId],
    });
  });

  it('shows the Turnstile check on the last step only', async () => {
    const api = {
      render: vi.fn(
        (
          _container: HTMLElement,
          _options: { callback: (t: string) => void },
        ) => 'widget-1',
      ),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    window.turnstile = api as unknown as typeof window.turnstile;
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(
      [
        question('name', 'single-line'),
        pageBreak('p1'),
        question('phone', 'number'),
      ],
      { turnstileRequired: true },
    );

    expect(screen.queryByTestId('turnstile-widget')).not.toBeInTheDocument();
    expect(api.render).not.toHaveBeenCalled();

    next();
    await vi.waitFor(() => expect(api.render).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('turnstile-widget')).toBeInTheDocument();

    // Not submitted without the token, submitted with it.
    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please complete the “I am human” check first',
      ),
    );
    act(() => api.render.mock.calls[0][1].callback('token-1'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
    expect(axios.post.mock.calls[0][1].turnstileToken).toBe('token-1');
  });

  it('reports its height again when the step changes in an embed', async () => {
    const parent = window.parent;
    const postMessage = vi.fn();
    let height = 300;
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ height }) as DOMRect,
    );
    try {
      await renderForm(
        [
          question('name', 'single-line'),
          pageBreak('p1'),
          question('phone', 'number'),
          question('notes', 'multi-line'),
        ],
        { entry: '/forms/form-1?embed=1' },
      );
      expect(postMessage).toHaveBeenLastCalledWith(
        { type: 'eqf:height', formId: 'form-1', height: 300 },
        '*',
      );
      // Embedded: no page header, so one Next and no Submit yet.
      expect(screen.queryByRole('banner')).not.toBeInTheDocument();

      next();
      await screen.findByPlaceholderText('Multi line text...');
      // The browser tells the observer that the second step is taller.
      height = 420;
      resized();

      expect(postMessage).toHaveBeenLastCalledWith(
        { type: 'eqf:height', formId: 'form-1', height: 420 },
        '*',
      );
      // The page around the form is not scrolled from inside the frame.
      expect(window.scrollTo).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'parent', {
        configurable: true,
        value: parent,
      });
      vi.restoreAllMocks();
    }
  });
});
