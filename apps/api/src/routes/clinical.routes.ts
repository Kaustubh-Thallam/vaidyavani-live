import { Router } from 'express';
import * as ctrl from '../controllers/clinical.controller.js';
import * as interop from '../controllers/interop.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);

// Vitals
router.post('/vitals', csrfProtection, authorize('admin', 'nurse'), ctrl.recordVitals);
router.get('/vitals/:visitId', ctrl.getVitals);

// Consultation
router.post('/consultations', csrfProtection, authorize('admin', 'doctor'), ctrl.saveConsultation);
router.get('/consultations/:visitId', ctrl.getConsultation);
router.post('/consultations/:id/approve', csrfProtection, authorize('admin', 'doctor'), ctrl.approveConsultation);

// Clinical Order Templates
router.get('/templates', authorize('admin', 'doctor'), ctrl.listTemplates);
router.post('/templates', csrfProtection, authorize('admin', 'doctor'), ctrl.createTemplate);
router.delete('/templates/:id', csrfProtection, authorize('admin', 'doctor'), ctrl.deleteTemplate);

// Lab
router.post('/lab-results', csrfProtection, authorize('admin', 'lab_technician'), ctrl.recordLabResult);
router.get('/lab-results/:visitId', ctrl.getLabResults);
router.post('/lab-results/:visitId/complete', csrfProtection, authorize('admin', 'lab_technician'), ctrl.completeLabWork);

// Dispense
router.post('/dispense', csrfProtection, authorize('admin', 'pharmacist'), ctrl.dispense);

// Bill
router.get('/bills/preview/:visitId', authorize('admin', 'billing'), ctrl.previewBill);
router.post('/bills', csrfProtection, authorize('admin', 'billing'), ctrl.createBill);
router.post('/bills/:id/settle', csrfProtection, authorize('admin', 'billing'), ctrl.settleBill);
router.post('/bills/:id/upi-qr', csrfProtection, authorize('admin', 'billing'), interop.getBillUpiQr);
router.get('/bills/:visitId', ctrl.getBill);

// Drugs
router.get('/drugs', ctrl.listDrugs);

export default router;

