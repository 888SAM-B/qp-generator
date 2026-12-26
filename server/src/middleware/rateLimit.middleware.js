import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ERROR_CODES } from '../constants/roles.js';

const createLimiter = (max, message) =>
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: ERROR_CODES.RATE_LIMITED,
          message,
        },
      });
    },
  });

export const globalRateLimiter = createLimiter(
  env.RATE_LIMIT_MAX_REQUESTS,
  'Too many requests. Please try again later.'
);

export const authRateLimiter = createLimiter(
  env.AUTH_RATE_LIMIT_MAX_REQUESTS,
  'Too many authentication attempts. Please try again later.'
);

export const aiRateLimiter = createLimiter(
  env.AI_RATE_LIMIT_MAX_REQUESTS,
  'Too many AI generation requests. Please wait before trying again.'
);
