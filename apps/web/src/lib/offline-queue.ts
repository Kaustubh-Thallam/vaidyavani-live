// ══════════════════════════════════════════════
// Offline IndexedDB Queue + Draft Persistence
// Only safe draft/intake actions are queued offline;
// clinical prescription approvals are NEVER queued blindly.
// ══════════════════════════════════════════════

import { registerPatient, recordVitals } from './api-actions';

export type SafeOfflineActionType = 'patient:register' | 'vitals:record';

export interface OfflineActionItem {
  id: string;
  type: SafeOfflineActionType;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

const DB_NAME = 'vaidyavani-offline';
const DB_VERSION = 1;
const STORE_ACTIONS = 'actions';
const STORE_DRAFTS = 'drafts';
const LS_ACTIONS_KEY = 'vv_offline_actions';
const LS_DRAFTS_PREFIX = 'vv_draft_';

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ACTIONS)) {
        db.createObjectStore(STORE_ACTIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ── Draft Persistence (survives refresh & 401 session expiry) ──

export async function saveDraft(key: string, data: unknown): Promise<void> {
  try {
    localStorage.setItem(LS_DRAFTS_PREFIX + key, JSON.stringify(data));
  } catch { /* ignore storage unavailable */ }
  if (!hasIndexedDB()) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).put(data, key);
  } catch { /* ignore IndexedDB failure */ }
}

export async function loadDraft<T>(key: string): Promise<T | null> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      const val = await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_DRAFTS, 'readonly');
        const req = tx.objectStore(STORE_DRAFTS).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      });
      if (val !== undefined) return val;
    } catch { /* fallback to localStorage */ }
  }
  try {
    const raw = localStorage.getItem(LS_DRAFTS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function clearDraft(key: string): Promise<void> {
  try {
    localStorage.removeItem(LS_DRAFTS_PREFIX + key);
  } catch { /* ignore storage unavailable */ }
  if (!hasIndexedDB()) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).delete(key);
  } catch { /* ignore IndexedDB failure */ }
}

export async function clearAllDrafts(): Promise<void> {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_DRAFTS_PREFIX)) localStorage.removeItem(k);
    }
  } catch { /* ignore storage unavailable */ }
  try {
    sessionStorage.removeItem('vv_reception_tab_draft');
  } catch { /* ignore storage unavailable */ }
  if (!hasIndexedDB()) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).clear();
  } catch { /* ignore IndexedDB failure */ }
}

// ── Offline Safe Action Queue ──

function readLsActions(): OfflineActionItem[] {
  try {
    const raw = localStorage.getItem(LS_ACTIONS_KEY);
    return raw ? (JSON.parse(raw) as OfflineActionItem[]) : [];
  } catch {
    return [];
  }
}

function writeLsActions(items: OfflineActionItem[]): void {
  try {
    localStorage.setItem(LS_ACTIONS_KEY, JSON.stringify(items));
  } catch { /* ignore storage unavailable */ }
}

export async function listOfflineActions(): Promise<OfflineActionItem[]> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      return await new Promise<OfflineActionItem[]>((resolve, reject) => {
        const tx = db.transaction(STORE_ACTIONS, 'readonly');
        const req = tx.objectStore(STORE_ACTIONS).getAll();
        req.onsuccess = () => resolve((req.result || []) as OfflineActionItem[]);
        req.onerror = () => reject(req.error);
      });
    } catch { /* fallback to localStorage */ }
  }
  return readLsActions();
}

export async function enqueueOfflineAction(
  type: SafeOfflineActionType,
  payload: Record<string, unknown>,
): Promise<OfflineActionItem> {
  const item: OfflineActionItem = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };

  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ACTIONS, 'readwrite');
        tx.objectStore(STORE_ACTIONS).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return item;
    } catch { /* fallback to localStorage */ }
  }

  const list = readLsActions();
  list.push(item);
  writeLsActions(list);
  return item;
}

async function removeOfflineAction(id: string): Promise<void> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ACTIONS, 'readwrite');
        tx.objectStore(STORE_ACTIONS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch { /* fallback to localStorage cleanup */ }
  }
  writeLsActions(readLsActions().filter((x) => x.id !== id));
}

async function updateOfflineAction(item: OfflineActionItem): Promise<void> {
  if (hasIndexedDB()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ACTIONS, 'readwrite');
        tx.objectStore(STORE_ACTIONS).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch { /* fallback to localStorage */ }
  }
  writeLsActions(readLsActions().map((x) => (x.id === item.id ? item : x)));
}

export async function flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
  const items = await listOfflineActions();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      if (item.type === 'patient:register') {
        await registerPatient(item.payload);
      } else if (item.type === 'vitals:record') {
        await recordVitals(item.payload);
      }
      await removeOfflineAction(item.id);
      synced += 1;
    } catch (err: any) {
      failed += 1;
      await updateOfflineAction({
        ...item,
        attempts: item.attempts + 1,
        lastError: err?.message || 'Sync error',
      });
    }
  }

  return { synced, failed };
}

