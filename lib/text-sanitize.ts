/**
 * Detects text that is actually garbled, not merely accented.
 * Names such as "José" or "Zoë" are valid; mojibake (UTF-8 bytes decoded as Latin-1,
 * e.g. "JosÃ©") and U+FFFD replacement characters are not.
 */
export function isGarbledText(value: string): boolean {
  // Lead bytes of UTF-8 sequences (C2-DF, E0-EF, F0-F4) decoded as Latin-1, followed by a continuation byte.
  return /\uFFFD/.test(value) || /[\u00c2\u00c3\u00e2\u00e4\u00f0][\u0080-\u00bf]/.test(value);
}
