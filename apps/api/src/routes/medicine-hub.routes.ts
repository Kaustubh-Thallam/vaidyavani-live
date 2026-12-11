import { Router } from 'express';
import {
  getTeaser,
  postUnlock,
  postPillFinder,
  postDoseAck,
  getMedicineCardSvg,
  getMedicineCardPng,
} from '../controllers/medicine-hub.controller.js';

const router = Router();

// Public Medicine & Care Hub routes: teaser returns zero PII; PIN/cardToken required for details
router.get('/:code', getTeaser);
router.get('/:code/card.svg', getMedicineCardSvg);
router.get('/:code/card.png', getMedicineCardPng);
router.post('/:code/unlock', postUnlock);
router.post('/:code/pill-finder', postPillFinder);
router.post('/:code/dose-ack', postDoseAck);

export default router;
