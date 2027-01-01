// Sanity check for automatic CID / email purchase matches: does the name on
// the purchase plausibly belong to the person it matched? It only guards
// against clearly wrong matches (e.g. a stored placeholder CID attaching
// strangers to one person), so it is deliberately lenient on spelling, order
// and initials but strict that SOME real name part is shared.

function tokens(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[\u{0300}-\u{036f}]/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Typos allowed in one name part: none when short, 1 from 5 letters, 2 from 9. */
function allowedTypos(len: number): number {
  return len >= 9 ? 2 : len >= 5 ? 1 : 0;
}

function sameToken(a: string, b: string): boolean {
  return a === b || levenshtein(a, b) <= Math.min(allowedTypos(a.length), allowedTypos(b.length));
}

/**
 * True when the two names could be the same person. A missing name on either
 * side is "no evidence against", so it passes. Otherwise at least one name
 * part longer than an initial must match (allowing a small typo), or the whole
 * names must match once spaces are removed ("Shinju" vs "Shin Ju").
 */
export function namesCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = tokens(a ?? "");
  const tb = tokens(b ?? "");
  if (ta.length === 0 || tb.length === 0) return true;

  const ja = ta.join("");
  const jb = tb.join("");
  if (ja === jb) return true;
  if (Math.min(ja.length, jb.length) >= 8 && levenshtein(ja, jb) <= 2) return true;

  return ta.some((x) => x.length > 1 && tb.some((y) => y.length > 1 && sameToken(x, y)));
}
