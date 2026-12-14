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

function sizeOf(value: any): number {
  if (typeof value === "string") return value.length;
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return MAX_ENTRY_CHARS + 1; // not measurable: do not keep it in memory
  }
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
