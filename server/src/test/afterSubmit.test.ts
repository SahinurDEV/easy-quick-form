import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app';
import { createUser } from './helpers';
import Form from '../models/formModel';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let ownerToken: string;
let otherToken: string;
let formId: string;

const settingsUrl = () => `/api/v1/forms/${formId}/submission-settings`;

const saveSettings = (body: Record<string, unknown>, token = ownerToken) =>
  request(app).patch(settingsUrl()).set(auth(token)).send(body);

const afterSubmit = async () =>
  (await request(app).get(`/api/v1/forms/${formId}`)).body.data.form
    .afterSubmit;

beforeEach(async () => {
  ownerToken = (await createUser('owner@example.com')).accessToken;
  otherToken = (await createUser('other@example.com')).accessToken;

  const res = await request(app)
    .post('/api/v1/forms')
    .set(auth(ownerToken))
    .send({ name: 'Contact', elements: [{ id: 'q1', type: 'single-line' }] });
  formId = res.body.data.form._id;
});

describe('After-submit settings', () => {
  it('starts with the default message, no redirect and "submit another"', async () => {
    expect(await afterSubmit()).toEqual({
      message: null,
      redirectUrl: null,
      allowAnother: true,
    });

    const res = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(res.body.data.settings).toMatchObject({
      thankYouMessage: null,
      defaultThankYouMessage: 'Your response has been recorded.',
      redirectUrl: null,
      allowAnotherResponse: true,
    });
  });

  it('saves a thank-you message as plain text and shows it to respondents', async () => {
    const text = '  Thanks! <b>We</b> reply within 2 days.\nSee you <script>  ';
    const res = await saveSettings({ thankYouMessage: text });

    expect(res.status).toBe(200);
    expect(res.body.data.settings.thankYouMessage).toBe(text.trim());
    expect((await afterSubmit()).message).toBe(text.trim());
  });

  it('refuses a message that is too long', async () => {
    const res = await saveSettings({ thankYouMessage: 'x'.repeat(501) });

    expect(res.status).toBe(400);
    expect(res.body.errors.thankYouMessage).toBeDefined();
    expect((await afterSubmit()).message).toBeNull();
  });

  it('saves a redirect address and turns "submit another" off', async () => {
    const res = await saveSettings({
      redirectUrl: ' https://Example.com/thanks?from=form ',
      allowAnotherResponse: false,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.settings).toMatchObject({
      redirectUrl: 'https://example.com/thanks?from=form',
      allowAnotherResponse: false,
    });
    expect(await afterSubmit()).toEqual({
      message: null,
      redirectUrl: 'https://example.com/thanks?from=form',
      allowAnother: false,
    });
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/file',
    '//example.com/path',
    '/relative/path',
    'example.com',
    'https://',
    'https://user:secret@example.com/',
    'https://exa mple.com/',
    `https://example.com/${'a'.repeat(2048)}`,
  ])('refuses the redirect address %s', async redirectUrl => {
    const res = await saveSettings({ redirectUrl });

    expect(res.status).toBe(400);
    expect(res.body.errors.redirectUrl).toBeDefined();
    expect((await afterSubmit()).redirectUrl).toBeNull();
  });

  it('refuses values of the wrong type', async () => {
    for (const body of [
      { redirectUrl: 42 },
      { redirectUrl: ['https://example.com'] },
      { thankYouMessage: { $gt: '' } },
      { allowAnotherResponse: 'no' },
    ])
      expect((await saveSettings(body)).status).toBe(400);
  });

  it('removes the message and the redirect with null or an empty text', async () => {
    await saveSettings({
      thankYouMessage: 'Thanks',
      redirectUrl: 'https://example.com/',
    });

    await saveSettings({ thankYouMessage: '', redirectUrl: null });

    expect(await afterSubmit()).toEqual({
      message: null,
      redirectUrl: null,
      allowAnother: true,
    });
  });

  it('leaves the other settings alone', async () => {
    await saveSettings({ maxResponses: 5, closedMessage: 'Closed' });
    await saveSettings({ thankYouMessage: 'Thanks' });
    const res = await saveSettings({ maxResponses: 6 });

    expect(res.body.data.settings).toMatchObject({
      maxResponses: 6,
      closedMessage: 'Closed',
      thankYouMessage: 'Thanks',
      allowAnotherResponse: true,
    });
  });

  it('is only changed by the owner', async () => {
    const body = { redirectUrl: 'https://evil.example/' };

    expect((await saveSettings(body, otherToken)).status).toBe(404);
    expect((await request(app).patch(settingsUrl()).send(body)).status).toBe(
      401,
    );
    expect((await afterSubmit()).redirectUrl).toBeNull();
  });

  it('never sends out an address that is not http(s), even if one got stored', async () => {
    await Form.updateOne(
      { _id: formId },
      { $set: { 'submission.redirectUrl': 'javascript:alert(1)' } },
    );

    expect((await afterSubmit()).redirectUrl).toBeNull();
  });

  it('takes the redirect only from the stored setting', async () => {
    await saveSettings({ redirectUrl: 'https://example.com/thanks' });

    const res = await request(app).get(
      `/api/v1/forms/${formId}?redirectUrl=https://evil.example/&redirect=https://evil.example/`,
    );
    const submitted = await request(app)
      .post(
        `/api/v1/forms/${formId}/responses?redirectUrl=https://evil.example/`,
      )
      .send({
        response: [
          {
            elementId: 'q1',
            elementType: 'single-line',
            question: 'Name',
            answer: 'A',
          },
        ],
        redirectUrl: 'https://evil.example/',
      });

    expect(res.body.data.form.afterSubmit.redirectUrl).toBe(
      'https://example.com/thanks',
    );
    expect(submitted.status).toBe(201);
    expect(JSON.stringify(submitted.body)).not.toContain('evil.example');
  });

  it('does not list the settings with the owner’s forms', async () => {
    await saveSettings({ redirectUrl: 'https://example.com/thanks' });

    const res = await request(app).get('/api/v1/forms').set(auth(ownerToken));

    expect(JSON.stringify(res.body)).not.toContain('example.com/thanks');
  });
});

describe('Form language', () => {
  const publicForm = async () =>
    (await request(app).get(`/api/v1/forms/${formId}`)).body.data.form;

  it("starts as 'auto', for the owner and for respondents", async () => {
    expect((await publicForm()).language).toBe('auto');

    const res = await request(app).get(settingsUrl()).set(auth(ownerToken));
    expect(res.body.data.settings.language).toBe('auto');
  });

  it.each(['en', 'auto'])(
    'saves %s and tells the form page',
    async language => {
      await saveSettings({ language: 'en' });
      const res = await saveSettings({ language });

      expect(res.status).toBe(200);
      expect(res.body.data.settings.language).toBe(language);
      expect((await publicForm()).language).toBe(language);
    },
  );

  it.each([
    'fr',
    'bn',
    'EN',
    'en-GB',
    '',
    '<script>',
    null,
    42,
    ['en'],
    { $ne: 'en' },
  ])('refuses the language %j', async language => {
    const res = await saveSettings({ language });

    expect(res.status).toBe(400);
    expect(res.body.errors.language).toBeDefined();
    expect((await publicForm()).language).toBe('auto');
  });

  it('can only be changed by the owner', async () => {
    const other = await saveSettings({ language: 'en' }, otherToken);
    expect(other.status).toBe(404);

    const anonymous = await request(app)
      .patch(settingsUrl())
      .send({ language: 'en' });
    expect(anonymous.status).toBe(401);

    // Not through the endpoint that edits the form itself either.
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ language: 'en', submission: { language: 'en' } });

    expect((await publicForm()).language).toBe('auto');
  });

  it('leaves the other settings alone, and they leave it alone', async () => {
    await saveSettings({ thankYouMessage: 'Thanks', language: 'en' });
    const res = await saveSettings({ maxResponses: 3 });

    expect(res.body.data.settings).toMatchObject({
      thankYouMessage: 'Thanks',
      maxResponses: 3,
      language: 'en',
    });
  });

  it.each(['tlh', 'bn'])(
    "reads a saved language that is not offered (%s) as 'auto'",
    async language => {
      await Form.updateOne(
        { _id: formId },
        { $set: { 'submission.language': language } },
      );

      expect((await publicForm()).language).toBe('auto');
    },
  );

  it('shows nothing else of the submission settings to respondents', async () => {
    await saveSettings({ language: 'en', maxResponses: 5 });

    const form = await publicForm();
    expect(form.submission).toBeUndefined();
    expect(form.maxResponses).toBeUndefined();
  });
});

describe('Errors of the public form endpoints', () => {
  it('names a closed form and missing answers by code', async () => {
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ elements: [{ id: 'q1', type: 'single-line', required: true }] });

    const missing = await request(app)
      .post(`/api/v1/forms/${formId}/responses`)
      .send({
        response: [{ elementId: 'q1', elementType: 'single-line', answer: '' }],
        elapsedMs: 60_000,
      });
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('REQUIRED_FIELDS');

    await saveSettings({ closedMessage: 'বন্ধ' });
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ isActive: false });

    const closed = await request(app)
      .post(`/api/v1/forms/${formId}/responses`)
      .send({
        response: [
          { elementId: 'q1', elementType: 'single-line', answer: 'a' },
        ],
        elapsedMs: 60_000,
      });
    expect(closed.status).toBe(400);
    expect(closed.body.code).toBe('FORM_CLOSED');
    expect(closed.body.data).toEqual({ customClosedMessage: 'বন্ধ' });

    const form = (await request(app).get(`/api/v1/forms/${formId}`)).body.data
      .form;
    expect(form).toMatchObject({
      closed: true,
      closedMessage: 'বন্ধ',
      customClosedMessage: 'বন্ধ',
    });
  });

  it('tells a default closed text apart from one the owner wrote', async () => {
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ isActive: false });

    const form = (await request(app).get(`/api/v1/forms/${formId}`)).body.data
      .form;
    expect(form.closedMessage).toBe(
      'The form is no longer accepting submissions',
    );
    expect(form.customClosedMessage).toBeNull();
  });
});
