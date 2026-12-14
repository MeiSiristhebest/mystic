/**
 * Detects text that is actually garbled, not merely accented.
 * Names such as "José" or "Zoë" are valid; mojibake (UTF-8 bytes decoded as Latin-1,
 * e.g. "JosÃ©") and U+FFFD replacement characters are not.
 */
export function isGarbledText(value: string): boolean {
  return /\uFFFD/.test(value) || /[\u00c2\u00c3][\u0080-\u00bf]/.test(value);
}
