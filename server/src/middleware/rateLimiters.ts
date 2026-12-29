import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';
import logger from '../utils/logger';
import { env } from '../utils/env';

const createLimiter = (
  windowMs: number,
  max: number,
  message: string,
): RequestHandler => {
  // Disable rate limiting in tests so suites aren't throttled.
  if (env.NODE_ENV === 'test') return (_req, _res, next) => next();

  return rateLimit({
    windowMs,
    max,
    message: { message },
    handler: (req, res, _next, options) => {
      logger.warn(
        { method: req.method, url: req.url, ip: req.ip },
        `Rate limit exceeded: ${
          (options.message as { message: string }).message
        }`,
      );
      res.status(options.statusCode).send(options.message);
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
};

// 5 sign-in attempts per minute per IP.
export const loginLimiter = createLimiter(
  60 * 1000,
  5,
  'Too many login attempts from this IP, please try again in a minute!',
);

// Uploading a file to a public form needs no account, so it is limited per IP:
// 30 files per 10 minutes is plenty for filling in forms by hand (a form takes
// at most 5 files per question) and far too slow to fill the disk.
export const uploadLimiter = createLimiter(
  10 * 60 * 1000,
  30,
  'Too many uploads from this IP, please try again in a few minutes!',
);

// Saving a webhook URL resolves its host and "Send test" makes the server call
// it, so keep both to a human pace: 20 per minute per IP.
export const webhookActionLimiter = createLimiter(
  60 * 1000,
  20,
  'Too many notification changes from this IP, please try again in a minute!',
);
