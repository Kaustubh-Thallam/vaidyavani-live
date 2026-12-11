import { Router } from 'express';
import {
  getPublicCareCard,
  getPublicCareCardPng,
  checkCareCardTeachBack,
} from '../controllers/interop.controller.js';

const router = Router();

// Public routes — access controlled strictly by signed expiring JWT care-card token
router.get('/card.png', getPublicCareCardPng);
router.get('/', getPublicCareCard);
router.get('/:token', getPublicCareCard);
router.post('/teach-back', checkCareCardTeachBack);

export default router;

