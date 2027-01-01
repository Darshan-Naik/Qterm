import { readDevice, writeDevice } from "../../lib/deviceStore.ts";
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
  return readDevice(MERGE_METHOD_KEY);
}

export function rememberMergeMethod(method: PRMergeMethod) {
  writeDevice(MERGE_METHOD_KEY, method);
}
