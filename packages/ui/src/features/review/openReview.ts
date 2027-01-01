import { openChangesReview } from "@/features/files/open";

export type ReviewScopeKind = "all" | "uncommitted" | "commit";

// The scope the review opens on, per repo: what the caller asked for, else
// what the user last picked there, else uncommitted changes.
const requested = new Map<string, ReviewScopeKind>();
const last = new Map<string, ReviewScopeKind>();
// An open review switches scope when asked again.
const listeners = new Set<(repoPath: string, kind: ReviewScopeKind) => void>();

export function openReview(projectId: string, repoPath: string, kind: ReviewScopeKind) {
  requested.set(repoPath, kind);
  for (const listener of listeners) listener(repoPath, kind);
  openChangesReview(projectId, repoPath);
}

export function onReviewScopeRequest(listener: (repoPath: string, kind: ReviewScopeKind) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function initialReviewScope(repoPath: string): ReviewScopeKind {
  const asked = requested.get(repoPath);
  if (asked) {
    requested.delete(repoPath);
    return asked;
  }
  return last.get(repoPath) ?? "uncommitted";
}

export function rememberReviewScope(repoPath: string, kind: ReviewScopeKind) {
  if (kind !== "commit") last.set(repoPath, kind);
}
