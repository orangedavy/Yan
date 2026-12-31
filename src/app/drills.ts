/** Drill answer checking. Every drill needs an explicit answer (PRD §6.1). */
import { fold } from "./search.ts";

/** NFKC folds compatibility digits (full-width, mathematical) to ASCII first. */
const digits = (s: string) => s.normalize("NFKC").replace(/[^\p{Nd}]/gu, "");

/** Numeric value of a Unicode-digit string, or null. */
export function parseNumber(input: string): number | null {
  const d = digits(input);
  if (!d) return null;
  let value = 0;
  for (const ch of d) {
    const cp = ch.codePointAt(0) ?? 0;
    // Unicode Nd digits are laid out in contiguous runs of 10 starting at a zero.
    let zero = cp;
    while (zero > cp - 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    value = value * 10 + (cp - zero);
  }
  return value;
}

export function checkNumberAnswer(input: string, expected: string): boolean {
  const a = parseNumber(input);
  return a !== null && a === parseNumber(expected);
}

export function checkTextAnswer(input: string, expected: string): boolean {
  const a = fold(input);
  return a.length > 0 && a === fold(expected);
}
