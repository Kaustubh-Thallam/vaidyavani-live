// ══════════════════════════════════════════════
// Versioned AES-256-GCM PII Encryption + Deterministic HMAC-SHA256 Blind Indexing
// Ciphertext envelope: v1:<iv_base64>:<tag_base64>:<ciphertext_base64>
// KMS-ready KeyProvider interface with explicit dev/demo fallback when permitted.
// ══════════════════════════════════════════════

import crypto from 'node:crypto';
import { env } from '../config/env.js';

export interface EncryptionKeyMaterial {
  keyId: string;
  encryptionKey: Buffer; // 32 bytes for AES-256-GCM
  hmacKey: Buffer;       // 32 bytes for HMAC-SHA256 blind indexes
}

export interface KeyProvider {
  getActiveKey(): EncryptionKeyMaterial;
  getKey(keyId: string): EncryptionKeyMaterial;
}

const AES_PREFIX = 'v1:';
const IV_BYTES = 12;
const DEMO_ENC_SALT = 'vaidyavani-dev-aes-256-gcm-v1';
const DEMO_HMAC_SALT = 'vaidyavani-dev-hmac-sha256-v1';

function parseOrDeriveKey(raw: string | undefined, fallbackSeed: string, label: string): Buffer {
  const allowDemo = env.NODE_ENV !== 'production' || env.ALLOW_DEMO_SECRETS === 'true';
  if (!raw || raw.trim().length < 16) {
    if (!allowDemo) {
      throw new Error(`Security configuration error: ${label} must be set when ALLOW_DEMO_SECRETS=false in production.`);
    }
    return crypto.scryptSync(fallbackSeed, 'vaidyavani-pii-salt', 32);
  }
  const trimmed = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  try {
    const b64 = Buffer.from(trimmed, 'base64');
    if (b64.length === 32) return b64;
  } catch {
    // Fallback to scrypt derivation below
  }
  return crypto.scryptSync(trimmed, 'vaidyavani-pii-salt', 32);
}

export class EnvKeyProvider implements KeyProvider {
  private readonly material: EncryptionKeyMaterial;

  constructor() {
    this.material = {
      keyId: 'v1',
      encryptionKey: parseOrDeriveKey(env.PII_ENCRYPTION_KEY, `${env.JWT_ACCESS_SECRET}:${DEMO_ENC_SALT}`, 'PII_ENCRYPTION_KEY'),
      hmacKey: parseOrDeriveKey(env.PII_HMAC_KEY, `${env.JWT_REFRESH_SECRET}:${DEMO_HMAC_SALT}`, 'PII_HMAC_KEY'),
    };
  }

  getActiveKey(): EncryptionKeyMaterial {
    return this.material;
  }

  getKey(_keyId: string): EncryptionKeyMaterial {
    return this.material;
  }
}

let activeKeyProvider: KeyProvider = new EnvKeyProvider();

export function setKeyProvider(provider: KeyProvider): void {
  activeKeyProvider = provider;
}

export function resetDefaultKeyProvider(): void {
  activeKeyProvider = new EnvKeyProvider();
}

export function isEncryptedPii(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(AES_PREFIX) && value.split(':').length === 4;
}

export function encryptPii(plaintext: string): string {
  if (!plaintext) return plaintext;
  if (isEncryptedPii(plaintext)) return plaintext;

  const { encryptionKey } = activeKeyProvider.getActiveKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${AES_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptPii(value: string): string {
  if (!isEncryptedPii(value)) return value;
  const parts = value.slice(AES_PREFIX.length).split(':');
  if (parts.length !== 3) return value;

  const [ivB64, tagB64, ctB64] = parts;
  const { encryptionKey } = activeKeyProvider.getKey('v1');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey,
    Buffer.from(ivB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

export function normalizeDigits(phone?: string | null): string {
  if (!phone) return '';
  return phone.replace(/\D/g, '');
}

export function extractLast10Digits(phone?: string | null): string {
  const digits = normalizeDigits(phone);
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function hmacBlindIndex(normalizedInput: string, domain: 'phone10' | 'phone4' | 'name'): string {
  const { hmacKey } = activeKeyProvider.getActiveKey();
  return crypto
    .createHmac('sha256', hmacKey)
    .update(`${domain}:${normalizedInput}`)
    .digest('hex');
}

export function computePhoneBlindHashes(phone?: string | null): {
  full10Hash?: string;
  last4Hash?: string;
} {
  const d10 = extractLast10Digits(phone);
  if (!d10) return {};
  const result: { full10Hash?: string; last4Hash?: string } = {};
  if (d10.length >= 6) {
    result.full10Hash = hmacBlindIndex(d10, 'phone10');
  }
  if (d10.length >= 4) {
    result.last4Hash = hmacBlindIndex(d10.slice(-4), 'phone4');
  }
  return result;
}

/**
 * Generates deterministic HMAC blind-index search tokens for encrypted names
 * (full normalized name + word tokens + >=3-char prefixes up to word length)
 * so search/lookup queries work without decrypting the collection.
 */
export function buildNameBlindTokens(name?: string | null): string[] {
  if (!name) return [];
  const cleaned = name.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];

  const rawTerms = new Set<string>([cleaned]);
  const words = cleaned.split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (w.length >= 2) rawTerms.add(w);
    const maxPref = Math.min(w.length, 16);
    for (let len = 3; len <= maxPref; len++) {
      rawTerms.add(w.slice(0, len));
    }
  }
  if (cleaned.length >= 3) {
    for (let len = 3; len <= Math.min(cleaned.length, 20); len++) {
      rawTerms.add(cleaned.slice(0, len));
    }
  }

  return Array.from(rawTerms).map((t) => hmacBlindIndex(t, 'name'));
}

export function hmacNameSearchQuery(query: string): string {
  return hmacBlindIndex(query.toLowerCase().trim().replace(/\s+/g, ' '), 'name');
}

export function encryptAndIndexPatientData(doc: Record<string, any>): void {
  if (!doc || typeof doc !== 'object') return;

  // Read plaintext values first (safe even if already encrypted)
  const plainName = typeof doc.name === 'string'
    ? (isEncryptedPii(doc.name) ? decryptPii(doc.name) : doc.name)
    : undefined;
  const plainPhone = typeof doc.phone === 'string'
    ? (isEncryptedPii(doc.phone) ? decryptPii(doc.phone) : doc.phone)
    : undefined;
  const plainCaregiverName = typeof doc.caregiver?.name === 'string'
    ? (isEncryptedPii(doc.caregiver.name) ? decryptPii(doc.caregiver.name) : doc.caregiver.name)
    : undefined;
  const plainCaregiverPhone = typeof doc.caregiver?.phone === 'string'
    ? (isEncryptedPii(doc.caregiver.phone) ? decryptPii(doc.caregiver.phone) : doc.caregiver.phone)
    : undefined;
  const plainAbha = typeof doc.abhaId === 'string'
    ? (isEncryptedPii(doc.abhaId) ? decryptPii(doc.abhaId) : doc.abhaId)
    : undefined;

  if (plainName !== undefined) {
    doc.nameTokens = plainName.startsWith('Erased Patient (') ? [] : buildNameBlindTokens(plainName);
    doc.name = encryptPii(plainName);
  }

  if (plainPhone) {
    const hashes = computePhoneBlindHashes(plainPhone);
    doc.phoneHash = hashes.full10Hash;
    doc.phoneLast4Hash = hashes.last4Hash;
    doc.phone = encryptPii(plainPhone);
  } else {
    doc.phoneHash = undefined;
    doc.phoneLast4Hash = undefined;
  }

  if (doc.caregiver && typeof doc.caregiver === 'object') {
    if (plainCaregiverName) {
      doc.caregiver.name = encryptPii(plainCaregiverName);
    }
    if (plainCaregiverPhone) {
      const cHashes = computePhoneBlindHashes(plainCaregiverPhone);
      doc.caregiverPhoneHash = cHashes.full10Hash;
      doc.caregiverPhoneLast4Hash = cHashes.last4Hash;
      doc.caregiver.phone = encryptPii(plainCaregiverPhone);
    } else {
      doc.caregiverPhoneHash = undefined;
      doc.caregiverPhoneLast4Hash = undefined;
    }
  } else {
    doc.caregiverPhoneHash = undefined;
    doc.caregiverPhoneLast4Hash = undefined;
  }

  if (plainAbha) {
    doc.abhaId = encryptPii(plainAbha);
  }

  doc.piiEncrypted = true;
}

export function decryptPatientRecord<T extends Record<string, any> | null | undefined>(doc: T): T {
  if (!doc || typeof doc !== 'object') return doc;

  const isDoc = typeof (doc as any).unmarkModified === 'function';

  const safeDecryptAssign = (target: Record<string, any>, field: string, fullPath: string) => {
    const val = target[field];
    if (typeof val === 'string' && isEncryptedPii(val)) {
      try {
        target[field] = decryptPii(val);
        if (isDoc) (doc as any).unmarkModified(fullPath);
      } catch {
        // Leave ciphertext intact rather than crashing read if wrong key is loaded
      }
    }
  };

  safeDecryptAssign(doc, 'name', 'name');
  safeDecryptAssign(doc, 'phone', 'phone');
  safeDecryptAssign(doc, 'abhaId', 'abhaId');

  if (doc.caregiver && typeof doc.caregiver === 'object') {
    safeDecryptAssign(doc.caregiver, 'name', 'caregiver.name');
    safeDecryptAssign(doc.caregiver, 'phone', 'caregiver.phone');
  }

  return doc;
}

export function getEncryptionStatus(): {
  enabled: boolean;
  algorithm: string;
  keyFormat: string;
  customKeyConfigured: boolean;
} {
  return {
    enabled: true,
    algorithm: 'AES-256-GCM + HMAC-SHA256 blind indexes',
    keyFormat: 'v1:iv:tag:ct',
    customKeyConfigured: Boolean(env.PII_ENCRYPTION_KEY && env.PII_HMAC_KEY),
  };
}
