// ══════════════════════════════════════════════
// Optional MongoDB Replica-Set Transaction Helper
// Uses ACID multi-document ClientSession transactions when backed by a
// replica set or mongos; automatically falls back to optimistic locking +
// atomic findOneAndUpdate on standalone single-node MongoDB.
// ══════════════════════════════════════════════

import mongoose, { type ClientSession } from 'mongoose';

export type TransactionExecutionMode = 'replica_transaction' | 'optimistic_fallback';

export function isReplicaSetUnsupportedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: number; codeName?: string; message?: string };
  if (e.code === 20 || e.code === 263 || e.codeName === 'IllegalOperation') return true;
  const msg = String(e.message || '');
  return (
    msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('Sessions are not supported by the MongoDB cluster') ||
    msg.includes('standalone')
  );
}

export function isMongoReplicaSetTopology(): boolean {
  try {
    const client = mongoose.connection.getClient() as any;
    const type: string | undefined = client?.topology?.description?.type;
    return type === 'ReplicaSetWithPrimary' || type === 'ReplicaSetNoPrimary' || type === 'Sharded';
  } catch {
    return false;
  }
}

export async function runWithOptionalTransaction<T>(
  work: (session?: ClientSession) => Promise<T>,
): Promise<{ result: T; mode: TransactionExecutionMode }> {
  if (!isMongoReplicaSetTopology()) {
    const result = await work(undefined);
    return { result, mode: 'optimistic_fallback' };
  }

  let session: ClientSession | null = null;
  try {
    session = await mongoose.startSession();
    let outcome!: T;
    await session.withTransaction(async () => {
      outcome = await work(session ?? undefined);
    });
    return { result: outcome, mode: 'replica_transaction' };
  } catch (err) {
    if (isReplicaSetUnsupportedError(err)) {
      const result = await work(undefined);
      return { result, mode: 'optimistic_fallback' };
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
