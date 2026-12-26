import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import {
  patternIdParamSchema,
  createPatternSchema,
  validatePatternSchema,
  updatePatternSchema,
  duplicatePatternSchema,
  saveTemplateSchema,
  listPatternsSchema,
} from './patterns.validation.js';
import {
  validateDryRun,
  create,
  list,
  templates,
  getOne,
  update,
  remove,
  duplicate,
  saveTemplate,
  activate,
} from './patterns.controller.js';

const router = Router();

router.use(authenticate);

// Static routes MUST be registered before /:id
router.post('/validate', validate(validatePatternSchema), validateDryRun);
router.get('/templates', validate(listPatternsSchema), templates);

router.get('/', validate(listPatternsSchema), list);
router.post('/', validate(createPatternSchema), create);
router.get('/:id', validate(patternIdParamSchema), getOne);
router.patch('/:id', validate(updatePatternSchema), update);
router.delete('/:id', validate(patternIdParamSchema), remove);
router.post('/:id/duplicate', validate(duplicatePatternSchema), duplicate);
router.post('/:id/save-template', validate(saveTemplateSchema), saveTemplate);
router.post('/:id/activate', validate(patternIdParamSchema), activate);

export default router;
