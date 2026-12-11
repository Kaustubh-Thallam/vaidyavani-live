// ══════════════════════════════════════════════
// Automatic Twilio Webhook Self-Healing Service
// Eliminates stale/ephemeral webhook breakage on restart or redeployment
// by syncing IncomingPhoneNumber Voice & Status URLs automatically via Twilio API.
// ══════════════════════════════════════════════

import { env } from '../config/env.js';
import { getPublicBaseUrl, isPublicHttpsUrl } from './short-code.js';

let lastSyncedBaseUrl = '';

export interface WebhookSyncResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  baseUrl: string;
  voiceNumber?: string;
  voiceUrl?: string;
  statusCallbackUrl?: string;
  whatsappInboundUrl?: string;
  metaWebhookUrl?: string;
}

function normalizeE164Simple(phone: string): string {
  const raw = phone.trim().replace(/^whatsapp:/i, '');
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && digits.length >= 10) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return digits ? `+${digits}` : raw;
}

export async function syncTwilioWebhooksToBaseUrl(
  baseUrlInput?: string,
  opts?: { force?: boolean },
): Promise<WebhookSyncResult> {
  const baseUrl = (baseUrlInput || getPublicBaseUrl()).replace(/\/+$/, '');
  const voiceUrl = `${baseUrl}/api/v1/webhooks/twilio/voice`;
  const statusCallbackUrl = `${baseUrl}/api/v1/webhooks/twilio/voice/status`;
  const whatsappInboundUrl = `${baseUrl}/api/v1/webhooks/twilio/whatsapp`;
  const metaWebhookUrl = `${baseUrl}/api/v1/webhooks/meta-whatsapp`;

  if (!isPublicHttpsUrl(baseUrl)) {
    return {
      ok: false,
      skipped: true,
      reason: `Base URL "${baseUrl}" is not a public HTTPS origin. Set PUBLIC_BASE_URL or use "pnpm dev:live".`,
      baseUrl,
      voiceUrl,
      statusCallbackUrl,
      whatsappInboundUrl,
      metaWebhookUrl,
    };
  }

  if (!opts?.force && lastSyncedBaseUrl === baseUrl) {
    return {
      ok: true,
      skipped: true,
      reason: 'Already synced for current public origin.',
      baseUrl,
      voiceUrl,
      statusCallbackUrl,
      whatsappInboundUrl,
      metaWebhookUrl,
    };
  }

  const accountSid = (process.env.TWILIO_ACCOUNT_SID ?? env.TWILIO_ACCOUNT_SID ?? '').trim();
  const authToken = (process.env.TWILIO_AUTH_TOKEN ?? env.TWILIO_AUTH_TOKEN ?? '').trim();
  const voiceFrom = (process.env.TWILIO_VOICE_FROM ?? env.TWILIO_VOICE_FROM ?? '').trim();

  if (!accountSid || !authToken || !voiceFrom) {
    return {
      ok: false,
      skipped: true,
      reason: 'Twilio credentials or TWILIO_VOICE_FROM not set.',
      baseUrl,
      voiceUrl,
      statusCallbackUrl,
      whatsappInboundUrl,
      metaWebhookUrl,
    };
  }

  const voiceNumber = normalizeE164Simple(voiceFrom);
  const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64')}`;

  const listUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(voiceNumber)}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: authHeader },
    signal: AbortSignal.timeout(5000),
  });
  const listData = await listRes.json().catch(() => ({})) as any;
  if (!listRes.ok) {
    throw new Error(listData?.message || `Twilio IncomingPhoneNumbers lookup returned ${listRes.status}`);
  }

  const matchedNumber = Array.isArray(listData?.incoming_phone_numbers) ? listData.incoming_phone_numbers[0] : null;
  if (!matchedNumber?.sid) {
    return {
      ok: false,
      skipped: true,
      reason: `Twilio number ${voiceNumber} not found in account IncomingPhoneNumbers.`,
      baseUrl,
      voiceNumber,
      voiceUrl,
      statusCallbackUrl,
      whatsappInboundUrl,
      metaWebhookUrl,
    };
  }

  const updateUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/IncomingPhoneNumbers/${matchedNumber.sid}.json`;
  const form = new URLSearchParams();
  form.set('VoiceUrl', voiceUrl);
  form.set('VoiceMethod', 'POST');
  form.set('StatusCallback', statusCallbackUrl);
  form.set('StatusCallbackMethod', 'POST');

  const updateRes = await fetch(updateUrl, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(5000),
  });
  const updateData = await updateRes.json().catch(() => ({})) as any;
  if (!updateRes.ok) {
    throw new Error(updateData?.message || `Failed updating Twilio Phone Number webhook (${updateRes.status})`);
  }

  lastSyncedBaseUrl = baseUrl;
  return {
    ok: true,
    baseUrl,
    voiceNumber,
    voiceUrl,
    statusCallbackUrl,
    whatsappInboundUrl,
    metaWebhookUrl,
  };
}
