import { Router } from 'express';
import * as ctrl from '../controllers/webhook.controller.js';

const router = Router();

// Public webhook receivers secured via HMAC-SHA256 / Twilio / Meta request signatures (no browser cookies/CSRF)
router.post('/payments', ctrl.handlePaymentWebhook);
router.post('/messaging', ctrl.handleMessagingWebhook);
router.post('/messaging-inbound', ctrl.handleInboundMessaging);
router.post('/ivr-missed-call', ctrl.handleIvrMissedCall);
router.post('/voice-agent', ctrl.handleVoiceAgentWebhook);

// Real-Time Telephony (Twilio Programmable Voice TwiML)
router.post('/twilio/voice', ctrl.handleTwilioVoiceInbound);
router.post('/twilio/voice/gather', ctrl.handleTwilioVoiceGather);
router.post('/twilio/voice/status', ctrl.handleTwilioVoiceStatus);

// Real-Time WhatsApp Inbound Webhooks (Meta Cloud API & Twilio WhatsApp)
router.get('/meta-whatsapp', ctrl.verifyMetaWhatsappWebhook);
router.post('/meta-whatsapp', ctrl.handleMetaWhatsappWebhook);
router.post('/twilio/whatsapp', ctrl.handleTwilioWhatsappWebhook);
router.get('/sample-whatsapp-card.png', ctrl.getSampleWhatsappCardPng);

export default router;

