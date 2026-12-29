import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TurnstileWidget from './TurnstileWidget';

const script = () =>
  document.head.querySelector<HTMLScriptElement>(
    'script[src^="https://challenges.cloudflare.com/turnstile/"]',
  );

afterEach(() => {
  cleanup();
  script()?.remove();
  delete window.turnstile;
  document.documentElement.classList.remove('dark');
});

describe('TurnstileWidget', () => {
  it('says so when Cloudflare’s script cannot be loaded', async () => {
    const onToken = vi.fn();
    render(<TurnstileWidget siteKey="key" onToken={onToken} />);

    expect(script()).not.toBeNull();
    expect(script()!.src).toContain('render=explicit');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    act(() => script()!.onerror!(new Event('error')));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not be loaded/,
    );
    expect(onToken).not.toHaveBeenCalled();
  });

  it('loads the script once, renders in the app’s theme and cleans up', async () => {
    document.documentElement.classList.add('dark');
    const api = {
      render: vi.fn(() => 'id-1'),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    const onToken = vi.fn();
    const { unmount } = render(
      <TurnstileWidget siteKey="key" onToken={onToken} />,
    );

    window.turnstile = api;
    act(() => script()!.onload!(new Event('load')));
    await vi.waitFor(() => expect(api.render).toHaveBeenCalledTimes(1));

    const [container, options] = api.render.mock.calls[0] as unknown as [
      HTMLElement,
      Record<string, (...args: unknown[]) => void> & { theme: string },
    ];
    expect(container).toBe(screen.getByTestId('turnstile-widget'));
    expect(options).toMatchObject({ sitekey: 'key', theme: 'dark' });

    options.callback('token');
    expect(onToken).toHaveBeenLastCalledWith('token');
    act(() => options['error-callback']());
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    unmount();
    expect(api.remove).toHaveBeenCalledWith('id-1');
  });
});
