import { Router } from 'express';
import { runSimulationStep, resetSimulationData } from '../controllers/simulation.controller.js';

const router = Router();

router.post('/step', runSimulationStep);
router.post('/reset', resetSimulationData);

export default router;
