import { Router } from 'express';
import * as ctrl from '../controllers/visit.controller.js';
import * as interop from '../controllers/interop.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
// Waiting Room TV board (accepts staff auth cookie OR clinic display token; returns zero PII)
router.get('/display-queue', ctrl.getDisplayQueue);

router.use(authenticate);
router.get('/', ctrl.listVisits);
router.get('/pipeline', ctrl.getPipeline);
router.get('/queue/:state', ctrl.getQueue);
router.get('/:id', ctrl.getVisit);
router.get('/:id/fhir', authorize('admin', 'doctor', 'nurse', 'receptionist', 'pharmacist'), interop.getVisitFhirBundle);
router.post('/:id/care-card-link', csrfProtection, authorize('admin', 'receptionist', 'nurse', 'doctor', 'pharmacist', 'billing'), interop.generateCareCardLink);
router.post('/:id/send-care-card', csrfProtection, authorize('admin', 'receptionist', 'doctor', 'pharmacist', 'billing'), interop.sendCareCardViaMessaging);
router.post('/:id/transition', csrfProtection, ctrl.transition);
router.post('/:id/undo', csrfProtection, ctrl.undoTransition);

export default router;
