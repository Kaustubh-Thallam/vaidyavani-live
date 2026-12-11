import { Router } from 'express';
import { authController } from '../controllers/index.js';
import { authenticate } from '../middleware/authenticate.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();

// CSRF token (must be called before any state-changing request)
router.get('/csrf', authController.csrf);

// Public auth routes (exempt from CSRF for initial login)
router.post('/login', authController.login);
router.post('/mobile-login', authController.mobileLogin);

// Protected auth routes
router.post('/refresh', authController.refresh);
router.post('/logout', authenticate, csrfProtection, authController.logout);
router.get('/me', authenticate, authController.me);

export default router;

