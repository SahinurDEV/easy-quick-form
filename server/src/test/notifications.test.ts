import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import app from '../app';
import { createUser } from './helpers';
import Form from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import { env } from '../utils/env';
import { mailer } from '../utils/mailer';
import { resolveSafeUrl } from '../utils/safeUrl';
import { webhookInternals, type PinnedRequest } from '../utils/webhook';
import {
  notificationsSettled,
  resetNotificationLimits,
} from '../utils/responseNotifications';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// A public IP literal: accepted by the real validator without any DNS lookup.
const HOOK_URL = 'https://93.184.216.34/hooks/eqf';

const originalInternals = { ...webhookInternals };
const originalEnv = { ...env };

let ownerToken: string;
let otherToken: string;
let formId: string;
let send: ReturnType<typeof vi.fn<(request: PinnedRequest) => Promise<any>>>;
let sendMail: ReturnType<typeof vi.spyOn>;

const settingsUrl = () => `/api/v1/forms/${formId}/notifications`;

const enableSmtp = () => {
  env.SMTP_HOST = 'smtp.example.test';
  env.SMTP_FROM = 'Forms <forms@example.test>';
};

const saveSettings = (body: Record<string, unknown>, token = ownerToken) =>
  request(app).patch(settingsUrl()).set(auth(token)).send(body);

const submit = (response: unknown[]) =>
  request(app).post(`/api/v1/forms/${formId}/responses`).send({ response });

const answers = [{ elementType: 'single-line', question: 'Name', answer: 'A' }];

beforeEach(async () => {
  // No test may reach a real endpoint or mail server.
  send = vi.fn(async () => ({ status: 200 }));
  Object.assign(webhookInternals, { send, retryDelayMs: 0 });
  sendMail = vi.spyOn(mailer, 'send').mockResolvedValue();
  resetNotificationLimits();

  ownerToken = (await createUser('owner@example.com')).accessToken;
  otherToken = (await createUser('other@example.com')).accessToken;

  const res = await request(app)
    .post('/api/v1/forms')
    .set(auth(ownerToken))
    .send({ name: 'Contact us', elements: [{ id: 'q1', type: 'text' }] });
  formId = res.body.data.form._id;
});

afterEach(async () => {
  await notificationsSettled();
  Object.assign(webhookInternals, originalInternals);
  Object.assign(env, originalEnv);
  for (const key of Object.keys(env) as (keyof typeof env)[])
    if (!(key in originalEnv)) delete env[key];
  vi.restoreAllMocks();
});

describe('Notification settings: access', () => {
  it('requires a login', async () => {
    const calls = [
      request(app).get(settingsUrl()),
      request(app).patch(settingsUrl()).send({ webhookUrl: HOOK_URL }),
      request(app).post(`${settingsUrl()}/webhook-secret`),
      request(app).post(`${settingsUrl()}/webhook-test`),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(401);
  });

  it('hides the settings of a form from other users', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);

    const read = await request(app).get(settingsUrl()).set(auth(otherToken));
    expect(read.status).toBe(404);
    expect(JSON.stringify(read.body)).not.toContain('whsec_');

    const write = await saveSettings(
      { webhookUrl: 'https://93.184.216.35/evil' },
      otherToken,
    );
    expect(write.status).toBe(404);

    const regenerate = await request(app)
      .post(`${settingsUrl()}/webhook-secret`)
      .set(auth(otherToken));
    expect(regenerate.status).toBe(404);

    const test = await request(app)
      .post(`${settingsUrl()}/webhook-test`)
      .set(auth(otherToken));
    expect(test.status).toBe(404);
    expect(send).not.toHaveBeenCalled();

    const owner = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(owner.body.data.notifications.webhookUrl).toBe(HOOK_URL);
  });

  it('starts with everything off', async () => {
    const res = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.notifications).toEqual({
      emailOnResponse: false,
      emailAvailable: false,
      email: 'owner@example.com',
      webhookUrl: null,
      webhookSecret: null,
    });
  });
});

describe('Notification settings: nothing leaks', () => {
  beforeEach(async () => {
    enableSmtp();
    await saveSettings({ emailOnResponse: true, webhookUrl: HOOK_URL }).expect(
      200,
    );
  });

  const expectClean = (body: unknown) => {
    const text = JSON.stringify(body);
    expect(text).not.toContain('whsec_');
    expect(text).not.toContain('93.184.216.34');
    expect(text).not.toContain('notifications');
    expect(text).not.toContain('emailOnResponse');
  };

  it('keeps the settings in the database', async () => {
    const stored = await Form.findById(formId).lean();
    // A normal query never loads them...
    expect(stored?.notifications ?? {}).toEqual({});
    // ...but they are stored.
    const raw = await Form.collection.findOne({ name: 'Contact us' });
    expect(raw?.notifications.webhookSecret).toMatch(/^whsec_/);
    expect(raw?.notifications.webhookUrl).toBe(HOOK_URL);
    expect(raw?.notifications.emailOnResponse).toBe(true);
  });

  it('not through the public form endpoint', async () => {
    const res = await request(app).get(`/api/v1/forms/${formId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.form.name).toBe('Contact us');
    expectClean(res.body);
  });

  it('not through the form list, create, update or submit responses', async () => {
    const list = await request(app).get('/api/v1/forms').set(auth(ownerToken));
    expect(list.body.data.forms).toHaveLength(1);
    expectClean(list.body);

    const sorted = await request(app)
      .get('/api/v1/forms?sort=-responseCount')
      .set(auth(ownerToken));
    expectClean(sorted.body);

    const update = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ name: 'Renamed' });
    expect(update.status).toBe(200);
    expectClean(update.body);

    const created = await request(app)
      .post('/api/v1/forms')
      .set(auth(ownerToken))
      .send({ name: 'Second', elements: [{ id: 'q1', type: 'text' }] });
    expect(created.status).toBe(201);
    expectClean(created.body);

    const submitted = await submit(answers);
    expect(submitted.status).toBe(201);
    expectClean(submitted.body);

    const responses = await request(app)
      .get(`/api/v1/forms/${formId}/responses`)
      .set(auth(ownerToken));
    expectClean(responses.body);
  });

  it('cannot be changed through the general form update', async () => {
    const res = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({
        name: 'Renamed',
        isActive: false,
        notifications: {
          webhookUrl: 'http://169.254.169.254/latest/meta-data/',
          webhookSecret: 'chosen-by-attacker',
          emailOnResponse: false,
        },
        'notifications.webhookUrl': 'http://127.0.0.1/',
        user: '000000000000000000000000',
      });
    expect(res.status).toBe(200);
    expect(res.body.data.form.name).toBe('Renamed');
    expect(res.body.data.form.isActive).toBe(false);

    const raw = await Form.collection.findOne({ name: 'Renamed' });
    expect(raw?.notifications.webhookUrl).toBe(HOOK_URL);
    expect(raw?.notifications.webhookSecret).toMatch(/^whsec_/);
    expect(raw?.notifications.emailOnResponse).toBe(true);
    expect(raw?.user.toString()).not.toBe('000000000000000000000000');
  });
});

describe('Notification settings: webhook URL', () => {
  it('saves a public URL and creates a secret once', async () => {
    const first = await saveSettings({ webhookUrl: `  ${HOOK_URL}  ` });
    expect(first.status).toBe(200);
    const { webhookUrl, webhookSecret } = first.body.data.notifications;
    expect(webhookUrl).toBe(HOOK_URL);
    expect(webhookSecret).toMatch(/^whsec_[0-9a-f]{64}$/);

    const second = await saveSettings({
      webhookUrl: 'https://93.184.216.34/other',
    });
    expect(second.body.data.notifications.webhookSecret).toBe(webhookSecret);
  });

  it.each([
    'http://127.0.0.1:8000/api/v1/user/profile',
    'http://localhost:27017/',
    'http://169.254.169.254/latest/meta-data/',
    'http://2852039166/latest/meta-data/',
    'http://0x7f000001/',
    'http://10.0.0.8/',
    'http://192.168.1.1/',
    'http://100.64.0.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[fd00::1]/',
    'ftp://93.184.216.34/',
    'file:///etc/passwd',
    'not a url',
    'https://user:pw@93.184.216.34/',
  ])('refuses %s', async webhookUrl => {
    const res = await saveSettings({ webhookUrl });
    expect(res.status).toBe(400);
    expect(res.body.errors.webhookUrl).toBeDefined();

    const read = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(read.body.data.notifications.webhookUrl).toBeNull();
  });

  it('refuses a host name that resolves to a private address', async () => {
    webhookInternals.resolve = url =>
      resolveSafeUrl(url, async () => [{ address: '10.0.0.7', family: 4 }]);

    const res = await saveSettings({
      webhookUrl: 'https://intranet.example.com/hook',
    });
    expect(res.status).toBe(400);
    expect(res.body.errors.webhookUrl).toEqual([
      'The URL must point to a public address',
    ]);
  });

  it('rejects wrong types', async () => {
    const res = await saveSettings({ emailOnResponse: 'yes', webhookUrl: 5 });
    expect(res.status).toBe(400);
    expect(res.body.errors.emailOnResponse).toBeDefined();
    expect(res.body.errors.webhookUrl).toBeDefined();
  });

  it('removes the webhook with an empty URL', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);
    const res = await saveSettings({ webhookUrl: '' });
    expect(res.status).toBe(200);
    expect(res.body.data.notifications.webhookUrl).toBeNull();
    expect(res.body.data.notifications.webhookSecret).toBeNull();

    await submit(answers).expect(201);
    await notificationsSettled();
    expect(send).not.toHaveBeenCalled();
  });

  it('regenerates the secret', async () => {
    const saved = await saveSettings({ webhookUrl: HOOK_URL });
    const before = saved.body.data.notifications.webhookSecret;

    const res = await request(app)
      .post(`${settingsUrl()}/webhook-secret`)
      .set(auth(ownerToken));
    expect(res.status).toBe(200);
    const after = res.body.data.notifications.webhookSecret;
    expect(after).toMatch(/^whsec_[0-9a-f]{64}$/);
    expect(after).not.toBe(before);

    const read = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(read.body.data.notifications.webhookSecret).toBe(after);
  });

  it('needs a URL before a secret can be regenerated or a test sent', async () => {
    const regenerate = await request(app)
      .post(`${settingsUrl()}/webhook-secret`)
      .set(auth(ownerToken));
    expect(regenerate.status).toBe(400);

    const test = await request(app)
      .post(`${settingsUrl()}/webhook-test`)
      .set(auth(ownerToken));
    expect(test.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('Notification settings: test delivery', () => {
  it('sends one signed test request and reports the HTTP status', async () => {
    const saved = await saveSettings({ webhookUrl: HOOK_URL });
    const secret = saved.body.data.notifications.webhookSecret;
    send.mockResolvedValue({ status: 204 });

    const res = await request(app)
      .post(`${settingsUrl()}/webhook-test`)
      .set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.result).toEqual({
      ok: true,
      status: 204,
      error: null,
    });

    expect(send).toHaveBeenCalledTimes(1);
    const { body, headers, target } = send.mock.calls[0][0];
    expect(target.url.href).toBe(HOOK_URL);
    expect(target.address).toBe('93.184.216.34');
    expect(headers['X-EQF-Event']).toBe('webhook.test');
    expect(headers['X-EQF-Signature']).toBe(
      'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
    );
    expect(JSON.parse(body)).toMatchObject({
      event: 'webhook.test',
      formId,
      formName: 'Contact us',
    });
  });

  it('reports a failing endpoint without retrying', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);
    send.mockResolvedValue({ status: 500 });

    const res = await request(app)
      .post(`${settingsUrl()}/webhook-test`)
      .set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.result).toMatchObject({ ok: false, status: 500 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('reports an unreachable endpoint', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);
    send.mockRejectedValue(
      Object.assign(new Error('connect ECONNREFUSED 93.184.216.34:443'), {
        code: 'ECONNREFUSED',
      }),
    );

    const res = await request(app)
      .post(`${settingsUrl()}/webhook-test`)
      .set(auth(ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.data.result).toEqual({
      ok: false,
      status: null,
      error: 'Could not connect (ECONNREFUSED)',
    });
  });
});

describe('New response: webhook', () => {
  it('posts the signed response to the webhook', async () => {
    const saved = await saveSettings({ webhookUrl: HOOK_URL });
    const secret = saved.body.data.notifications.webhookSecret;

    const res = await submit([
      {
        elementType: 'single-line',
        question: '<p>Your <b>name</b></p>',
        answer: 'Ada',
      },
      {
        elementType: 'checklist',
        question: '<p>Topics</p>',
        answer: ['a', 'b'],
      },
      { elementType: 'switch', question: '<p>Subscribe</p>', answer: false },
    ]);
    expect(res.status).toBe(201);
    await notificationsSettled();

    expect(send).toHaveBeenCalledTimes(1);
    const { body, headers, target, timeoutMs } = send.mock.calls[0][0];
    expect(target.url.href).toBe(HOOK_URL);
    expect(timeoutMs).toBe(5000);
    expect(headers['X-EQF-Signature']).toBe(
      'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
    );

    const stored = await FormResponse.findOne({ form: formId });
    expect(JSON.parse(body)).toEqual({
      event: 'response.created',
      formId,
      formName: 'Contact us',
      responseId: res.body.data.response._id,
      submittedAt: stored!.get('createdAt').toISOString(),
      answers: [
        { question: 'Your name', type: 'single-line', answer: 'Ada' },
        { question: 'Topics', type: 'checklist', answer: ['a', 'b'] },
        { question: 'Subscribe', type: 'switch', answer: false },
      ],
    });
  });

  it('does not call anything when no webhook is set', async () => {
    await submit(answers).expect(201);
    await notificationsSettled();
    expect(send).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('still accepts the submission when the webhook fails, with one retry', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);
    send.mockRejectedValue(new Error('socket hang up'));

    const res = await submit(answers);
    expect(res.status).toBe(201);
    await notificationsSettled();

    expect(send).toHaveBeenCalledTimes(2);
    expect(await FormResponse.countDocuments({ form: formId })).toBe(1);
  });

  it('answers the respondent without waiting for a slow webhook', async () => {
    await saveSettings({ webhookUrl: HOOK_URL }).expect(200);
    let finish!: (value: { status: number }) => void;
    send.mockReturnValue(new Promise(resolve => (finish = resolve)));

    // Resolves while the webhook request is still pending.
    const res = await submit(answers);
    expect(res.status).toBe(201);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    finish({ status: 200 });
  });

  it('does not connect when the host now resolves to a private address', async () => {
    // Public when the URL is saved, private when the response arrives
    // (DNS rebinding).
    let address = '93.184.216.34';
    webhookInternals.resolve = url =>
      resolveSafeUrl(url, async () => [{ address, family: 4 }]);
    await saveSettings({ webhookUrl: 'https://rebind.example.com/h' }).expect(
      200,
    );

    address = '169.254.169.254';
    const res = await submit(answers);
    expect(res.status).toBe(201);
    await notificationsSettled();
    expect(send).not.toHaveBeenCalled();

    // And when it is public again, the request goes to the checked address.
    address = '93.184.216.40';
    await submit(answers).expect(201);
    await notificationsSettled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].target.address).toBe('93.184.216.40');
  });
});

describe('New response: email', () => {
  it('cannot be turned on without SMTP settings', async () => {
    const res = await saveSettings({ emailOnResponse: true });
    expect(res.status).toBe(400);
    expect(res.body.errors.emailOnResponse).toBeDefined();

    const read = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(read.body.data.notifications).toMatchObject({
      emailOnResponse: false,
      emailAvailable: false,
    });

    // Turning it off is always allowed.
    await saveSettings({ emailOnResponse: false }).expect(200);
  });

  it('is off by default even when SMTP is configured', async () => {
    enableSmtp();
    const read = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(read.body.data.notifications).toMatchObject({
      emailOnResponse: false,
      emailAvailable: true,
    });

    await submit(answers).expect(201);
    await notificationsSettled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('emails the owner with escaped, readable answers', async () => {
    enableSmtp();
    await saveSettings({ emailOnResponse: true }).expect(200);
    await Form.updateOne(
      { _id: formId },
      { name: 'Contact <us>\r\nBcc: x@y.z' },
    );

    await submit([
      {
        elementType: 'single-line',
        question: '<p>Your <strong>name</strong></p>',
        answer: '<img src=x onerror=alert(1)>',
      },
      {
        elementType: 'rich-text',
        question: '<p>Message</p>',
        answer:
          '<p>Hello <a href="https://evil.example/">click</a></p><script>alert(2)</script><p>&lt;b&gt;bold&lt;/b&gt;</p>',
      },
      {
        elementType: 'checklist',
        question: '<p>Topics</p>',
        answer: ['Sales', '<i>x</i>'],
      },
      { elementType: 'checkbox', question: '<p>Agree</p>', answer: true },
      {
        elementType: 'date-range',
        question: '<p>Stay</p>',
        answer: {
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-05T00:00:00.000Z',
        },
      },
      {
        elementType: 'weird',
        question: null,
        answer: { $where: '<svg/onload=1>' },
      },
    ]).expect(201);
    await notificationsSettled();

    expect(sendMail).toHaveBeenCalledTimes(1);
    const { to, subject, text, html } = sendMail.mock.calls[0][0] as {
      to: string;
      subject: string;
      text: string;
      html: string;
    };

    expect(to).toBe('owner@example.com');
    expect(subject).toBe('New response: Contact <us> Bcc: x@y.z');
    expect(subject).not.toMatch(/[\r\n]/);

    // No markup from the respondent or the form survives in the HTML part.
    expect(html).not.toMatch(
      /<img|<script|<a href="https:\/\/evil|<i>|<b>|<svg|<us>/i,
    );
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Contact &lt;us&gt;');
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
    expect(html).toContain('Your name');
    expect(html).toContain('Sales, &lt;i&gt;x&lt;/i&gt;');
    expect(html).toContain('<a href="https://app.example.com/my-forms">');

    expect(text).toContain('Your name\n  <img src=x onerror=alert(1)>');
    expect(text).toContain('Message\n  Hello click');
    expect(text).toContain('Agree\n  Yes');
    expect(text).toContain(
      'Stay\n  Tue, 01 Dec 2026 00:00:00 UTC - Sat, 05 Dec 2026 00:00:00 UTC',
    );
    expect(text).toContain(
      'View all responses: https://app.example.com/my-forms',
    );
  });

  it('still accepts the submission when the mail server fails', async () => {
    enableSmtp();
    await saveSettings({ emailOnResponse: true, webhookUrl: HOOK_URL }).expect(
      200,
    );
    sendMail.mockRejectedValue(new Error('SMTP connection refused'));

    const res = await submit(answers);
    expect(res.status).toBe(201);
    await notificationsSettled();

    expect(sendMail).toHaveBeenCalledTimes(1);
    // The webhook is independent of the failed email.
    expect(send).toHaveBeenCalledTimes(1);
    expect(await FormResponse.countDocuments({ form: formId })).toBe(1);
  });

  it('stops sending when SMTP settings are removed later', async () => {
    enableSmtp();
    await saveSettings({ emailOnResponse: true }).expect(200);
    delete env.SMTP_HOST;

    await submit(answers).expect(201);
    await notificationsSettled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('limits how many emails one form can trigger per hour', async () => {
    enableSmtp();
    await saveSettings({ emailOnResponse: true }).expect(200);

    for (let i = 0; i < 32; i++) {
      await submit(answers).expect(201);
      await notificationsSettled();
    }
    expect(sendMail).toHaveBeenCalledTimes(30);
    expect(await FormResponse.countDocuments({ form: formId })).toBe(32);
  });
});
