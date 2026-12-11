import crypto from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { AuditLog, type IAuditLog } from '../models/AuditLog.js';
import type { AuditAction, AuditVerifyResult, EntityType, Role } from '@vaidyavani/shared';

interface AuditEntry {
  actorId: string;
  role: Role;
  action: AuditAction;
  entityType: EntityType;
  entityId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  reason?: string;
  ip?: string;
  hospitalId: string;
  session?: ClientSession;
}

const GENESIS_HASH = '0'.repeat(64);

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) sorted[key] = canonicalize(v);
    }
    return sorted;
  }
  return value;
}

export function computeAuditHash(params: {
  hospitalId: string;
  seq: number;
  actorId: string;
  role: string;
  action: string;
  entityType: string;
  entityId?: string;
  after?: Record<string, unknown>;
  reason?: string;
  prevHash: string;
}): string {
  const normalizedAfter = params.after ? JSON.parse(JSON.stringify(params.after)) : null;
  const payload = canonicalize({
    hospitalId: String(params.hospitalId),
    seq: params.seq,
    actorId: String(params.actorId),
    role: params.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ? String(params.entityId) : '',
    after: normalizedAfter,
    reason: params.reason ?? '',
    prevHash: params.prevHash,
  });
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Write a hash-chained audit log entry. On failure, retry once and log the error.
 */
export async function writeAudit(entry: AuditEntry): Promise<IAuditLog | null> {
  const { session, ...rest } = entry;
  const attemptWrite = async () => {
    const query = AuditLog.findOne({ hospitalId: rest.hospitalId, seq: { $exists: true } })
      .sort({ seq: -1 })
      .select('seq entryHash');
    if (session) query.session(session);
    const latest = await query.lean();
    const seq = (latest?.seq ?? 0) + 1;
    const prevHash = latest?.entryHash || GENESIS_HASH;
    const entryHash = computeAuditHash({
      hospitalId: String(rest.hospitalId),
      seq,
      actorId: String(rest.actorId),
      role: rest.role,
      action: rest.action,
      entityType: rest.entityType,
      entityId: rest.entityId ? String(rest.entityId) : '',
      after: rest.after,
      reason: rest.reason,
      prevHash,
    });
    if (session) {
      const created = await AuditLog.create([{ ...rest, seq, prevHash, entryHash }], { session });
      return created[0];
    }
    return AuditLog.create({ ...rest, seq, prevHash, entryHash });
  };

  try {
    return await attemptWrite();
  } catch (err) {
    console.error('AuditLog write failed, retrying:', err);
    try {
      return await attemptWrite();
    } catch (retryErr) {
      console.error('AuditLog retry also failed:', retryErr);
      return null;
    }
  }
}

export async function verifyAuditChain(hospitalId: string): Promise<AuditVerifyResult> {
  const entries = await AuditLog.find({ hospitalId, seq: { $exists: true } })
    .sort({ seq: 1 })
    .lean();

  if (entries.length === 0) {
    return { intact: true, verifiedCount: 0, latestHash: GENESIS_HASH };
  }

  let expectedPrevHash = GENESIS_HASH;
  let verifiedCount = 0;

  for (const row of entries) {
    const seq = row.seq as number;
    if (row.prevHash !== expectedPrevHash) {
      return { intact: false, verifiedCount, brokenAtSeq: seq, latestHash: expectedPrevHash };
    }
    const recomputed = computeAuditHash({
      hospitalId: String(row.hospitalId),
      seq,
      actorId: String(row.actorId),
      role: row.role,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId ? String(row.entityId) : '',
      after: row.after as Record<string, unknown> | undefined,
      reason: row.reason,
      prevHash: row.prevHash || GENESIS_HASH,
    });
    if (row.entryHash !== recomputed) {
      return { intact: false, verifiedCount, brokenAtSeq: seq, latestHash: expectedPrevHash };
    }
    expectedPrevHash = row.entryHash;
    verifiedCount += 1;
  }

  return { intact: true, verifiedCount, latestHash: expectedPrevHash };
}
