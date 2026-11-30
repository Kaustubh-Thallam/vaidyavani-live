import { Router } from 'express';
import * as ctrl from '../controllers/webhook.controller.js';

const router = Router();

// Public webhook receivers secured via HMAC-SHA256 request signatures (no browser cookies/CSRF)
router.post('/payments', ctrl.handlePaymentWebhook);
router.post('/messaging', ctrl.handleMessagingWebhook);

export default router;

