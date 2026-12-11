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
router.get('/health', authorize('admin', 'receptionist', 'nurse', 'doctor', 'attendant', 'pharmacist', 'billing', 'lab_technician'), ctrl.getQueueHealth);
router.get('/marshal', authorize('admin', 'attendant', 'nurse', 'receptionist', 'doctor'), ctrl.getMarshalBoard);
router.post('/call-next', csrfProtection, authorize('admin', 'doctor'), ctrl.callNextPatient);
router.post('/doctor-delay', csrfProtection, authorize('admin', 'doctor', 'attendant', 'nurse'), ctrl.setDoctorDelay);
router.post('/doctor-availability', csrfProtection, authorize('admin', 'doctor', 'attendant', 'nurse'), ctrl.setDoctorAvailability);
router.post('/triage-broadcast', csrfProtection, authorize('admin', 'doctor'), ctrl.broadcastToTriageQueue);
router.post('/reassign-batch', csrfProtection, authorize('admin', 'doctor', 'attendant', 'nurse', 'receptionist'), ctrl.reassignDoctorQueueBatch);
router.get('/queue/:state', ctrl.getQueue);
router.get('/:id/whatsapp-feed', authorize('admin', 'receptionist', 'nurse', 'doctor', 'pharmacist', 'attendant'), ctrl.getVisitWhatsappFeed);
router.get('/:id', ctrl.getVisit);
router.get('/:id/fhir', authorize('admin', 'doctor', 'nurse', 'receptionist', 'pharmacist'), interop.getVisitFhirBundle);
router.post('/:id/care-card-link', csrfProtection, authorize('admin', 'receptionist', 'nurse', 'doctor', 'pharmacist', 'billing'), interop.generateCareCardLink);
router.post('/:id/send-care-card', csrfProtection, authorize('admin', 'receptionist', 'doctor', 'pharmacist', 'billing'), interop.sendCareCardViaMessaging);
router.post('/:id/transition', csrfProtection, ctrl.transition);
router.post('/:id/priority', csrfProtection, authorize('admin', 'nurse', 'doctor'), ctrl.updateVisitPriority);
router.post('/:id/undo', csrfProtection, ctrl.undoTransition);
router.post('/:id/absent', csrfProtection, authorize('admin', 'doctor', 'nurse', 'attendant', 'receptionist'), ctrl.markPatientAbsent);
router.post('/:id/requeue', csrfProtection, authorize('admin', 'attendant', 'nurse', 'receptionist'), ctrl.requeueVisit);
router.post('/:id/recall', csrfProtection, authorize('admin', 'doctor', 'nurse', 'attendant'), ctrl.recallVisit);
router.post('/:id/reassign', csrfProtection, authorize('admin', 'attendant', 'nurse', 'receptionist', 'doctor', 'admin'), ctrl.reassignVisitDoctor);

export default router;
