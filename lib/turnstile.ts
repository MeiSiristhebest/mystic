/**
 * Server-side Cloudflare Turnstile verification (siteverify).
 * Fails closed: a missing secret, a timeout, or any non-success answer means "not verified".
 */
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5000;

/**
 * Preview-only switch: TURNSTILE_DISABLED=1 turns the human check off.
 * On Vercel it only takes effect for preview/development deployments; elsewhere only
 * for NODE_ENV development or test. Any other value keeps the check on.
 */
export function isHumanCheckDisabled(): boolean {
  if (process.env.TURNSTILE_DISABLED !== "1") return false;
  // Opt-in only: unknown or missing environments keep the check on.
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv) return vercelEnv === "preview" || vercelEnv === "development";
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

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
    if (!res.ok) {
      return { ok: false, reason: res.status >= 500 ? "unavailable" : "rejected" };
    }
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
