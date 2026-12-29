import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';
import app from '../app';
import { env } from '../utils/env';
import { createUser } from './helpers';

describe('Auth API', () => {
  describe('password-based endpoints (Google-only sign-in)', () => {
    it.each([
      ['post', '/api/v1/auth/signup'],
      ['post', '/api/v1/auth/login'],
      ['post', '/api/v1/auth/forgot-password'],
      ['patch', '/api/v1/auth/reset-password/some-token'],
    ] as const)('%s %s returns 410', async (method, url) => {
      const res = await request(app)[method](url).send({
        email: 'test@example.com',
        password: 'Password123@',
      });
      expect(res.status).toBe(410);
      expect(res.body.message).toBe('Password sign-in is disabled; use Google');
    });

    it('PATCH /api/v1/user/change-password returns 410', async () => {
      const { accessToken } = await createUser();
      const res = await request(app)
        .patch('/api/v1/user/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({});
      expect(res.status).toBe(410);
    });
  });

  describe('POST /api/v1/auth/google', () => {
    it('returns 503 when Google OAuth is not configured', async () => {
      const res = await request(app)
        .post('/api/v1/auth/google')
        .send({ code: 'whatever' });
      expect(res.status).toBe(503);
    });

    describe('with Google OAuth configured', () => {
      const prev = {
        id: env.GOOGLE_CLIENT_ID,
        secret: env.GOOGLE_CLIENT_SECRET,
      };

      const mockGoogle = (payload: Record<string, unknown>) => {
        env.GOOGLE_CLIENT_ID = 'test-client-id';
        env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
        vi.spyOn(OAuth2Client.prototype, 'getToken').mockResolvedValue({
          tokens: { id_token: 'mock-id-token' },
        } as never);
        vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
          getPayload: () => payload,
        } as never);
      };

      afterEach(() => {
        vi.restoreAllMocks();
        env.GOOGLE_CLIENT_ID = prev.id;
        env.GOOGLE_CLIENT_SECRET = prev.secret;
      });

      it.each([
        ['false', { email_verified: false }],
        ['missing', {}],
      ])(
        'rejects an existing account when email_verified is %s',
        async (_label, extra) => {
          const { user } = await createUser('victim@example.com');
          mockGoogle({ email: user.email, name: 'Attacker', ...extra });

          const res = await request(app)
            .post('/api/v1/auth/google')
            .send({ code: 'mock-code' });

          expect(res.status).toBe(401);
          expect(res.body.accessToken).toBeUndefined();
          expect(res.headers['set-cookie']).toBeUndefined();
        },
      );

      it('signs in when Google has verified the email', async () => {
        const { user } = await createUser('owner@example.com');
        mockGoogle({ email: user.email, email_verified: true, name: 'Owner' });

        const res = await request(app)
          .post('/api/v1/auth/google')
          .send({ code: 'mock-code' });

        expect(res.status).toBe(200);
        expect(res.body.accessToken).toBeDefined();
        expect(res.body.data.user.email).toBe(user.email);
      });
    });
  });

  describe('protected routes (verifyJWT)', () => {
    it('blocks access without a token', async () => {
      const res = await request(app).get('/api/v1/user/profile');
      expect(res.status).toBe(401);
    });

    it('rejects an invalid token', async () => {
      const res = await request(app)
        .get('/api/v1/user/profile')
        .set('Authorization', 'Bearer not-a-real-token');
      expect(res.status).toBe(403);
    });

    it('allows access with a valid token', async () => {
      const { accessToken, user } = await createUser();
      const profile = await request(app)
        .get('/api/v1/user/profile')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(profile.status).toBe(200);
      expect(profile.body.data.user.email).toBe(user.email);
    });
  });

  describe('GET /api/v1/auth/refresh', () => {
    it('issues a new access token from the refresh cookie', async () => {
      const { cookie } = await createUser();
      const res = await request(app)
        .get('/api/v1/auth/refresh')
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
      expect(res.headers['set-cookie']?.join(';')).toMatch(/refreshToken=/);
    });

    it('rejects when no refresh cookie is present', async () => {
      const res = await request(app).get('/api/v1/auth/refresh');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/auth/logout', () => {
    it('clears the refresh cookie', async () => {
      const { cookie } = await createUser();
      const res = await request(app)
        .get('/api/v1/auth/logout')
        .set('Cookie', cookie);
      expect(res.status).toBe(204);
    });
  });
});
