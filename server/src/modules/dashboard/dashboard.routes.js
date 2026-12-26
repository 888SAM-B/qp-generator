import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { getSummary } from './dashboard.controller.js';

const router = Router();

router.use(authenticate);
router.get('/summary', getSummary);

export default router;
