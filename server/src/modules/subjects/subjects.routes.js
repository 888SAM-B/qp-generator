import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  subjectIdParamSchema,
  listSubjectsSchema,
  createSubjectSchema,
  updateSubjectSchema,
} from './subjects.validation.js';
import { list, create, getOne, update, remove } from './subjects.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', validate(listSubjectsSchema), list);
router.post('/', validate(createSubjectSchema), create);
router.get('/:id', validate(subjectIdParamSchema), getOne);
router.patch('/:id', validate(updateSubjectSchema), update);
router.delete('/:id', validate(subjectIdParamSchema), remove);

export default router;
