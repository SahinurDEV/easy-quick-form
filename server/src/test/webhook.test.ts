import {
  describe,
  it,
  expect,
  vi,
  afterEach,
  beforeAll,
  afterAll,
} from 'vitest';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { UnsafeUrlError, type SafeTarget } from '../utils/safeUrl';
import {
  deliverWebhook,
  generateWebhookSecret,
  sendPinnedRequest,
  signWebhookBody,
  webhookInternals,
} from '../utils/webhook';

const original = { ...webhookInternals };

afterEach(() => {
  Object.assign(webhookInternals, original);
});

const publicTarget = async (url: string): Promise<SafeTarget> => ({
  url: new URL(url),
  address: '93.184.216.34',
  family: 4,
});

describe('webhook signature', () => {
  it('is the hex HMAC-SHA256 of the body, prefixed with sha256=', () => {
    // RFC 4231 test case 2
    expect(signWebhookBody('Jefe', 'what do ya want for nothing?')).toBe(
      'sha256=5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });

  it('generates long random secrets', () => {
    const a = generateWebhookSecret();
    const b = generateWebhookSecret();
    expect(a).toMatch(/^whsec_[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});

describe('deliverWebhook', () => {
  it('sends a signed JSON body the receiver can verify', async () => {
    const send = vi.fn(async () => ({ status: 200 }));
    Object.assign(webhookInternals, { resolve: publicTarget, send });

    const result = await deliverWebhook({
      url: 'https://hooks.example.com/eqf',
      secret: 'whsec_test',
      event: 'response.created',
      payload: { formId: 'f1', answers: [{ question: 'Q', answer: 'ü' }] },
    });

    expect(result).toEqual({ ok: true, status: 200, attempts: 1 });
    const [{ body, headers, target, timeoutMs }] = send.mock.calls[0] as any;
    expect(JSON.parse(body)).toEqual({
      event: 'response.created',
      formId: 'f1',
      answers: [{ question: 'Q', answer: 'ü' }],
    });
    expect(headers['X-EQF-Signature']).toBe(
      'sha256=' + createHmac('sha256', 'whsec_test').update(body).digest('hex'),
    );
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['X-EQF-Event']).toBe('response.created');
    expect(target.address).toBe('93.184.216.34');
    expect(timeoutMs).toBe(5000);
  });

  it('retries once after a network error, then gives up', async () => {
    const send = vi.fn(async () => {
      throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
    });
    Object.assign(webhookInternals, {
      resolve: publicTarget,
      send,
      retryDelayMs: 0,
    });

    const result = await deliverWebhook({
      url: 'https://hooks.example.com/eqf',
      secret: 's',
      event: 'response.created',
      payload: {},
      retry: true,
    });

    expect(send).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      ok: false,
      error: 'Could not connect (ECONNREFUSED)',
      attempts: 2,
    });
  });

  it('retries once after a 5xx and succeeds on the second attempt', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ status: 204 });
    Object.assign(webhookInternals, {
      resolve: publicTarget,
      send,
      retryDelayMs: 0,
    });

    const result = await deliverWebhook({
      url: 'https://hooks.example.com/eqf',
      secret: 's',
      event: 'response.created',
      payload: {},
      retry: true,
    });

    expect(send).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ ok: true, status: 204, attempts: 2 });
  });

  it.each([301, 302, 400, 404, 410])(
    'does not retry or follow a %i answer',
    async status => {
      const send = vi.fn(async () => ({ status }));
      Object.assign(webhookInternals, { resolve: publicTarget, send });

      const result = await deliverWebhook({
        url: 'https://hooks.example.com/eqf',
        secret: 's',
        event: 'response.created',
        payload: {},
        retry: true,
      });

      expect(send).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ ok: false, status, attempts: 1 });
    },
  );

  it('does not retry unless asked to', async () => {
    const send = vi.fn(async () => ({ status: 500 }));
    Object.assign(webhookInternals, { resolve: publicTarget, send });

    const result = await deliverWebhook({
      url: 'https://hooks.example.com/eqf',
      secret: 's',
      event: 'webhook.test',
      payload: {},
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    expect(result.status).toBe(500);
  });

  it('validates the URL again at send time and never connects when it is refused', async () => {
    const send = vi.fn(async () => ({ status: 200 }));
    const resolve = vi.fn(async () => {
      throw new UnsafeUrlError('The URL must point to a public address');
    });
    Object.assign(webhookInternals, { resolve, send });

    const result = await deliverWebhook({
      url: 'https://rebound.example.com/eqf',
      secret: 's',
      event: 'response.created',
      payload: {},
      retry: true,
    });

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      error: 'The URL must point to a public address',
      attempts: 1,
    });
  });
});

// The low-level sender is exercised against a throwaway server on the loopback
// interface of the test machine; no request leaves the host.
describe('sendPinnedRequest', () => {
  let server: http.Server;
  let port: number;
  const seen: { url?: string; host?: string; body: string }[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => (body += chunk));
      req.on('end', () => {
        seen.push({ url: req.url, host: req.headers.host, body });
        if (req.url === '/redirect') {
          res.writeHead(302, { Location: '/followed' });
          res.end();
        } else if (req.url === '/hang') {
          // never answers
        } else {
          res.writeHead(200);
          res.end('ok');
        }
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  // The host name below does not exist: the request can only arrive if the
  // connection goes to the pinned address instead of resolving the name.
  const pinned = (path: string): SafeTarget => ({
    url: new URL(`http://pinned.invalid:${port}${path}`),
    address: '127.0.0.1',
    family: 4,
  });

  it('connects to the pinned address and keeps the original Host header', async () => {
    const result = await sendPinnedRequest({
      target: pinned('/hook'),
      body: '{"a":1}',
      headers: { 'Content-Type': 'application/json' },
      timeoutMs: 2000,
    });

    expect(result).toEqual({ status: 200 });
    expect(seen.at(-1)).toEqual({
      url: '/hook',
      host: `pinned.invalid:${port}`,
      body: '{"a":1}',
    });
  });

  it('does not follow redirects', async () => {
    const result = await sendPinnedRequest({
      target: pinned('/redirect'),
      body: '{}',
      headers: {},
      timeoutMs: 2000,
    });

    expect(result).toEqual({ status: 302 });
    expect(seen.some(request => request.url === '/followed')).toBe(false);
  });

  it('gives up after the timeout', async () => {
    const started = Date.now();
    await expect(
      sendPinnedRequest({
        target: pinned('/hang'),
        body: '{}',
        headers: {},
        timeoutMs: 150,
      }),
    ).rejects.toThrow('Request timed out');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
