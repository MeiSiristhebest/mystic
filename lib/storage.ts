import type { IDBPDatabase } from 'idb';

const DB_NAME = 'akasha-journey-db';
const VERSION = 2; // Incremented for new stores

let dbPromise: Promise<IDBPDatabase> | null = null;

async function getDB() {
  if (typeof window === 'undefined') {
    throw new Error('IndexedDB is not available on the server');
  }
  
  if (!dbPromise) {
    const { openDB } = await import('idb');
    dbPromise = openDB(DB_NAME, VERSION, {
      upgrade(db, oldVersion) {
        // Main Reports store
        if (!db.objectStoreNames.contains('reports')) {
          db.createObjectStore('reports');
        }
        // App State Store (For Zustand)
        if (!db.objectStoreNames.contains('app-state')) {
          db.createObjectStore('app-state');
        }
        // Atomic Journey Store
        if (!db.objectStoreNames.contains('journey-entries')) {
          db.createObjectStore('journey-entries', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// In-memory cache layer for instant O(1) cross-view access
const memoryCache = new Map<string, { value: any; timestamp: number; size: number }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes in memory
const MAX_MEMORY_ENTRIES = 500;
// Total budget in characters (base64 images are large), and a per-entry cap.
const MAX_MEMORY_CHARS = 20_000_000;
const MAX_ENTRY_CHARS = 5_000_000;
let memoryChars = 0;

/**
 * Estimates the in-memory size of a value in characters, without serialising it.
 * Walks the value and stops as soon as it exceeds MAX_ENTRY_CHARS, so large or
 * unusual values (Map, Set, typed arrays, Blobs) are measured correctly and cheaply.
 */
function sizeOf(value: any): number {
  let total = 0;
  const limit = MAX_ENTRY_CHARS;
  const walk = (v: any, depth: number) => {
    if (total > limit) return;
    if (v === null || v === undefined) return;
    if (typeof v === "string") { total += v.length; return; }
    if (typeof v !== "object") { total += 8; return; }
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) { total += v.byteLength; return; }
    if (typeof Blob !== "undefined" && v instanceof Blob) { total += v.size; return; }
    if (depth > 20) { total = limit + 1; return; } // too deep to measure safely: treat as too large
    // Every element and key costs at least one unit, so empty or sparse containers
    // still count toward the limit.
    if (v instanceof Map) {
      total += v.size;
      for (const [k, val] of v) { walk(k, depth + 1); walk(val, depth + 1); }
      return;
    }
    if (v instanceof Set) {
      total += v.size;
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (Array.isArray(v)) {
      if (v.length > limit) { total = limit + 1; return; } // sparse or huge: do not iterate
      total += v.length;
      for (let i = 0; i < v.length; i++) walk(v[i], depth + 1);
      return;
    }
    for (const key of Object.keys(v)) {
      total += key.length + 1;
      walk(v[key], depth + 1);
    }
  };
  walk(value, 0);
  return total;
}

function forgetInMemory(fullKey: string) {
  const existing = memoryCache.get(fullKey);
  if (existing) {
    memoryChars -= existing.size;
    memoryCache.delete(fullKey);
  }
}

function rememberInMemory(fullKey: string, value: any) {
  forgetInMemory(fullKey);
  const size = sizeOf(value);
  if (size > MAX_ENTRY_CHARS) return; // too large to keep in memory; read from IndexedDB instead
  memoryCache.set(fullKey, { value, timestamp: Date.now(), size });
  memoryChars += size;
  while (memoryCache.size > MAX_MEMORY_ENTRIES || memoryChars > MAX_MEMORY_CHARS) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    forgetInMemory(oldest);
  }
}

// Generic Store Operations
export async function saveToStore(storeName: string, key: string, value: any) {
  const fullKey = `${storeName}::${key}`;
  rememberInMemory(fullKey, value);

  const db = await getDB();
  if (storeName === 'journey-entries') {
    return db.put(storeName, value);
  }
  return db.put(storeName, value, key);
}

export async function getFromStore(storeName: string, key: string) {
  const fullKey = `${storeName}::${key}`;
  const cached = memoryCache.get(fullKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL)) {
    return cached.value;
  }

  const db = await getDB();
  const val = await db.get(storeName, key);
  if (val !== undefined && val !== null) {
    rememberInMemory(fullKey, val);
  }
  return val;
}

export async function getAllFromStore(storeName: string) {
  const db = await getDB();
  return db.getAll(storeName);
}

export async function deleteFromStore(storeName: string, key: string) {
  const fullKey = `${storeName}::${key}`;
  forgetInMemory(fullKey);

  const db = await getDB();
  return db.delete(storeName, key);
}

export async function clearStore(storeName: string) {
  for (const k of memoryCache.keys()) {
    if (k.startsWith(`${storeName}::`)) {
      forgetInMemory(k);
    }
  }
  const db = await getDB();
  return db.clear(storeName);
}

// Legacy Aliases for compatibility during migration
export const saveToIndexedDB = (key: string, value: any) => saveToStore('reports', key, value);
export const getFromIndexedDB = (key: string) => getFromStore('reports', key);
export const deleteFromIndexedDB = (key: string) => deleteFromStore('reports', key);

/**
 * Custom Storage Adapter for Zustand
 */
export const zustandStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof window === 'undefined') return null;
    return (await getFromStore('app-state', name)) || null;
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof window === 'undefined') return;
    await saveToStore('app-state', name, value);
  },
  removeItem: async (name: string): Promise<void> => {
    if (typeof window === 'undefined') return;
    await deleteFromStore('app-state', name);
  },
};
