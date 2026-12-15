/**
 * Client-safe persona ids. This file contains no prompt text, so browser code can import it.
 * The text itself lives in lib/prompts/personas.ts and lib/prompts/nihaixia.ts. The server maps
 * each id to its text in lib/prompts/persona-registry.ts.
 */
export const PERSONA = {
  akasha: "akasha:grounded",
  akashaClassical: "akasha:classical",
  akashaPoetic: "akasha:poetic",
  akashaDirect: "akasha:direct",
  socratic: "socratic",
  orchestrator: "orchestrator",
  shadowWork: "shadow-work",
  subconsciousDream: "subconscious-dream",
  subconsciousFool: "subconscious-fool",
  synastry: "synastry",
  timeWisdom: "time-wisdom",
  collectiveMirror: "collective-mirror",
  faceReading: "face-reading",
  discovery: "discovery",
  discoveryInline: "discovery-inline",
  nihaixia: "nihaixia",
  tarotMatcher: "tarot-matcher",
} as const;

export type PersonaId = (typeof PERSONA)[keyof typeof PERSONA];

/**
 * The Akasha persona depends on the user's oracle tone. This mirrors getAkashaPersona:
 * empty or missing means "grounded", and any unrecognized tone falls back to "direct".
 */
export function akashaPersonaId(tone?: string): PersonaId {
  const t = tone || "grounded";
  if (t === "grounded") return PERSONA.akasha;
  if (t === "classical") return PERSONA.akashaClassical;
  if (t === "poetic") return PERSONA.akashaPoetic;
  return PERSONA.akashaDirect;
}
