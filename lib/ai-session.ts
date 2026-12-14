/**
 * Browser side of the human-verification gate for /api/ai.
 * A Turnstile widget produces a one-time token; /api/session exchanges it for a
 * short-lived signed session, which is cached in memory and sent as a header.
 */
import { SESSION_HEADER } from "@/lib/session-token";

const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WIDGET_TIMEOUT_MS = 20_000;
const REFRESH_MARGIN_MS = 60_000;

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      remove: (widgetId: string) => void;
    };
  }
}

let siteKey = "";
let cached: { session: string; expiresAt: number } | null = null;
let scriptPromise: Promise<void> | null = null;

/**
 * One shared verification attempt. Several callers may wait on it; it is only
 * cancelled (widget removed, no session issued) once every waiter has gone away.
 */
type Attempt = { promise: Promise<string | null>; controller: AbortController; waiters: number };
let attempt: Attempt | null = null;

function abortError(): DOMException {
  return new DOMException("Human verification was cancelled", "AbortError");
}

/** Called once at startup with the site key provided by the server layout. */
export function setTurnstileSiteKey(key: string): void {
  siteKey = key;
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Turnstile requires a browser"));
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Could not load human verification"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/** Runs one Turnstile challenge and resolves with its single-use token. */
function obtainWidgetToken(signal: AbortSignal): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;bottom:16px;right:16px;z-index:50;";
    document.body.appendChild(container);

    let widgetId: string | undefined;
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      container.remove();
      fn();
    };
    const onAbort = () => finish(() => reject(abortError()));
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(
      () => finish(() => reject(new Error("Human verification timed out"))),
      WIDGET_TIMEOUT_MS
    );

    widgetId = window.turnstile!.render(container, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token: string) => finish(() => resolve(token)),
      "error-callback": () => finish(() => reject(new Error("Human verification failed"))),
      "expired-callback": () => finish(() => reject(new Error("Human verification expired"))),
    });
  });
}

async function obtainSessionToken(signal: AbortSignal): Promise<string | null> {
  // No site key means the server is not gating requests (local development).
  if (!siteKey) return null;

  await loadTurnstileScript();
  if (signal.aborted) throw abortError();
  const widgetToken = await obtainWidgetToken(signal);

  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: widgetToken }),
    signal,
  });
  if (res.status === 204) return null; // server has no session secret configured (non-production)
  if (!res.ok) throw new Error((await res.text()) || "Human verification failed");

  const data = (await res.json()) as { session: string; expiresAt: number };
  cached = { session: data.session, expiresAt: data.expiresAt };
  return data.session;
}

/** Resolves with the session token, or rejects with AbortError when the caller's signal fires. */
export async function getSessionToken(signal?: AbortSignal): Promise<string | null> {
  if (cached && cached.expiresAt - REFRESH_MARGIN_MS > Date.now()) return cached.session;
  if (signal?.aborted) throw abortError();

  if (!attempt) {
    const controller = new AbortController();
    const current: Attempt = { controller, waiters: 0, promise: Promise.resolve(null) };
    current.promise = obtainSessionToken(controller.signal).finally(() => {
      if (attempt === current) attempt = null;
    });
    attempt = current;
  }
  const current = attempt;
  current.waiters++;

  return new Promise<string | null>((resolve, reject) => {
    let done = false;
    const release = () => {
      done = true;
      signal?.removeEventListener("abort", onAbort);
      current.waiters--;
    };
    const onAbort = () => {
      if (done) return;
      release();
      if (current.waiters === 0) current.controller.abort();
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    current.promise.then(
      (value) => {
        if (done) return;
        release();
        resolve(value);
      },
      (err) => {
        if (done) return;
        release();
        reject(err);
      }
    );
  });
}

/** fetch() that attaches the session header for /api/ai calls. */
export async function authorizedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const session = await getSessionToken(init.signal ?? undefined);
  const headers = new Headers(init.headers);
  if (session) headers.set(SESSION_HEADER, session);
  return fetch(input, { ...init, headers });
}
