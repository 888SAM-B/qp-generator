import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  documentIdParamSchema,
  listDocumentsSchema,
  getDocumentContentSchema,
  updateDocumentSchema,
  pasteSyllabusSchema,
  manualSyllabusSchema,
  saveSyllabusSchema,
  approveSyllabusSchema,
  reprocessDocumentSchema,
} from './documents.validation.js';
import {
  upload,
  pasteSyllabus,
  manualSyllabus,
  editSyllabus,
  approveSyllabusHandler,
  list,
  getOne,
  getStatus,
  getTopics,
  getContent,
  reprocess,
  update,
  remove,
} from './documents.controller.js';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: (env.MAX_UPLOAD_FILE_SIZE_MB || 25) * 1024 * 1024,
    files: 1,
  },
});

const router = Router();

router.use(authenticate);

router.post('/upload', uploadMiddleware.single('file'), upload);
router.post('/syllabus/paste', validate(pasteSyllabusSchema), pasteSyllabus);
router.post('/syllabus/manual', validate(manualSyllabusSchema), manualSyllabus);
router.get('/', validate(listDocumentsSchema), list);
router.get('/:id', validate(documentIdParamSchema), getOne);
router.get('/:id/status', validate(documentIdParamSchema), getStatus);
router.get('/:id/topics', validate(documentIdParamSchema), getTopics);
router.patch('/:id/syllabus', validate(saveSyllabusSchema), editSyllabus);
router.post('/:id/syllabus/approve', validate(approveSyllabusSchema), approveSyllabusHandler);
router.get('/:id/content', validate(getDocumentContentSchema), getContent);
router.post('/:id/reprocess', validate(reprocessDocumentSchema), reprocess);
router.patch('/:id', validate(updateDocumentSchema), update);
router.delete('/:id', validate(documentIdParamSchema), remove);

export default router;
