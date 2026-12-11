import { Router } from 'express';
import authRoutes from './auth.routes.js';
import healthRoutes from './health.routes.js';
import patientRoutes from './patient.routes.js';
import visitRoutes from './visit.routes.js';
import clinicalRoutes from './clinical.routes.js';
import voiceRoutes from './voice.routes.js';
import careCardRoutes from './care-card.routes.js';
import trackerRoutes from './tracker.routes.js';
import adminRoutes from './admin.routes.js';
import notificationRoutes from './notification.routes.js';
import webhookRoutes from './webhook.routes.js';
import medicineHubRoutes from './medicine-hub.routes.js';
import bookingRoutes from './booking.routes.js';
import simulationRoutes from './simulation.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/health', healthRoutes);
router.use('/patients', patientRoutes);
router.use('/visits', visitRoutes);
router.use('/clinical', clinicalRoutes);
router.use('/voice', voiceRoutes);
router.use('/care-card', careCardRoutes);
router.use('/medicine-hub', medicineHubRoutes);
router.use('/tracker', trackerRoutes);
router.use('/booking', bookingRoutes);
router.use('/simulation', simulationRoutes);
router.use('/admin', adminRoutes);
router.use('/notifications', notificationRoutes);
router.use('/webhooks', webhookRoutes);

export default router;
