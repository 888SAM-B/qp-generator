import { env, assertRuntimeEnv } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { createApp } from './app.js';

/**
 * Vercel Serverless Express entrypoint.
 * Exports the Express app as default without calling app.listen().
 * Local standalone execution continues to use src/server.js.
 */
const app = createApp({
  beforeRoutes: async (req, _res, next) => {
    if (req.path === `${env.API_PREFIX}/health`) {
      return next();
    }
    try {
      assertRuntimeEnv();
      await connectDatabase(env.MONGODB_URI);
      return next();
    } catch (err) {
      return next(err);
    }
  },
});

export default app;
