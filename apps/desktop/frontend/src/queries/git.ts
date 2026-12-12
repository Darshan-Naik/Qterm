import { useEffect } from "react";
import { invalidateQuery, useQuery } from "qortex-query-react";
import {
  GetGitCommitDetail,
  GetGitFileVersions,
  GetGitGraph,
  GetGitReviewDiff,
  ListGitBranchSet,
  LookupPullRequest,
} from "../../wailsjs/go/main/App";
import { useEnabledRefetch } from "./enabledRefetch";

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
  const res = useQuery(["git-branchset", path || ""], {
    fetcher: () => ListGitBranchSet(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
}

/** History graph; limit grows with "load more" without dropping what's shown. */
export function useGitGraph(path: string | undefined, limit: number, enabled: boolean) {
  const key = path || "";
  const active = !!path && enabled;
  graphLimits.set(key, limit);
  useMountedKey(["git-graph", key], active);
  const res = useQuery(["git-graph", key], {
    fetcher: () => GetGitGraph(key, graphLimits.get(key) || GRAPH_PAGE),
    enabled: active,
    staleTime: 3_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, key);
  return res;
}

/** A commit never changes, so its detail is read once. */
export function useGitCommitDetail(path: string, hash: string, enabled: boolean) {
  const active = !!path && !!hash && enabled;
  const res = useQuery(["git-commit", path, hash], {
    fetcher: () => GetGitCommitDetail(path, hash),
    enabled: active,
    staleTime: Number.POSITIVE_INFINITY,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, `${path}\0${hash}`);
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
  const res = useQuery(key, {
    fetcher: () => GetGitReviewDiff(path, { kind: scope.kind, base: scope.base, hash: scope.hash }),
    enabled: active,
    staleTime: scope.kind === "commit" ? Number.POSITIVE_INFINITY : 2_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, key.join("\0"));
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
  const res = useQuery(["git-file-versions", path, file, staged, commit, oldPath, base], {
    fetcher: () => GetGitFileVersions(path, file, staged, commit, oldPath, base),
    enabled: active,
    staleTime: immutable ? Number.POSITIVE_INFINITY : 1_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, `${path}\0${file}\0${staged}\0${commit}`);
  return res;
}

let prFocusBound = false;
const prPaths = new Set<string>();

/** The current branch's pull request, if any. Network-backed, so it refreshes slowly. */
export function usePullRequestLookup(path: string | undefined, enabled: boolean) {
  useEffect(() => {
    if (!path || !enabled) return;
    prPaths.add(path);
    if (!prFocusBound) {
      prFocusBound = true;
      window.addEventListener("focus", () => {
        for (const p of prPaths) invalidateQuery(["git-pr", p]);
      });
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) invalidateQuery(["git-pr", path]);
    }, 60_000);
    return () => {
      prPaths.delete(path);
      window.clearInterval(timer);
    };
  }, [path, enabled]);
  const active = !!path && enabled;
  const res = useQuery(["git-pr", path || ""], {
    fetcher: () => LookupPullRequest(path || "", false),
    enabled: active,
    staleTime: 30_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
}

const VIEW_KINDS = new Set(["git-branchset", "git-graph", "git-review"]);

/** Views that change when HEAD, the index or the working tree does. */
export function invalidateGitViews(path: string) {
  for (const { key } of mounted.values()) {
    if (key[1] === path && VIEW_KINDS.has(key[0])) invalidateQuery(key);
  }
}
