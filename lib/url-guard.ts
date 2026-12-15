/**
 * Guards for operator-independent URL checks. Used before any server-held key is sent
 * to a client-supplied endpoint.
 */

/**
 * True when a hostname is an IP literal (or bracketed IPv6) that must never be a provider endpoint:
 * private, link-local (including cloud metadata 169.254.169.254), carrier-grade NAT, reserved,
 * and IPv4-mapped IPv6. Loopback 127.0.0.1 and ::1 are allowed, for local development only.
 * DNS names are not resolved here (the Edge runtime has no DNS API); they must pass the operator allowlist.
 */
export function isBlockedHostLiteral(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (host.includes(":")) {
    if (host === "::1") return false;
    if (host.startsWith("::ffff:")) return true;           // IPv4-mapped: judge by the v4 rules, simplest to block
    if (/^f[cd]/.test(host)) return true;                  // fc00::/7 unique local
    if (/^fe[89ab]/.test(host)) return true;               // fe80::/10 link-local
    if (host === "::" || host.startsWith("::")) return true;
    if (/^[0-9a-f:]+$/.test(host)) return false;           // other global IPv6 literal
    return true;
  }

  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false; // a DNS name, handled by the allowlist
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  if (a > 255 || Number(v4[2]) > 255 || Number(v4[3]) > 255 || Number(v4[4]) > 255) return true;
  if (host === "127.0.0.1") return false;                  // loopback, dev only
  if (a === 0 || a === 10 || a === 127) return true;       // this-network, private, rest of loopback
  if (a === 169 && b === 254) return true;                 // link-local and cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;        // private
  if (a === 192 && b === 168) return true;                 // private
  if (a === 100 && b >= 64 && b <= 127) return true;       // carrier-grade NAT
  if (a >= 224) return true;                               // multicast and reserved
  return false;
}

/**
 * A fetch that refuses redirects. A provider endpoint never legitimately redirects,
 * and following one could carry the API key to a different host.
 */
export const noRedirectFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, redirect: "error" });
