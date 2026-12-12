import type {
  Language,
  NotificationChannel,
  NotificationEventType,
} from '@vaidyavani/shared';
import { NotificationOutbox, type INotificationOutbox } from '../models/NotificationOutbox.js';
import { smsAdapter, simulatedSmsAdapter } from './adapters.js';
import { env } from '../config/env.js';

export interface BuildTurnMessageParams {
  eventType: NotificationEventType;
  language: Language;
  shortToken: string;
  hospitalName: string;
  roomNumber?: string;
  positionAhead?: number;
  p50Minutes?: number;
  p80Minutes?: number;
  windowStartIso?: string;
  windowEndIso?: string;
  reason?: string;
  trackerUrl?: string;
  careCardUrl?: string;
}

function fmtLocalClock(iso?: string, timeZone = 'Asia/Kolkata'): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toTimeString().slice(0, 5);
  }
}

export function formatTurnMessage(p: BuildTurnMessageParams): { message: string; templateId: string } {
  const startClock = fmtLocalClock(p.windowStartIso);
  const endClock = fmtLocalClock(p.windowEndIso);
  const rangeText =
    startClock && endClock
      ? `${startClock} to ${endClock}`
      : p.p50Minutes != null && p.p80Minutes != null
        ? `${p.p50Minutes}-${p.p80Minutes} min`
        : 'shortly';
  const cabin = p.roomNumber || 'OPD Cabin';

  if (p.language === 'hi') {
    switch (p.eventType) {
      case 'REGISTERED':
        return {
          templateId: 'DLT-VV-REG-HI',
          message: `${p.hospitalName}: आपका टोकन ${p.shortToken} है। आगे ${p.positionAhead ?? 0} मरीज हैं। अनुमानित समय: ${rangeText}। लाइव देखें: ${p.trackerUrl || ''}`,
        };
      case 'HEADS_UP':
        return {
          templateId: 'DLT-VV-HEADS-HI',
          message: `टोकन ${p.shortToken}: आपके आगे केवल ${p.positionAhead ?? 5} मरीज हैं। कृपया ${cabin} के पास आ जाएं।`,
        };
      case 'NEXT_IN_LINE':
        return {
          templateId: 'DLT-VV-NEXT-HI',
          message: `टोकन ${p.shortToken}: अब आपकी बारी है। कृपया अभी ${cabin} में आएं।`,
        };
      case 'DELAY':
        return {
          templateId: 'DLT-VV-DELAY-HI',
          message: `टोकन ${p.shortToken}: ${p.reason || 'आपातकालीन केस'} के कारण समय बढ़ा है। नया अनुमान: ${rangeText}। प्रतीक्षा के लिए धन्यवाद।`,
        };
      case 'MISSED_TURN':
        return {
          templateId: 'DLT-VV-MISS-HI',
          message: `टोकन ${p.shortToken}: आपकी बारी पर आप नहीं मिले। कृपया 1 भेजें या ${p.trackerUrl || ''} पर "I'm here" दबाएं।`,
        };
      case 'AFTER_CONSULT':
        return {
          templateId: 'DLT-VV-DONE-HI',
          message: `${p.hospitalName}: जांच पूरी हुई। अपना केयर कार्ड व दवा शेड्यूल देखें: ${p.careCardUrl || p.trackerUrl || ''}`,
        };
      default:
        return {
          templateId: 'DLT-VV-GEN-HI',
          message: `${p.hospitalName} टोकन ${p.shortToken}: ${p.reason || 'स्थिति अपडेट'} ${p.trackerUrl || ''}`,
        };
    }
  }

  if (p.language === 'te') {
    switch (p.eventType) {
      case 'REGISTERED':
        return {
          templateId: 'DLT-VV-REG-TE',
          message: `${p.hospitalName}: మీ టోకెన్ ${p.shortToken}. ముందు ${p.positionAhead ?? 0} మంది ఉన్నారు. అంచనా సమయం: ${rangeText}. లైవ్: ${p.trackerUrl || ''}`,
        };
      case 'HEADS_UP':
        return {
          templateId: 'DLT-VV-HEADS-TE',
          message: `టోకెన్ ${p.shortToken}: ముందు ${p.positionAhead ?? 5} మంది మాత్రమే ఉన్నారు. దయచేసి ${cabin} దగ్గరకు రండి.`,
        };
      case 'NEXT_IN_LINE':
        return {
          templateId: 'DLT-VV-NEXT-TE',
          message: `టోకెన్ ${p.shortToken}: ఇప్పుడు మీ వంతు. దయచేసి వెంటనే ${cabin} వద్దకు రండి.`,
        };
      case 'DELAY':
        return {
          templateId: 'DLT-VV-DELAY-TE',
          message: `టోకెన్ ${p.shortToken}: ${p.reason || 'అత్యవసర కేసు'} వలన ఆలస్యం అయింది. కొత్త అంచనా: ${rangeText}.`,
        };
      case 'MISSED_TURN':
        return {
          templateId: 'DLT-VV-MISS-TE',
          message: `టోకెన్ ${p.shortToken}: మీ వంతుకు మీరు లేరు. తిరిగి కలవడానికి 1 అని పంపండి లేదా ${p.trackerUrl || ''} తెరవండి.`,
        };
      case 'AFTER_CONSULT':
        return {
          templateId: 'DLT-VV-DONE-TE',
          message: `${p.hospitalName}: పరీక్ష ముగిసింది. మీ కేర్ కార్డ్ చూడండి: ${p.careCardUrl || p.trackerUrl || ''}`,
        };
      default:
        return {
          templateId: 'DLT-VV-GEN-TE',
          message: `${p.hospitalName} టోకెన్ ${p.shortToken}: ${p.reason || 'అప్డేట్'} ${p.trackerUrl || ''}`,
        };
    }
  }

  switch (p.eventType) {
    case 'REGISTERED':
      return {
        templateId: 'DLT-VV-REG-EN',
        message: `${p.shortToken} at ${p.hospitalName}. ${p.positionAhead ?? 0} patients ahead. Estimated about ${rangeText}. Track live: ${p.trackerUrl || ''}.`,
      };
    case 'HEADS_UP':
      return {
        templateId: 'DLT-VV-HEADS-EN',
        message: `${p.shortToken}: ${p.positionAhead ?? 5} patients ahead. Please return near ${cabin} soon.`,
      };
    case 'NEXT_IN_LINE':
      return {
        templateId: 'DLT-VV-NEXT-EN',
        message: `${p.shortToken}: You are next! Please proceed to ${cabin} now.`,
      };
    case 'DELAY':
      return {
        templateId: 'DLT-VV-DELAY-EN',
        message: `${p.shortToken}: Delayed because ${p.reason || 'priority emergency arrived'}. New estimate ${rangeText}. Thank you for waiting.`,
      };
    case 'MISSED_TURN':
      return {
        templateId: 'DLT-VV-MISS-EN',
        message: `${p.shortToken}: Could not find you at your turn. Tap "I'm here" on ${p.trackerUrl || ''} or reply 1.`,
      };
    case 'AFTER_CONSULT':
      return {
        templateId: 'DLT-VV-DONE-EN',
        message: `${p.hospitalName}: Consultation complete. Open Care Card & next step: ${p.careCardUrl || p.trackerUrl || ''}`,
      };
    default:
      return {
        templateId: 'DLT-VV-GEN-EN',
        message: `${p.hospitalName} ${p.shortToken}: ${p.reason || 'Queue update'} ${p.trackerUrl || ''}`,
      };
  }
}

export function buildVendorPayload(params: {
  channel: NotificationChannel;
  to: string;
  message: string;
  language: Language;
  templateId?: string;
  mediaCardUrl?: string;
}): Record<string, unknown> {
  const { channel, to, message, language, templateId, mediaCardUrl } = params;
  if (channel === 'whatsapp') {
    const components: Array<Record<string, unknown>> = [];
    if (mediaCardUrl) {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: mediaCardUrl } }],
      });
    }
    components.push({
      type: 'body',
      parameters: [{ type: 'text', text: message }],
    });
    components.push({
      type: 'button',
      sub_type: 'quick_reply',
      index: '0',
      parameters: [{ type: 'payload', payload: '1' }],
    });
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: templateId || 'vaidyavani_opd_turn',
        language: { policy: 'deterministic', code: language === 'hi' ? 'hi' : language === 'te' ? 'te' : 'en_US' },
        components,
      },
    };
  }
  if (channel === 'voice') {
    return {
      provider: 'ivr_tts',
      locale: language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN',
      to,
      speak: message,
      dtmf: { '1': 'REJOIN_QUEUE', '9': 'OPT_OUT' },
    };
  }
  return {
    provider: 'dlt_sms',
    sender_id: env.MESSAGING_SENDER_ID || 'VVCLIN',
    dlt_template_id: templateId || 'DLT-VV-OPD-TURN',
    recipient: to,
    body: message,
  };
}

export interface EnqueueTurnNotificationInput {
  hospitalId: string;
  visitId?: string;
  patientId?: string;
  idempotencyKey: string;
  eventType: NotificationEventType;
  preferredChannel?: NotificationChannel;
  recipientPhone?: string;
  recipientLabel?: string;
  consentGranted: boolean;
  language: Language;
  message: string;
  templateId?: string;
  dryRun?: boolean;
  isDemoSeed?: boolean;
  mediaCardUrl?: string;
  metadata?: Record<string, unknown>;
}

function buildOutboxDocData(params: EnqueueTurnNotificationInput) {
  const channel: NotificationChannel = params.preferredChannel || 'whatsapp';
  const fallbackChannels: NotificationChannel[] =
    channel === 'whatsapp' ? ['sms', 'voice'] : channel === 'sms' ? ['voice'] : ['sms'];

  let initialStatus: INotificationOutbox['status'] = 'pending';
  let lastError: string | undefined;

  if (!params.dryRun) {
    if (!params.consentGranted) {
      initialStatus = 'stopped';
      lastError = 'Patient opted out or notification consent not granted.';
    } else if (!params.recipientPhone?.trim()) {
      initialStatus = 'skipped';
      lastError = 'No patient or caregiver mobile number on record.';
    }
  }

  const vendorPayload = params.recipientPhone
    ? buildVendorPayload({
        channel,
        to: params.recipientPhone,
        message: params.message,
        language: params.language,
        templateId: params.templateId,
        mediaCardUrl: params.mediaCardUrl,
      })
    : undefined;

  return {
    hospitalId: params.hospitalId,
    visitId: params.visitId,
    patientId: params.patientId,
    idempotencyKey: params.idempotencyKey,
    eventType: params.eventType,
    channel,
    fallbackChannels,
    recipientPhone: params.recipientPhone,
    recipientLabel: params.recipientLabel,
    language: params.language,
    message: params.message,
    templateId: params.templateId,
    vendorPayload,
    status: initialStatus,
    lastError,
    dryRun: Boolean(params.dryRun),
    isDemoSeed: Boolean(params.isDemoSeed),
    ...(params.metadata ? { metadata: params.metadata } : {}),
  };
}

export async function enqueueTurnNotification(
  params: EnqueueTurnNotificationInput,
  opts?: { skipPrecheck?: boolean; awaitDispatch?: boolean },
): Promise<INotificationOutbox | null> {
  if (!opts?.skipPrecheck) {
    const existing = await NotificationOutbox.findOne({ idempotencyKey: params.idempotencyKey });
    if (existing) return existing;
  }

  const docData = buildOutboxDocData(params);

  try {
    const doc = await NotificationOutbox.create(docData);

    // Non-blocking background dispatch keeps clinical HTTP transitions fast unless caller asks to await delivery result
    if (doc.status === 'pending' && !doc.dryRun) {
      if (env.NODE_ENV === 'test' || opts?.awaitDispatch) {
        await Promise.race([
          dispatchOutboxItem(doc).catch(() => doc),
          new Promise<INotificationOutbox>((resolve) => setTimeout(() => resolve(doc), 2500)),
        ]);
      } else {
        setImmediate(() => {
          dispatchOutboxItem(doc).catch(() => {});
        });
      }
    }
    return doc;
  } catch (err: any) {
    // Idempotency key already present -> safe deduplicated no-op
    if (err?.code === 11000) {
      return NotificationOutbox.findOne({ idempotencyKey: params.idempotencyKey });
    }
    throw err;
  }
}

export async function enqueueTurnNotificationsBatch(
  items: EnqueueTurnNotificationInput[],
  opts?: { skipPrecheck?: boolean },
): Promise<void> {
  if (items.length === 0) return;
  if (items.length === 1) {
    await enqueueTurnNotification(items[0], opts);
    return;
  }

  const docsData = items.map(buildOutboxDocData);
  let inserted: INotificationOutbox[] = [];
  try {
    inserted = (await NotificationOutbox.insertMany(docsData, { ordered: false })) as unknown as INotificationOutbox[];
  } catch (err: any) {
    // Ignore duplicate idempotencyKey errors in batch insert while preserving successfully inserted docs
    if (err?.insertedDocs && Array.isArray(err.insertedDocs)) {
      inserted = err.insertedDocs;
    } else if (err?.code !== 11000 && !String(err?.message || '').includes('E11000')) {
      throw err;
    }
  }

  const toDispatch = inserted.filter((d) => d.status === 'pending' && !d.dryRun);
  if (toDispatch.length > 0) {
    await Promise.all(toDispatch.map((d) => dispatchOutboxItem(d)));
  }
}

export function isClinicEdgeLanMode(): boolean {
  return process.env.CLINIC_EDGE_MODE === 'true' || env.CLINIC_EDGE_MODE === 'true';
}

function isNonRetriableProviderError(err: any): boolean {
  const msg = String(err?.message || '');
  const code = Number(err?.metaErrorCode || err?.code || 0);
  return (
    [131030, 131031, 131000, 141006, 141010, 190, 21608, 63015, 63038, 21219].includes(code) ||
    /(131030|131031|141006|141010|131000|21608|63015|63038|21219|exceeded the 50 daily|allowed list|not been verified|Business Account locked)/i.test(msg)
  );
}

export async function dispatchOutboxItem(item: INotificationOutbox): Promise<INotificationOutbox> {
  if (item.dryRun || item.status === 'stopped' || item.status === 'skipped' || item.status === 'sent' || item.status === 'delivered') {
    return item;
  }
  if (!item.recipientPhone?.trim()) {
    item.status = 'skipped';
    item.lastError = 'Missing recipient phone.';
    await item.save();
    return item;
  }

  // Clinic-Edge LAN mode: keep external WAN SMS/WhatsApp/IVR queued locally until connectivity resumes
  if (isClinicEdgeLanMode()) {
    item.status = 'pending';
    item.nextAttemptAt = new Date(Date.now() + 60_000);
    item.lastError = 'Clinic-Edge LAN mode active — buffered until WAN reconnects';
    await item.save();
    return item;
  }

  item.status = 'processing';
  item.attempts += 1;

  const tryChannels: NotificationChannel[] = [item.channel, ...(item.fallbackChannels || [])].filter(
    (c, idx, arr) => c !== 'tv' && arr.indexOf(c) === idx,
  );

  const metaMediaUrl =
    (typeof (item.metadata as any)?.cardPngUrl === 'string' ? (item.metadata as any).cardPngUrl : undefined) ||
    (typeof (item.metadata as any)?.mediaCardUrl === 'string' ? (item.metadata as any).mediaCardUrl : undefined) ||
    (typeof (item.vendorPayload as any)?.template?.components?.[0]?.parameters?.[0]?.image?.link === 'string'
      ? (item.vendorPayload as any).template.components[0].parameters[0].image.link
      : undefined);

  const activeSmsAdapter = (item.metadata as any)?.simulateOnly === true ? simulatedSmsAdapter : smsAdapter;

  const errors: string[] = [];
  let permanentFailure = false;
  for (const ch of tryChannels) {
    try {
      const adapterChannel: 'sms' | 'whatsapp' = ch === 'whatsapp' ? 'whatsapp' : 'sms';
      const result = await activeSmsAdapter.send({
        to: item.recipientPhone,
        message: item.message,
        channel: adapterChannel,
        mediaUrl: adapterChannel === 'whatsapp' ? metaMediaUrl : undefined,
        templateId: item.templateId,
        language: item.language,
      });
      item.channel = ch;
      item.vendorPayload = buildVendorPayload({
        channel: ch,
        to: item.recipientPhone,
        message: item.message,
        language: item.language,
        templateId: item.templateId,
        mediaCardUrl: metaMediaUrl,
      });
      item.status = 'sent';
      item.provider = ch === 'voice' ? `${result.provider}-ivr` : result.provider;
      item.badge = result.badge;
      item.externalMessageId = result.messageId;
      item.sentAt = new Date();
      item.lastError = undefined;
      await item.save();
      return item;
    } catch (err: any) {
      errors.push(`${ch}: ${err?.message || 'dispatch failed'}`);
      if (isNonRetriableProviderError(err)) {
        permanentFailure = true;
        // Stop cascading across SMS/Voice fallbacks when trial quota is exhausted or test recipient is unallowlisted
        break;
      }
    }
  }
  item.lastError = errors.join(' | ');

  if (permanentFailure || item.attempts >= item.maxAttempts) {
    item.attempts = Math.max(item.attempts, item.maxAttempts);
    item.status = 'failed';
  } else {
    item.status = 'pending';
    item.nextAttemptAt = new Date(Date.now() + 15_000 * 2 ** (item.attempts - 1));
  }
  await item.save();
  return item;
}

export async function processOutboxBatch(limit = 25): Promise<{ processed: number; sent: number; failed: number }> {
  const now = new Date();
  const pending = await NotificationOutbox.find({
    dryRun: { $ne: true },
    status: { $in: ['pending', 'failed'] },
    $expr: { $lt: ['$attempts', '$maxAttempts'] },
    nextAttemptAt: { $lte: now },
  })
    .sort({ createdAt: 1 })
    .limit(limit);

  let sent = 0;
  let failed = 0;
  for (const item of pending) {
    const res = await dispatchOutboxItem(item);
    if (res.status === 'sent' || res.status === 'delivered') sent += 1;
    else if (res.status === 'failed') failed += 1;
  }
  return { processed: pending.length, sent, failed };
}
