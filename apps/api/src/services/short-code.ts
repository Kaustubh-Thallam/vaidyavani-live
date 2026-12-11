import crypto from 'node:crypto';
import { CROCKFORD_BASE32_ALPHABET, SHORT_CODE_REGEX } from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { env } from '../config/env.js';

export function generateCrockfordCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CROCKFORD_BASE32_ALPHABET[bytes[i] % CROCKFORD_BASE32_ALPHABET.length];
  }
  return out;
}

export function normalizeCrockfordCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, '');
}

export function isValidTrackerCode(code: string): boolean {
  return SHORT_CODE_REGEX.test(normalizeCrockfordCode(code));
}

export async function allocateUniqueTrackerCode(): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateCrockfordCode(8);
    const exists = await Visit.exists({ trackerCode: code });
    if (!exists) return code;
  }
  return generateCrockfordCode(10).slice(0, 8);
}

export async function allocateUniqueMedicineCode(): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateCrockfordCode(8);
    const exists = await Visit.exists({ $or: [{ medicineCode: code }, { trackerCode: code }] });
    if (!exists) return code;
  }
  return generateCrockfordCode(10).slice(0, 8);
}

export async function allocateUniqueVisitCodes(): Promise<{ trackerCode: string; medicineCode: string }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const trackerCode = generateCrockfordCode(8);
    const medicineCode = generateCrockfordCode(8);
    if (trackerCode === medicineCode) continue;
    const exists = await Visit.exists({
      $or: [
        { trackerCode },
        { medicineCode },
        { trackerCode: medicineCode },
      ],
    });
    if (!exists) return { trackerCode, medicineCode };
  }
  return {
    trackerCode: generateCrockfordCode(10).slice(0, 8),
    medicineCode: generateCrockfordCode(10).slice(0, 8),
  };
}

export interface PublicOriginRequestLike {
  protocol?: string;
  get?: (name: string) => string | undefined;
}

export function isPublicHttpsUrl(url?: string): boolean {
  if (!url) return false;
  return /^https:\/\//i.test(url) && !/\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url);
}

export function getPrimaryClientOrigin(): string {
  const raw = (process.env.CLIENT_ORIGIN || env.CLIENT_ORIGIN || 'http://localhost:5173').trim();
  const origins = raw
    .split(',')
    .map((s) => s.trim().replace(/^(https?)\/\//i, '$1://').replace(/\/+$/, ''))
    .filter((s) => /^https?:\/\//i.test(s));
  const preferredFrontend = origins.find((o) => !o.includes('onrender.com'));
  return preferredFrontend || origins[0] || 'http://localhost:5173';
}

export function getPublicBaseUrl(req?: PublicOriginRequestLike): string {
  const configured = (process.env.PUBLIC_BASE_URL ?? env.PUBLIC_BASE_URL ?? '').trim();
  if (configured && configured.toLowerCase() !== 'auto') {
    return configured.replace(/\/+$/, '');
  }

  // Zero-config hosting platform auto-detection (Render, Railway, Fly.io)
  const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
  if (renderUrl) return renderUrl.replace(/\/+$/, '');

  const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
  if (railwayDomain) return `https://${railwayDomain}`.replace(/\/+$/, '');

  const flyApp = (process.env.FLY_APP_NAME || '').trim();
  if (flyApp) return `https://${flyApp}.fly.dev`;

  // Dynamic HTTPS proxy/request host detection (cloudflared / Nginx / ALB)
  if (req?.get) {
    const rawHost = req.get('x-forwarded-host') || req.get('host') || '';
    const host = rawHost.split(',')[0].trim();
    if (host && !/^(localhost|127\.0\.0\.1)(:|$)/i.test(host)) {
      const rawProto = req.get('x-forwarded-proto') || req.protocol || 'https';
      const proto = rawProto.split(',')[0].trim() || 'https';
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  return getPrimaryClientOrigin();
}

export function buildPublicUrl(pathname: string, req?: PublicOriginRequestLike): string {
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${getPublicBaseUrl(req)}${cleanPath}`;
}

export function buildTrackerShortUrl(trackerCode: string): string {
  return buildPublicUrl(`/t/${trackerCode}`);
}

export function buildMedicineHubShortUrl(medicineCode: string): string {
  return buildPublicUrl(`/m/${medicineCode}`);
}
