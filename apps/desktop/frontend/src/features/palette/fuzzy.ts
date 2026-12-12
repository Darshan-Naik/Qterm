// Quick open's ranking of file paths, on the app's shared matcher
// (lib/fuzzy): every space-separated word must match, a hit in the file name
// counts for more than one along its folders, and an exact name or stem wins.
// Only the results shown get their matched letters worked out, for marking.
import { fuzzyScore } from "../../lib/fuzzy.ts";

export type FuzzyMatch = { score: number; indexes: number[] };

/**
 * Where the letters of `word` (lowercase) sit in `lower`, for marking a
 * result: a whole run when the word appears as is, else first fits.
 */
function positions(word: string, lower: string): number[] {
  const at = lower.indexOf(word);
  if (at !== -1) return Array.from({ length: word.length }, (_, i) => at + i);
  const out: number[] = [];
  let from = 0;
  for (const ch of word) {
    const i = lower.indexOf(ch, from);
    if (i === -1) return [];
    out.push(i);
    from = i + 1;
  }
  return out;
}

const wordsOf = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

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
  const words = wordsOf(query);
  if (words.length === 0) {
    return paths.slice(0, limit).map((item) => ({ item, score: 0, indexes: [] }));
  }
  const { lower, baseStart } = prepare(paths);
  const scored: { i: number; score: number }[] = [];
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    const bs = baseStart[i];
    let total = 0;
    let ok = true;
    for (const word of words) {
      let s: number | null = null;
      if (!word.includes("/")) {
        const base = path.slice(bs);
        const b = fuzzyScore(word, base);
        if (b !== null) {
          const baseLow = lower[i].slice(bs);
          const dot = baseLow.indexOf(".", 1);
          const stem = dot > 0 ? baseLow.slice(0, dot) : baseLow;
          s = b * 1.6 + (baseLow === word ? 80 : stem === word ? 50 : baseLow.startsWith(word) ? 20 : 0);
        }
      }
      if (s === null) s = fuzzyScore(word, path);
      if (s === null) {
        ok = false;
        break;
      }
      total += s;
    }
    // Of equal matches the shorter path (usually nearer the root) wins.
    if (ok) scored.push({ i, score: total - path.length * 0.01 });
  }
  scored.sort((a, b) => b.score - a.score);
  if (scored.length > limit) scored.length = limit;
  return scored.map(({ i, score }) => {
    const low = lower[i];
    const bs = baseStart[i];
    const marks = new Set<number>();
    for (const word of words) {
      const inBase = word.includes("/") ? [] : positions(word, low.slice(bs)).map((x) => x + bs);
      for (const x of inBase.length ? inBase : positions(word, low)) marks.add(x);
    }
    return { item: paths[i], score, indexes: [...marks].sort((a, b) => a - b) };
  });
}

/** Score one label (a terminal name, a symbol) for a query; null when it doesn't match. */
export function scoreText(query: string, text: string): FuzzyMatch | null {
  const score = fuzzyScore(query, text);
  if (score === null) return null;
  const lower = text.toLowerCase();
  const marks = new Set<number>();
  for (const word of wordsOf(query)) for (const x of positions(word, lower)) marks.add(x);
  return { score, indexes: [...marks].sort((a, b) => a - b) };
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
