import { generateCacheKey, getCachedResponse, setCachedResponse } from "../../lib/ai-cache";

/**
 * Regression suite for the /api/ai hardening and the response cache.
 * Route tests call the handler directly; no network access is needed because every
 * case is rejected (or fails configuration) before any provider request is made.
 */
export async function testAiRouteSuite(): Promise<{ passed: number; failed: number }> {
  console.log("▶ [TEST SUITE] /api/ai hardening & response cache");

  let passed = 0;
  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (ok) {
      passed++;
      console.log(`  ✅ ${name}`);
    } else {
      failed++;
      console.log(`  ❌ ${name} ${detail}`);
    }
  };

  // ---- Cache ----
  const keyA = await generateCacheKey({ text: "hello" }, "model-a", "sys");
  const keyA2 = await generateCacheKey({ text: "hello" }, "model-a", "sys");
  const keyB = await generateCacheKey({ text: "hello" }, "model-b", "sys");
  check("cache key is a 64-char SHA-256 hex digest", /^[0-9a-f]{64}$/.test(keyA), keyA);
  check("cache key is deterministic", keyA === keyA2);
  check("cache key changes with the model/settings string", keyA !== keyB);

  const cacheKey = "test-" + keyA;
  setCachedResponse(cacheKey, "cached-value", 60_000);
  check("cache returns stored value", getCachedResponse(cacheKey) === "cached-value");
  setCachedResponse("expired-" + keyA, "old", -1);
  check("cache drops expired entries", getCachedResponse("expired-" + keyA) === null);

  // ---- Route ----
  process.env.CUSTOM_BASE_URL_ALLOWLIST = "https://openrouter.ai,http://localhost:11434";
  const { POST } = await import("../../app/api/ai/route");

  let ipCounter = 0;
  const makeRequest = (body: unknown, opts: { raw?: string; headers?: Record<string, string> } = {}) => {
    ipCounter++;
    return new Request("https://mystic.test/api/ai", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "mystic.test",
        "sec-fetch-site": "same-origin",
        "x-real-ip": `198.51.100.${(ipCounter % 250) + 1}`,
        ...(opts.headers ?? {}),
      },
      body: opts.raw ?? JSON.stringify(body),
    }) as any;
  };
  const expectStatus = async (name: string, req: any, status: number) => {
    const res = await POST(req);
    const text = await res.text();
    check(`${name} -> ${status}`, res.status === status, `got ${res.status}: ${text.slice(0, 80)}`);
  };

  await expectStatus("cross-origin request without origin signals is rejected", new Request("https://mystic.test/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }) as any, 403);
  await expectStatus("invalid JSON is rejected", makeRequest(null, { raw: "{bad" }), 400);
  await expectStatus("oversized body is rejected", makeRequest(null, { raw: "x".repeat(7_000_100) }), 413);
  await expectStatus("array prompt with null entry is rejected", makeRequest({ prompt: [null] }), 400);
  await expectStatus("object provider is rejected", makeRequest({ prompt: "hi", config: { provider: {} } }), 400);
  await expectStatus("non-string systemInstruction is rejected", makeRequest({ prompt: "hi", systemInstruction: { a: 1 }, config: { provider: "openai", model: "m" } }), 400);
  await expectStatus("maxOutputTokens above cap is rejected", makeRequest({ prompt: "hi", config: { provider: "openai", model: "m", maxOutputTokens: 99999 } }), 400);
  await expectStatus("customBaseUrl not on allowlist is rejected", makeRequest({ prompt: "hi", config: { provider: "openai", model: "m", customBaseUrl: "https://evil.example/v1", customApiKey: "k" } }), 400);
  await expectStatus("allowlisted customBaseUrl without BYOK key is rejected", makeRequest({ prompt: "hi", config: { provider: "openai", model: "m", customBaseUrl: "https://openrouter.ai/api/v1" } }), 400);
  await expectStatus("allowlisted but plain-http remote endpoint is rejected", makeRequest({ prompt: "hi", config: { provider: "openai", model: "m", customBaseUrl: "http://openrouter.ai/v1", customApiKey: "k" } }), 400);
  await expectStatus("missing server key returns 500, not a silent fallback", makeRequest({ prompt: "hi", config: { provider: "google", model: "m" } }), 500);

  // Rate limit: 20 requests per client IP per window, then 429.
  const limitIp = "203.0.113.200";
  let last = 0;
  for (let i = 0; i < 21; i++) {
    last = (await POST(makeRequest({ prompt: "x", config: { provider: "google", model: "m" } }, { headers: { "x-real-ip": limitIp } }))).status;
  }
  check("21st request from one IP is rate limited (429)", last === 429, `got ${last}`);

  console.log(`  ${passed} passed, ${failed} failed\n`);
  return { passed, failed };
}
