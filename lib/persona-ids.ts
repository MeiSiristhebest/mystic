/**
 * Client-safe persona ids. This file contains no prompt text, so it can be imported
 * by browser code. The matching text lives only on the server, in lib/prompts/persona-registry.ts.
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

/** The Akasha persona depends on the user's chosen oracle tone. */
export function akashaPersonaId(tone?: string): PersonaId {
  switch (tone) {
    case "classical":
      return PERSONA.akashaClassical;
    case "poetic":
      return PERSONA.akashaPoetic;
    case "direct":
      return PERSONA.akashaDirect;
    default:
      return PERSONA.akasha;
  }
}
