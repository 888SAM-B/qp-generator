import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { authorize } from '../../middleware/authorize.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ROLES } from '../../constants/roles.js';
import {
  approvePaperWithCommentSchema,
  compareVersionsSchema,
  idParamSchema,
  listQuestionPapersSchema,
  requestReviewSchema,
  restoreVersionSchema,
  updateQuestionPaperSchema,
  versionParamSchema,
} from './editor.validation.js';
import {
  duplicatePaper,
  getApprovals,
  getQuestionPaper,
  getVersion,
  getVersions,
  getVersionsDiff,
  listQuestionPapers,
  patchQuestionPaper,
  postApprovePaper,
  postRequestReview,
  postRestoreVersion,
  removeQuestionPaper,
} from './editor.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', validate(listQuestionPapersSchema), listQuestionPapers);
// Student-safe endpoint — NEVER exposes Answer/AnswerKey records
router.get('/:id', validate(idParamSchema), getQuestionPaper);
router.patch('/:id', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(updateQuestionPaperSchema), patchQuestionPaper);
router.post('/:id/duplicate', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(idParamSchema), duplicatePaper);
router.delete('/:id', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(idParamSchema), removeQuestionPaper);

// Version history, diff, and non-destructive restore
router.get('/:id/versions', validate(idParamSchema), getVersions);
router.get('/:id/versions/compare', validate(compareVersionsSchema), getVersionsDiff);
router.get('/:id/versions/:versionId', validate(versionParamSchema), getVersion);
router.post('/:id/versions/:versionId/restore', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(restoreVersionSchema), postRestoreVersion);

// Approval workflow
router.post('/:id/approve', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(approvePaperWithCommentSchema), postApprovePaper);
router.post('/:id/request-review', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(requestReviewSchema), postRequestReview);
router.get('/:id/approvals', authorize(ROLES.FACULTY, ROLES.ADMIN), validate(idParamSchema), getApprovals);

export default router;
