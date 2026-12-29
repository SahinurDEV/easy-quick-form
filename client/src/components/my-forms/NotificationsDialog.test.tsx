import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotificationsDialog, {
  type NotificationSettings,
} from './NotificationsDialog';

type Api = ReturnType<typeof vi.fn> & {
  patch: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
};

const api = vi.hoisted(() => {
  const fn = vi.fn() as unknown as Api;
  fn.patch = vi.fn();
  fn.post = vi.fn();
  return fn;
});
vi.mock('../../hooks/useAxiosPrivate', () => ({ default: () => api }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const SECRET = 'whsec_' + 'a'.repeat(64);
const BASE = '/forms/form-1/notifications';

const settings = (
  overrides: Partial<NotificationSettings> = {},
): NotificationSettings => ({
  emailOnResponse: false,
  emailAvailable: true,
  email: 'owner@example.com',
  webhookUrl: null,
  webhookSecret: null,
  ...overrides,
});

const reply = (notifications: NotificationSettings) => ({
  data: { data: { notifications } },
});

const closeHandler = vi.fn();

async function openDialog(initial: NotificationSettings) {
  api.mockResolvedValue(reply(initial));
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NotificationsDialog formId="form-1" closeHandler={closeHandler}>
        <button type="button">Notifications</button>
      </NotificationsDialog>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Notifications' }));
  await screen.findByLabelText('Webhook URL');
  return user;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('NotificationsDialog', () => {
  it('loads the settings only once the dialog is opened', async () => {
    api.mockResolvedValue(reply(settings()));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NotificationsDialog formId="form-1" closeHandler={closeHandler}>
          <button type="button">Notifications</button>
        </NotificationsDialog>
      </QueryClientProvider>,
    );
    expect(api).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole('button', { name: 'Notifications' }),
    );
    expect(await screen.findByLabelText('Webhook URL')).toHaveValue('');
    expect(api).toHaveBeenCalledWith(BASE);
  });

  it('turns email notifications on', async () => {
    const user = await openDialog(settings());
    api.patch.mockResolvedValue(reply(settings({ emailOnResponse: true })));

    const toggle = screen.getByRole('switch', {
      name: 'Email me new responses',
    });
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText('The answers are sent to owner@example.com.'),
    ).toBeInTheDocument();

    await user.click(toggle);

    expect(api.patch).toHaveBeenCalledWith(BASE, { emailOnResponse: true });
    await waitFor(() => expect(toggle).toBeChecked());
    expect(toast.success).toHaveBeenCalledWith('Email notifications turned on');
  });

  it('disables the email switch and explains why without SMTP', async () => {
    const user = await openDialog(settings({ emailAvailable: false }));

    const toggle = screen.getByRole('switch', {
      name: 'Email me new responses',
    });
    expect(toggle).toBeDisabled();
    expect(
      screen.getByText(/Email is not set up on this server/),
    ).toBeInTheDocument();

    await user.click(toggle);
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('hides the secret and test controls until a webhook is saved', async () => {
    await openDialog(settings());

    expect(screen.queryByLabelText('Signing secret')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Send test' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('checks the URL before saving it', async () => {
    const user = await openDialog(settings());

    await user.type(screen.getByLabelText('Webhook URL'), 'ftp://example.com');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid URL starting with http:// or https://',
    );
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('saves a webhook URL and then shows its secret', async () => {
    const user = await openDialog(settings());
    api.patch.mockResolvedValue(
      reply(
        settings({
          webhookUrl: 'https://example.com/hook',
          webhookSecret: SECRET,
        }),
      ),
    );

    await user.type(
      screen.getByLabelText('Webhook URL'),
      ' https://example.com/hook ',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(api.patch).toHaveBeenCalledWith(BASE, {
      webhookUrl: 'https://example.com/hook',
    });
    const secret = await screen.findByLabelText('Signing secret');
    expect(secret).toHaveValue(SECRET);
    expect(secret).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Webhook URL')).toHaveValue(
      'https://example.com/hook',
    );
  });

  it('shows why the server refused a URL', async () => {
    const user = await openDialog(settings());
    api.patch.mockRejectedValue({
      isAxiosError: true,
      response: {
        data: {
          message: 'Validation failed!',
          errors: { webhookUrl: ['The URL must point to a public address'] },
        },
      },
    });

    await user.type(
      screen.getByLabelText('Webhook URL'),
      'http://169.254.169.254/',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The URL must point to a public address',
    );
    expect(screen.queryByLabelText('Signing secret')).not.toBeInTheDocument();
  });

  describe('with a saved webhook', () => {
    const saved = settings({
      webhookUrl: 'https://example.com/hook',
      webhookSecret: SECRET,
    });

    it('reveals and copies the secret', async () => {
      const user = await openDialog(saved);
      const writeText = vi
        .spyOn(navigator.clipboard, 'writeText')
        .mockResolvedValue();

      const secret = screen.getByLabelText('Signing secret');
      expect(secret).toHaveAttribute('type', 'password');

      await user.click(screen.getByRole('button', { name: 'Show secret' }));
      expect(secret).toHaveAttribute('type', 'text');
      await user.click(screen.getByRole('button', { name: 'Hide secret' }));
      expect(secret).toHaveAttribute('type', 'password');

      await user.click(screen.getByRole('button', { name: 'Copy secret' }));
      expect(writeText).toHaveBeenCalledWith(SECRET);
      expect(toast.success).toHaveBeenCalledWith('Secret copied to clipboard');
    });

    it('regenerates the secret only after a confirmation', async () => {
      const user = await openDialog(saved);
      const newSecret = 'whsec_' + 'b'.repeat(64);
      api.post.mockResolvedValue(reply({ ...saved, webhookSecret: newSecret }));

      await user.click(screen.getByRole('button', { name: 'Regenerate' }));
      expect(api.post).not.toHaveBeenCalled();

      await user.click(
        screen.getByRole('button', { name: 'Yes, replace the secret' }),
      );
      expect(api.post).toHaveBeenCalledWith(BASE + '/webhook-secret');
      await waitFor(() =>
        expect(screen.getByLabelText('Signing secret')).toHaveValue(newSecret),
      );
      expect(
        screen.getByRole('button', { name: 'Regenerate' }),
      ).toBeInTheDocument();
    });

    it('sends a test and reports the HTTP status', async () => {
      const user = await openDialog(saved);
      api.post.mockResolvedValue({
        data: { data: { result: { ok: true, status: 200, error: null } } },
      });

      await user.click(screen.getByRole('button', { name: 'Send test' }));

      expect(api.post).toHaveBeenCalledWith(BASE + '/webhook-test');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Delivered. The endpoint answered with HTTP 200.',
      );
    });

    it('reports a failed test', async () => {
      const user = await openDialog(saved);
      api.post.mockResolvedValueOnce({
        data: { data: { result: { ok: false, status: 500, error: 'x' } } },
      });
      await user.click(screen.getByRole('button', { name: 'Send test' }));
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Not accepted. The endpoint answered with HTTP 500.',
      );

      api.post.mockResolvedValueOnce({
        data: {
          data: {
            result: { ok: false, status: null, error: 'The request timed out' },
          },
        },
      });
      await user.click(screen.getByRole('button', { name: 'Send test' }));
      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent(
          'Not delivered. The request timed out.',
        ),
      );
    });

    it('asks to save an edited URL before testing it', async () => {
      const user = await openDialog(saved);

      await user.type(screen.getByLabelText('Webhook URL'), '/v2');

      expect(screen.getByRole('button', { name: 'Send test' })).toBeDisabled();
      expect(screen.getByText('Save the URL first.')).toBeInTheDocument();
    });

    it('removes the webhook when the URL is cleared', async () => {
      const user = await openDialog(saved);
      api.patch.mockResolvedValue(reply(settings()));

      await user.clear(screen.getByLabelText('Webhook URL'));
      await user.click(screen.getByRole('button', { name: 'Remove' }));

      expect(api.patch).toHaveBeenCalledWith(BASE, { webhookUrl: '' });
      await waitFor(() =>
        expect(
          screen.queryByLabelText('Signing secret'),
        ).not.toBeInTheDocument(),
      );
    });
  });
});
