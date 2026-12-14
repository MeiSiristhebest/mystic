/**
 * Simple in-memory LRU cache for AI responses to save costs and reduce latency.
 * Eliminates memory leaks and reduces key comparison complexity.
 */

type CacheEntry = {
  content: string;
  expiry: number;
};

const MAX_CACHE_SIZE = 200;
const cache = new Map<string, CacheEntry>();

export function getCachedResponse(key: string): string | null {
  const entry = cache.get(key);
  if (!entry) return null;
  
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  
  // LRU Refresh: delete and re-insert to keep it fresh
  cache.delete(key);
  cache.set(key, entry);
  
  return entry.content;
}

export function setCachedResponse(key: string, content: string, ttlMs: number = 3600000): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_SIZE) {
    // Evict oldest entry (the first key in the map iterator)
    const oldestKey = cache.keys().next().value;
    if (oldestKey) {
      cache.delete(oldestKey);
    }
  }
  
  cache.set(key, {
    content,
    expiry: Date.now() + ttlMs,
  });
}

/**
 * Builds a collision-resistant cache key (SHA-256 over the canonical payload).
 * The payload must include every input that changes the answer, e.g. provider and
 * generation settings; callers are responsible for passing them in `model`.
 */
export async function generateCacheKey(prompt: any, model: string, systemInstruction: string): Promise<string> {
  const payload = JSON.stringify({ prompt, model, systemInstruction });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
