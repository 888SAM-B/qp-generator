import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { authorize } from '../../middleware/authorize.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ROLES } from '../../constants/roles.js';
import {
  exportHistoryParamSchema,
  exportIdParamSchema,
  exportPaperSchema,
} from './exports.validation.js';
import {
  exportAnswerKeyDocx,
  exportAnswerKeyPdf,
  exportQuestionPaperDocx,
  exportQuestionPaperPdf,
  getDownloadLink,
  getHistory,
  getStatus,
} from './exports.controller.js';

const router = Router();

router.use(authenticate);

// Separate pipelines — Answer Key exports are restricted strictly to Faculty/Admin
router.post('/question-paper/:id/pdf', validate(exportPaperSchema), exportQuestionPaperPdf);
router.post('/question-paper/:id/docx', validate(exportPaperSchema), exportQuestionPaperDocx);

router.post('/answer-key/:id/pdf', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(exportPaperSchema), exportAnswerKeyPdf);
router.post('/answer-key/:id/docx', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(exportPaperSchema), exportAnswerKeyDocx);

router.get('/history/:questionPaperId', validate(exportHistoryParamSchema), getHistory);
router.get('/:id/status', validate(exportIdParamSchema), getStatus);
router.get('/:id/download', validate(exportIdParamSchema), getDownloadLink);

export default router;
