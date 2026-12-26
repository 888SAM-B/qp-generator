import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { authorize } from '../../middleware/authorize.middleware.js';
import { aiRateLimiter } from '../../middleware/rateLimit.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ROLES } from '../../constants/roles.js';
import {
  idParamSchema,
  listPapersSchema,
  updateQuestionSchema,
  questionActionParamSchema,
  updateAnswerSchema,
  answerActionParamSchema,
  approvePaperSchema,
} from './generation.validation.js';
import {
  getPapers,
  getPaper,
  getAnswerKey,
  getValidation,
  patchQuestion,
  regenerateQuestion,
  patchAnswer,
  regenerateAnswer,
  fillMissingAnswers,
  approve,
  removePaper,
} from './generation.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', validate(listPapersSchema), getPapers);
// Student-safe question paper endpoint (NEVER exposes answers!)
router.get('/:id', validate(idParamSchema), getPaper);
// Separate faculty/admin-protected Answer Key endpoint
router.get('/:id/answer-key', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(idParamSchema), getAnswerKey);
router.get('/:id/validation', validate(idParamSchema), getValidation);

router.patch('/:id/questions/:questionId', validate(updateQuestionSchema), patchQuestion);
router.post('/:id/questions/:questionId/regenerate', aiRateLimiter, validate(questionActionParamSchema), regenerateQuestion);

router.post('/:id/answers/generate-missing', authorize(ROLES.FACULTY, ROLES.ADMIN), aiRateLimiter, validate(idParamSchema), fillMissingAnswers);
router.patch('/:id/answers/:answerId', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(updateAnswerSchema), patchAnswer);
router.post('/:id/answers/:answerId/regenerate', authorize(ROLES.FACULTY, ROLES.ADMIN), aiRateLimiter, validate(answerActionParamSchema), regenerateAnswer);

router.post('/:id/approve', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(approvePaperSchema), approve);
router.delete('/:id', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(idParamSchema), removePaper);

export default router;
