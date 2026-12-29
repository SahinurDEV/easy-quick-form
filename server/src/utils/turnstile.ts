import { env } from './env';
import logger from './logger';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
/** Cloudflare caps a token at 2048 characters. */
const MAX_TOKEN_LENGTH = 2048;

/** Turnstile is an optional integration: it needs both keys. */
export const isTurnstileConfigured = () =>
  Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

/** The key the widget is rendered with. Public; the secret is never sent. */
export const turnstileSiteKey = () =>
  isTurnstileConfigured() ? (env.TURNSTILE_SITE_KEY ?? null) : null;

/**
 * Whether a submission to this form must carry a Turnstile token. Without
 * keys on the server the widget cannot even be shown, so a form whose owner
 * turned the challenge on falls back to the other protections.
 */
export const requiresTurnstile = (form: {
  submission?: { turnstile?: boolean } | null;
}) => Boolean(form.submission?.turnstile) && isTurnstileConfigured();

// Replaceable in tests, so no test ever calls Cloudflare.
export const turnstileInternals = {
  fetch: (url: string, init: RequestInit) => fetch(url, init),
  timeoutMs: 5000,
};

/**
 * - `ok`: Cloudflare confirmed the token.
 * - `invalid`: the token is missing, wrong, expired or was used before.
 * - `unavailable`: Cloudflare could not be asked or rejected our request.
 *   The submission is refused in that case too (fail closed).
 */
export type TurnstileOutcome = 'ok' | 'invalid' | 'unavailable';

// Answers that are about the visitor's token. Everything else (bad secret,
// bad request, internal error) is a problem on our side or Cloudflare's.
const TOKEN_ERRORS = new Set([
  'missing-input-response',
  'invalid-input-response',
  'timeout-or-duplicate',
]);

export async function verifyTurnstileToken(
  token: unknown,
  remoteIp?: string,
): Promise<TurnstileOutcome> {
  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > MAX_TOKEN_LENGTH
  )
    return 'invalid';

  try {
    const response = await turnstileInternals.fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
        ...(remoteIp ? { remoteip: remoteIp } : {}),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(turnstileInternals.timeoutMs),
    });
    if (!response.ok) {
      logger.error(
        { status: response.status },
        'Turnstile verification failed: unexpected HTTP status',
      );
      return 'unavailable';
    }

    const result = (await response.json()) as {
      success?: unknown;
      'error-codes'?: unknown;
    };
    if (result.success === true) return 'ok';

    const codes = Array.isArray(result['error-codes'])
      ? result['error-codes'].filter(
          (code): code is string => typeof code === 'string',
        )
      : [];
    if (codes.length > 0 && codes.every(code => TOKEN_ERRORS.has(code)))
      return 'invalid';

    logger.error({ codes }, 'Turnstile verification failed: check the keys');
    return 'unavailable';
  } catch (err) {
    logger.error({ err }, 'Turnstile verification failed: no answer');
    return 'unavailable';
  }
}
