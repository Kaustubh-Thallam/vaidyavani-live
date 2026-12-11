import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

function populateDotEnvIfNonTest(): void {
  if (process.env.NODE_ENV === 'test') return;
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = Array.from(new Set([
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
    path.resolve(__dirname, '../../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ]));

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

populateDotEnvIfNonTest();

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().default('mongodb://localhost:27017/vaidyavani'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-in-prod'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-in-prod'),
  CSRF_SECRET: z.string().min(16).default('dev-csrf-secret-change-in-prod'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  SPEECH_PROVIDER: z.enum(['browser', 'server']).default('browser'),
  EXTRACTION_PROVIDER: z.enum(['rule', 'llm']).default('rule'),
  LLM_PROVIDER: z.enum(['gemini', 'openai', 'ollama']).optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  AI_API_URL: z.string().optional(),
  OLLAMA_BASE_URL: z.string().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().optional(),

  // Public URL for outbound WhatsApp links, PNG media attachments & Twilio callbacks
  // Set to 'auto' (default) to auto-detect Render/Railway/Fly/request host or ephemeral tunnel,
  // or set an explicit permanent https://yourdomain.com URL.
  PUBLIC_BASE_URL: z.string().optional(),
  AUTO_SYNC_TWILIO_WEBHOOKS: z.enum(['true', 'false']).default('true'),
  CLOUDFLARE_TUNNEL_TOKEN: z.string().optional(),

  // External adapter modes (fall back safely to simulated adapters when unset)
  MESSAGING_PROVIDER: z.enum(['simulated', 'webhook', 'twilio', 'meta_whatsapp']).default('simulated'),
  MESSAGING_WEBHOOK_URL: z.string().optional(),
  MESSAGING_API_KEY: z.string().optional(),
  MESSAGING_SENDER_ID: z.string().optional(),
  MESSAGING_WEBHOOK_SECRET: z.string().default('dev-messaging-webhook-secret'),

  // Twilio Programmable Voice & WhatsApp Cloud
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_VOICE_FROM: z.string().optional(),
  TWILIO_WHATSAPP_FROM: z.string().optional(),

  // Meta WhatsApp Cloud API (Graph v21.0)
  META_WA_ACCESS_TOKEN: z.string().optional(),
  META_WA_PHONE_NUMBER_ID: z.string().optional(),
  META_WA_VERIFY_TOKEN: z.string().default('vaidyavani-wa-verify'),
  META_WA_APP_SECRET: z.string().optional(),
  META_WA_TEMPLATE_NAME: z.string().optional(),
  META_WA_API_VERSION: z.string().default('v21.0'),

  ABHA_PROVIDER: z.enum(['simulated', 'abdm']).default('simulated'),
  ABDM_BASE_URL: z.string().optional(),
  ABDM_CLIENT_ID: z.string().optional(),
  ABDM_CLIENT_SECRET: z.string().optional(),

  PAYMENT_PROVIDER: z.enum(['simulated', 'razorpay', 'webhook']).default('simulated'),
  PAYMENT_MERCHANT_VPA: z.string().default('vaidyavani.demo@okicici'),
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-payment-webhook-secret'),
  PAYMENT_API_KEY: z.string().optional(),
  PAYMENT_API_SECRET: z.string().optional(),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),

  // Phase 5: Hardening, Scale & Blind-Indexed PII Encryption
  ALLOW_DEMO_SECRETS: z.enum(['true', 'false']).default('true'),
  PII_ENCRYPTION_KEY: z.string().optional(),
  PII_HMAC_KEY: z.string().optional(),
  REDIS_URL: z.string().optional(),
  CLINIC_EDGE_MODE: z.enum(['true', 'false']).default('false'),
  WEBHOOK_REPLAY_WINDOW_SEC: z.coerce.number().int().positive().default(300),
  REQUIRE_WEBHOOK_TIMESTAMP: z.enum(['true', 'false']).default('false'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).optional(),
  MONGO_MAX_POOL_SIZE: z.coerce.number().int().min(2).max(200).default(50),
  MONGO_MIN_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(5),
  MOBILE_ALLOWED_ORIGINS: z.string().default('https://appassets.androidplatform.net,capacitor://localhost,http://localhost'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  ASSET_CDN_URL: z.string().optional(),
});

function loadEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Invalid environment variables:', result.error.flatten().fieldErrors);
    process.exit(1);
  }
  return result.data;
}

export const env = loadEnv();
export type Env = z.infer<typeof envSchema>;

export function shouldUseSecureCookies(): boolean {
  return (
    env.NODE_ENV === 'production' &&
    (
      env.CLIENT_ORIGIN.startsWith('https://') ||
      env.COOKIE_SECURE === 'true' ||
      Boolean(process.env.RENDER_EXTERNAL_URL) ||
      Boolean(process.env.RAILWAY_PUBLIC_DOMAIN) ||
      Boolean(process.env.FLY_APP_NAME)
    )
  );
}

