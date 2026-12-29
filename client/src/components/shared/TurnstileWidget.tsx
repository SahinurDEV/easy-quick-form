import { useEffect, useRef, useState } from 'react';

import { useFormT } from '../../i18n';

const SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      language?: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | undefined;

/** Adds Cloudflare's script to the page once, only when a form needs it. */
const loadTurnstile = () => {
  if (window.turnstile) return Promise.resolve(window.turnstile);

  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () =>
      window.turnstile
        ? resolve(window.turnstile)
        : reject(new Error('Turnstile did not start'));
    script.onerror = () => {
      // Let the next form (or a retry) try again.
      scriptPromise = undefined;
      script.remove();
      reject(new Error('Turnstile could not be loaded'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
};

interface Props {
  siteKey: string;
  /** Called with the token once the visitor passed, and with null when it is no longer valid. */
  onToken: (token: string | null) => void;
  /** Change it to get a fresh challenge: a token can be used only once. */
  resetKey?: number;
}

export default function TurnstileWidget({
  siteKey,
  onToken,
  resetKey = 0,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const onTokenRef = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const { t, locale } = useFormT();

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;

    loadTurnstile()
      .then(api => {
        if (cancelled || !containerRef.current) return;
        const id = api.render(containerRef.current, {
          sitekey: siteKey,
          // Cloudflare's own texts, in the language of the form.
          language: locale,
          // The app has its own theme switch, which wins over the system one.
          theme: document.documentElement.classList.contains('dark')
            ? 'dark'
            : 'light',
          callback: token => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => {
            onTokenRef.current(null);
            setFailed(true);
          },
        });
        widgetRef.current = { api, id };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetRef.current) {
        widgetRef.current.api.remove(widgetRef.current.id);
        widgetRef.current = null;
      }
    };
  }, [siteKey, locale]);

  useEffect(() => {
    if (resetKey === 0 || !widgetRef.current) return;
    widgetRef.current.api.reset(widgetRef.current.id);
  }, [resetKey]);

  return (
    <div className="space-y-2">
      <div ref={containerRef} data-testid="turnstile-widget" />
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t('form.turnstile.blocked')}
        </p>
      ) : null}
    </div>
  );
}
