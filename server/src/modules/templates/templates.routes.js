import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  createTemplateSchema,
  templateIdParamSchema,
  updateTemplateSchema,
} from './templates.validation.js';
import {
  getTemplates,
  patchTemplate,
  postTemplate,
  removeTemplate,
} from './templates.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', getTemplates);
router.post('/', validate(createTemplateSchema), postTemplate);
router.patch('/:id', validate(updateTemplateSchema), patchTemplate);
router.delete('/:id', validate(templateIdParamSchema), removeTemplate);

export default router;
