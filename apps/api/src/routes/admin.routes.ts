import { Router } from 'express';
import * as ctrl from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();
router.use(authenticate);
router.use(authorize('admin'));

// Insights & Pilot Report & Observability Metrics
router.get('/insights', ctrl.getInsights);
router.get('/insights/csv', ctrl.exportInsightsCsv);
router.get('/metrics', ctrl.getSystemMetrics);
router.get('/pilot-report', ctrl.getPilotReport);
router.put('/pilot-baseline', csrfProtection, ctrl.updatePilotBaseline);

// Users
router.get('/users', ctrl.listUsers);
router.post('/users', csrfProtection, ctrl.createUser);
router.patch('/users/:id', csrfProtection, ctrl.updateUser);

// Hospital Settings, Onboarding & Formulary Stock
router.get('/settings', ctrl.getSettings);
router.put('/settings', csrfProtection, ctrl.updateSettings);
router.post('/onboarding/complete', csrfProtection, ctrl.completeOnboarding);
router.get('/display-token', ctrl.getDisplayToken);
router.post('/followups/run', csrfProtection, ctrl.triggerFollowUpReminders);
router.post('/drugs', csrfProtection, ctrl.createDrug);
router.post('/drugs/import-csv', csrfProtection, ctrl.importFormularyCsv);
router.patch('/drugs/:id', csrfProtection, ctrl.updateDrugStock);
router.patch('/drugs/:id/review', csrfProtection, ctrl.reviewDrugFormulary);

// Audit Log (strictly read-only: GET only, no PUT/PATCH/DELETE)
router.get('/audit', ctrl.listAuditLogs);
router.get('/audit/verify', ctrl.verifyAuditIntegrity);

// Demo Reset & Timestamp Refresh (non-production only)
router.post('/reset-demo', csrfProtection, ctrl.resetDemoData);
router.post('/refresh-demo-timestamps', csrfProtection, ctrl.refreshDemoTimestamps);

// Turn Tracker Outbox Inspector, Simulator & Chaos Day Demo
router.get('/outbox', ctrl.listOutbox);
router.post('/outbox/dry-run', csrfProtection, ctrl.triggerDryRunOutbox);
router.post('/outbox/:id/retry', csrfProtection, ctrl.retryOutboxItem);
router.post('/simulate-inbound', csrfProtection, ctrl.simulateInboundWebhook);
router.post('/chaos-day', csrfProtection, ctrl.triggerChaosDay);

// Live Telephony (Twilio Voice) & Real WhatsApp Setup / Diagnostics
router.get('/live-comms/status', ctrl.getLiveCommsStatus);
router.post('/live-comms/sync-webhooks', csrfProtection, ctrl.syncLiveWebhooks);
router.post('/live-comms/test-whatsapp', csrfProtection, ctrl.sendLiveTestWhatsapp);
router.post('/live-comms/test-call', csrfProtection, ctrl.triggerLiveTestVoiceCall);

export default router;

