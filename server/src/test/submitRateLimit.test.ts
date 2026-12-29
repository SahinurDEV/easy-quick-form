import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';

// Rate limiting is switched off under NODE_ENV=test. Load the app as it runs
// in production so the real limiter of the real route is exercised.
vi.mock('../utils/env', async importOriginal => {
  const original = await importOriginal<typeof import('../utils/env')>();
  return { env: { ...original.env, NODE_ENV: 'production' } };
});
vi.mock('../utils/logger', () => {
  const noop = () => undefined;
  return {
    default: { info: noop, warn: noop, error: noop, debug: noop, fatal: noop },
  };
});
vi.mock('../middleware/logger', () => ({
  default: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe('submit rate limit', () => {
  it('allows 100 submissions per 10 minutes from one address, then answers 429', async () => {
    const { default: app } = await import('../app');
    const { createUser } = await import('./helpers');
    const { default: FormResponse } =
      await import('../models/formResponseModel');

    const { accessToken } = await createUser();
    const form = await request(app)
      .post('/api/v1/forms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Form', elements: [{ id: 'q1', type: 'single-line' }] });
    const formId = form.body.data.form._id;
    const send = (id = formId, extra: Record<string, unknown> = {}) =>
      request(app)
        .post(`/api/v1/forms/${id}/responses`)
        .send({
          response: [
            { elementId: 'q1', elementType: 'single-line', answer: 'hi' },
          ],
          ...extra,
        });

    // Refused and dropped submissions count as well: 5 to a form that does
    // not exist and 5 that trip the honeypot ...
    for (let i = 0; i < 5; i++)
      expect((await send(new Types.ObjectId().toString())).status).toBe(404);
    for (let i = 0; i < 5; i++)
      expect((await send(formId, { website: 'spam' })).status).toBe(201);
    // ... and 90 real ones use up the 100.
    for (let i = 0; i < 90; i++) expect((await send()).status).toBe(201);

    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.body.message).toMatch(/Too many responses/);
    expect(limited.headers['ratelimit-remaining']).toBe('0');
    expect(await FormResponse.countDocuments()).toBe(90);

    // Reading the form and the owner's own routes are not limited by it.
    expect((await request(app).get(`/api/v1/forms/${formId}`)).status).toBe(
      200,
    );
    const responses = await request(app)
      .get(`/api/v1/forms/${formId}/responses`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(responses.status).toBe(200);
  });
});
