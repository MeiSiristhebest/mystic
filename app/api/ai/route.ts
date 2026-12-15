import { NextRequest } from "next/server";
import { streamText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { DEFAULT_PROVIDER, DEFAULT_MODEL, AIProvider } from "@/lib/ai";
import { DEFAULT_PERSONA_ID, isPersonaId, personaIdFromText, personaText } from "@/lib/prompts/persona-registry";
import { getCachedResponse, setCachedResponse, generateCacheKey } from "@/lib/ai-cache";
import { checkRateLimit, getClientIp, UNIDENTIFIED_CLIENT_KEY } from "@/lib/rate-limit";
import { SESSION_HEADER, verifySessionToken } from "@/lib/session-token";
import { isHumanCheckDisabled } from "@/lib/turnstile";
import { readBodyWithLimit } from "@/lib/body-limit";
import { isBlockedHostLiteral, noRedirectFetch } from "@/lib/url-guard";

export const runtime = 'edge';
export const maxDuration = 300;

// --- Request hardening ---
// Caps keep a single request from exhausting provider quota / edge memory.
// The face/palm flow sends a base64 image (<=4MB) inside `prompt`, so the
// raw body budget is generous but bounded.
const MAX_BODY_BYTES = 7_000_000;
const MAX_PROMPT_SERIALIZED_CHARS = 6_000_000;
const MAX_MODEL_ID_CHARS = 100;
const MAX_PROVIDER_ID_CHARS = 50;
const MAX_PROMPT_MESSAGES = 200;
const MAX_OUTPUT_TOKENS = 8192;

class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Client-supplied base URLs are only used when their origin is explicitly
// allowlisted by the operator, e.g. CUSTOM_BASE_URL_ALLOWLIST="https://openrouter.ai,http://localhost:11434".
// This prevents the route from being turned into an SSRF proxy to arbitrary/internal hosts.
function getCustomBaseUrlAllowlist(): Set<string> {
  const raw = process.env.CUSTOM_BASE_URL_ALLOWLIST || "";
  const origins = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return new URL(entry).origin;
      } catch {
        return null;
      }
    })
    .filter((o): o is string => Boolean(o));
  return new Set(origins);
}

/**
 * Resolve provider credentials without ever leaking server keys to a
 * client-supplied base URL.
 * - customBaseUrl: must be on the operator allowlist and must come with the caller's own key (BYOK).
 * - customApiKey alone: uses the caller's key against the server-configured endpoint.
 * - neither: uses the server key and endpoint.
 */
function resolveCredentials(
  userConfig: any,
  envKey: string | undefined,
  envBaseUrl: string | undefined,
  providerLabel: string
): { key: string; baseURL?: string } {
  const customBaseUrl = userConfig.customBaseUrl as string | undefined;
  const customApiKey = userConfig.customApiKey as string | undefined;

  if (customBaseUrl) {
    let origin: string;
    try {
      origin = new URL(customBaseUrl).origin;
    } catch {
      throw new RequestError(`Invalid customBaseUrl for ${providerLabel}`, 400);
    }
    const parsed = new URL(customBaseUrl);
    if (isBlockedHostLiteral(parsed.hostname)) {
      throw new RequestError(`customBaseUrl for ${providerLabel} points at a private or reserved address`, 400);
    }
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
      throw new RequestError(`customBaseUrl for ${providerLabel} must use https (http only for localhost)`, 400);
    }
    if (!getCustomBaseUrlAllowlist().has(origin)) {
      throw new RequestError(`customBaseUrl for ${providerLabel} is not on the server allowlist`, 400);
    }
    if (!customApiKey) {
      throw new RequestError(`customBaseUrl for ${providerLabel} requires customApiKey (BYOK)`, 400);
    }
    return { key: customApiKey, baseURL: customBaseUrl };
  }
  if (customApiKey) {
    return { key: customApiKey, baseURL: envBaseUrl };
  }
  if (!envKey) throw new RequestError(`${providerLabel} API key is not configured`, 500);
  return { key: envKey, baseURL: envBaseUrl };
}

function validateRequestInput(body: any): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Request body must be a JSON object";
  }
  const { prompt, persona, config: userConfig = {} } = body;
  if (prompt === undefined || prompt === null || prompt === "") {
    return "prompt is required";
  }
  if (typeof userConfig !== "object" || userConfig === null || Array.isArray(userConfig)) {
    return "config must be an object";
  }
  if (Array.isArray(prompt)) {
    if (prompt.length > MAX_PROMPT_MESSAGES) return "prompt has too many messages";
    for (const entry of prompt) {
      const ok = typeof entry === "string" || (typeof entry === "object" && entry !== null && !Array.isArray(entry));
      if (!ok) return "prompt entries must be strings or message objects";
      // Instructions come only from the registered persona. A caller cannot add a system or developer message.
      if (typeof entry === "object" && entry !== null && ["system", "developer"].includes(String((entry as any).role).toLowerCase())) {
        return "system and developer messages are not accepted; use a persona";
      }
    }
  } else if (typeof prompt !== "string") {
    return "prompt must be a string or an array of messages";
  }
  const providerValues = [body.provider, userConfig.provider];
  for (const value of providerValues) {
    if (value !== undefined && (typeof value !== "string" || value.length === 0 || value.length > MAX_PROVIDER_ID_CHARS)) {
      return "provider must be a short non-empty string";
    }
  }
  const serialized = typeof prompt === "string" ? prompt : JSON.stringify(prompt);
  if (serialized.length > MAX_PROMPT_SERIALIZED_CHARS) {
    return "prompt exceeds maximum allowed size";
  }
  // Clients may not supply prompt text. Old clients still send a registered persona text,
  // which is accepted only when it matches a registered persona exactly.
  if (body.systemInstruction !== undefined) {
    if (typeof body.systemInstruction !== "string" || !personaIdFromText(body.systemInstruction)) {
      return "systemInstruction must match a registered persona; send persona instead";
    }
  }
  if (persona !== undefined && !isPersonaId(persona)) {
    return "persona must be a registered persona id";
  }
  const model = userConfig.model;
  if (model !== undefined && (typeof model !== "string" || model.length === 0 || model.length > MAX_MODEL_ID_CHARS)) {
    return "model must be a non-empty string within the allowed length";
  }
  if (
    userConfig.maxOutputTokens !== undefined &&
    (!Number.isFinite(userConfig.maxOutputTokens) || userConfig.maxOutputTokens < 1 || userConfig.maxOutputTokens > MAX_OUTPUT_TOKENS)
  ) {
    return `maxOutputTokens must be between 1 and ${MAX_OUTPUT_TOKENS}`;
  }
  if (
    userConfig.temperature !== undefined &&
    (!Number.isFinite(userConfig.temperature) || userConfig.temperature < 0 || userConfig.temperature > 2)
  ) {
    return "temperature must be between 0 and 2";
  }
  return null;
}

/**
 * Standard Provider Registry
 * Resolves the language model instance dynamically based on provider and model ID.
 * Zero hardcoded model names: completely data-driven.
 */
function getLanguageModel(providerName?: string, userConfig: any = {}) {
  const provider = (providerName || userConfig.provider || DEFAULT_PROVIDER).toLowerCase();
  const modelId = userConfig.model || DEFAULT_MODEL;

  if (!modelId) {
    throw new Error("No AI model ID provided. Please specify a model in request config or set DEFAULT_AI_MODEL.");
  }

  switch (provider) {
    case "google":
    case "gemini": {
      const { key, baseURL } = resolveCredentials(userConfig, process.env.GEMINI_API_KEY, process.env.GEMINI_BASE_URL, "GEMINI");
      const google = createGoogleGenerativeAI({ apiKey: key, baseURL, fetch: noRedirectFetch });
      return { model: google(modelId), modelId, provider: "google" };
    }

    case "anthropic":
    case "claude": {
      const { key, baseURL } = resolveCredentials(userConfig, process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_BASE_URL, "ANTHROPIC");
      const anthropic = createAnthropic({ apiKey: key, baseURL, fetch: noRedirectFetch });
      return { model: anthropic(modelId), modelId, provider: "anthropic" };
    }

    case "deepseek": {
      const { key, baseURL } = resolveCredentials(userConfig, process.env.DEEPSEEK_API_KEY, process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1", "DEEPSEEK");
      const deepseek = createOpenAI({ apiKey: key, baseURL, fetch: noRedirectFetch });
      return { model: deepseek(modelId), modelId, provider: "deepseek" };
    }

    case "openai": {
      const { key, baseURL } = resolveCredentials(userConfig, process.env.OPENAI_API_KEY, process.env.OPENAI_BASE_URL, "OPENAI");
      const openai = createOpenAI({ apiKey: key, baseURL, fetch: noRedirectFetch });
      return { model: openai(modelId), modelId, provider: "openai" };
    }

    default: {
      // Universal OpenAI-compatible driver (Ollama, vLLM, OpenRouter, Grok, Qwen, SiliconFlow, Local, BYOK)
      const { key, baseURL } = resolveCredentials(
        userConfig,
        process.env.CUSTOM_AI_API_KEY || process.env.OPENAI_API_KEY || "default",
        process.env.CUSTOM_AI_BASE_URL || "http://localhost:11434/v1",
        "CUSTOM"
      );
      const custom = createOpenAI({ apiKey: key, baseURL, fetch: noRedirectFetch });
      return { model: custom(modelId), modelId, provider: provider || "custom" };
    }
  }
}

// --- Agnes AI Proxy Helper (Backward Compatibility) ---

async function callAgnesStream(
  messages: Array<{ role: string; content: string }>,
  systemInstruction: string,
  userConfig: any,
  signal?: AbortSignal,
  cacheKey?: string
): Promise<Response> {
  let apiKey: string;
  let agnesBaseUrl: string;
  try {
    const creds = resolveCredentials(userConfig, process.env.AGNES_API_KEY, process.env.AGNES_API_URL || "https://apihub.agnes-ai.com/v1", "AGNES");
    apiKey = creds.key;
    agnesBaseUrl = creds.baseURL || "https://apihub.agnes-ai.com/v1";
  } catch (e: any) {
    return new Response(e?.message || "AGNES credentials are not configured", { status: e?.status || 500 });
  }

  const fullMessages: any[] = [];
  fullMessages.push({ role: "system", content: systemInstruction });
  fullMessages.push(...messages);

  const modelName = userConfig.model || process.env.AGNES_MODEL_FLASH || "default";
  const agnesConfig: Record<string, any> = {
    model: modelName,
    messages: fullMessages,
    stream: true,
  };

  if (userConfig.temperature !== undefined) agnesConfig.temperature = userConfig.temperature;
  if (userConfig.maxOutputTokens !== undefined) agnesConfig.max_tokens = userConfig.maxOutputTokens;
  if (userConfig.response_format === "json_object") {
    agnesConfig.response_format = { type: "json_object" };
  }

  const agnesApiUrl = agnesBaseUrl.replace(/\/$/, "");
  
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => {
    abortController.abort(new Error("Connection timed out"));
  }, 18000);

  let onAbort: (() => void) | null = null;
  if (signal) {
    if (signal.aborted) {
      abortController.abort();
    } else {
      onAbort = () => abortController.abort();
      signal.addEventListener("abort", onAbort);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${agnesApiUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      redirect: "error",
      body: JSON.stringify(agnesConfig),
      signal: abortController.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    if (signal && onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
    const errorText = await response.text();
    return new Response(errorText || "Agnes API error", { status: response.status });
  }

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(new TextEncoder().encode(" "));
      
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      let buffer = "";
      let fullContent = "";

      const cleanup = () => {
        if (signal && onAbort) {
          signal.removeEventListener("abort", onAbort);
        }
      };

      try {
        if (response.body) {
          const reader = response.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              if (trimmed === "data: [DONE]") continue;
              if (trimmed.startsWith("data: ")) {
                try {
                  const jsonStr = trimmed.slice(6).trim();
                  const parsed = JSON.parse(jsonStr);
                  const content = parsed.choices?.[0]?.delta?.content || "";
                  if (content) {
                    fullContent += content;
                    controller.enqueue(encoder.encode(content));
                  }
                } catch (e) {
                  // Ignore parse error
                }
              }
            }
          }

          if (buffer) {
            const trimmed = buffer.trim();
            if (trimmed && trimmed.startsWith("data: ") && trimmed !== "data: [DONE]") {
              try {
                const jsonStr = trimmed.slice(6).trim();
                const parsed = JSON.parse(jsonStr);
                const content = parsed.choices?.[0]?.delta?.content || "";
                if (content) {
                  fullContent += content;
                  controller.enqueue(encoder.encode(content));
                }
              } catch (e) {
                // Ignore
              }
            }
          }

          if (cacheKey && fullContent) {
            setCachedResponse(cacheKey, fullContent);
          }
        }
        controller.close();
      } catch (e) {
        console.error("[Agnes Stream Error]", e);
        controller.error(e);
      } finally {
        cleanup();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Mystic-Stream-Lead": "space",
      "X-AI-Model": agnesConfig.model,
    },
  });
}

// --- Main Route Handler ---

export async function POST(req: NextRequest) {
  try {
    // 1. Same-Origin Security Check
    const referer = req.headers.get("referer");
    const origin = req.headers.get("origin");
    const secFetchSite = req.headers.get("sec-fetch-site");
    const host = req.headers.get("host");

    let isSameOrigin = false;
    if (secFetchSite === "same-origin") {
      isSameOrigin = true;
    } else if (origin) {
      try {
        const originUrl = new URL(origin);
        const hostUrl = host ? (host.includes("://") ? host : `https://${host}`) : "";
        if (hostUrl && originUrl.host === new URL(hostUrl).host) {
          isSameOrigin = true;
        }
      } catch (e) {
        // Parse error
      }
    } else if (referer) {
      try {
        const refererUrl = new URL(referer);
        const hostUrl = host ? (host.includes("://") ? host : `https://${host}`) : "";
        if (hostUrl && refererUrl.host === new URL(hostUrl).host) {
          isSameOrigin = true;
        }
      } catch (e) {
        // Parse error
      }
    }
    // Fail closed: requests without any same-origin signal (e.g. curl) are
    // rejected. This route is only ever called from the browser app itself.

    if (!isSameOrigin) {
      return new Response("Unauthorized: Cross-origin requests are forbidden.", { status: 403 });
    }

    // Human verification: a signed session issued by /api/session after Turnstile.
    // Fail closed in production when the session secret is missing.
    if (!isHumanCheckDisabled()) {
      const sessionSecret = process.env.TURNSTILE_SESSION_SECRET;
      if (sessionSecret) {
        const valid = await verifySessionToken(sessionSecret, req.headers.get(SESSION_HEADER));
        if (!valid) {
          return new Response("Human verification required", { status: 401 });
        }
      } else if (process.env.NODE_ENV === "production") {
        return new Response("Human verification is not configured", { status: 503 });
      }
    }

    // Requests without a proxy-supplied IP share one bounded fallback bucket,
    // so they cannot bypass the limit. Production traffic always carries a proxy IP.
    const clientIp = getClientIp(req.headers) ?? UNIDENTIFIED_CLIENT_KEY;
    if (!checkRateLimit(clientIp)) {
      return new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "60" } });
    }

    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > MAX_BODY_BYTES) {
      return new Response("Payload too large", { status: 413 });
    }
    const rawBody = await readBodyWithLimit(req, MAX_BODY_BYTES);
    if (rawBody === null) {
      return new Response("Payload too large", { status: 413 });
    }
    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return new Response("Request body must be valid JSON", { status: 400 });
    }
    const validationError = validateRequestInput(body);
    if (validationError) {
      return new Response(validationError, { status: 400 });
    }
    const {
      prompt,
      config: userConfig = {},
    } = body;
    const legacyPersonaId = typeof body.systemInstruction === "string" ? personaIdFromText(body.systemInstruction) : undefined;
    const systemInstruction = personaText(body.persona ?? legacyPersonaId ?? DEFAULT_PERSONA_ID);
    
    const requestedProvider = body.provider || userConfig.provider;

    // Check Cache
    // Include provider and generation settings so a cached answer is never served for different parameters.
    const cacheModelKey = [
      requestedProvider || DEFAULT_PROVIDER || "default",
      userConfig.model || DEFAULT_MODEL || "default",
      userConfig.temperature ?? "default-temp",
      userConfig.maxOutputTokens ?? "default-max",
      userConfig.response_format ?? "",
    ].join("|");
    // Requests with their own credentials or endpoint bypass the cache entirely:
    // the cache key cannot distinguish them, so a hit could leak another caller's answer.
    const cacheKey = userConfig.customApiKey || userConfig.customBaseUrl
      ? undefined
      : await generateCacheKey(prompt, cacheModelKey, systemInstruction);
    const cached = cacheKey ? getCachedResponse(cacheKey) : undefined;
    if (cached) {
      return new Response(cached, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    // A. Route to Agnes provider (if explicitly specified)
    if (requestedProvider === "agnes") {
      const messages: Array<{ role: string; content: string }> = Array.isArray(prompt)
        ? prompt.map((m: any) => {
            const role = m.role === "model" ? "assistant" : (m.role || "user");
            if (Array.isArray(m.parts)) {
              const textContent = m.parts.map((p: any) => p.text || "").join("");
              return { role, content: textContent };
            }
            if (typeof m === "string") return { role: "user", content: m };
            if (m.content) return { role, content: m.content };
            if (m.text) return { role, content: m.text };
            return { role, content: typeof m === "object" ? JSON.stringify(m) : String(m) };
          })
        : [{ role: "user", content: String(prompt) }];

      return await callAgnesStream(messages, systemInstruction, userConfig, req.signal, cacheKey);
    }

    // B. Route to Vercel AI SDK (Standard Provider Registry)
    // Resolved outside the fallback try-block: config/credential errors must not trigger an Agnes fallback.
    const { model: modelInstance, modelId, provider } = getLanguageModel(requestedProvider, userConfig);
    try {

      // Normalize messages for Vercel AI SDK
      const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
      if (systemInstruction) {
        messages.push({ role: "system", content: systemInstruction });
      }

      if (Array.isArray(prompt)) {
        for (const m of prompt) {
          const role = m.role === "model" || m.role === "assistant" ? "assistant" : "user";
          let content = "";
          if (Array.isArray(m.parts)) {
            content = m.parts.map((p: any) => p.text || "").join("");
          } else if (m.content) {
            content = m.content;
          } else if (m.text) {
            content = m.text;
          } else {
            content = typeof m === "string" ? m : JSON.stringify(m);
          }
          messages.push({ role, content });
        }
      } else {
        messages.push({ role: "user", content: String(prompt) });
      }

      const result = streamText({
        model: modelInstance,
        messages,
        temperature: userConfig.temperature !== undefined ? userConfig.temperature : 0.7,
        maxOutputTokens: userConfig.maxOutputTokens,
        abortSignal: req.signal,
      });

      // Stream text response directly to client
      let fullText = "";
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode(" "));
          try {
            for await (const chunk of result.textStream) {
              if (chunk) {
                fullText += chunk;
                controller.enqueue(new TextEncoder().encode(chunk));
              }
            }
            if (cacheKey && fullText) {
              setCachedResponse(cacheKey, fullText);
            }
          } catch (err) {
            console.error("[Vercel AI SDK Stream Error]", err);
            controller.error(err);
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Mystic-Stream-Lead": "space",
          "X-AI-Provider": provider,
          "X-AI-Model": modelId,
        },
      });
    } catch (sdkError: any) {
      console.warn(`[Vercel AI SDK Error] Falling back to Agnes (provider ${provider})`, sdkError);
      if (process.env.AGNES_API_KEY) {
        const messages: Array<{ role: string; content: string }> = Array.isArray(prompt)
          ? prompt.map((m: any) => {
              const role = m.role === "model" ? "assistant" : (m.role || "user");
              if (Array.isArray(m.parts)) {
                const textContent = m.parts.map((p: any) => p.text || "").join("");
                return { role, content: textContent };
              }
              if (typeof m === "string") return { role: "user", content: m };
              if (m.content) return { role, content: m.content };
              if (m.text) return { role, content: m.text };
              return { role, content: typeof m === "object" ? JSON.stringify(m) : String(m) };
            })
          : [{ role: "user", content: String(prompt) }];
        // Fallback output is not cached under the requested provider's key, so a later
        // cache hit cannot be mistaken for the requested provider's own answer.
        const fallback = await callAgnesStream(messages, systemInstruction, userConfig, req.signal, undefined);
        // Make the switch visible: report the backend that actually answered.
        const headers = new Headers(fallback.headers);
        headers.set("X-AI-Provider", userConfig.customBaseUrl ? "custom" : "agnes");
        // Report what the caller asked for, sanitised to printable ASCII so the header cannot throw.
        const requested = String(requestedProvider || DEFAULT_PROVIDER).replace(/[^\x20-\x7e]/g, "").slice(0, 50);
        headers.set("X-AI-Fallback-From", requested);
        return new Response(fallback.body, { status: fallback.status, headers });
      }
      throw sdkError;
    }
  } catch (error: any) {
    console.error("AI API Error:", error);
    const status = error.status || 500;
    return new Response(error.message || "Internal Server Error", { status });
  }
}
