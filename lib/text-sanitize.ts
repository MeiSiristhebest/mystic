/**
 * Detects text that is actually garbled, not merely accented.
 * Names such as "José" or "Zoë" are valid; mojibake (UTF-8 bytes decoded as Latin-1,
 * e.g. "JosÃ©" or "ä¸­æ–‡") and U+FFFD replacement characters are not.
 *
 * Mojibake is matched by UTF-8 structure: a 2-byte lead (C2–DF) with one continuation
 * byte, a 3-byte lead (E0–EF) with two, or a 4-byte lead (F0–F4) with three. Requiring
 * the full structure keeps ordinary accented letters followed by a symbol from matching.
 */
const MOJIBAKE = /[\u00c2-\u00df][\u0080-\u00bf]|[\u00e0-\u00ef][\u0080-\u00bf]{2}|[\u00f0-\u00f4][\u0080-\u00bf]{3}/;

export function isGarbledText(value: string): boolean {
  return value.includes("\uFFFD") || MOJIBAKE.test(value);
}
