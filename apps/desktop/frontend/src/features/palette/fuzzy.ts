// Fuzzy matching for quick open. Typing is a subsequence match ("ordcon"
// finds orders/constants.ts); space-separated words must each match, in any
// order. A hit in the file name counts for more than one along its folders,
// runs of matched letters and word starts score up, gaps score down.
//
// Pure and allocation-light: a file list of tens of thousands is lowercased
// once and each keystroke is a linear pass per path.

export type FuzzyMatch = { score: number; indexes: number[] };

const isSep = (c: string) => c === "/" || c === "." || c === "_" || c === "-" || c === " " || c === "\\";
const isUpper = (c: string) => c >= "A" && c <= "Z";

function boundaryBonus(text: string, i: number): number {
  if (i === 0) return 8;
  const prev = text[i - 1];
  if (isSep(prev)) return prev === "/" ? 9 : 7;
  if (isUpper(text[i]) && !isUpper(prev)) return 6;
  return 0;
}

/** Greedy forward match of `query` starting at `from`; null when it runs out. */
function scoreFrom(query: string, text: string, lower: string, from: number): FuzzyMatch | null {
  const n = query.length;
  const indexes: number[] = [];
  let score = 0;
  let prev = -2;
  let qi = 0;
  for (let i = from; i < lower.length && qi < n; i++) {
    if (lower[i] !== query[qi]) continue;
    indexes.push(i);
    score += 2 + boundaryBonus(text, i) + (prev === i - 1 ? 5 : 0);
    if (prev >= 0 && prev !== i - 1) score -= Math.min(4, i - prev - 1) * 0.5;
    prev = i;
    qi++;
  }
  if (qi < n) return null;
  score -= (indexes[n - 1] - indexes[0] + 1 - n) * 0.2;
  return { score, indexes };
}

/** How many starting points are tried per text; plenty for file names. */
const MAX_STARTS = 12;

/**
 * Match `query` (lowercased, no spaces) in `text`, whose lowercase form is
 * `lower`. Each place the first letter appears is tried as a start and the
 * best scoring match kept, so "app" in "a/p/app.ts" lands on "app".
 */
export function fuzzyMatch(query: string, text: string, lower = text.toLowerCase()): FuzzyMatch | null {
  const n = query.length;
  if (n === 0) return { score: 0, indexes: [] };
  if (n > lower.length) return null;
  let best: FuzzyMatch | null = null;
  let tries = 0;
  for (let s = lower.indexOf(query[0]); s !== -1 && tries < MAX_STARTS; s = lower.indexOf(query[0], s + 1)) {
    tries++;
    const m = scoreFrom(query, text, lower, s);
    if (!m) break; // a later start can't match if this one ran out
    if (!best || m.score > best.score) best = m;
  }
  return best;
}

export type PathHit<T> = {
  item: T;
  score: number;
  /** Matched positions in the whole path. */
  indexes: number[];
};

type Prepared = { lower: string[]; baseStart: number[] };
const prepared = new WeakMap<readonly string[], Prepared>();

function prepare(paths: readonly string[]): Prepared {
  let p = prepared.get(paths);
  if (!p) {
    p = {
      lower: paths.map((s) => s.toLowerCase()),
      baseStart: paths.map((s) => s.lastIndexOf("/") + 1),
    };
    prepared.set(paths, p);
  }
  return p;
}

/** Rank paths against a query, best first. An empty query keeps the list order. */
export function searchPaths(query: string, paths: readonly string[], limit = 50): PathHit<string>[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return paths.slice(0, limit).map((item) => ({ item, score: 0, indexes: [] }));
  }
  const { lower, baseStart } = prepare(paths);
  const hits: PathHit<string>[] = [];
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    const low = lower[i];
    const bs = baseStart[i];
    let total = 0;
    const indexes: number[] = [];
    let ok = true;
    for (const term of terms) {
      let best: FuzzyMatch | null = null;
      let offset = 0;
      if (!term.includes("/")) {
        const baseLow = low.slice(bs);
        const base = fuzzyMatch(term, path.slice(bs), baseLow);
        if (base) {
          const dot = baseLow.indexOf(".", 1);
          const stem = dot > 0 ? baseLow.slice(0, dot) : baseLow;
          const exact = baseLow === term ? 40 : stem === term ? 25 : baseLow.startsWith(term) ? 10 : 0;
          best = { score: base.score * 1.6 + exact, indexes: base.indexes };
          offset = bs;
        }
      }
      if (!best) {
        const whole = fuzzyMatch(term, path, low);
        if (whole) {
          best = whole;
          offset = 0;
        }
      }
      if (!best) {
        ok = false;
        break;
      }
      total += best.score;
      for (const x of best.indexes) indexes.push(x + offset);
    }
    if (!ok) continue;
    // Of equal matches the shorter path (usually nearer the root) wins.
    hits.push({ item: path, score: total - path.length * 0.01, indexes });
  }
  hits.sort((a, b) => b.score - a.score);
  if (hits.length > limit) hits.length = limit;
  for (const h of hits) h.indexes.sort((a, b) => a - b);
  return hits;
}

/** Score one label (a terminal name, a symbol) for a query; null when it doesn't match. */
export function scoreText(query: string, text: string): FuzzyMatch | null {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return { score: 0, indexes: [] };
  const lower = text.toLowerCase();
  let score = 0;
  const indexes: number[] = [];
  for (const term of terms) {
    const m = fuzzyMatch(term, text, lower);
    if (!m) return null;
    score += m.score;
    indexes.push(...m.indexes);
  }
  indexes.sort((a, b) => a - b);
  return { score, indexes };
}

/** "src/app.ts:42" or "app.ts:42:7" → the query and the line (and column) to open at. */
export function splitLineSuffix(query: string): { query: string; line?: number; column?: number } {
  const m = /^(.*?)(?::(\d+))(?::(\d+))?$/.exec(query.trim());
  if (!m || !m[1]) return { query };
  return { query: m[1], line: Number(m[2]), column: m[3] ? Number(m[3]) : undefined };
}

/** "*.ts, src/**" → ["*.ts", "src/**"]. */
export function parseGlobs(raw: string): string[] {
  return raw
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);
}
