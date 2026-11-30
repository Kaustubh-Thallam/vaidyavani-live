import { z } from 'zod';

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
  LLM_PROVIDER: z.enum(['gemini', 'openai']).optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  AI_API_URL: z.string().optional(),

  // External adapter modes (fall back safely to simulated adapters when unset)
  MESSAGING_PROVIDER: z.enum(['simulated', 'webhook', 'twilio', 'meta_whatsapp']).default('simulated'),
  MESSAGING_WEBHOOK_URL: z.string().optional(),
  MESSAGING_API_KEY: z.string().optional(),
  MESSAGING_SENDER_ID: z.string().optional(),
  MESSAGING_WEBHOOK_SECRET: z.string().default('dev-messaging-webhook-secret'),

  ABHA_PROVIDER: z.enum(['simulated', 'abdm']).default('simulated'),
  ABDM_BASE_URL: z.string().optional(),
  ABDM_CLIENT_ID: z.string().optional(),
  ABDM_CLIENT_SECRET: z.string().optional(),

  PAYMENT_PROVIDER: z.enum(['simulated', 'razorpay', 'webhook']).default('simulated'),
  PAYMENT_MERCHANT_VPA: z.string().default('vaidyavani.demo@okicici'),
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-payment-webhook-secret'),
  PAYMENT_API_KEY: z.string().optional(),
  PAYMENT_API_SECRET: z.string().optional(),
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

