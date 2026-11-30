import { Router } from 'express';
import * as ctrl from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);
router.use(authorize('admin'));

// Insights & Pilot Report
router.get('/insights', ctrl.getInsights);
router.get('/insights/csv', ctrl.exportInsightsCsv);
router.get('/pilot-report', ctrl.getPilotReport);
router.put('/pilot-baseline', csrfProtection, ctrl.updatePilotBaseline);

// Users
router.get('/users', ctrl.listUsers);
router.post('/users', csrfProtection, ctrl.createUser);
router.patch('/users/:id', csrfProtection, ctrl.updateUser);

// Hospital Settings & Formulary Stock
router.get('/settings', ctrl.getSettings);
router.put('/settings', csrfProtection, ctrl.updateSettings);
router.get('/display-token', ctrl.getDisplayToken);
router.post('/followups/run', csrfProtection, ctrl.triggerFollowUpReminders);
router.post('/drugs', csrfProtection, ctrl.createDrug);
router.patch('/drugs/:id', csrfProtection, ctrl.updateDrugStock);
router.patch('/drugs/:id/review', csrfProtection, ctrl.reviewDrugFormulary);

// Audit Log (strictly read-only: GET only, no PUT/PATCH/DELETE)
router.get('/audit', ctrl.listAuditLogs);
router.get('/audit/verify', ctrl.verifyAuditIntegrity);

// Demo Reset (non-production only)
router.post('/reset-demo', csrfProtection, ctrl.resetDemoData);

export default router;

