/**
 * Guards for URL checks that run before any server-held key is sent to a client-supplied endpoint.
 */

// IANA IPv4 special-purpose registry, the ranges that are never a public provider endpoint.
const SPECIAL_IPV4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],        // this network
  ["10.0.0.0", 8],       // private
  ["100.64.0.0", 10],    // carrier-grade NAT
  ["127.0.0.0", 8],      // loopback (127.0.0.1 is handled separately)
  ["169.254.0.0", 16],   // link-local, including cloud metadata 169.254.169.254
  ["172.16.0.0", 12],    // private
  ["192.0.0.0", 24],     // IETF protocol assignments
  ["192.0.2.0", 24],     // documentation
  ["192.88.99.0", 24],   // deprecated 6to4 relay
  ["192.168.0.0", 16],   // private
  ["198.18.0.0", 15],    // benchmarking
  ["198.51.100.0", 24],  // documentation
  ["203.0.113.0", 24],   // documentation
  ["224.0.0.0", 4],      // multicast
  ["240.0.0.0", 4],      // reserved, including broadcast
];

const ipv4ToInt = (ip: string): number | null => {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
};

const inCidr = (ip: number, base: number, bits: number): boolean => {
  const size = 2 ** (32 - bits);
  return Math.floor(ip / size) === Math.floor(base / size);
};

/**
 * True when a hostname is an IP literal that must never be a provider endpoint.
 * Loopback (127.0.0.1 and ::1) is allowed, for local development only.
 * DNS names are not resolved here, because the Edge runtime has no DNS lookup.
 * They must pass the operator allowlist instead.
 */
export function isBlockedHostLiteral(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (host.includes(":")) {
    if (host === "::1") return false;
    // Only global unicast 2000::/3 is considered. Everything else is blocked:
    // loopback, unspecified, IPv4-mapped/compatible, NAT64, unique local, link-local, multicast.
    const groups = host.split(":");
    const first = parseInt(groups[0] || "0", 16);
    const second = parseInt(groups[1] || "0", 16);
    if (Number.isNaN(first) || Number.isNaN(second)) return true;
    if (first < 0x2000 || first > 0x3fff) return true;
    if (first === 0x2001 && second < 0x0200) return true;   // 2001::/23 IETF protocol assignments (Teredo, etc.)
    if (first === 0x2001 && second === 0x0db8) return true; // 2001:db8::/32 documentation
    if (first === 0x2002) return true;                      // 2002::/16 6to4, can embed private IPv4
    if (first === 0x3fff && second < 0x1000) return true;   // 3fff::/20 documentation
    return false;
  }

  if (host === "127.0.0.1") return false;

  const ip = ipv4ToInt(host);
  if (ip === null) return false; // a DNS name, handled by the allowlist
  return SPECIAL_IPV4.some(([base, bits]) => {
    const baseInt = ipv4ToInt(base);
    return baseInt !== null && inCidr(ip, baseInt, bits);
  });
}

/**
 * A fetch that refuses redirects. A provider endpoint never legitimately redirects,
 * and following one could carry the API key to a different host.
 */
export const noRedirectFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, redirect: "error" });
