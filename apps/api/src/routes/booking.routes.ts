import { Router } from 'express';
import * as ctrl from '../controllers/booking.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { csrfProtection } from '../middleware/csrf.js';

const router = Router();

// Public patient booking & Voice Calling Agent endpoints
router.get('/public/roster', ctrl.getPublicClinicRoster);
router.post('/public/recommend', ctrl.recommendBookingSpecialist);
router.post('/public', ctrl.createPublicBooking);
router.post('/public/voice-turn', ctrl.handleVoiceBookingTurn);
router.post('/public/voice-transcribe', ctrl.transcribePublicVoiceAudio);
router.post('/public/voice-callback', ctrl.requestPublicVoiceCallback);
router.post('/public/:code/verify-otp', ctrl.verifyBookingOtp);
router.post('/public/:code/self-check-in', ctrl.selfCheckInWithOtp);
router.get('/public/:code', ctrl.getPublicBookingStatus);

// Protected Reception / Staff fast scan & check-in workflow
router.get(
  '/staff/appointments',
  authenticate,
  authorize('admin', 'receptionist', 'attendant', 'nurse', 'doctor'),
  ctrl.staffListAppointments,
);
router.get(
  '/staff/scan/:code',
  authenticate,
  authorize('admin', 'receptionist', 'attendant', 'nurse', 'doctor'),
  ctrl.staffScanLookup,
);
router.post(
  '/staff/:id/check-in',
  authenticate,
  csrfProtection,
  authorize('admin', 'receptionist', 'attendant', 'nurse'),
  ctrl.staffCheckInAppointment,
);
router.post(
  '/staff/:id/reject',
  authenticate,
  csrfProtection,
  authorize('admin', 'receptionist', 'attendant', 'nurse'),
  ctrl.staffRejectAppointment,
);

export default router;
