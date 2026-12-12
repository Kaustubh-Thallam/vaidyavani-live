// ══════════════════════════════════════════════
// External Service Adapters + Real HTTP / Simulated Implementations
// Swap cleanly via environment variables without changing controllers.
// ══════════════════════════════════════════════

import crypto from 'node:crypto';
import { createError } from '../middleware/error-handler.js';
import { env } from '../config/env.js';
import { getPublicBaseUrl, isPublicHttpsUrl, type PublicOriginRequestLike } from './short-code.js';

export type AdapterBadge = 'Simulated adapter' | 'Live HTTP adapter';

// ── 0. Cryptographic Webhook HMAC-SHA256 Verification ──

export function verifyHmacSignature(params: {
  payload: string | Buffer;
  signature: string | undefined;
  secret: string;
}): boolean {
  const { payload, signature, secret } = params;
  if (!signature || !secret) return false;

  const cleaned = signature.trim().replace(/^sha256=/i, '');
  if (!/^[a-f0-9]+$/i.test(cleaned)) return false;

  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const sigBuf = Buffer.from(cleaned.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

// ── 1. SMS / WhatsApp Care Card & Token Messaging ──

export interface SmsDispatchResult {
  simulated: boolean;
  badge: AdapterBadge;
  provider: string;
  channel: 'sms' | 'whatsapp';
  to: string;
  message: string;
  sentAt: string;
  messageId: string;
  mediaUrl?: string;
}

export interface SmsSendParams {
  to: string;
  message: string;
  channel: 'sms' | 'whatsapp';
  mediaUrl?: string;
  templateId?: string;
  language?: string;
}

export interface SmsWhatsAppAdapter {
  readonly isSimulated: boolean;
  readonly providerName: string;
  send(params: SmsSendParams): Promise<SmsDispatchResult>;
}

export class SimulatedSmsWhatsAppAdapter implements SmsWhatsAppAdapter {
  readonly isSimulated = true;
  readonly providerName = 'simulated';

  async send(params: { to: string; message: string; channel: 'sms' | 'whatsapp' }): Promise<SmsDispatchResult> {
    const cleaned = params.to.trim();
    if (!cleaned) {
      throw createError(400, 'VALIDATION_ERROR', 'Recipient phone number is required.');
    }
    return {
      simulated: true,
      badge: 'Simulated adapter',
      provider: this.providerName,
      channel: params.channel,
      to: cleaned,
      message: params.message,
      sentAt: new Date().toISOString(),
      messageId: `sim_${params.channel}_${Date.now().toString(36)}`,
    };
  }
}

export class HttpMessagingAdapter implements SmsWhatsAppAdapter {
  readonly isSimulated = false;
  constructor(
    readonly providerName: string,
    private readonly endpointUrl: string,
    private readonly apiKey: string,
    private readonly senderId?: string,
  ) {}

  async send(params: { to: string; message: string; channel: 'sms' | 'whatsapp' }): Promise<SmsDispatchResult> {
    const cleaned = params.to.trim();
    if (!cleaned) {
      throw createError(400, 'VALIDATION_ERROR', 'Recipient phone number is required.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(this.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          provider: this.providerName,
          channel: params.channel,
          from: this.senderId,
          to: cleaned,
          message: params.message,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw createError(502, 'MESSAGING_UPSTREAM_ERROR', `Messaging provider returned ${res.status}: ${text.slice(0, 160)}`);
      }
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      return {
        simulated: false,
        badge: 'Live HTTP adapter',
        provider: this.providerName,
        channel: params.channel,
        to: cleaned,
        message: params.message,
        sentAt: new Date().toISOString(),
        messageId: String(data.id || data.messageId || `live_${Date.now().toString(36)}`),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

// ── 2. ABHA / ABDM Linking Adapter ──

export interface AbhaLinkResult {
  simulated: boolean;
  badge: AdapterBadge;
  provider: string;
  verified: boolean;
  abhaId: string;
  abhaAddress: string;
  linkedAt: string;
}

export interface AbhaAdapter {
  readonly isSimulated: boolean;
  readonly providerName: string;
  linkPatient(params: { abhaInput: string; patientName: string }): Promise<AbhaLinkResult>;
}

/**
 * Formats a 14-digit ABHA ID as XX-XXXX-XXXX-XXXX.
 * Accepts 14 digits (with or without hyphens) or an @abdm/@sbx address.
 */
export function normalizeAbhaId(raw: string): { abhaId: string; abhaAddress: string } {
  const trimmed = raw.trim();
  if (/^[a-z0-9._-]+@(?:abdm|sbx)$/i.test(trimmed)) {
    const deterministicDigits = '91' + String(Math.abs(hashString(trimmed))).padStart(12, '0').slice(0, 12);
    return {
      abhaId: formatAbhaDigits(deterministicDigits),
      abhaAddress: trimmed.toLowerCase(),
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length !== 14) {
    throw createError(400, 'INVALID_ABHA', 'ABHA ID must be 14 digits (XX-XXXX-XXXX-XXXX) or a valid @abdm address.');
  }
  return {
    abhaId: formatAbhaDigits(digits),
    abhaAddress: `vv.${digits.slice(-6)}@sbx`,
  };
}

function formatAbhaDigits(d: string): string {
  return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}-${d.slice(10, 14)}`;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
}

export class SimulatedAbhaAdapter implements AbhaAdapter {
  readonly isSimulated = true;
  readonly providerName = 'simulated';

  async linkPatient(params: { abhaInput: string; patientName: string }): Promise<AbhaLinkResult> {
    const { abhaId, abhaAddress } = normalizeAbhaId(params.abhaInput);
    return {
      simulated: true,
      badge: 'Simulated adapter',
      provider: this.providerName,
      verified: true,
      abhaId,
      abhaAddress,
      linkedAt: new Date().toISOString(),
    };
  }
}

export class AbdmHttpAdapter implements AbhaAdapter {
  readonly isSimulated = false;
  readonly providerName = 'abdm';

  constructor(
    private readonly baseUrl: string,
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  async linkPatient(params: { abhaInput: string; patientName: string }): Promise<AbhaLinkResult> {
    const { abhaId, abhaAddress } = normalizeAbhaId(params.abhaInput);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const authRes = await fetch(`${this.baseUrl.replace(/\/$/, '')}/gateway/v0.5/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: this.clientId, clientSecret: this.clientSecret }),
        signal: controller.signal,
      });
      if (!authRes.ok) {
        throw createError(502, 'ABDM_AUTH_ERROR', `ABDM gateway authentication failed (${authRes.status}).`);
      }
      const authData = (await authRes.json().catch(() => ({}))) as { accessToken?: string };
      if (!authData.accessToken) {
        throw createError(502, 'ABDM_AUTH_ERROR', 'ABDM gateway returned no access token.');
      }

      const verifyRes = await fetch(`${this.baseUrl.replace(/\/$/, '')}/v1/search/existsByHealthId`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authData.accessToken}`,
        },
        body: JSON.stringify({ healthId: abhaAddress, healthIdNumber: abhaId }),
        signal: controller.signal,
      });
      if (!verifyRes.ok) {
        throw createError(502, 'ABDM_VERIFY_ERROR', `ABDM verification failed (${verifyRes.status}).`);
      }
      const verifyData = (await verifyRes.json().catch(() => ({}))) as { status?: boolean };
      return {
        simulated: false,
        badge: 'Live HTTP adapter',
        provider: this.providerName,
        verified: Boolean(verifyData.status ?? true),
        abhaId,
        abhaAddress,
        linkedAt: new Date().toISOString(),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

// ── 3. UPI / PSP Payment QR & Settlement Intent ──

export interface UpiQrPayload {
  simulated: boolean;
  badge: AdapterBadge;
  provider: string;
  upiUri: string;
  vpa: string;
  amount: number;
  currency: 'INR';
  referenceId: string;
  webhookEndpoint: string;
}

export interface UpiPaymentAdapter {
  readonly isSimulated: boolean;
  readonly providerName: string;
  createPaymentIntent(params: { billId: string; hospitalName: string; amount: number; token: string }): Promise<UpiQrPayload>;
}

function buildUpiUri(params: {
  vpa: string;
  hospitalName: string;
  referenceId: string;
  token: string;
  amount: number;
}): string {
  const q = new URLSearchParams({
    pa: params.vpa,
    pn: params.hospitalName || 'VaidyaVani Hospital',
    tr: params.referenceId,
    tn: `OPD Visit ${params.token}`,
    am: params.amount.toFixed(2),
    cu: 'INR',
  });
  return `upi://pay?${q.toString()}`;
}

export class SimulatedUpiAdapter implements UpiPaymentAdapter {
  readonly isSimulated = true;
  readonly providerName = 'simulated';

  async createPaymentIntent(params: { billId: string; hospitalName: string; amount: number; token: string }): Promise<UpiQrPayload> {
    const vpa = env.PAYMENT_MERCHANT_VPA;
    const referenceId = `VV-${params.billId.slice(-8).toUpperCase()}`;
    return {
      simulated: true,
      badge: 'Simulated adapter',
      provider: this.providerName,
      upiUri: buildUpiUri({ vpa, hospitalName: params.hospitalName, referenceId, token: params.token, amount: params.amount }),
      vpa,
      amount: params.amount,
      currency: 'INR',
      referenceId,
      webhookEndpoint: '/api/v1/webhooks/payments',
    };
  }
}

export class LivePspUpiAdapter implements UpiPaymentAdapter {
  readonly isSimulated = false;
  constructor(
    readonly providerName: string,
    private readonly vpa: string,
  ) {}

  async createPaymentIntent(params: { billId: string; hospitalName: string; amount: number; token: string }): Promise<UpiQrPayload> {
    const referenceId = `VV-${params.billId.slice(-8).toUpperCase()}`;
    return {
      simulated: false,
      badge: 'Live HTTP adapter',
      provider: this.providerName,
      upiUri: buildUpiUri({ vpa: this.vpa, hospitalName: params.hospitalName, referenceId, token: params.token, amount: params.amount }),
      vpa: this.vpa,
      amount: params.amount,
      currency: 'INR',
      referenceId,
      webhookEndpoint: '/api/v1/webhooks/payments',
    };
  }
}

function readEnv(key: keyof typeof env): string | undefined {
  if (Object.prototype.hasOwnProperty.call(process.env, key)) {
    const proc = process.env[key];
    return typeof proc === 'string' && proc.trim().length > 0 ? proc.trim() : undefined;
  }
  const val = env[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

export function normalizePhoneE164(phone: string): string {
  const raw = String(phone || '').trim().replace(/^whatsapp:/i, '');
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return `+${digits}`;
  }
  throw new Error(`Invalid recipient phone number: "${phone}"`);
}

export function normalizePhoneDigitsForMeta(phone: string): string {
  return normalizePhoneE164(phone).slice(1);
}

/** Validates X-Twilio-Signature HMAC-SHA1 (handles reverse-proxy TLS termination cleanly). */
export function verifyTwilioSignature(params: {
  candidateUrls: string[];
  body: Record<string, unknown>;
  signature: string | undefined;
  authToken: string;
}): boolean {
  if (!params.signature || !params.authToken) return false;
  const sig = params.signature.trim();
  const keys = Object.keys(params.body || {}).sort();
  const suffix = keys.map((k) => `${k}${String(params.body[k] ?? '')}`).join('');

  for (const baseUrl of params.candidateUrls) {
    if (!baseUrl) continue;
    const expected = crypto
      .createHmac('sha1', params.authToken)
      .update(`${baseUrl}${suffix}`, 'utf8')
      .digest('base64');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export class MetaWhatsAppCloudAdapter implements SmsWhatsAppAdapter {
  readonly isSimulated = false;
  readonly providerName = 'meta_whatsapp';

  constructor(
    private readonly accessToken: string,
    private readonly phoneNumberId: string,
    private readonly apiVersion = 'v21.0',
    private readonly fallbackTemplateName?: string,
  ) {}

  private async postGraphMessage(payload: Record<string, unknown>): Promise<any> {
    const endpoint = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({})) as any;
    if (!res.ok) {
      const code = Number(data?.error?.code || 0);
      let errMsg = data?.error?.message || `Meta WhatsApp API returned ${res.status}`;
      if (code === 131030) {
        errMsg = 'Meta Cloud API (#131030): Recipient not in Meta allowed list — add mobile in Meta App -> WhatsApp -> API Setup -> To list.';
      } else if (code === 131047) {
        errMsg = 'Meta Cloud API (#131047): Patient must message Meta test number once to open the 24h WhatsApp session.';
      } else if (code === 190) {
        errMsg = 'Meta Cloud API (#190): META_WA_ACCESS_TOKEN expired — refresh System User token in Meta App.';
      }
      const error = new Error(errMsg) as Error & { metaErrorCode?: number; status?: number };
      error.metaErrorCode = code || undefined;
      error.status = res.status;
      throw error;
    }
    return data;
  }

  async send(params: SmsSendParams): Promise<SmsDispatchResult> {
    const sentAt = new Date().toISOString();
    const toDigits = normalizePhoneDigitsForMeta(params.to);
    const toE164 = `+${toDigits}`;
    const hasPublicHttpsMedia = Boolean(params.mediaUrl && /^https:\/\//i.test(params.mediaUrl));

    let responseData: any;
    if (params.channel === 'whatsapp' && hasPublicHttpsMedia) {
      try {
        responseData = await this.postGraphMessage({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toDigits,
          type: 'image',
          image: {
            link: params.mediaUrl,
            caption: params.message.slice(0, 1024),
          },
        });
      } catch (err: any) {
        // Fallback to plain text if Meta cannot fetch image media or needs template
        if (err?.metaErrorCode === 131047 && this.fallbackTemplateName) {
          responseData = await this.postGraphMessage({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toDigits,
            type: 'template',
            template: {
              name: this.fallbackTemplateName,
              language: { code: params.language === 'hi' ? 'hi' : params.language === 'te' ? 'te' : 'en_US' },
            },
          });
        } else {
          responseData = await this.postGraphMessage({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toDigits,
            type: 'text',
            text: { preview_url: true, body: params.message.slice(0, 4096) },
          });
        }
      }
    } else {
      try {
        responseData = await this.postGraphMessage({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toDigits,
          type: 'text',
          text: { preview_url: true, body: params.message.slice(0, 4096) },
        });
      } catch (err: any) {
        if (err?.metaErrorCode === 131047 && this.fallbackTemplateName) {
          responseData = await this.postGraphMessage({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toDigits,
            type: 'template',
            template: {
              name: this.fallbackTemplateName,
              language: { code: params.language === 'hi' ? 'hi' : params.language === 'te' ? 'te' : 'en_US' },
            },
          });
        } else {
          throw err;
        }
      }
    }

    const messageId =
      responseData?.messages?.[0]?.id ||
      `wamid.live_${crypto.randomBytes(6).toString('hex')}`;

    return {
      simulated: false,
      badge: 'Live HTTP adapter',
      provider: 'meta_whatsapp',
      channel: params.channel,
      to: toE164,
      message: params.message,
      sentAt,
      messageId,
      ...(hasPublicHttpsMedia ? { mediaUrl: params.mediaUrl } : {}),
    };
  }
}

export class TwilioMessagingAdapter implements SmsWhatsAppAdapter {
  readonly isSimulated = false;
  readonly providerName = 'twilio';

  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly whatsappFrom?: string,
    private readonly smsFrom?: string,
  ) {}

  async send(params: SmsSendParams): Promise<SmsDispatchResult> {
    const sentAt = new Date().toISOString();
    const toE164 = normalizePhoneE164(params.to);
    const isWhatsApp = params.channel === 'whatsapp';
    const rawFrom = isWhatsApp
      ? (this.whatsappFrom || 'whatsapp:+14155238886')
      : (this.smsFrom || this.whatsappFrom?.replace(/^whatsapp:/i, '') || '');

    if (!rawFrom) {
      throw new Error(`Twilio ${params.channel.toUpperCase()} sender number not configured.`);
    }

    const fromField = isWhatsApp
      ? (rawFrom.startsWith('whatsapp:') ? rawFrom : `whatsapp:${normalizePhoneE164(rawFrom)}`)
      : normalizePhoneE164(rawFrom);
    const toField = isWhatsApp ? `whatsapp:${toE164}` : toE164;

    const form = new URLSearchParams();
    form.set('To', toField);
    form.set('From', fromField);
    form.set('Body', params.message.slice(0, 1600));

    const hasPublicHttpsMedia = Boolean(params.mediaUrl && /^https:\/\//i.test(params.mediaUrl));
    if (isWhatsApp && hasPublicHttpsMedia && params.mediaUrl) {
      form.set('MediaUrl', params.mediaUrl);
    }

    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    const basicAuth = Buffer.from(`${this.accountSid}:${this.authToken}`, 'utf8').toString('base64');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    const data = await res.json().catch(() => ({})) as any;
    if (!res.ok) {
      throw new Error(data?.message || `Twilio Messages API returned ${res.status}`);
    }

    return {
      simulated: false,
      badge: 'Live HTTP adapter',
      provider: 'twilio',
      channel: params.channel,
      to: toE164,
      message: params.message,
      sentAt,
      messageId: data?.sid || `SM_live_${crypto.randomBytes(6).toString('hex')}`,
      ...(isWhatsApp && hasPublicHttpsMedia ? { mediaUrl: params.mediaUrl } : {}),
    };
  }
}

export async function placeTwilioVoiceCall(params: {
  to: string;
  webhookUrl: string;
  statusCallbackUrl?: string;
}): Promise<{ callSid: string; status: string; to: string; from: string; webhookUrl: string }> {
  const accountSid = readEnv('TWILIO_ACCOUNT_SID');
  const authToken = readEnv('TWILIO_AUTH_TOKEN');
  const voiceFrom = readEnv('TWILIO_VOICE_FROM');
  if (!accountSid || !authToken || !voiceFrom) {
    throw new Error('Twilio Programmable Voice credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VOICE_FROM) are not configured.');
  }

  const toE164 = normalizePhoneE164(params.to);
  const fromE164 = normalizePhoneE164(voiceFrom);
  const form = new URLSearchParams();
  form.set('To', toE164);
  form.set('From', fromE164);
  form.set('Url', params.webhookUrl);
  form.set('Method', 'POST');
  if (params.statusCallbackUrl) {
    form.set('StatusCallback', params.statusCallbackUrl);
    form.set('StatusCallbackMethod', 'POST');
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`;
  const basicAuth = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({})) as any;
  if (!res.ok) {
    throw new Error(data?.message || `Twilio Calls API returned ${res.status}`);
  }

  return {
    callSid: data?.sid || `CA_live_${crypto.randomBytes(6).toString('hex')}`,
    status: data?.status || 'queued',
    to: toE164,
    from: fromE164,
    webhookUrl: params.webhookUrl,
  };
}

export function resolveLiveSmsAdapter(): SmsWhatsAppAdapter {
  if (process.env.NODE_ENV === 'test' && process.env.ALLOW_LIVE_ADAPTERS_IN_TEST !== 'true') {
    return new SimulatedSmsWhatsAppAdapter();
  }
  const provider = readEnv('MESSAGING_PROVIDER') || 'simulated';
  if (provider === 'meta_whatsapp') {
    const token = readEnv('META_WA_ACCESS_TOKEN');
    const phoneId = readEnv('META_WA_PHONE_NUMBER_ID');
    if (token && phoneId) {
      const metaAdapter = new MetaWhatsAppCloudAdapter(
        token,
        phoneId,
        readEnv('META_WA_API_VERSION') || 'v21.0',
        readEnv('META_WA_TEMPLATE_NAME'),
      );
      const sid = readEnv('TWILIO_ACCOUNT_SID');
      const authTok = readEnv('TWILIO_AUTH_TOKEN');
      const voiceFrom = readEnv('TWILIO_VOICE_FROM') || readEnv('MESSAGING_SENDER_ID');
      if (!sid || !authTok || !voiceFrom) {
        return metaAdapter;
      }
      const twilioFallback = new TwilioMessagingAdapter(
        sid,
        authTok,
        readEnv('TWILIO_WHATSAPP_FROM'),
        voiceFrom,
      );
      return {
        isSimulated: false,
        providerName: 'meta_whatsapp',
        send(params: SmsSendParams) {
          return params.channel === 'sms' ? twilioFallback.send(params) : metaAdapter.send(params);
        },
      };
    }
  }
  if (provider === 'twilio') {
    const sid = readEnv('TWILIO_ACCOUNT_SID');
    const token = readEnv('TWILIO_AUTH_TOKEN');
    if (sid && token) {
      return new TwilioMessagingAdapter(
        sid,
        token,
        readEnv('TWILIO_WHATSAPP_FROM'),
        readEnv('TWILIO_VOICE_FROM') || readEnv('MESSAGING_SENDER_ID'),
      );
    }
  }
  if (provider === 'webhook') {
    const url = readEnv('MESSAGING_WEBHOOK_URL');
    const key = readEnv('MESSAGING_API_KEY');
    if (url && key) {
      return new HttpMessagingAdapter(provider, url, key, readEnv('MESSAGING_SENDER_ID'));
    }
  }
  return new SimulatedSmsWhatsAppAdapter();
}

export function getLiveCommsReadiness(req?: PublicOriginRequestLike) {
  const activeSms = resolveLiveSmsAdapter();
  const publicBaseUrl = getPublicBaseUrl(req);
  const isPublicHttps = isPublicHttpsUrl(publicBaseUrl);
  const metaConfigured = Boolean(readEnv('META_WA_ACCESS_TOKEN') && readEnv('META_WA_PHONE_NUMBER_ID'));
  const twilioMessagingConfigured = Boolean(
    readEnv('TWILIO_ACCOUNT_SID') &&
    readEnv('TWILIO_AUTH_TOKEN') &&
    (readEnv('TWILIO_WHATSAPP_FROM') || readEnv('TWILIO_VOICE_FROM')),
  );
  const twilioVoiceConfigured = Boolean(
    readEnv('TWILIO_ACCOUNT_SID') &&
    readEnv('TWILIO_AUTH_TOKEN') &&
    readEnv('TWILIO_VOICE_FROM'),
  );

  return {
    activeMessagingProvider: activeSms.providerName,
    messagingSimulated: activeSms.isSimulated,
    metaConfigured,
    twilioMessagingConfigured,
    twilioVoiceConfigured,
    publicBaseUrl,
    isPublicHttps,
    webhookUrls: {
      twilioVoiceInbound: `${publicBaseUrl}/api/v1/webhooks/twilio/voice`,
      twilioWhatsappInbound: `${publicBaseUrl}/api/v1/webhooks/twilio/whatsapp`,
      metaWhatsappWebhook: `${publicBaseUrl}/api/v1/webhooks/meta-whatsapp`,
    },
  };
}

/** Queries live Meta Graph API health_status (without exposing tokens) for Admin diagnostics. */
export async function probeLiveCommsHealth(): Promise<{
  metaHealth?: {
    canSendMessage: string;
    displayPhoneNumber?: string;
    errors: Array<{ entityType: string; code: number; description: string }>;
  };
}> {
  const token = readEnv('META_WA_ACCESS_TOKEN');
  const phoneId = readEnv('META_WA_PHONE_NUMBER_ID');
  const ver = readEnv('META_WA_API_VERSION') || 'v21.0';
  if (!token || !phoneId || (process.env.NODE_ENV === 'test' && process.env.ALLOW_LIVE_ADAPTERS_IN_TEST !== 'true')) {
    return {};
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/${ver}/${phoneId}?fields=display_phone_number,health_status`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) },
    );
    const data = (await res.json().catch(() => ({}))) as any;
    const entities = Array.isArray(data?.health_status?.entities) ? data.health_status.entities : [];
    const errors: Array<{ entityType: string; code: number; description: string }> = [];
    for (const ent of entities) {
      if (ent?.can_send_message === 'BLOCKED' && Array.isArray(ent.errors)) {
        for (const e of ent.errors) {
          errors.push({
            entityType: String(ent.entity_type || 'META'),
            code: Number(e?.error_code || 0),
            description: String(e?.error_description || e?.possible_solution || 'Blocked by Meta'),
          });
        }
      }
    }
    return {
      metaHealth: {
        canSendMessage: String(data?.health_status?.can_send_message || (res.ok ? 'UNKNOWN' : `HTTP_${res.status}`)),
        displayPhoneNumber: typeof data?.display_phone_number === 'string' ? data.display_phone_number : undefined,
        errors,
      },
    };
  } catch (err: any) {
    return {
      metaHealth: {
        canSendMessage: 'UNREACHABLE',
        errors: [{ entityType: 'NETWORK', code: 0, description: String(err?.message || 'Timeout') }],
      },
    };
  }
}

export function createSmsAdapter(): SmsWhatsAppAdapter {
  return {
    get isSimulated() {
      return resolveLiveSmsAdapter().isSimulated;
    },
    get providerName() {
      return resolveLiveSmsAdapter().providerName;
    },
    send(params: SmsSendParams) {
      return resolveLiveSmsAdapter().send(params);
    },
  };
}

export function createAbhaAdapter(): AbhaAdapter {
  if (env.ABHA_PROVIDER === 'abdm' && env.ABDM_BASE_URL && env.ABDM_CLIENT_ID && env.ABDM_CLIENT_SECRET) {
    return new AbdmHttpAdapter(env.ABDM_BASE_URL, env.ABDM_CLIENT_ID, env.ABDM_CLIENT_SECRET);
  }
  return new SimulatedAbhaAdapter();
}

export function createUpiAdapter(): UpiPaymentAdapter {
  if (env.PAYMENT_PROVIDER !== 'simulated' && env.PAYMENT_API_KEY && env.PAYMENT_WEBHOOK_SECRET) {
    return new LivePspUpiAdapter(env.PAYMENT_PROVIDER, env.PAYMENT_MERCHANT_VPA);
  }
  return new SimulatedUpiAdapter();
}

export const simulatedSmsAdapter: SmsWhatsAppAdapter = new SimulatedSmsWhatsAppAdapter();
export const smsAdapter: SmsWhatsAppAdapter = createSmsAdapter();
export const abhaAdapter: AbhaAdapter = createAbhaAdapter();
export const upiAdapter: UpiPaymentAdapter = createUpiAdapter();

export function getAdapterModes() {
  return {
    messaging: {
      provider: smsAdapter.providerName,
      simulated: smsAdapter.isSimulated,
      badge: smsAdapter.isSimulated ? 'Simulated adapter' : 'Live HTTP adapter',
    },
    abha: {
      provider: abhaAdapter.providerName,
      simulated: abhaAdapter.isSimulated,
      badge: abhaAdapter.isSimulated ? 'Simulated adapter' : 'Live HTTP adapter',
    },
    payment: {
      provider: upiAdapter.providerName,
      simulated: upiAdapter.isSimulated,
      badge: upiAdapter.isSimulated ? 'Simulated adapter' : 'Live HTTP adapter',
      webhookEndpoint: '/api/v1/webhooks/payments',
    },
  };
}
