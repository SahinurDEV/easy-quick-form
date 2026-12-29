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

describe('upload rate limit', () => {
  it('allows 30 uploads per 10 minutes from one address, then answers 429', async () => {
    const { default: app } = await import('../app');
    const { createUser } = await import('./helpers');
    const { content } = await import('./uploadFixtures');
    const { default: FormUpload } = await import('../models/formUploadModel');

    const { accessToken } = await createUser();
    const form = await request(app)
      .post('/api/v1/forms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Form',
        elements: [
          {
            id: 'files',
            type: 'file-upload',
            fileUpload: { kinds: ['images'], maxSizeMb: 1, maxFiles: 5 },
          },
        ],
      });
    const url = `/api/v1/forms/${form.body.data.form._id}/uploads/files`;
    const send = (target = url) =>
      request(app).post(target).attach('file', content.png(), {
        filename: 'a.png',
        contentType: 'image/png',
      });

    // Refused uploads count as well: 10 to a form that does not exist ...
    for (let i = 0; i < 10; i++) {
      const res = await send(
        `/api/v1/forms/${new Types.ObjectId().toString()}/uploads/files`,
      );
      expect(res.status).toBe(404);
    }
    // ... and 20 real ones use up the 30.
    for (let i = 0; i < 20; i++) {
      const res = await send();
      expect(res.status).toBe(201);
    }

    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.body.message).toMatch(/Too many uploads/);
    expect(limited.headers['ratelimit-remaining']).toBe('0');
    expect(await FormUpload.countDocuments()).toBe(20);

    // Other public routes are not affected by the upload limit.
    const view = await request(app).get(
      `/api/v1/forms/${form.body.data.form._id}`,
    );
    expect(view.status).toBe(200);
  });
});
