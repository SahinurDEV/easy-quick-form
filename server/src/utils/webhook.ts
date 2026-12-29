import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { resolveSafeUrl, UnsafeUrlError, type SafeTarget } from './safeUrl';

export const WEBHOOK_SIGNATURE_HEADER = 'X-EQF-Signature';
export const WEBHOOK_TIMEOUT_MS = 5000;

export type WebhookEvent = 'response.created' | 'webhook.test';

export interface WebhookResult {
  ok: boolean;
  /** HTTP status of the last attempt, when the endpoint answered. */
  status?: number;
  error?: string;
  attempts: number;
}

export const generateWebhookSecret = () =>
  `whsec_${randomBytes(32).toString('hex')}`;

/** `sha256=<hex HMAC-SHA256 of the exact request body>` */
export const signWebhookBody = (secret: string, body: string) =>
  `sha256=${createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`;

export interface PinnedRequest {
  target: SafeTarget;
  body: string;
  headers: Record<string, string>;
  timeoutMs: number;
}

/**
 * POSTs to `target.url` but connects to `target.address`, the address that was
 * validated, instead of resolving the host a second time. The Host header and
 * the TLS server name still use the original host. Redirects are not followed
 * and the response body is not read.
 */
export const sendPinnedRequest = ({
  target,
  body,
  headers,
  timeoutMs,
}: PinnedRequest): Promise<{ status: number }> =>
  new Promise((resolve, reject) => {
    const { url, address, family } = target;
    const pinnedLookup = ((_hostname, options, callback) => {
      if (typeof options === 'object' && options.all)
        callback(null, [{ address, family }]);
      else callback(null, address, family);
    }) as LookupFunction;

    const request = (url.protocol === 'https:' ? https : http).request(
      url,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
        // No keep-alive pool: every delivery uses a fresh, pinned connection.
        agent: false,
        lookup: pinnedLookup,
      },
      response => {
        resolve({ status: response.statusCode ?? 0 });
        response.destroy();
      },
    );

    // One deadline for the whole exchange (connect, TLS, response headers).
    const timer = setTimeout(
      () => request.destroy(new Error('Request timed out')),
      timeoutMs,
    );
    request.on('error', reject);
    request.on('close', () => clearTimeout(timer));
    request.end(body);
  });

// Replaceable in tests, so no test ever opens a real connection.
export const webhookInternals = {
  resolve: resolveSafeUrl as (url: string) => Promise<SafeTarget>,
  send: sendPinnedRequest,
  retryDelayMs: 1000,
};

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const describeError = (error: unknown) => {
  if (error instanceof UnsafeUrlError) return error.message;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (error instanceof Error && error.message === 'Request timed out')
    return 'The request timed out';
  return code ? `Could not connect (${code})` : 'Could not connect';
};

interface DeliverOptions {
  url: string;
  secret: string;
  event: WebhookEvent;
  payload: Record<string, unknown>;
  /** Retry once after a network error or a 5xx answer. */
  retry?: boolean;
}

/**
 * Signs and delivers one webhook. The URL is validated and resolved again for
 * every attempt. Never throws: failures are reported in the result.
 */
export async function deliverWebhook({
  url,
  secret,
  event,
  payload,
  retry = false,
}: DeliverOptions): Promise<WebhookResult> {
  const body = JSON.stringify({ event, ...payload });
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'EasyQuickForm-Webhook/1.0',
    'X-EQF-Event': event,
    'X-EQF-Delivery': randomUUID(),
    [WEBHOOK_SIGNATURE_HEADER]: signWebhookBody(secret, body),
  };

  const maxAttempts = retry ? 2 : 1;
  let result: WebhookResult = { ok: false, attempts: 0 };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) await wait(webhookInternals.retryDelayMs);

    try {
      const target = await webhookInternals.resolve(url);
      const { status } = await webhookInternals.send({
        target,
        body,
        headers,
        timeoutMs: WEBHOOK_TIMEOUT_MS,
      });
      result = { ok: status >= 200 && status < 300, status, attempts: attempt };
      // Anything but a server error is final: 3xx is not followed and 4xx
      // would fail the same way again.
      if (status < 500) return result;
      result.error = `The endpoint answered with HTTP ${status}`;
    } catch (error) {
      result = { ok: false, error: describeError(error), attempts: attempt };
      // A URL that is not allowed will not become allowed by retrying.
      if (error instanceof UnsafeUrlError) return result;
    }
  }

  return result;
}
