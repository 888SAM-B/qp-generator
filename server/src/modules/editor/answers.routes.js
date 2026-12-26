import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { authorize } from '../../middleware/authorize.middleware.js';
import { aiRateLimiter } from '../../middleware/rateLimit.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ROLES } from '../../constants/roles.js';
import {
  idParamSchema,
  paperIdParamSchema,
  patchAnswerByIdSchema,
  regenerateAllAnswersSchema,
} from './editor.validation.js';
import {
  patchAnswer,
  postRegenerateAllAnswers,
  postRegenerateAnswer,
} from './editor.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorize(ROLES.FACULTY, ROLES.ADMIN));

router.post('/paper/:paperId/regenerate-all', aiRateLimiter, validate(regenerateAllAnswersSchema), postRegenerateAllAnswers);
router.patch('/:id', validate(patchAnswerByIdSchema), patchAnswer);
router.post('/:id/regenerate', aiRateLimiter, validate(idParamSchema), postRegenerateAnswer);

export default router;
