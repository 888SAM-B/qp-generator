import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { aiRateLimiter } from '../../middleware/rateLimit.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  blueprintRequestSchema,
  startGenerationSchema,
  jobIdParamSchema,
  listHistorySchema,
} from './generation.validation.js';
import { blueprint, start, status, retry, history } from './generation.controller.js';

const router = Router();

router.use(authenticate);

router.post('/blueprint', validate(blueprintRequestSchema), blueprint);
router.post('/start', aiRateLimiter, validate(startGenerationSchema), start);
router.get('/history', validate(listHistorySchema), history);
router.get('/:jobId/status', validate(jobIdParamSchema), status);
router.post('/:jobId/retry', aiRateLimiter, validate(jobIdParamSchema), retry);

export default router;
