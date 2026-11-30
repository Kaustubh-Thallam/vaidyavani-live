// ══════════════════════════════════════════════
// External Service Adapters + Real HTTP / Simulated Implementations
// Swap cleanly via environment variables without changing controllers.
// ══════════════════════════════════════════════

import crypto from 'node:crypto';
import { createError } from '../middleware/error-handler.js';
import { env } from '../config/env.js';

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
}

export interface SmsWhatsAppAdapter {
  readonly isSimulated: boolean;
  readonly providerName: string;
  send(params: { to: string; message: string; channel: 'sms' | 'whatsapp' }): Promise<SmsDispatchResult>;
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

export function createSmsAdapter(): SmsWhatsAppAdapter {
  if (env.MESSAGING_PROVIDER !== 'simulated' && env.MESSAGING_WEBHOOK_URL && env.MESSAGING_API_KEY) {
    return new HttpMessagingAdapter(
      env.MESSAGING_PROVIDER,
      env.MESSAGING_WEBHOOK_URL,
      env.MESSAGING_API_KEY,
      env.MESSAGING_SENDER_ID,
    );
  }
  return new SimulatedSmsWhatsAppAdapter();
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
