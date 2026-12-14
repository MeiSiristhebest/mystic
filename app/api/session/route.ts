import { NextRequest } from "next/server";
import { checkRateLimit, getClientIp, UNIDENTIFIED_CLIENT_KEY } from "@/lib/rate-limit";
import { signSessionToken } from "@/lib/session-token";
import { isHumanCheckDisabled, verifyTurnstileToken } from "@/lib/turnstile";
import { readBodyWithLimit } from "@/lib/body-limit";

export const runtime = "edge";

const MAX_TOKEN_CHARS = 2048;
const MAX_BODY_BYTES = 4096;
const SESSION_RATE_KEY_PREFIX = "session:";

/**
 * Exchanges a Turnstile token for a short-lived signed session token used by /api/ai.
 * Without TURNSTILE_SESSION_SECRET, production fails closed (503) and other environments
 * return 204 so local development keeps working.
 */
export async function POST(req: NextRequest) {
  if (isHumanCheckDisabled()) return new Response(null, { status: 204 });
  const sessionSecret = process.env.TURNSTILE_SESSION_SECRET;
  if (!sessionSecret) {
    if (process.env.NODE_ENV === "production") {
      return new Response("Human verification is not configured", { status: 503 });
    }
    return new Response(null, { status: 204 });
  }

  const clientIp = getClientIp(req.headers);
  if (!checkRateLimit(SESSION_RATE_KEY_PREFIX + (clientIp ?? UNIDENTIFIED_CLIENT_KEY))) {
    return new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "60" } });
  }

  let raw: string | null;
  try {
    raw = await readBodyWithLimit(req, MAX_BODY_BYTES);
  } catch {
    return new Response("Request body could not be read", { status: 400 });
  }
  if (raw === null) return new Response("Request body too large", { status: 413 });
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Request body must be valid JSON", { status: 400 });
  }
  const token = body?.token;
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_CHARS) {
    return new Response("A Turnstile token is required", { status: 400 });
  }

  const result = await verifyTurnstileToken(token, clientIp);
  if (!result.ok) {
    // Do not reveal which check failed; the reason is only meant for server logs.
    console.warn("[turnstile] verification failed:", result.reason);
    const status = result.reason === "unavailable" ? 503 : 403;
    return new Response("Human verification failed. Please try again.", { status });
  }

  const { token: session, expiresAt } = await signSessionToken(sessionSecret);
  return new Response(JSON.stringify({ session, expiresAt }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
