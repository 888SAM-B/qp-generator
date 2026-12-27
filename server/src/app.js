import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { getDatabaseState } from './config/db.js';
import { requestIdMiddleware } from './middleware/requestId.middleware.js';
import { globalRateLimiter } from './middleware/rateLimit.middleware.js';
import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import subjectRoutes from './modules/subjects/subjects.routes.js';
import documentRoutes from './modules/documents/documents.routes.js';
import patternRoutes from './modules/patterns/patterns.routes.js';
import generationRoutes from './modules/generation/generation.routes.js';
import papersRoutes from './modules/generation/papers.routes.js';
import templateRoutes from './modules/templates/templates.routes.js';
import exportRoutes from './modules/exports/exports.routes.js';
import questionPapersRoutes from './modules/editor/questionPapers.routes.js';
import questionsRoutes from './modules/editor/questions.routes.js';
import answersRoutes from './modules/editor/answers.routes.js';
import { sendSuccess } from './utils/apiResponse.js';

export function createApp({ beforeRoutes } = {}) {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use((req, res, next) => {
    const normalizeOrigin = (val) => String(val || '').trim().replace(/\/+$/, '');
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim();
    const requestHost = forwardedHost || req.headers.host;

    const allowedOrigins = new Set(env.ALLOWED_ORIGINS.map(normalizeOrigin).filter(Boolean));
    if (process.env.VERCEL_URL) {
      allowedOrigins.add(normalizeOrigin(`https://${process.env.VERCEL_URL}`));
    }
    if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
      allowedOrigins.add(normalizeOrigin(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`));
    }

    return cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const cleanOrigin = normalizeOrigin(origin);
        if (allowedOrigins.has(cleanOrigin)) return callback(null, true);
        // Allow same-origin requests behind Vercel Services / reverse proxy routing
        if (requestHost) {
          try {
            if (new URL(cleanOrigin).host === requestHost) return callback(null, true);
          } catch {
            // Fall through to reject malformed Origin header
          }
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    })(req, res, next);
  });

  app.use(globalRateLimiter);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.id,
        customLogLevel(_req, res, err) {
          if (err || res.statusCode >= 500) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
      })
    );
  }

  const api = env.API_PREFIX;

  if (typeof beforeRoutes === 'function') {
    app.use(beforeRoutes);
  }

  app.get(`${api}/health`, (_req, res) => {
    return sendSuccess(res, {
      data: {
        status: 'ok',
        service: 'qp-generator-api',
        database: getDatabaseState(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use(`${api}/auth`, authRoutes);
  app.use(`${api}/dashboard`, dashboardRoutes);
  app.use(`${api}/subjects`, subjectRoutes);
  app.use(`${api}/documents`, documentRoutes);
  app.use(`${api}/patterns`, patternRoutes);
  app.use(`${api}/generation`, generationRoutes);
  app.use(`${api}/papers`, papersRoutes);
  app.use(`${api}/document-templates`, templateRoutes);
  app.use(`${api}/exports`, exportRoutes);
  app.use(`${api}/question-papers`, questionPapersRoutes);
  app.use(`${api}/questions`, questionsRoutes);
  app.use(`${api}/answers`, answersRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
