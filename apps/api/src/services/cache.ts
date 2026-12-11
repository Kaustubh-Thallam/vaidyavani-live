// ══════════════════════════════════════════════
// Hybrid Redis / In-Memory Bounded TTL Cache
// Uses REDIS_URL when available and falls back seamlessly to a small bounded Map.
// ══════════════════════════════════════════════

import { createClient, type RedisClientType } from 'redis';
import { env } from '../config/env.js';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();
const MAX_MEMORY_ENTRIES = 500;

let redisClient: RedisClientType | null = null;
let redisReady = false;
let redisInitStarted = false;

function ensureRedisClient(): void {
  if (redisInitStarted || !env.REDIS_URL || env.NODE_ENV === 'test') return;
  redisInitStarted = true;
  try {
    const client = createClient({ url: env.REDIS_URL }) as RedisClientType;
    client.on('ready', () => {
      redisReady = true;
    });
    client.on('error', () => {
      redisReady = false;
    });
    client.connect().catch(() => {
      redisReady = false;
    });
    redisClient = client;
  } catch {
    redisReady = false;
  }
}

export function getCacheStatus(): { backend: 'redis' | 'memory'; entries: number } {
  return {
    backend: redisReady ? 'redis' : 'memory',
    entries: memoryCache.size,
  };
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  if (env.NODE_ENV === 'test') return null;
  ensureRedisClient();

  if (redisClient && redisReady) {
    try {
      const raw = await redisClient.get(key);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // Fallback to local memory cache
    }
  }

  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
}

export async function setCachedJson(key: string, value: unknown, ttlSec = 20): Promise<void> {
  if (env.NODE_ENV === 'test') return;
  ensureRedisClient();
  const raw = JSON.stringify(value);

  if (redisClient && redisReady) {
    redisClient.set(key, raw, { EX: ttlSec }).catch(() => {});
  }

  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { value: raw, expiresAt: Date.now() + ttlSec * 1000 });
}

export async function invalidateCachePrefix(prefix: string): Promise<void> {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }

  if (redisClient && redisReady) {
    try {
      const keys = await redisClient.keys(`${prefix}*`);
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    } catch {
      // Ignore cache invalidation error
    }
  }
}
