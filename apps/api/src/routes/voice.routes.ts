import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { csrfProtection } from '../middleware/csrf.js';
import { extractFromTranscript, transcribeAudio, logVoiceEvent, updateVoiceEvent, getOllamaModels } from '../controllers/voice.controller.js';

const router = Router();

router.use(authenticate);
router.use(csrfProtection);

router.get('/ollama-models', getOllamaModels);
router.post('/extract', extractFromTranscript);
router.post('/transcribe', transcribeAudio);
router.post('/events', logVoiceEvent);
router.patch('/events/:id', updateVoiceEvent);

export default router;
