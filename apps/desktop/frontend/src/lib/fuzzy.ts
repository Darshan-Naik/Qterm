// One meaning of "matches what you typed" for the git and review lists:
// each space-separated word must appear in order (letters may skip), a word
// that lands on segment starts or runs of letters scores higher, and letters
// scattered through unrelated text don't count.

const SEPARATORS = new Set(["/", ".", "-", "_", " "]);

function isSegmentStart(text: string, at: number): boolean {
  if (at === 0 || SEPARATORS.has(text[at - 1])) return true;
  const ch = text[at];
  const before = text[at - 1];
  // camelCase: an upper-case letter after a lower-case one starts a word.
  return ch !== ch.toLowerCase() && before === before.toLowerCase() && before !== before.toUpperCase();
}

/** Score of one word against text, or null when it doesn't match. */
function scoreWord(word: string, text: string, lower: string): number | null {
  const exact = lower.indexOf(word);
  if (exact !== -1) {
    return 100 + word.length * 4 + (isSegmentStart(text, exact) ? 20 : 0) - exact * 0.01;
  }
  let score = 0;
  let from = 0;
  let prev = -2;
  let scattered = 0;
  for (const ch of word) {
    const any = lower.indexOf(ch, from);
    if (any === -1) return null;
    let at = any;
    if (any !== prev + 1) {
      // Prefer the next place the letter starts a word.
      for (let i = any; i < lower.length; i++) {
        if (lower[i] === ch && isSegmentStart(text, i)) {
          at = i;
          break;
        }
      }
    }
    if (at === prev + 1) score += 5;
    else if (isSegmentStart(text, at)) score += 4;
    else {
      scattered++;
      score -= 2;
    }
    score += 1;
    prev = at;
    from = at + 1;
  }
  if (scattered > Math.max(1, Math.floor(word.length / 3))) return null;
  return score;
}

/** Score of query against text (higher is better), or null when it doesn't match. */
export function fuzzyScore(query: string, text: string): number | null {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  const lower = text.toLowerCase();
  let total = 0;
  for (const word of words) {
    const s = scoreWord(word, text, lower);
    if (s === null) return null;
    total += s;
  }
  return total;
}

export function fuzzyMatches(query: string, text: string): boolean {
  return fuzzyScore(query, text) !== null;
}

/** Items matching query, in their original order (for lists whose order means something). */
export function fuzzyFilter<T>(query: string, items: readonly T[], textOf: (item: T) => string): T[] {
  if (!query.trim()) return items.slice();
  return items.filter((item) => fuzzyMatches(query, textOf(item)));
}

/** Items matching query, best first. */
export function fuzzyRank<T>(query: string, items: readonly T[], textOf: (item: T) => string): T[] {
  if (!query.trim()) return items.slice();
  const scored: { item: T; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const score = fuzzyScore(query, textOf(item));
    if (score !== null) scored.push({ item, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((s) => s.item);
}
