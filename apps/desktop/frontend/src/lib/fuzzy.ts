import fuzzysort, { type SnapshotKeys } from "fuzzysort";

// Unified fuzzy matcher for palettes, pickers, sidebars, and lists.
// Space-separated words each match in any order, closer matches rank first,
// and letters scattered through unrelated text are rejected below MIN_SCORE.

const MIN_SCORE = 0.28;
const LENGTH_TIEBREAK = 1e-5;

export type FuzzyKey<T> = {
  /** Text to match against. Null/undefined means the item has none. */
  text: (item: T) => string | null | undefined;
  /** Relative weight (0–1). Defaults to 1. */
  weight?: number;
};

export type FuzzyHit<T> = {
  item: T;
  score: number;
  /** Matched character positions, one list per key. */
  indexes: readonly (readonly number[])[];
};

export type FuzzyOptions<T> = {
  keys: readonly FuzzyKey<T>[];
  /** 0 (default) means no limit. */
  limit?: number;
  /** Optional score nudge (e.g. active project boost). */
  boost?: (item: T) => number;
};

const NO_INDEXES: readonly (readonly number[])[] = [];

const indexes = new WeakMap<object, WeakMap<object, SnapshotKeys<unknown>>>();

function indexFor<T>(items: readonly T[], keys: readonly FuzzyKey<T>[]): SnapshotKeys<T> {
  let byKeys = indexes.get(items);
  if (!byKeys) {
    byKeys = new WeakMap();
    indexes.set(items, byKeys);
  }
  let index = byKeys.get(keys) as SnapshotKeys<T> | undefined;
  if (!index) {
    index = fuzzysort.snapshot(items, {
      keys: keys.map((key) => (item: T) => key.text(item) ?? ""),
    });
    byKeys.set(keys, index as SnapshotKeys<unknown>);
  }
  return index;
}

/** For lists of plain strings (branch names, tags, etc.). */
export const TEXT_KEYS: readonly FuzzyKey<string>[] = [{ text: (value) => value }];

/** Score a single string against a query, or null when below threshold. */
export function fuzzyScore(query: string, text: string): number | null {
  const typed = query.trim();
  if (!typed) return 0;
  const result = fuzzysort.single(typed, text);
  if (!result || result.score < MIN_SCORE) return null;
  return result.score;
}

/** Score a single string and return matched character positions, or null. */
export function fuzzyMatch(query: string, text: string): { score: number; indexes: number[] } | null {
  const typed = query.trim();
  if (!typed) return { score: 0, indexes: [] };
  const result = fuzzysort.single(typed, text);
  if (!result || result.score < MIN_SCORE) return null;
  return { score: result.score, indexes: [...result.indexes] };
}

/** Whether `text` matches `query` above threshold. */
export function fuzzyMatches(query: string, text: string): boolean {
  return fuzzyScore(query, text) !== null;
}

/** Items matching `query`, preserving their original order. */
export function fuzzyFilter<T>(query: string, items: readonly T[], textOf: (item: T) => string): T[] {
  if (!query.trim()) return items.slice();
  return items.filter((item) => fuzzyMatches(query, textOf(item)));
}

/** Items matching `query`, best first, with scores and per-key match indexes. */
export function fuzzySearch<T>(
  query: string,
  items: readonly T[],
  { keys, limit = 0, boost }: FuzzyOptions<T>,
): FuzzyHit<T>[] {
  const typed = query.trim();
  if (!typed) {
    const all = limit > 0 ? items.slice(0, limit) : items;
    return all.map((item) => ({ item, score: 0, indexes: NO_INDEXES }));
  }
  return fuzzysort
    .go(typed, indexFor(items, keys), {
      limit,
      threshold: MIN_SCORE,
      scoreFn: (result) => {
        let best = 0;
        for (let i = 0; i < keys.length; i++) {
          best = Math.max(best, result[i].score * (keys[i].weight ?? 1));
        }
        return best + (boost?.(result.obj) ?? 0) - result[0].target.length * LENGTH_TIEBREAK;
      },
    })
    .map((result) => ({
      item: result.obj,
      score: result.score,
      indexes: result.map((key) => [...key.indexes]),
    }));
}

/** Items matching `query`, best first. Accepts either a text accessor or multi-key options. */
export function fuzzyRank<T>(query: string, items: readonly T[], textOf: (item: T) => string): T[];
export function fuzzyRank<T>(query: string, items: readonly T[], options: FuzzyOptions<T>): T[];
export function fuzzyRank<T>(
  query: string,
  items: readonly T[],
  textOrOptions: ((item: T) => string) | FuzzyOptions<T>,
): T[] {
  if (typeof textOrOptions === "function") {
    const typed = query.trim();
    if (!typed) return items.slice();
    const keys: FuzzyKey<T>[] = [{ text: textOrOptions }];
    return fuzzySearch(typed, items, { keys }).map((hit) => hit.item);
  }
  return fuzzySearch(query, items, textOrOptions).map((hit) => hit.item);
}

// ── File paths ────────────────────────────────────────────────────────────

export function basename(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? path : path.slice(idx + 1);
}

export type PathHit<T> = {
  item: T;
  score: number;
  /** Matched positions in the full path string. */
  indexes: number[];
  /** Matched positions in the file basename. */
  baseIndexes?: readonly number[];
  /** Matched positions in the directory prefix. */
  dirIndexes?: readonly number[];
};

export type PathIndex<T> = (query: string, limit?: number) => PathHit<T>[];

/** Index `items` by path once; the returned function searches it quickly across keystrokes. */
export function createPathIndex<T>(items: readonly T[], pathOf: (item: T) => string): PathIndex<T> {
  const snapshot = fuzzysort.snapshot(
    items.map((item) => {
      const path = pathOf(item);
      return { item, path, base: basename(path) };
    }),
    { keys: ["base", "path"] },
  );

  return (query, limit = 50) => {
    const typed = query.trim();
    if (!typed) {
      return items.slice(0, limit).map((item) => ({ item, score: 0, indexes: [] }));
    }
    return fuzzysort
      .go(typed, snapshot, {
        limit,
        threshold: MIN_SCORE,
        scoreFn: (result) =>
          Math.max(0.65 * result[0].score + 0.35 * result[1].score, 0.9 * result[1].score) -
          result.obj.path.length * LENGTH_TIEBREAK,
      })
      .map((result) => {
        const { item, base, path } = result.obj;
        const [inBase, inPath] = result;
        const baseStart = path.length - base.length;
        const baseScore = 0.65 * inBase.score + 0.35 * inPath.score;
        const pathScore = 0.9 * inPath.score;

        if (inBase.score > 0 && baseScore >= pathScore) {
          const baseIndexes = [...inBase.indexes];
          return {
            item,
            score: result.score,
            indexes: baseIndexes.map((i) => i + baseStart),
            baseIndexes,
          };
        }

        const pathIndexes = [...inPath.indexes];
        const baseIndexes: number[] = [];
        const dirIndexes: number[] = [];
        for (const index of pathIndexes) {
          if (index >= baseStart) baseIndexes.push(index - baseStart);
          else if (index < baseStart - 1) dirIndexes.push(index);
        }
        return {
          item,
          score: result.score,
          indexes: pathIndexes,
          baseIndexes,
          dirIndexes,
        };
      });
  };
}
