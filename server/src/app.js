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
import { sendSuccess } from './utils/apiResponse.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    })
  );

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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
