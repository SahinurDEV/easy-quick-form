import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SubmissionSettingsDialog, {
  type SubmissionSettings,
} from './SubmissionSettingsDialog';

type Api = ReturnType<typeof vi.fn> & { patch: ReturnType<typeof vi.fn> };

const api = vi.hoisted(() => {
  const fn = vi.fn() as unknown as Api;
  fn.patch = vi.fn();
  return fn;
});
vi.mock('../../hooks/useAxiosPrivate', () => ({ default: () => api }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const PATH = '/forms/form-1/submission-settings';

const settings = (
  overrides: Partial<SubmissionSettings> = {},
): SubmissionSettings => ({
  turnstileEnabled: false,
  turnstileAvailable: true,
  maxResponses: null,
  closesAt: null,
  closedMessage: null,
  defaultClosedMessage: 'The form is no longer accepting submissions',
  thankYouMessage: null,
  defaultThankYouMessage: 'Your response has been recorded.',
  redirectUrl: null,
  allowAnotherResponse: true,
  responseCount: 3,
  closedReason: null,
  ...overrides,
});

const reply = (value: SubmissionSettings) => ({
  data: { data: { settings: value } },
});

const closeHandler = vi.fn();

// Radix measures a switch that sits inside a <form>; jsdom cannot.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

async function openDialog(initial: SubmissionSettings) {
  api.mockResolvedValue(reply(initial));
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <SubmissionSettingsDialog formId="form-1" closeHandler={closeHandler}>
        <button type="button">Limits</button>
      </SubmissionSettingsDialog>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Limits' }));
  await screen.findByLabelText('Close after this many responses');
  return user;
}

const save = () => screen.getByRole('button', { name: 'Save limits' });
const humanCheck = () => screen.getByRole('switch', { name: /I am human/ });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('SubmissionSettingsDialog', () => {
  it('loads the settings only once the dialog is opened', async () => {
    api.mockResolvedValue(reply(settings()));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SubmissionSettingsDialog formId="form-1" closeHandler={closeHandler}>
          <button type="button">Limits</button>
        </SubmissionSettingsDialog>
      </QueryClientProvider>,
    );
    expect(api).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Limits' }));

    expect(
      await screen.findByLabelText('Close after this many responses'),
    ).toHaveValue(null);
    expect(api).toHaveBeenCalledWith(PATH);
    expect(screen.getByText(/3 responses so far/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it('turns the “I am human” check on', async () => {
    const user = await openDialog(settings());
    api.patch.mockResolvedValue(reply(settings({ turnstileEnabled: true })));

    expect(humanCheck()).not.toBeChecked();
    await user.click(humanCheck());

    expect(api.patch).toHaveBeenCalledWith(PATH, { turnstileEnabled: true });
    await waitFor(() => expect(humanCheck()).toBeChecked());
    expect(toast.success).toHaveBeenCalledWith('The “I am human” check is on');
  });

  it('disables the check and explains why when the server has no keys', async () => {
    await openDialog(settings({ turnstileAvailable: false }));

    expect(humanCheck()).toBeDisabled();
    expect(
      screen.getByText(/Cloudflare Turnstile is not set up on this server/),
    ).toBeInTheDocument();
    expect(humanCheck()).toHaveAccessibleDescription(/not set up/);
  });

  it('still lets the owner turn the check off after the keys were removed', async () => {
    const user = await openDialog(
      settings({ turnstileAvailable: false, turnstileEnabled: true }),
    );
    api.patch.mockResolvedValue(reply(settings({ turnstileAvailable: false })));

    expect(humanCheck()).toBeEnabled();
    await user.click(humanCheck());

    expect(api.patch).toHaveBeenCalledWith(PATH, { turnstileEnabled: false });
    await waitFor(() => expect(humanCheck()).toBeDisabled());
  });

  it('saves a response limit, a closing time and a message', async () => {
    const user = await openDialog(settings());
    const closesAt = new Date(2027, 0, 31, 17, 30).toISOString();
    api.patch.mockResolvedValue(
      reply(
        settings({ maxResponses: 50, closesAt, closedMessage: 'Sold out.' }),
      ),
    );

    await user.type(
      screen.getByLabelText('Close after this many responses'),
      '50',
    );
    // The value of a datetime-local input is in the browser's own zone.
    fireEvent.change(screen.getByLabelText('Close at this date and time'), {
      target: { value: '2027-01-31T17:30' },
    });
    await user.type(
      screen.getByLabelText('Message shown when the form is closed'),
      ' Sold out. ',
    );
    await user.click(save());

    expect(api.patch).toHaveBeenCalledWith(PATH, {
      maxResponses: 50,
      closesAt,
      closedMessage: 'Sold out.',
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Limits saved'),
    );
    // Shows what was saved and has nothing left to save.
    expect(screen.getByLabelText('Close at this date and time')).toHaveValue(
      '2027-01-31T17:30',
    );
    expect(save()).toBeDisabled();
  });

  it('removes the limits when the fields are emptied', async () => {
    const user = await openDialog(
      settings({
        maxResponses: 10,
        closesAt: new Date(2027, 0, 31, 17, 30).toISOString(),
        closedMessage: 'Closed.',
      }),
    );
    api.patch.mockResolvedValue(reply(settings()));

    expect(
      screen.getByLabelText('Close after this many responses'),
    ).toHaveValue(10);
    await user.clear(screen.getByLabelText('Close after this many responses'));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await user.clear(
      screen.getByLabelText('Message shown when the form is closed'),
    );
    await user.click(save());

    expect(api.patch).toHaveBeenCalledWith(PATH, {
      maxResponses: null,
      closesAt: null,
      closedMessage: null,
    });
  });

  it.each(['0', '2.5', '1000001'])(
    'does not send an invalid limit (%s)',
    async value => {
      const user = await openDialog(settings());

      await user.type(
        screen.getByLabelText('Close after this many responses'),
        value,
      );
      await user.click(save());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /whole number from 1 to/,
      );
      expect(api.patch).not.toHaveBeenCalled();
    },
  );

  it('shows the server’s message next to the field it is about', async () => {
    const user = await openDialog(settings());
    api.patch.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: {
          data: {
            message: 'Validation failed!',
            errors: { closesAt: ['Enter a valid date and time'] },
          },
        },
      }),
    );

    await user.type(
      screen.getByLabelText('Close after this many responses'),
      '5',
    );
    await user.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a valid date and time',
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ['limit', /reached its response limit/],
    ['date', /closing time has passed/],
    ['inactive', /switched off in My Forms/],
  ] as const)('says why the form is closed (%s)', async (reason, text) => {
    await openDialog(settings({ closedReason: reason }));

    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('shows no closed notice for an open form', async () => {
    await openDialog(settings());

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  describe('after submitting', () => {
    const saveAfter = () => screen.getByRole('button', { name: 'Save' });

    it('saves a thank-you message and the “submit another” choice', async () => {
      const user = await openDialog(settings());
      const next = settings({
        thankYouMessage: 'Thanks a lot',
        allowAnotherResponse: false,
      });
      api.patch.mockResolvedValue(reply(next));

      expect(saveAfter()).toBeDisabled();
      expect(screen.getByLabelText('Thank-you message')).toHaveAttribute(
        'placeholder',
        'Your response has been recorded.',
      );
      await user.type(
        screen.getByLabelText('Thank-you message'),
        '  Thanks a lot ',
      );
      await user.click(
        screen.getByRole('switch', { name: /Submit another response/ }),
      );
      await user.click(saveAfter());

      await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith(PATH, {
          thankYouMessage: 'Thanks a lot',
          redirectUrl: null,
          allowAnotherResponse: false,
        }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          'After-submit settings saved',
        ),
      );
      expect(screen.getByLabelText('Thank-you message')).toHaveValue(
        'Thanks a lot',
      );
      expect(saveAfter()).toBeDisabled();
    });

    it('saves a redirect address and says the message is then not shown', async () => {
      const user = await openDialog(settings({ thankYouMessage: 'Thanks' }));
      api.patch.mockResolvedValue(
        reply(
          settings({
            thankYouMessage: 'Thanks',
            redirectUrl: 'https://example.com/thanks',
          }),
        ),
      );

      await user.type(
        screen.getByLabelText('Or send people to this page'),
        'https://example.com/thanks',
      );
      expect(
        screen.getByText(/Not shown while a redirect address is set/),
      ).toBeInTheDocument();
      await user.click(saveAfter());

      await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith(PATH, {
          thankYouMessage: 'Thanks',
          redirectUrl: 'https://example.com/thanks',
          allowAnotherResponse: true,
        }),
      );
    });

    it.each(['javascript:alert(1)', 'example.com', '/thanks', 'ftp://a.b/c'])(
      'does not send the address %s',
      async address => {
        const user = await openDialog(settings());

        await user.type(
          screen.getByLabelText('Or send people to this page'),
          address,
        );
        await user.click(saveAfter());

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'Enter a full address starting with http:// or https://',
        );
        expect(api.patch).not.toHaveBeenCalled();
      },
    );

    it('removes a redirect address when the field is emptied', async () => {
      const user = await openDialog(
        settings({ redirectUrl: 'https://example.com/thanks' }),
      );
      api.patch.mockResolvedValue(reply(settings()));

      await user.clear(screen.getByLabelText('Or send people to this page'));
      await user.click(saveAfter());

      await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith(PATH, {
          thankYouMessage: null,
          redirectUrl: null,
          allowAnotherResponse: true,
        }),
      );
    });

    it('shows the server’s message next to the address', async () => {
      const user = await openDialog(settings());
      api.patch.mockRejectedValue(
        Object.assign(new Error('Bad request'), {
          isAxiosError: true,
          response: {
            status: 400,
            data: { errors: { redirectUrl: ['The URL is too long'] } },
          },
        }),
      );

      await user.type(
        screen.getByLabelText('Or send people to this page'),
        'https://example.com/x',
      );
      await user.click(saveAfter());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The URL is too long',
      );
    });
  });
});
