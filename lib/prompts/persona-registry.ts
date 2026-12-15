/**
 * Server-side persona registry.
 *
 * Clients never send prompt text to /api/ai. They send a persona id from this
 * registry (and, for the Akasha persona only, a tone). The server resolves the id
 * to text, so a caller cannot replace the system prompt or inject its own instructions.
 */
import {
  AKASHA_PERSONA,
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

/** Used by the Tarot "auto-match" action. Output is strict JSON, so this text must not change silently. */
export const TAROT_MATCHER_PERSONA = "你是一位精准的塔罗匹配师，只输出合法JSON。";

/** Used by the Discovery view. Its text is intentionally short, kept as a registered constant. */
export const DISCOVERY_INLINE_PERSONA =
  "你是一位深层心理学专家、荣格分析师及神秘学导师。";

export const ORACLE_TONES: readonly OracleTone[] = ["grounded", "classical", "poetic", "direct"];

const REGISTRY = {
  "akasha:grounded": getAkashaPersona("grounded"),
  "akasha:classical": getAkashaPersona("classical"),
  "akasha:poetic": getAkashaPersona("poetic"),
  "akasha:direct": getAkashaPersona("direct"),
  socratic: SOCRATIC_PERSONA,
  orchestrator: ORCHESTRATOR_PERSONA,
  "shadow-work": SHADOW_WORK_PERSONA,
  "subconscious-dream": SUBCONSCIOUS_DREAM_PERSONA,
  "subconscious-fool": SUBCONSCIOUS_FOOL_PERSONA,
  synastry: SYNASTRY_PERSONA,
  "time-wisdom": TIME_WISDOM_PERSONA,
  "collective-mirror": COLLECTIVE_MIRROR_PERSONA,
  "face-reading": FACE_READING_PERSONA,
  discovery: DISCOVERY_PERSONA,
  "discovery-inline": DISCOVERY_INLINE_PERSONA,
  nihaixia: NIHAIXIA_PERSONA,
  "tarot-matcher": TAROT_MATCHER_PERSONA,
} as const satisfies Record<string, string>;

export type PersonaId = keyof typeof REGISTRY;

export const DEFAULT_PERSONA_ID: PersonaId = "akasha:grounded";

export function isPersonaId(value: unknown): value is PersonaId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(REGISTRY, value);
}

/** Resolve a registered id to its system text. Unknown ids fall back to the default. */
export function personaText(id: unknown): string {
  return isPersonaId(id) ? REGISTRY[id] : REGISTRY[DEFAULT_PERSONA_ID];
}

// Reverse lookup used by the browser client to turn a persona text into its id.
// Built once from the same constants, so the two sides cannot drift apart.
const TEXT_TO_ID = new Map<string, PersonaId>();
for (const id of Object.keys(REGISTRY) as PersonaId[]) {
  TEXT_TO_ID.set(REGISTRY[id], id);
}

/** Returns the registered id for a known persona text, or undefined for unregistered text. */
export function personaIdFromText(text: string): PersonaId | undefined {
  return TEXT_TO_ID.get(text);
}
