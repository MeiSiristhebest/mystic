/**
 * Server-side persona registry. Maps each persona id (see lib/persona-ids.ts) to its system text.
 *
 * Clients send a persona id. The server resolves the id to text here, so a caller cannot
 * replace the instructions. Only this file (and the prompt files it imports) contain the text.
 */
import {
  DISCOVERY_PERSONA,
  COLLECTIVE_MIRROR_PERSONA,
  FACE_READING_PERSONA,
  ORCHESTRATOR_PERSONA,
  SHADOW_WORK_PERSONA,
  SOCRATIC_PERSONA,
  SUBCONSCIOUS_DREAM_PERSONA,
  SUBCONSCIOUS_FOOL_PERSONA,
  SYNASTRY_PERSONA,
  TIME_WISDOM_PERSONA,
  getAkashaPersona,
  type OracleTone,
} from "./personas";
import { NIHAIXIA_PERSONA } from "./nihaixia";
import { PERSONA, type PersonaId } from "../persona-ids";

export type { PersonaId } from "../persona-ids";

/** Used by the Tarot "auto-match" action. Output is strict JSON, so this text must not change silently. */
export const TAROT_MATCHER_PERSONA = "你是一位精准的塔罗匹配师，只输出合法JSON。";

/** Used by the Discovery view. Its text is intentionally short. */
export const DISCOVERY_INLINE_PERSONA = "你是一位深层心理学专家、荣格分析师及神秘学导师。";

export const ORACLE_TONES: readonly OracleTone[] = ["grounded", "classical", "poetic", "direct"];

// Typed as Record<PersonaId, string>: TypeScript fails the build if an id has no text.
// It does not catch a text that is missing from this map, so new personas must be added here by hand.
const REGISTRY: Record<PersonaId, string> = {
  [PERSONA.akasha]: getAkashaPersona("grounded"),
  [PERSONA.akashaClassical]: getAkashaPersona("classical"),
  [PERSONA.akashaPoetic]: getAkashaPersona("poetic"),
  [PERSONA.akashaDirect]: getAkashaPersona("direct"),
  [PERSONA.socratic]: SOCRATIC_PERSONA,
  [PERSONA.orchestrator]: ORCHESTRATOR_PERSONA,
  [PERSONA.shadowWork]: SHADOW_WORK_PERSONA,
  [PERSONA.subconsciousDream]: SUBCONSCIOUS_DREAM_PERSONA,
  [PERSONA.subconsciousFool]: SUBCONSCIOUS_FOOL_PERSONA,
  [PERSONA.synastry]: SYNASTRY_PERSONA,
  [PERSONA.timeWisdom]: TIME_WISDOM_PERSONA,
  [PERSONA.collectiveMirror]: COLLECTIVE_MIRROR_PERSONA,
  [PERSONA.faceReading]: FACE_READING_PERSONA,
  [PERSONA.discovery]: DISCOVERY_PERSONA,
  [PERSONA.discoveryInline]: DISCOVERY_INLINE_PERSONA,
  [PERSONA.nihaixia]: NIHAIXIA_PERSONA,
  [PERSONA.tarotMatcher]: TAROT_MATCHER_PERSONA,
};

export const DEFAULT_PERSONA_ID: PersonaId = PERSONA.akasha;

export function isPersonaId(value: unknown): value is PersonaId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(REGISTRY, value);
}

/** Resolve a registered id to its system text. Unknown ids fall back to the default. */
export function personaText(id: unknown): string {
  return isPersonaId(id) ? REGISTRY[id] : REGISTRY[DEFAULT_PERSONA_ID];
}

// Reverse lookup, used only on the server for legacy clients that still send the text.
const TEXT_TO_ID = new Map<string, PersonaId>();
for (const id of Object.keys(REGISTRY) as PersonaId[]) {
  TEXT_TO_ID.set(REGISTRY[id], id);
}

/** Returns the registered id for a known persona text, or undefined for unregistered text. */
export function personaIdFromText(text: string): PersonaId | undefined {
  return TEXT_TO_ID.get(text);
}
