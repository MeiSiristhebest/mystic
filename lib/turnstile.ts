/**
 * Server-side Cloudflare Turnstile verification (siteverify).
 * Fails closed: a missing secret, a timeout, or any non-success answer means "not verified".
 */
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5000;

export type TurnstileResult = { ok: true } | { ok: false; reason: string };

export async function verifyTurnstileToken(token: string, remoteIp: string | null): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: false, reason: "not-configured" };

  const form = new URLSearchParams({ secret, response: token });
  if (remoteIp) form.set("remoteip", remoteIp);

  let data: any;
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    data = await res.json();
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  if (data?.success !== true) {
    return { ok: false, reason: "rejected" };
  }

  // Optional: restrict accepted widget hostnames (explicit list, no wildcards).
  const allowed = (process.env.TURNSTILE_ALLOWED_HOSTNAMES || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length > 0 && !allowed.includes(String(data.hostname || "").toLowerCase())) {
    return { ok: false, reason: "hostname" };
  }
  return { ok: true };
}
