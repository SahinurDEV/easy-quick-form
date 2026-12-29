import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const fileId = 'a'.repeat(32);
const form = {
  _id: 'form-1',
  name: 'Job application',
  isActive: true,
  elements: [
    { id: 'name', type: 'single-line', label: '<p>Name</p>', required: false },
    {
      id: 'cv',
      type: 'file-upload',
      label: '<p>Your CV</p>',
      required: true,
      fileUpload: { kinds: ['pdf'], maxSizeMb: 1, maxFiles: 1 },
    },
  ],
};

const SITE_KEY = 'site-key';

const renderForm = async (
  overrides: Record<string, unknown> = {},
  entry = '/forms/form-1',
) => {
  axios.mockImplementation((url: string) =>
    Promise.resolve(
      url === '/forms/protection-config'
        ? { data: { data: { turnstileSiteKey: SITE_KEY } } }
        : { data: { data: { form: { ...form, ...overrides } } } },
    ),
  );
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
  await screen.findByText('Job application');
};

const submit = () =>
  fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);
const chooseCv = () =>
  fireEvent.change(screen.getByTestId('file-input-cv'), {
    target: { files: [new File(['%PDF-1.7'], 'cv.pdf')] },
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  embed.isFramed.mockReturnValue(false);
  delete window.turnstile;
});

describe('public form with a file upload question', () => {
  it('does not submit a required file question without a file', async () => {
    await renderForm();

    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('waits for uploads that are still running', async () => {
    axios.post.mockReturnValue(new Promise(() => {}));
    await renderForm();

    chooseCv();
    await screen.findByText('Uploading…');
    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please wait until your files are uploaded',
      ),
    );
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('submits the ids of the uploaded files and then clears them', async () => {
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
    await renderForm();

    chooseCv();
    await screen.findByText('8 B');
    expect(axios.post).toHaveBeenCalledWith(
      '/forms/form-1/uploads/cv',
      expect.any(FormData),
    );
    submit();

    await vi.waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith('/forms/form-1/responses', {
        website: '',
        elapsedMs: expect.any(Number),
        response: [
          {
            elementId: 'name',
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: null,
          },
          {
            elementId: 'cv',
            elementType: 'file-upload',
            question: '<p>Your CV</p>',
            // Only the id: the server looks up everything else.
            answer: [fileId],
          },
        ],
      }),
    );
    // The thank-you panel takes the place of the questions...
    fireEvent.click(
      await screen.findByRole('button', { name: 'Submit another response' }),
    );
    // ...and a file belongs to one response: the new form starts without it.
    await screen.findByTestId('file-input-cv');
    expect(screen.queryByText('cv.pdf')).not.toBeInTheDocument();
  });
});

const simpleForm = {
  elements: [
    { id: 'name', type: 'single-line', label: '<p>Name</p>', required: false },
  ],
};
const lastSubmission = () =>
  axios.post.mock.calls
    .filter(([url]) => url.endsWith('/responses'))
    .slice(-1)[0][1];

describe('public form: closed state', () => {
  it('shows the closed message instead of the questions', async () => {
    await renderForm({
      closed: true,
      closedMessage: 'Registration is over.\nSee you next year!',
    });

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Job application');
    expect(status).toHaveTextContent('Registration is over.');
    expect(status).toHaveTextContent('See you next year!');
    expect(screen.queryByText('Your CV')).not.toBeInTheDocument();
    expect(screen.queryByTestId('file-input-cv')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Submit Form' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Clear Form' }),
    ).not.toBeInTheDocument();
    expect(document.querySelector('input[name="website"]')).toBeNull();
  });

  it('falls back to the default message', async () => {
    await renderForm({ closed: true, closedMessage: null });

    expect(screen.getByRole('status')).toHaveTextContent(
      'The form is no longer accepting submissions',
    );
  });

  it('treats a form that is switched off as closed', async () => {
    await renderForm({ isActive: false });

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Submit Form' }),
    ).not.toBeInTheDocument();
  });

  it('shows the owner’s reason and reloads the form when a submission is refused', async () => {
    axios.post.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: {
          status: 400,
          data: {
            message: 'All seats are taken.',
            code: 'FORM_CLOSED',
            data: { customClosedMessage: 'All seats are taken.' },
          },
        },
      }),
    );
    await renderForm(simpleForm);
    const viewsBefore = axios.mock.calls.length;

    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('All seats are taken.'),
    );
    await vi.waitFor(() =>
      expect(axios.mock.calls.length).toBeGreaterThan(viewsBefore),
    );
  });
});

describe('public form: honeypot', () => {
  it('has a trap field that people cannot see, reach or hear', async () => {
    await renderForm(simpleForm);

    const trap = document.querySelector<HTMLInputElement>(
      'input[name="website"]',
    )!;
    expect(trap).not.toBeNull();
    expect(trap).toHaveAttribute('tabindex', '-1');
    expect(trap).toHaveAttribute('autocomplete', 'off');
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(trap).toHaveValue('');
    // Not in the accessibility tree, so no screen reader announces it.
    expect(screen.queryAllByRole('textbox')).not.toContain(trap);
    expect(screen.getAllByRole('textbox', { hidden: true })).toContain(trap);
  });

  it('sends the trap empty and the time the form was on screen', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    await renderForm(simpleForm);

    clock.mockReturnValue(8500);
    submit();

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(lastSubmission()).toMatchObject({ website: '', elapsedMs: 7500 });
    expect(lastSubmission()).not.toHaveProperty('turnstileToken');
    clock.mockRestore();
  });

  it('sends whatever a bot typed into the trap', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(simpleForm);

    // Bots set the value directly, without any React event.
    document.querySelector<HTMLInputElement>('input[name="website"]')!.value =
      'https://spam.example';
    submit();

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(lastSubmission().website).toBe('https://spam.example');
  });
});

describe('public form: Turnstile', () => {
  type WidgetOptions = {
    sitekey: string;
    callback: (token: string) => void;
    'expired-callback': () => void;
  };
  const fakeTurnstile = () => {
    const api = {
      render: vi.fn((_container: HTMLElement, _options: WidgetOptions) => {
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    window.turnstile = api as unknown as typeof window.turnstile;
    const options = () => api.render.mock.calls[0][1];
    const pass = (token: string) => act(() => options().callback(token));
    const expire = () => act(() => options()['expired-callback']());
    return { api, pass, expire };
  };

  it('does not load anything for a form without the check', async () => {
    const { api } = fakeTurnstile();
    await renderForm(simpleForm);

    expect(axios).not.toHaveBeenCalledWith('/forms/protection-config');
    expect(api.render).not.toHaveBeenCalled();
    expect(screen.queryByTestId('turnstile-widget')).not.toBeInTheDocument();
  });

  it('renders the widget with the site key from the server', async () => {
    const { api } = fakeTurnstile();
    await renderForm({ ...simpleForm, turnstileRequired: true });

    await vi.waitFor(() => expect(api.render).toHaveBeenCalledTimes(1));
    expect(axios).toHaveBeenCalledWith('/forms/protection-config');
    expect(api.render.mock.calls[0][0]).toBe(
      screen.getByTestId('turnstile-widget'),
    );
    expect(api.render.mock.calls[0][1]).toMatchObject({ sitekey: SITE_KEY });
  });

  it('does not submit before the check is passed', async () => {
    const { api } = fakeTurnstile();
    await renderForm({ ...simpleForm, turnstileRequired: true });
    await vi.waitFor(() => expect(api.render).toHaveBeenCalled());

    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please complete the “I am human” check first',
      ),
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('sends the token and asks for a new one afterwards', async () => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    const { api, pass } = fakeTurnstile();
    await renderForm({ ...simpleForm, turnstileRequired: true });
    await vi.waitFor(() => expect(api.render).toHaveBeenCalled());

    pass('token-1');
    submit();

    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
    expect(lastSubmission().turnstileToken).toBe('token-1');

    // The used token is gone: another response needs a new pass.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Submit another response' }),
    );
    await vi.waitFor(() => expect(api.render).toHaveBeenCalledTimes(2));
    submit();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('resets the check after a failed submission and shows why it failed', async () => {
    axios.post.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: {
          status: 503,
          data: {
            message: 'The check could not be confirmed right now.',
            code: 'TURNSTILE_UNAVAILABLE',
          },
        },
      }),
    );
    const { api, pass } = fakeTurnstile();
    await renderForm({ ...simpleForm, turnstileRequired: true });
    await vi.waitFor(() => expect(api.render).toHaveBeenCalled());

    pass('token-1');
    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'The “I am human” check could not be confirmed right now. Your answers were not sent. Please try again in a moment.',
      ),
    );
    await vi.waitFor(() => expect(api.reset).toHaveBeenCalledWith('widget-1'));
  });

  it('forgets a token that expired', async () => {
    const { api, pass, expire } = fakeTurnstile();
    await renderForm({ ...simpleForm, turnstileRequired: true });
    await vi.waitFor(() => expect(api.render).toHaveBeenCalled());

    pass('token-1');
    expire();
    submit();

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(axios.post).not.toHaveBeenCalled();
  });
});

describe('public form: after submitting', () => {
  const send = async (
    afterSubmit?: Record<string, unknown>,
    entry?: string,
  ) => {
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm({ ...simpleForm, afterSubmit }, entry);
    submit();
    return screen.findByRole('status');
  };

  it('shows the default thank-you text in place of the questions', async () => {
    const panel = await send();

    expect(panel).toHaveTextContent('Your response has been recorded.');
    expect(
      screen.queryByRole('button', { name: 'Submit Form' }),
    ).not.toBeInTheDocument();
    expect(embed.leaveTo).not.toHaveBeenCalled();
  });

  it('shows the owner’s message as text, never as markup', async () => {
    const message = 'Thanks!\n<img src=x onerror="alert(1)"> <b>bye</b>';
    const panel = await send({
      message,
      redirectUrl: null,
      allowAnother: true,
    });

    expect(panel).toHaveTextContent(
      '<img src=x onerror="alert(1)"> <b>bye</b>',
    );
    expect(panel.querySelector('img, b')).toBeNull();
  });

  it('brings back an empty form for another response', async () => {
    await send({ message: null, redirectUrl: null, allowAnother: true });

    fireEvent.click(
      screen.getByRole('button', { name: 'Submit another response' }),
    );

    expect(
      (await screen.findAllByRole('button', { name: 'Submit Form' })).length,
    ).toBe(2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers no second response when the owner turned that off', async () => {
    await send({ message: 'Done', redirectUrl: null, allowAnother: false });

    expect(
      screen.queryByRole('button', { name: 'Submit another response' }),
    ).not.toBeInTheDocument();
  });

  it('names the destination and then leaves for the stored address', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const panel = await send({
      message: 'Not shown',
      redirectUrl: 'https://example.com/thanks?x=1',
      allowAnother: true,
    });

    expect(panel).toHaveTextContent('Taking you to example.com');
    expect(panel).not.toHaveTextContent('Not shown');
    expect(screen.getByRole('link', { name: 'Continue now' })).toHaveAttribute(
      'href',
      'https://example.com/thanks?x=1',
    );
    expect(embed.leaveTo).not.toHaveBeenCalled();

    act(() => void vi.advanceTimersByTime(1500));

    expect(embed.leaveTo).toHaveBeenCalledTimes(1);
    expect(embed.leaveTo.mock.calls[0][0].href).toBe(
      'https://example.com/thanks?x=1',
    );
    expect(embed.leaveTo.mock.calls[0][1]).toBe(false);
  });

  it('never takes the destination from the address of the page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const panel = await send(
      { message: null, redirectUrl: null, allowAnother: true },
      '/forms/form-1?redirectUrl=https://evil.example/&redirect=https://evil.example/&next=//evil.example',
    );

    act(() => void vi.advanceTimersByTime(5000));

    expect(panel).toHaveTextContent('Your response has been recorded.');
    expect(
      screen.queryByRole('link', { name: 'Continue now' }),
    ).not.toBeInTheDocument();
    expect(embed.leaveTo).not.toHaveBeenCalled();
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'x'])(
    'does not follow the stored address %s',
    async redirectUrl => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const panel = await send({
        message: null,
        redirectUrl,
        allowAnother: true,
      });

      act(() => void vi.advanceTimersByTime(5000));

      expect(panel).toHaveTextContent('Your response has been recorded.');
      expect(
        screen.queryByRole('link', { name: 'Continue now' }),
      ).not.toBeInTheDocument();
      expect(embed.leaveTo).not.toHaveBeenCalled();
    },
  );
});

describe('public form: embedded', () => {
  const parent = window.parent;
  const postMessage = vi.fn();
  const fakeParent = (height: number) => {
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      height,
    } as DOMRect);
  };

  afterEach(() => {
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: parent,
    });
    vi.restoreAllMocks();
  });

  it('keeps the app header on the normal page and posts nothing', async () => {
    fakeParent(480.2);
    await renderForm(simpleForm);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('drops the app header with ?embed=1 and reports its height', async () => {
    fakeParent(480.2);
    await renderForm(simpleForm, '/forms/form-1?embed=1');

    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Easy Quick Form' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Submit Form' })).toHaveLength(
      1,
    );
    expect(postMessage).toHaveBeenCalledWith(
      { type: 'eqf:height', formId: 'form-1', height: 481 },
      '*',
    );
  });

  it('treats a form framed without the parameter the same way', async () => {
    embed.isFramed.mockReturnValue(true);
    fakeParent(300);
    await renderForm(simpleForm);

    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(postMessage).toHaveBeenCalledWith(
      { type: 'eqf:height', formId: 'form-1', height: 300 },
      '*',
    );
  });

  it('takes the page around it along when it redirects', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    axios.post.mockResolvedValue({ data: { status: 'success' } });
    await renderForm(
      {
        ...simpleForm,
        afterSubmit: {
          message: null,
          redirectUrl: 'https://example.com/thanks',
          allowAnother: true,
        },
      },
      '/forms/form-1?embed=1',
    );
    submit();
    await screen.findByRole('status');

    expect(screen.getByRole('link', { name: 'Continue now' })).toHaveAttribute(
      'target',
      '_top',
    );
    act(() => void vi.advanceTimersByTime(1500));
    expect(embed.leaveTo.mock.calls[0][1]).toBe(true);
  });
});
