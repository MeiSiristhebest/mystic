"use client";

import { useEffect } from "react";
import { setTurnstileSiteKey } from "@/lib/ai-session";

/**
 * Receives the Turnstile site key from the server layout as a prop, so the variable
 * does not need a NEXT_PUBLIC_ prefix. The site key is public; the secret never leaves the server.
 */
export default function TurnstileBootstrap({ siteKey }: { siteKey: string }) {
  useEffect(() => {
    setTurnstileSiteKey(siteKey);
  }, [siteKey]);
  return null;
}
