import { Router } from 'express';
import * as ctrl from '../controllers/patient.controller.js';
import * as interop from '../controllers/interop.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);
router.get('/', authorize('admin', 'receptionist', 'doctor', 'nurse'), ctrl.listPatients);
router.get('/lookup', authorize('admin', 'receptionist', 'doctor', 'nurse'), ctrl.lookupPatients);
router.get('/fee-estimate', authorize('admin', 'receptionist', 'doctor', 'nurse', 'billing'), ctrl.getFeeEstimate);
router.get('/:id', authorize('admin', 'receptionist', 'doctor', 'nurse'), ctrl.getPatient);
router.post('/:id/visits', csrfProtection, authorize('admin', 'receptionist'), ctrl.createVisitForExistingPatient);
router.get('/:id/timeline', authorize('admin', 'receptionist', 'doctor', 'nurse'), interop.getPatientTimeline);
router.post('/:id/abha', csrfProtection, authorize('admin', 'receptionist', 'doctor'), interop.linkPatientAbha);
router.get('/:id/export', authorize('admin'), interop.exportPatientRecord);
router.delete('/:id', csrfProtection, authorize('admin'), interop.deletePatientRecord);
router.post('/', csrfProtection, authorize('admin', 'receptionist'), ctrl.createPatient);

export default router;
