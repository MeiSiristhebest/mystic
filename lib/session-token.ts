/**
 * Short-lived session tokens issued after a successful Turnstile check.
 * Format: base64url(payloadJSON) + "." + base64url(HMAC-SHA256(payloadB64, secret)).
 * Uses Web Crypto so it runs on the Edge runtime and in Node.
 */
export const SESSION_HEADER = "x-mystic-session";
export const SESSION_TTL_MS = 10 * 60 * 1000;

const encoder = new TextEncoder();

/** UTF-8 bytes backed by a plain ArrayBuffer, as Web Crypto's BufferSource type requires. */
function bytesOf(text: string): Uint8Array<ArrayBuffer> {
  const raw = encoder.encode(text);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  out.set(raw);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytesOf(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSessionToken(secret: string, now: number = Date.now()): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = now + SESSION_TTL_MS;
  const payload = toBase64Url(bytesOf(JSON.stringify({ exp: expiresAt })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), bytesOf(payload));
  return { token: `${payload}.${toBase64Url(new Uint8Array(sig))}`, expiresAt };
}

/** True only for a correctly signed, unexpired token. Never throws on malformed input. */
export async function verifySessionToken(secret: string, token: string | null | undefined, now: number = Date.now()): Promise<boolean> {
  if (!token || token.length > 512) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  try {
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64Url(sig), bytesOf(payload));
    if (!valid) return false;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return typeof data.exp === "number" && data.exp > now;
  } catch {
    return false;
  }
}
