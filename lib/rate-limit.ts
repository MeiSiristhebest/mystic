/**
 * Best-effort per-isolate rate limiter. Edge isolates do not share memory, so this is
 * only a speed bump; use a shared store (e.g. Upstash Redis) for a hard limit.
 */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const RATE_LIMIT_MAX_BUCKETS = 10_000;

/** Key used for requests that carry no trustworthy client address. */
export const UNIDENTIFIED_CLIENT_KEY = "__unidentified__";

const buckets = new Map<string, { count: number; windowStart: number }>();

function prune(now: number) {
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) buckets.delete(key);
  }
  // Hard cap: evict the oldest entries if the map is still too large.
  while (buckets.size > RATE_LIMIT_MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

/** Returns false when the key has exceeded its budget for the current window. */
export function checkRateLimit(key: string): boolean {
  const now = Date.now();
  if (buckets.size >= RATE_LIMIT_MAX_BUCKETS) prune(now);
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    buckets.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  bucket.count += 1;
  return true;
}

/**
 * Client IP from proxy headers the platform appends to. The left-most X-Forwarded-For
 * entry is client-controlled, so take the right-most one. Returns null when no
 * trustworthy address is present.
 */
export function getClientIp(headers: Headers): string | null {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const xff = headers.get("x-forwarded-for");
  if (!xff) return null;
  const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : null;
}
