import type { PRMergeMethod } from "./types.ts";

export const MERGE_METHOD_KEY = "qterm.pr.mergeMethod";

const METHODS: readonly PRMergeMethod[] = ["squash", "merge", "rebase"];

export function isMergeMethod(value: unknown): value is PRMergeMethod {
  return typeof value === "string" && (METHODS as readonly string[]).includes(value);
}

/**
 * The method to preselect: the one used last if this repository allows it,
 * else the viewer's GitHub default, else the first allowed.
 */
export function pickMergeMethod(
  allowed: readonly PRMergeMethod[],
  last: string | null,
  repoDefault: string
): PRMergeMethod | null {
  if (isMergeMethod(last) && allowed.includes(last)) return last;
  if (isMergeMethod(repoDefault) && allowed.includes(repoDefault)) return repoDefault;
  return allowed[0] ?? null;
}

export function readLastMergeMethod(): string | null {
  try {
    return localStorage.getItem(MERGE_METHOD_KEY);
  } catch {
    return null;
  }
}

export function rememberMergeMethod(method: PRMergeMethod) {
  try {
    localStorage.setItem(MERGE_METHOD_KEY, method);
  } catch {
    /* per-device convenience only */
  }
}
