import { useEffect } from "react";
import { invalidateQuery } from "qortex-query-react";
import {
  GetGitCommitDetail,
  GetGitFileVersions,
  GetGitGraph,
  GetGitRangeBase,
  GetGitReviewDiff,
  ListGitBranchSet,
} from "../../wailsjs/go/main/App";
import { useQueryWhen } from "./useQueryWhen";

// Git reads beyond status. Every hook keeps its last answer in the query
// cache, so a panel reopens on it and refreshes behind it; invalidateGitViews
// runs after every git mutation.

/** Commits fetched per page of the history graph. */
export const GRAPH_PAGE = 100;

const graphLimits = new Map<string, number>();

// Keys with a mounted view. A mutation refetches only these: a closed review
// or graph refetches when it next opens (its cached answer is already stale)
// rather than re-reading a large diff on every stage click.
const mounted = new Map<string, { key: readonly string[]; count: number }>();

function useMountedKey(key: readonly string[], enabled: boolean) {
  const id = key.join("\u0000");
  useEffect(() => {
    if (!enabled) return;
    const entry = mounted.get(id) ?? { key, count: 0 };
    entry.count++;
    mounted.set(id, entry);
    return () => {
      entry.count--;
      if (entry.count <= 0) mounted.delete(id);
    };
    // id stands in for key, which is a new array every render.
  }, [id, enabled]);
}

export function useGitBranchSet(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  useMountedKey(["git-branchset", path || ""], active);
  const res = useQueryWhen(["git-branchset", path || ""], {
    fetcher: () => ListGitBranchSet(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return res;
}

/** History graph; limit grows with "load more" without dropping what's shown. */
export function useGitGraph(path: string | undefined, limit: number, enabled: boolean) {
  const key = path || "";
  const active = !!path && enabled;
  graphLimits.set(key, limit);
  useMountedKey(["git-graph", key], active);
  const res = useQueryWhen(["git-graph", key], {
    fetcher: () => GetGitGraph(key, graphLimits.get(key) || GRAPH_PAGE),
    enabled: active,
    staleTime: 3_000,
    persist: false,
  });
  return res;
}

/** A commit never changes, so its detail is read once. */
export function useGitCommitDetail(path: string, hash: string, enabled: boolean) {
  const active = !!path && !!hash && enabled;
  const res = useQueryWhen(["git-commit", path, hash], {
    fetcher: () => GetGitCommitDetail(path, hash),
    enabled: active,
    staleTime: Number.POSITIVE_INFINITY,
    persist: false,
  });
  return res;
}

export type GitReviewScopeInput = { kind: "all" | "uncommitted" | "commit"; base?: string; hash?: string };

function reviewKey(path: string, scope: GitReviewScopeInput) {
  // Commit reviews live under their own prefix so mutations don't refetch them.
  return scope.kind === "commit"
    ? ["git-review-commit", path, scope.hash || ""]
    : ["git-review", path, scope.kind, scope.base || ""];
}

export function useGitReview(path: string, scope: GitReviewScopeInput, enabled: boolean) {
  const key = reviewKey(path, scope);
  const active = !!path && enabled && (scope.kind !== "commit" || !!scope.hash);
  useMountedKey(key, !!path && enabled && scope.kind !== "commit");
  const res = useQueryWhen(key, {
    fetcher: () => GetGitReviewDiff(path, { kind: scope.kind, base: scope.base, hash: scope.hash }),
    enabled: active,
    staleTime: scope.kind === "commit" ? Number.POSITIVE_INFINITY : 2_000,
    persist: false,
  });
  return res;
}

export type GitFileVersionsInput = {
  path: string;
  file: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
};

export function useGitFileVersions(input: GitFileVersionsInput, enabled: boolean) {
  const { path, file, staged, commit = "", oldPath = "", base = "" } = input;
  const immutable = !!commit;
  const active = !!path && !!file && enabled;
  const res = useQueryWhen(["git-file-versions", path, file, staged, commit, oldPath, base], {
    fetcher: () => GetGitFileVersions(path, file, staged, commit, oldPath, base),
    enabled: active,
    staleTime: immutable ? Number.POSITIVE_INFINITY : 1_000,
    persist: false,
  });
  return res;
}

/** Where head's branch left base; "" while this repository doesn't have both commits. */
export function useGitRangeBase(path: string, base: string, head: string): string {
  const res = useQueryWhen(["git-range-base", path, base, head], {
    fetcher: () => GetGitRangeBase(path, base, head),
    enabled: !!path && !!base && !!head,
    staleTime: 15_000,
    persist: false,
  });
  return res.data ?? "";
}

const VIEW_KINDS = new Set(["git-branchset", "git-graph", "git-review"]);

/** Views that change when HEAD, the index or the working tree does. */
export function invalidateGitViews(path: string) {
  for (const { key } of mounted.values()) {
    if (key[1] === path && VIEW_KINDS.has(key[0])) invalidateQuery(key);
  }
}
