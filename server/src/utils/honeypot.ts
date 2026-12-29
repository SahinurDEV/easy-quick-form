/** Name of the hidden form field. People never see it; many bots fill it in. */
export const HONEYPOT_FIELD = 'website';
/** Name of the field with the milliseconds between showing and submitting. */
export const ELAPSED_FIELD = 'elapsedMs';
/**
 * Nobody reads a form, answers it and presses submit within a second of it
 * appearing; scripts do. Kept low on purpose: a response that trips this is
 * dropped without a word, so a fast person must never be caught by it.
 */
export const MIN_SUBMIT_MS = 1000;

export type HoneypotReason = 'field' | 'too-fast';

/**
 * Looks at the two extra fields the form page sends next to `response`.
 * Both are optional: a request without them (an API client, or a page that
 * was loaded before this existed) is not treated as a bot.
 */
export const honeypotReason = (
  body: Record<string, unknown>,
): HoneypotReason | null => {
  const trap = body[HONEYPOT_FIELD];
  if (trap !== undefined && trap !== null && trap !== '') return 'field';

  const elapsed = body[ELAPSED_FIELD];
  if (elapsed !== undefined && elapsed !== null) {
    if (typeof elapsed !== 'number' || !(elapsed >= MIN_SUBMIT_MS))
      return 'too-fast';
  }

  return null;
};
