import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { authorize } from '../../middleware/authorize.middleware.js';
import { aiRateLimiter } from '../../middleware/rateLimit.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ROLES } from '../../constants/roles.js';
import {
  addQuestionSchema,
  bulkRegenerateQuestionsSchema,
  idParamSchema,
  patchQuestionByIdSchema,
  regenerateSingleQuestionSchema,
} from './editor.validation.js';
import {
  deleteQuestion,
  patchQuestion,
  postBulkRegenerate,
  postQuestion,
  postRegenerateQuestion,
} from './editor.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorize(ROLES.FACULTY, ROLES.ADMIN));

// Put static path before /:id routes
router.post('/bulk-regenerate', aiRateLimiter, validate(bulkRegenerateQuestionsSchema), postBulkRegenerate);
router.post('/', validate(addQuestionSchema), postQuestion);
router.patch('/:id', validate(patchQuestionByIdSchema), patchQuestion);
router.delete('/:id', validate(idParamSchema), deleteQuestion);
router.post('/:id/regenerate', aiRateLimiter, validate(regenerateSingleQuestionSchema), postRegenerateQuestion);

export default router;
