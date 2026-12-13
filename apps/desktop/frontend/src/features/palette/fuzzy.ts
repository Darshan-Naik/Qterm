// Quick-open path & label helpers backed by the unified fuzzysort matcher in lib/fuzzy.
import { createPathIndex, fuzzyMatch, type PathHit, type PathIndex } from "../../lib/fuzzy.ts";

export type FuzzyMatch = { score: number; indexes: number[] };
export type { PathHit };

const pathIndexes = new WeakMap<readonly string[], PathIndex<string>>();

function getPathIndex(paths: readonly string[]): PathIndex<string> {
  let index = pathIndexes.get(paths);
  if (!index) {
    index = createPathIndex(paths, (p) => p);
    pathIndexes.set(paths, index);
  }
  return index;
}

/** Rank paths against a query, best first. An empty query keeps the list order. */
export function searchPaths(query: string, paths: readonly string[], limit = 50): PathHit<string>[] {
  return getPathIndex(paths)(query, limit);
}

/** Score one label (a terminal name, a symbol) for a query; null when it doesn't match. */
export function scoreText(query: string, text: string): FuzzyMatch | null {
  return fuzzyMatch(query, text);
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
