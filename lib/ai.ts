/**
 * Mystic AI Architecture — Universal Multi-Model Engine (Vercel AI SDK Core)
 * Completely decouples reasoning and domain logic from specific model names and vendors.
 * Zero hardcoded models: 100% data-driven and environment/request-configurable.
 */

import { authorizedFetch } from "@/lib/ai-session";

export const DEFAULT_PROVIDER = process.env.DEFAULT_AI_PROVIDER || "gemini";
export const DEFAULT_MODEL = process.env.DEFAULT_AI_MODEL || process.env.AI_MODEL || "";

export type AIProvider = 
  | "gemini" 
  | "anthropic" 
  | "openai" 
  | "deepseek" 
  | "custom" 
  | (string & {});

export interface AIInvocationConfig {
  /** Dynamic model identifier (passed directly to provider) */
  model?: string;
  /** Provider identifier */
  provider?: AIProvider;
  temperature?: number;
  maxOutputTokens?: number;
  customApiKey?: string;
  customBaseUrl?: string;
  response_format?: "json_object" | "text";
  [key: string]: any;
}

// Re-export all personas from the modular persona registry
export * from './prompts/personas';
import { personaIdFromText } from './prompts/persona-registry';

import { AKASHA_PERSONA } from './prompts/personas';

/** Set by /api/ai when it flushes a leading space to open the stream early. */
export const STREAM_LEAD_HEADER = "X-Mystic-Stream-Lead";

/**
 * Removes the single leading space the server declares it sent (and nothing else),
 * so model output is never altered. Only the first character of the stream is considered.
 */
export function consumeStreamLead(chunk: string, state: { pending: boolean }): string {
  if (!state.pending || chunk.length === 0) return chunk;
  state.pending = false;
  return chunk.startsWith(" ") ? chunk.slice(1) : chunk;
}

/**
 * Unified streaming content generation using the secure /api/ai route.
 * Intelligently handles both (prompt, systemInstruction, signal, config) and (prompt, systemInstruction, config, signal).
 */
export async function* generateContentStream(
  prompt: string | any[],
  systemInstruction: string = AKASHA_PERSONA,
  arg3?: AbortSignal | AIInvocationConfig,
  arg4?: any
): AsyncIterable<string> {
  let signal: AbortSignal | undefined;
  let config: AIInvocationConfig = {};

  if (arg3 instanceof AbortSignal || (arg3 && typeof arg3 === 'object' && 'aborted' in arg3)) {
    signal = arg3 as AbortSignal;
    config = arg4 || {};
  } else {
    config = (arg3 as AIInvocationConfig) || {};
    if (arg4 instanceof AbortSignal || (arg4 && typeof arg4 === 'object' && 'aborted' in arg4)) {
      signal = arg4;
    }
  }

  // The server accepts only registered persona ids, never prompt text.
  const persona = personaIdFromText(systemInstruction);
  if (!persona) {
    throw new Error('Unregistered persona: add it to lib/prompts/persona-registry.ts');
  }

  const response = await authorizedFetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 
      prompt, 
      persona, 
      config, 
      provider: config.provider || DEFAULT_PROVIDER
    }),
    signal
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || 'Failed to stream content');
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('No reader available');
  
  const decoder = new TextDecoder();
  const leadState = { pending: response.headers.get(STREAM_LEAD_HEADER) === "space" };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = consumeStreamLead(decoder.decode(value, { stream: true }), leadState);
    if (chunk) yield chunk;
  }
}

/**
 * Unified non-streaming content generation.
 */
export async function generateContent(
  prompt: string | any[],
  systemInstruction: string = AKASHA_PERSONA,
  arg3?: AbortSignal | AIInvocationConfig,
  arg4?: any
): Promise<string> {
  let full = "";
  for await (const chunk of generateContentStream(prompt, systemInstruction, arg3, arg4)) {
    full += chunk;
  }
  return full.trim();
}
