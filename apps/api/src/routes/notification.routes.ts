import { Router } from 'express';
import * as ctrl from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);
router.get('/', ctrl.listNotifications);
router.patch('/:id/read', csrfProtection, ctrl.markNotificationRead);

export default router;

