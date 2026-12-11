import { Router } from 'express';
import * as ctrl from '../controllers/clinical.controller.js';
import * as interop from '../controllers/interop.controller.js';
import { reviewDrugFormulary } from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);

// Vitals
router.post('/vitals', csrfProtection, authorize('admin', 'nurse'), ctrl.recordVitals);
router.get('/vitals/:visitId', authorize('admin', 'nurse', 'doctor'), ctrl.getVitals);

// Consultation
router.post('/consultations', csrfProtection, authorize('admin', 'doctor'), ctrl.saveConsultation);
router.post('/ai-suggest', csrfProtection, authorize('admin', 'doctor'), ctrl.aiSuggestConsultation);
router.post('/ai-suggest/stream', csrfProtection, authorize('admin', 'doctor'), ctrl.aiSuggestConsultationStream);
router.get('/consultations/:visitId', authorize('admin', 'doctor', 'nurse', 'lab_technician', 'pharmacist'), ctrl.getConsultation);
router.post('/consultations/:id/approve', csrfProtection, authorize('admin', 'doctor'), ctrl.approveConsultation);

// Clinical Order Templates
router.get('/templates', authorize('admin', 'doctor'), ctrl.listTemplates);
router.post('/templates', csrfProtection, authorize('admin', 'doctor'), ctrl.createTemplate);
router.delete('/templates/:id', csrfProtection, authorize('admin', 'doctor'), ctrl.deleteTemplate);

// Lab
router.post('/lab-results', csrfProtection, authorize('admin', 'lab_technician'), ctrl.recordLabResult);
router.get('/lab-results/:visitId', authorize('admin', 'doctor', 'nurse', 'lab_technician'), ctrl.getLabResults);
router.post('/lab-results/:visitId/complete', csrfProtection, authorize('admin', 'lab_technician'), ctrl.completeLabWork);

// Dispense & Dawa Saathi Counter Routes
router.post('/dispense', csrfProtection, authorize('admin', 'pharmacist'), ctrl.dispense);
router.get('/dispense/plan/:visitId', authorize('admin', 'pharmacist', 'doctor'), ctrl.getDispensePlan);
router.post('/dispense/:visitId/teach-back', csrfProtection, authorize('admin', 'pharmacist'), ctrl.recordCounterTeachBack);
router.post('/dispense/:visitId/kit-print', csrfProtection, authorize('admin', 'pharmacist'), ctrl.printDispenseKit);

// Bill
router.get('/bills/preview/:visitId', authorize('admin', 'billing'), ctrl.previewBill);
router.post('/bills', csrfProtection, authorize('admin', 'billing'), ctrl.createBill);
router.post('/bills/:id/settle', csrfProtection, authorize('admin', 'billing'), ctrl.settleBill);
router.post('/bills/:id/upi-qr', csrfProtection, authorize('admin', 'billing'), interop.getBillUpiQr);
router.get('/bills/:visitId', authorize('admin', 'billing', 'receptionist'), ctrl.getBill);

// Drugs & Pharmacist Formulary Review
router.get('/drugs', ctrl.listDrugs);
router.post('/drugs/:id/batches', csrfProtection, authorize('admin', 'pharmacist'), ctrl.receiveDrugBatch);
router.patch('/drugs/:id/review', csrfProtection, authorize('admin', 'pharmacist'), reviewDrugFormulary);

export default router;

