import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import app from '../app';
import { createUser } from './helpers';
import { content } from './uploadFixtures';
import Form from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import FormUpload from '../models/formUploadModel';
import { env } from '../utils/env';
import { turnstileInternals } from '../utils/turnstile';
import { webhookInternals, type PinnedRequest } from '../utils/webhook';
import { notificationsSettled } from '../utils/responseNotifications';
import { MIN_SUBMIT_MS } from '../utils/honeypot';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// A public IP literal: accepted by the real validator without any DNS lookup.
const HOOK_URL = 'https://93.184.216.34/hooks/eqf';
const SITE_KEY = 'site-key-for-tests';
const SECRET_KEY = 'secret-key-for-tests';

const originalWebhook = { ...webhookInternals };
const originalTurnstile = { ...turnstileInternals };
const originalEnv = { ...env };

let ownerToken: string;
let otherToken: string;
let formId: string;
let hook: ReturnType<typeof vi.fn<(request: PinnedRequest) => Promise<any>>>;
let verify: ReturnType<typeof vi.fn<(typeof turnstileInternals)['fetch']>>;

const settingsUrl = () => `/api/v1/forms/${formId}/submission-settings`;
const answers = [
  {
    elementId: 'q1',
    elementType: 'single-line',
    question: 'Name',
    answer: 'A',
  },
];

const saveSettings = (body: Record<string, unknown>, token = ownerToken) =>
  request(app).patch(settingsUrl()).set(auth(token)).send(body);

const submit = (extra: Record<string, unknown> = {}, response = answers) =>
  request(app)
    .post(`/api/v1/forms/${formId}/responses`)
    .send({ response, ...extra });

const viewForm = async () =>
  (await request(app).get(`/api/v1/forms/${formId}`)).body.data.form;

const stored = () => FormResponse.countDocuments({ form: formId });

const enableTurnstileKeys = () => {
  env.TURNSTILE_SITE_KEY = SITE_KEY;
  env.TURNSTILE_SECRET_KEY = SECRET_KEY;
};

const cloudflareAnswers = (body: unknown, status = 200) =>
  verify.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

beforeEach(async () => {
  // No test may reach Cloudflare or a webhook endpoint.
  hook = vi.fn(async () => ({ status: 200 }));
  Object.assign(webhookInternals, { send: hook, retryDelayMs: 0 });
  verify = vi.fn();
  Object.assign(turnstileInternals, { fetch: verify });

  ownerToken = (await createUser('owner@example.com')).accessToken;
  otherToken = (await createUser('other@example.com')).accessToken;

  const res = await request(app)
    .post('/api/v1/forms')
    .set(auth(ownerToken))
    .send({
      name: 'Sign up',
      elements: [
        { id: 'q1', type: 'single-line' },
        {
          id: 'files',
          type: 'file-upload',
          fileUpload: { kinds: ['images'], maxSizeMb: 1, maxFiles: 1 },
        },
      ],
    });
  formId = res.body.data.form._id;
});

afterEach(async () => {
  await notificationsSettled();
  Object.assign(webhookInternals, originalWebhook);
  Object.assign(turnstileInternals, originalTurnstile);
  Object.assign(env, originalEnv);
  for (const key of Object.keys(env) as (keyof typeof env)[])
    if (!(key in originalEnv)) delete env[key];
  vi.restoreAllMocks();
});

describe('Honeypot', () => {
  beforeEach(async () => {
    const res = await request(app)
      .patch(`/api/v1/forms/${formId}/notifications`)
      .set(auth(ownerToken))
      .send({ webhookUrl: HOOK_URL });
    expect(res.status).toBe(200);
  });

  it('stores and announces an ordinary submission', async () => {
    const res = await submit({ website: '', elapsedMs: MIN_SUBMIT_MS + 4000 });

    expect(res.status).toBe(201);
    await notificationsSettled();
    expect(await stored()).toBe(1);
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('accepts a submission without the extra fields (API clients, old pages)', async () => {
    const res = await submit();

    expect(res.status).toBe(201);
    expect(await stored()).toBe(1);
  });

  it('answers a filled hidden field like a success but stores and sends nothing', async () => {
    const real = await submit({ website: '', elapsedMs: 5000 });
    const res = await submit({
      website: 'https://spam.example',
      elapsedMs: 5000,
    });
    await notificationsSettled();

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('success');
    // Same shape as a real answer.
    expect(Object.keys(res.body.data.response).sort()).toEqual(
      Object.keys(real.body.data.response).sort(),
    );
    expect(res.body.data.response._id).toMatch(/^[a-f0-9]{24}$/);
    expect(res.body.data.response.response[0]).toMatchObject(answers[0]);

    expect(await stored()).toBe(1);
    expect(await FormResponse.exists({ _id: res.body.data.response._id })).toBe(
      null,
    );
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['faster than a person', MIN_SUBMIT_MS - 1],
    ['zero', 0],
    ['a negative time', -5],
    ['not a number', 'soon'],
  ])('drops a submission sent %s', async (_label, elapsedMs) => {
    const res = await submit({ website: '', elapsedMs });
    await notificationsSettled();

    expect(res.status).toBe(201);
    expect(await stored()).toBe(0);
    expect(hook).not.toHaveBeenCalled();
  });

  it('does not let a dropped submission use up the response limit', async () => {
    await saveSettings({ maxResponses: 1 });

    expect((await submit({ website: 'x' })).status).toBe(201);
    expect((await viewForm()).closed).toBe(false);

    expect((await submit()).status).toBe(201);
    expect(await stored()).toBe(1);
  });
});

describe('Turnstile', () => {
  const configUrl = '/api/v1/forms/protection-config';

  it('publishes no site key when the server has no keys', async () => {
    const res = await request(app).get(configUrl);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ turnstileSiteKey: null });
  });

  it('needs both keys to count as configured', async () => {
    env.TURNSTILE_SITE_KEY = SITE_KEY;

    const res = await request(app).get(configUrl);
    expect(res.body.data).toEqual({ turnstileSiteKey: null });
  });

  it('publishes the site key, never the secret', async () => {
    enableTurnstileKeys();

    const res = await request(app).get(configUrl);

    expect(res.body.data).toEqual({ turnstileSiteKey: SITE_KEY });
    expect(JSON.stringify(res.body)).not.toContain(SECRET_KEY);
  });

  it('cannot be turned on for a form while the server has no keys', async () => {
    const settings = await request(app)
      .get(settingsUrl())
      .set(auth(ownerToken));
    expect(settings.body.data.settings.turnstileAvailable).toBe(false);

    const res = await saveSettings({ turnstileEnabled: true });

    expect(res.status).toBe(400);
    expect(res.body.errors.turnstileEnabled[0]).toMatch(/not set up/);
    expect((await viewForm()).turnstileRequired).toBe(false);
  });

  describe('with keys on the server', () => {
    beforeEach(async () => {
      enableTurnstileKeys();
      const res = await saveSettings({ turnstileEnabled: true });
      expect(res.status).toBe(200);
      expect(res.body.data.settings).toMatchObject({
        turnstileEnabled: true,
        turnstileAvailable: true,
      });
    });

    it('tells visitors that the form needs the challenge', async () => {
      const form = await viewForm();

      expect(form.turnstileRequired).toBe(true);
      expect(JSON.stringify(form)).not.toContain(SECRET_KEY);
    });

    it('refuses a submission without a token, without asking Cloudflare', async () => {
      const res = await submit();

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/I am human/);
      expect(res.body.errors.turnstileToken).toBeDefined();
      expect(verify).not.toHaveBeenCalled();
      expect(await stored()).toBe(0);
    });

    it('refuses tokens that are not a short string', async () => {
      for (const turnstileToken of [123, ['a'], 'x'.repeat(2049)]) {
        const res = await submit({ turnstileToken });
        expect(res.status).toBe(400);
      }
      expect(verify).not.toHaveBeenCalled();
    });

    it('stores the response when Cloudflare confirms the token', async () => {
      cloudflareAnswers({ success: true });

      const res = await submit({ turnstileToken: 'good-token' });

      expect(res.status).toBe(201);
      expect(await stored()).toBe(1);
      expect(verify).toHaveBeenCalledTimes(1);
      const [url, init] = verify.mock.calls[0];
      expect(url).toBe(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      );
      expect(init.method).toBe('POST');
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(JSON.parse(init.body as string)).toMatchObject({
        secret: SECRET_KEY,
        response: 'good-token',
      });
    });

    it.each(['invalid-input-response', 'timeout-or-duplicate'])(
      'refuses a token Cloudflare rejects (%s)',
      async code => {
        cloudflareAnswers({ success: false, 'error-codes': [code] });

        const res = await submit({ turnstileToken: 'bad-token' });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/try it again/);
        expect(await stored()).toBe(0);
      },
    );

    it('fails closed when Cloudflare does not answer in time', async () => {
      turnstileInternals.timeoutMs = 50;
      verify.mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal!.addEventListener('abort', () =>
              reject(init.signal!.reason),
            );
          }),
      );

      const res = await submit({ turnstileToken: 'good-token' });

      expect(res.status).toBe(503);
      expect(res.body.message).toMatch(/could not be confirmed/);
      expect(res.body.message).toMatch(/not sent/);
      expect(await stored()).toBe(0);
    });

    it('fails closed when Cloudflare cannot be reached', async () => {
      verify.mockRejectedValue(new TypeError('fetch failed'));

      const res = await submit({ turnstileToken: 'good-token' });

      expect(res.status).toBe(503);
      expect(await stored()).toBe(0);
    });

    it('fails closed on an HTTP error, a wrong secret or an unreadable answer', async () => {
      cloudflareAnswers({ success: true }, 500);
      expect((await submit({ turnstileToken: 't' })).status).toBe(503);

      cloudflareAnswers({
        success: false,
        'error-codes': ['invalid-input-secret'],
      });
      expect((await submit({ turnstileToken: 't' })).status).toBe(503);

      cloudflareAnswers({ success: false });
      expect((await submit({ turnstileToken: 't' })).status).toBe(503);

      verify.mockResolvedValue(new Response('<html>', { status: 200 }));
      expect((await submit({ turnstileToken: 't' })).status).toBe(503);

      expect(await stored()).toBe(0);
    });

    it('does not take a response slot for a refused token', async () => {
      await saveSettings({ maxResponses: 1 });
      cloudflareAnswers({
        success: false,
        'error-codes': ['invalid-input-response'],
      });
      expect((await submit({ turnstileToken: 'bad' })).status).toBe(400);

      cloudflareAnswers({ success: true });
      expect((await submit({ turnstileToken: 'good' })).status).toBe(201);
    });

    it('stops asking for the challenge when the keys are removed from the server', async () => {
      delete env.TURNSTILE_SECRET_KEY;

      expect((await viewForm()).turnstileRequired).toBe(false);
      expect((await submit()).status).toBe(201);
      expect(verify).not.toHaveBeenCalled();
    });

    it('can be turned off again', async () => {
      const res = await saveSettings({ turnstileEnabled: false });
      expect(res.body.data.settings.turnstileEnabled).toBe(false);

      expect((await submit()).status).toBe(201);
    });
  });
});

describe('Submission settings: access and validation', () => {
  it('requires a login', async () => {
    expect((await request(app).get(settingsUrl())).status).toBe(401);
    expect(
      (await request(app).patch(settingsUrl()).send({ maxResponses: 1 }))
        .status,
    ).toBe(401);
  });

  it('answers 404 to anyone but the owner and changes nothing', async () => {
    const read = await request(app).get(settingsUrl()).set(auth(otherToken));
    expect(read.status).toBe(404);

    const write = await saveSettings({ maxResponses: 1 }, otherToken);
    expect(write.status).toBe(404);

    const form = await Form.findById(formId);
    expect(form!.submission?.maxResponses ?? null).toBe(null);
  });

  it('starts without limits', async () => {
    const res = await request(app).get(settingsUrl()).set(auth(ownerToken));

    expect(res.status).toBe(200);
    expect(res.body.data.settings).toEqual({
      turnstileEnabled: false,
      turnstileAvailable: false,
      maxResponses: null,
      closesAt: null,
      closedMessage: null,
      defaultClosedMessage: 'The form is no longer accepting submissions',
      thankYouMessage: null,
      defaultThankYouMessage: 'Your response has been recorded.',
      redirectUrl: null,
      allowAnotherResponse: true,
      language: 'auto',
      responseCount: 0,
      closedReason: null,
    });
  });

  it('saves limits, changes only what is sent and removes them with null', async () => {
    const closesAt = new Date(Date.now() + 86_400_000).toISOString();
    const saved = await saveSettings({
      maxResponses: 50,
      closesAt,
      closedMessage: '  Registration is over.  ',
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.settings).toMatchObject({
      maxResponses: 50,
      closesAt,
      closedMessage: 'Registration is over.',
      closedReason: null,
    });

    const partial = await saveSettings({ maxResponses: 60 });
    expect(partial.body.data.settings).toMatchObject({
      maxResponses: 60,
      closesAt,
      closedMessage: 'Registration is over.',
    });

    const cleared = await saveSettings({
      maxResponses: null,
      closesAt: null,
      closedMessage: '',
    });
    expect(cleared.body.data.settings).toMatchObject({
      maxResponses: null,
      closesAt: null,
      closedMessage: null,
    });
  });

  it.each([
    ['maxResponses', 0],
    ['maxResponses', 2.5],
    ['maxResponses', '10'],
    ['maxResponses', 1_000_001],
    ['closesAt', 'tomorrow'],
    ['closesAt', '2027-13-45T00:00:00Z'],
    ['closesAt', 1790000000000],
    ['closedMessage', 'x'.repeat(501)],
    ['turnstileEnabled', 'yes'],
  ])('rejects %s = %j', async (field, value) => {
    const res = await saveSettings({ [field]: value });

    expect(res.status).toBe(400);
    expect(res.body.errors[field]).toBeDefined();
  });

  it('never shows the limits or the counter to visitors or in the forms list', async () => {
    await saveSettings({ maxResponses: 7, closedMessage: 'Closed for now' });
    await submit();

    const form = await viewForm();
    expect(form).not.toHaveProperty('submission');
    expect(form).not.toHaveProperty('responseSlots');
    expect(form).toMatchObject({
      closed: false,
      closedMessage: null,
      turnstileRequired: false,
    });

    const list = await request(app).get('/api/v1/forms').set(auth(ownerToken));
    expect(list.body.data.forms[0]).not.toHaveProperty('submission');
    expect(list.body.data.forms[0]).not.toHaveProperty('responseSlots');
    expect(list.body.data.forms[0].responseCount).toBe(1);

    const edited = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ name: 'Renamed' });
    expect(edited.body.data.form).not.toHaveProperty('submission');
  });

  it('cannot be changed through the general form update', async () => {
    await saveSettings({ maxResponses: 7 });

    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ submission: { maxResponses: 1 }, responseSlots: 99 });

    const form = await Form.findById(formId);
    expect(form!.submission!.maxResponses).toBe(7);
    expect(form!.responseSlots).toBe(0);
  });
});

describe('Response limit', () => {
  it('closes the form after N responses and shows the owner’s message', async () => {
    await saveSettings({
      maxResponses: 2,
      closedMessage: 'All seats are taken.',
    });

    expect((await submit()).status).toBe(201);
    expect((await viewForm()).closed).toBe(false);
    expect((await submit()).status).toBe(201);

    const refused = await submit();
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('All seats are taken.');
    expect(await stored()).toBe(2);

    expect(await viewForm()).toMatchObject({
      closed: true,
      closedMessage: 'All seats are taken.',
    });
    const settings = await request(app)
      .get(settingsUrl())
      .set(auth(ownerToken));
    expect(settings.body.data.settings).toMatchObject({
      responseCount: 2,
      closedReason: 'limit',
    });
  });

  it('uses the default message when the owner wrote none', async () => {
    await saveSettings({ maxResponses: 1 });
    await submit();

    const refused = await submit();
    expect(refused.body.message).toBe(
      'The form is no longer accepting submissions',
    );
    expect((await viewForm()).closedMessage).toBe(
      'The form is no longer accepting submissions',
    );
  });

  it('opens again when the limit is raised or removed', async () => {
    await saveSettings({ maxResponses: 1 });
    await submit();
    expect((await submit()).status).toBe(400);

    await saveSettings({ maxResponses: 2 });
    expect((await submit()).status).toBe(201);
    expect((await submit()).status).toBe(400);

    await saveSettings({ maxResponses: null });
    expect((await submit()).status).toBe(201);
    expect(await stored()).toBe(3);
  });

  it('never stores more than N responses when many arrive at once', async () => {
    await saveSettings({ maxResponses: 5 });

    const results = await Promise.all(
      Array.from({ length: 30 }, () => submit()),
    );

    expect(results.filter(res => res.status === 201)).toHaveLength(5);
    expect(results.filter(res => res.status === 400)).toHaveLength(25);
    expect(await stored()).toBe(5);
    expect((await Form.findById(formId))!.responseSlots).toBe(5);
  });

  it('counts the responses a form already had before limits existed', async () => {
    await submit();
    await submit();
    // A form from before this feature: no counter at all.
    await Form.collection.updateOne(
      { _id: (await Form.findById(formId))!._id },
      { $unset: { responseSlots: '', submission: '' } },
    );
    await saveSettings({ maxResponses: 3 });
    expect((await viewForm()).closed).toBe(false);

    const results = await Promise.all(
      Array.from({ length: 12 }, () => submit()),
    );

    expect(results.filter(res => res.status === 201)).toHaveLength(1);
    expect(await stored()).toBe(3);
    expect((await viewForm()).closed).toBe(true);
  });

  it('gives the slot back when a response turns out to be invalid', async () => {
    await saveSettings({ maxResponses: 1 });

    const broken = await submit({}, [
      {
        elementId: 'files',
        elementType: 'file-upload',
        question: 'Photo',
        answer: ['a'.repeat(32)],
      },
    ] as never);
    expect(broken.status).toBe(400);
    expect(broken.body.message).toMatch(/no longer available/);
    expect((await viewForm()).closed).toBe(false);

    expect((await submit()).status).toBe(201);
    expect((await submit()).status).toBe(400);
  });
});

describe('Closing date', () => {
  it('keeps the form open until the date', async () => {
    await saveSettings({
      closesAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect((await viewForm()).closed).toBe(false);
    expect((await submit()).status).toBe(201);
  });

  it('closes the form from that moment on', async () => {
    const saved = await saveSettings({
      closesAt: new Date(Date.now() - 1000).toISOString(),
      closedMessage: 'The deadline has passed.',
    });
    expect(saved.body.data.settings.closedReason).toBe('date');

    const refused = await submit();
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('The deadline has passed.');
    expect(await stored()).toBe(0);
    expect(await viewForm()).toMatchObject({
      closed: true,
      closedMessage: 'The deadline has passed.',
    });
  });

  it('is enforced by the same atomic step as the limit', async () => {
    // The first check sees an open form; the date passes before the slot is taken.
    await saveSettings({
      closesAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const { reserveResponseSlot } = await import('../utils/formAvailability');
    const form = (await Form.findById(formId))!;

    expect(
      await reserveResponseSlot(form, new Date(Date.now() + 120_000)),
    ).toBe(false);
    expect(await reserveResponseSlot(form)).toBe(true);
    expect((await Form.findById(formId))!.responseSlots).toBe(1);
  });
});

describe('A form the owner switched off', () => {
  it('shows the custom message as well', async () => {
    await saveSettings({ closedMessage: 'Back next term.' });
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ isActive: false });

    const refused = await submit();
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('Back next term.');
    expect(await viewForm()).toMatchObject({
      closed: true,
      closedMessage: 'Back next term.',
    });
    const settings = await request(app)
      .get(settingsUrl())
      .set(auth(ownerToken));
    expect(settings.body.data.settings.closedReason).toBe('inactive');
  });
});

describe('File uploads to a closed form', () => {
  const upload = () =>
    request(app)
      .post(`/api/v1/forms/${formId}/uploads/files`)
      .attach('file', content.png(), {
        filename: 'a.png',
        contentType: 'image/png',
      });

  it('are accepted while the form is open', async () => {
    await saveSettings({ maxResponses: 1 });

    expect((await upload()).status).toBe(201);
  });

  it('are refused once the form is full', async () => {
    await saveSettings({ maxResponses: 1, closedMessage: 'Full.' });
    await submit();

    const res = await upload();

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Full.');
    expect(await FormUpload.countDocuments()).toBe(0);
  });

  it('are refused after the closing date', async () => {
    await saveSettings({ closesAt: new Date(Date.now() - 1000).toISOString() });

    const res = await upload();

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      'The form is no longer accepting submissions',
    );
    expect(await FormUpload.countDocuments()).toBe(0);
  });
});
