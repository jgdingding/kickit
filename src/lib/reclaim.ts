/**
 * Shared name-matching gate for hangout-scoped guest session reclaim.
 * Requires the returning guest to type a name closely matching their previous
 * guest name (exact, first-name, or 1-typo for names >= 4 chars), preventing
 * one-click login as an arbitrary participant.
 */

export function normalizeReclaimName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  return diffs + (a.length - i) + (b.length - j) <= 1;
}

export function namesMatchForReclaim(typed: string, existing: string): boolean {
  const a = normalizeReclaimName(typed);
  const b = normalizeReclaimName(existing);
  if (a.length < 2 || b.length < 2) return false;
  if (a === b) return true;

  const aFirst = a.split(" ")[0] ?? "";
  const bFirst = b.split(" ")[0] ?? "";
  if (a === bFirst && bFirst.length >= 2) return true;
  if (b === aFirst && aFirst.length >= 2) return true;

  if (Math.min(a.length, b.length) >= 4 && editDistanceAtMostOne(a, b)) return true;
  if (Math.min(a.length, bFirst.length) >= 4 && editDistanceAtMostOne(a, bFirst)) return true;

  return false;
}
